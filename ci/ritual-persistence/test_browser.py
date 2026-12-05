"""Exercise the prototype using real IndexedDB in separate Chromium windows."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import sync_playwright


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


@contextmanager
def serve_fixture():
    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

    with TemporaryDirectory(prefix='ritual-r2-browser-') as directory:
        site = Path(directory)
        paths = ('ci/ritual-persistence/player-store.mjs', 'ci/ritual-persistence/browser-fixture.mjs',
                 'alpha-050-rules-rc/js/ritual-domain.mjs')
        for relative in paths:
            target = site / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / relative, target)
        (site / 'index.html').write_text(
            '<!doctype html><meta charset="utf-8"><script type="module" src="/ci/ritual-persistence/browser-fixture.mjs"></script>',
            encoding='utf-8')
        with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=directory)) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                yield f'http://127.0.0.1:{server.server_port}'
            finally:
                server.shutdown()
                thread.join()


def window(ctx, url, *, fault=None, scope=None, initialize=False):
    page = ctx.new_page()
    page.goto(url)
    page.wait_for_function('Boolean(window.lab)')
    page.evaluate('args => lab.open(...args)', [scope or {}, fault])
    if initialize:
        assert page.evaluate("lab.store.enrollFixture(lab.sheet, 'new-pg')")['status'] == 'saved'
    return page


def test_concurrent_personal_commands(ctx, url):
    first = window(ctx, url, fault='hold', initialize=True)
    second = window(ctx, url)
    first.evaluate('lab.begin(lab.store.personal(s => { s.stress += 2; }))')
    first.wait_for_function('lab.staged')
    second.evaluate('lab.begin(lab.store.personal(s => { s.zones[1].grade = 1; }))')
    assert second.evaluate('lab.status') == 'pending'
    first.evaluate('lab.release = true')
    assert first.evaluate('lab.work')['status'] == second.evaluate('lab.work')['status'] == 'saved'
    row = second.evaluate('lab.store.read()')
    assert row['sheet']['stress'] == 3 and row['sheet']['zones'][1]['grade'] == 1 and row['revision'] == 3
    assert second.evaluate('lab.attempt(lab.store.personal(s => { s.stress = 0; }, 1))')['error'] == 'STALE_PERSONAL_REVISION'


def test_personal_ritual_concurrency_and_duplicate(ctx, url):
    first = window(ctx, url, fault='hold', initialize=True)
    second = window(ctx, url)
    first.evaluate('lab.begin(lab.store.personal(s => { s.load += 1; s.stress = 3; }))')
    first.wait_for_function('lab.staged')
    second.evaluate('lab.begin(lab.apply())')
    first.evaluate('lab.release = true')
    result = second.evaluate('lab.work')
    assert result == {'status': 'saved', 'evaluation': {
        'before': 6, 'after': 10, 'personalLimit': 7, 'excess': 3, 'dc': 20, 'ritualBonus': 2, 'concentrationBonus': 3}}
    assert second.evaluate('lab.apply()')['status'] == 'duplicate'
    row = first.evaluate('lab.store.read()')
    assert row['sheet']['stress'] == 3 and row['sheet']['load'] == 10 and row['checkpoint'] == 1
    journal, outbox = first.evaluate('Promise.all([lab.store.operations(), lab.store.outbox()])')
    assert journal[0]['rollPending'] and len(journal) == len(outbox) == 1
    assert set(outbox[0]) == {'id', 'seat', 'copyUid', 'epoch', 'phase'}


def test_tab_teardown_before_commit(ctx, url):
    first = window(ctx, url, fault='hold', initialize=True)
    second = window(ctx, url)
    first.evaluate('lab.begin(lab.apply())')
    first.wait_for_function('lab.staged')
    assert first.evaluate('lab.status') == 'pending'
    first.close()
    assert second.evaluate('lab.store.read()')['sheet']['load'] == 5
    assert second.evaluate('Promise.all([lab.store.operations(), lab.store.outbox()])') == [[], []]
    assert second.evaluate('lab.apply()')['status'] == 'saved'


def test_abort_is_not_success(ctx, url):
    page = window(ctx, url, fault='constraint', initialize=True)
    page.evaluate('lab.begin(lab.apply())')
    result = page.evaluate('lab.work')
    assert result['name'] == 'ConstraintError' and page.evaluate('lab.status') == 'error'
    assert page.evaluate('lab.store.read()')['sheet']['load'] == 5
    assert page.evaluate('Promise.all([lab.store.operations(), lab.store.outbox()])') == [[], []]


def test_reopen_after_commit_and_lost_confirmation(ctx, url):
    page = window(ctx, url, initialize=True)
    ctx.set_offline(True)
    assert page.evaluate('lab.store.personal(s => { s.stress = 2; })')['status'] == 'saved'
    assert page.evaluate('lab.apply()')['status'] == 'saved'
    assert len(page.evaluate('lab.store.outbox()')) == 1
    page.close()
    ctx.set_offline(False)
    page = window(ctx, url)
    # The remote phase is deliberately supplied as a fixture. The Rules suite proves its authorisation.
    assert page.evaluate("lab.apply({ ...lab.reservation, phase: 'confirmed' })")['status'] == 'duplicate'
    assert len(page.evaluate('lab.store.outbox()')) == 1
    assert page.evaluate("lab.attempt(lab.store.acknowledge({ ...lab.reservation, phase: 'confirmed', epoch: 2 }))")['error'] == 'INVALID_CONFIRMATION'
    assert page.evaluate("lab.store.acknowledge({ ...lab.reservation, phase: 'confirmed' })")['status'] == 'confirmed'
    assert page.evaluate('lab.store.outbox()') == []
    assert page.evaluate('lab.store.read()')['sheet']['load'] == 9


def test_backup_restore_and_undo(ctx, url):
    page = window(ctx, url, initialize=True)
    old = page.evaluate('lab.store.exportSnapshot()')
    page.evaluate('lab.apply()')
    after = page.evaluate('lab.store.exportSnapshot()')
    assert page.evaluate('b => lab.attempt(lab.store.restoreSnapshot(b, 2))', old)['error'] == 'RECONCILIATION_REQUIRED'
    assert page.evaluate('b => lab.attempt(lab.store.restoreSnapshot(b, 2))', after)['error'] == 'RECEIPT_PENDING'
    assert page.evaluate('lab.attempt(lab.store.undo(2))')['error'] == 'UNDO_UNAVAILABLE'
    page.evaluate("lab.store.acknowledge({ ...lab.reservation, phase: 'confirmed' })")
    page.evaluate('lab.store.personal(s => { s.stress = 5; })')
    assert page.evaluate('b => lab.store.restoreSnapshot(b, 3)', after)['status'] == 'saved'
    assert page.evaluate('b => lab.store.restoreSnapshot(b, 4)', after)['status'] == 'unchanged'
    assert page.evaluate('lab.apply()')['status'] == 'duplicate'
    assert page.evaluate('lab.store.read()')['sheet']['load'] == 9
    page.evaluate('lab.store.personal(s => { s.stress = 4; })')
    assert page.evaluate('lab.store.undo(5)')['status'] == 'saved'
    row = page.evaluate('lab.store.read()')
    assert row['sheet']['load'] == 9 and row['sheet']['stress'] == 1 and row['checkpoint'] == 1


def test_lost_storage_and_second_copy(ctx, url):
    first = window(ctx, url, initialize=True)
    first.evaluate('lab.apply()')
    second = window(ctx, url, scope={'installationId': 'fixture-installation-b', 'copyUid': 'FixtureCopyB', 'epoch': 2})
    assert second.evaluate('lab.attempt(lab.apply())')['error'] == 'RECONCILIATION_REQUIRED'
    assert second.evaluate("lab.attempt(lab.store.enrollFixture(lab.sheet, 'restore'))")['error'] == 'ENROLLMENT_REQUIRED'
    second.evaluate("lab.store.enrollFixture(lab.sheet, 'reconciled-by-supervisor')")
    assert second.evaluate('lab.attempt(lab.apply())')['error'] == 'INVALID_RESERVATION'
    assert second.evaluate("lab.attempt(lab.apply({ ...lab.reservation, copyUid: 'FixtureCopyB', epoch: 2, phase: 'confirmed' }))")['error'] == 'RECONCILIATION_REQUIRED'
    first.evaluate('lab.store.close()')
    first.evaluate("""() => new Promise((resolve, reject) => {
        const { environment, playerUid, pg, installationId } = lab.scope;
        const request = indexedDB.deleteDatabase(JSON.stringify(['ritual-persistence-lab', environment, playerUid, pg, installationId]));
        request.onsuccess = resolve;
        request.onerror = reject;
    })""")
    first = window(ctx, url)
    assert first.evaluate('lab.store.read()') is None
    assert first.evaluate('lab.attempt(lab.apply())')['error'] == 'RECONCILIATION_REQUIRED'


def test_pending_personal_magic_and_two_deferred_shares(ctx, url):
    page = window(ctx, url, initialize=True)
    for field in ('pendingCast', 'backlash'):
        page.evaluate('key => lab.store.personal(s => { s[key] = { slot: 1 }; })', field)
        assert page.evaluate('lab.attempt(lab.apply())')['error'] == 'PERSONAL_MAGIC_PENDING'
        page.evaluate('key => lab.store.personal(s => { s[key] = null; })', field)
    page.evaluate('lab.apply()')
    page.evaluate("lab.store.acknowledge({ ...lab.reservation, phase: 'confirmed' })")
    result = page.evaluate("""() => {
        const id = 'b'.repeat(32);
        return lab.apply({ ...lab.reservation, id }, { ...lab.allocation, id });
    }""")
    assert result['evaluation']['before'] == 9 and result['evaluation']['after'] == 13
    operations = page.evaluate('lab.store.operations()')
    assert len(operations) == 2 and all(row['rollPending'] for row in operations)


def test_storage_scope_and_legacy_writer_boundary(ctx, url):
    page = window(ctx, url, initialize=True)
    other = window(ctx, url, scope={'playerUid': 'FixturePlayer51', 'pg': 'fixture-pg51'})
    assert other.evaluate('lab.store.read()') is None
    page.evaluate("localStorage.setItem('synthetic-legacy-sheet', JSON.stringify({ ...lab.sheet, load: 21 }))")
    page.close()
    page = window(ctx, url)
    assert page.evaluate("JSON.parse(localStorage.getItem('synthetic-legacy-sheet')).load") == 21
    assert page.evaluate('lab.store.read()')['sheet']['load'] == 5
    legacy = page.evaluate("({ format: 'twotn-player-companion', schema: 2, state: lab.sheet })")
    assert page.evaluate('b => lab.attempt(lab.store.restoreSnapshot(b, 1))', legacy)['error'] == 'RECONCILIATION_REQUIRED'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', required=True)
    args = parser.parse_args()
    with serve_fixture() as url, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chrome, chromium_sandbox=True)
        for name, scenario in tuple(globals().items()):
            if name.startswith('test_'):
                with browser.new_context() as ctx:
                    ctx.set_default_timeout(10000)
                    ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url + '/') else route.abort())
                    scenario(ctx, url)
                    print(f'PASS | {name}', flush=True)
        browser.close()
