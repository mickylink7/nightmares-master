"""Qualify the existing Master and Player update paths and a 0.6.0 -> 0.5.0 rollback."""
import argparse
from contextlib import contextmanager
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from mimetypes import guess_type
import subprocess
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from test_browser import MASTER, PLAYER, ROOT, button
from sys import path as module_path

module_path.insert(0, str(ROOT / 'ci'))
from test_player import backup, fixture


BASELINE = '001c9a9b4fef94c8c94b54ff779cac50a64299ea'
SHARED = '/alpha-020-b06d2-rc/js/'
FIXTURE_CONFIG = SHARED + 'firebase-config.js'
BLOCKED = {MASTER + 'js/candidate-cloud.js'}
MASTER_OLD, MASTER_NEW = 'p0-2', 'p0-2-travel-060-rc'
PLAYER_OLD, PLAYER_NEW = 'p0-1', 'p0-1-060-rc'


@lru_cache(maxsize=256)
def blob(revision, path):
    return subprocess.check_output(['git', 'show', revision + ':' + path.lstrip('/')], cwd=ROOT,
                                   stderr=subprocess.DEVNULL)


def resolve_asset(request):
    path = urlsplit(request).path
    if not path.startswith((MASTER, PLAYER, SHARED)) or '%' in path or '..' in path:
        return None
    if path.endswith('/'):
        path += 'index.html'
    if path in BLOCKED or not path.endswith(('.html', '.css', '.js', '.mjs', '.png', '.webmanifest')):
        return None
    return path


@contextmanager
def serve():
    selected = {'revision': BASELINE}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            path = resolve_asset(self.path)
            if path is None:
                self.send_error(404)
                return
            try:
                payload = (b"export const firebaseConfig={}; export const masterUid='NightmaresCISyntheticMaster1';"
                           if path == FIXTURE_CONFIG else blob(selected['revision'], path))
            except subprocess.CalledProcessError:
                self.send_error(404)
                return
            if path == SHARED + 'bindings.js':
                from common import source_identity_mapping
                for operational, synthetic in source_identity_mapping().items():
                    payload = payload.replace(operational.encode(), synthetic.encode())
            mime = 'text/javascript' if path.endswith(('.js', '.mjs')) else guess_type(path)[0]
            self.send_response(200)
            self.send_header('Content-Type', mime or 'application/octet-stream')
            self.send_header('Content-Length', str(len(payload)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(payload)

    with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}', selected
        finally:
            server.shutdown()
            thread.join()


def wait_controller(page, folder):
    page.wait_for_function('path => navigator.serviceWorker.controller?.scriptURL.endsWith(path)',
                           arg=folder + 'sw.js')


def cache_state(page, app, folder, version, previous=None):
    page.wait_for_function("""async ([app, folder, version, previous]) => {
        const scope = new URL(folder, location.origin).href;
        const prefix = 'twotn-' + app + '-rules:' + scope + ':';
        const keys = await caches.keys();
        return keys.includes(prefix + version) && (!previous || !keys.includes(prefix + previous));
    }""", arg=[app, folder, version, previous])


def update(page):
    page.evaluate('async () => { const registration = await navigator.serviceWorker.ready; await registration.update(); }')


def player_update(page, before):
    update(page)
    page.wait_for_function('async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting)')
    expect(page.get_by_text('Aggiornamento disponibile', exact=True)).to_be_visible()
    assert page.evaluate('VERSION') == before
    button(page, 'Aggiorna').click()
    button(page, 'Applica aggiornamento').click()


def model_state(master, player):
    return {
        'master': master.evaluate("Object.entries(localStorage).filter(([key]) => key.startsWith('nightmares-'))"),
        'player': player.evaluate("() => [localStorage.getItem(KEY), S.stress, S.load, S.zones[0].w.days, S.profile.hp]"),
    }


def run(browser, base, selected, candidate):
    ctx = browser.new_context(service_workers='allow', viewport={'width': 1280, 'height': 900})
    ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
    master = ctx.new_page()
    player = ctx.new_page()
    master.goto(base + MASTER + '?preview=1')
    player.goto(base + PLAYER + '?preview=1')
    wait_controller(master, MASTER)
    wait_controller(player, PLAYER)
    cache_state(master, 'master', MASTER, MASTER_OLD)
    cache_state(player, 'player', PLAYER, PLAYER_OLD)
    # Reopen the installed Master PWA with its existing controller.
    master.reload()
    wait_controller(master, MASTER)
    expect(master.get_by_text('0.5.0 RC · Rules & DM Screen', exact=True)).to_be_visible()
    assert player.evaluate('VERSION') == '2.0.0 RC · 06D3'

    button(master, 'Personaggi').click()
    button(master, 'Carica 7 PG dimostrativi').click()
    expect(master.get_by_text('Gruppo · 7/7')).to_be_visible()
    backup(player, fixture(player, 'Viandante sintetico', stress=4))
    button(player, 'Conferma importazione').click()
    expect(player.locator('.header .name')).to_have_text('Viandante sintetico')
    old_state = model_state(master, player)
    assert old_state['master'] and old_state['player'][0] and old_state['player'][1:] == [4, 2, 1, 18]
    player.evaluate("caches.open('fixture-unrelated-cache')")
    checks = {'baseline_install': 'PASS'}

    selected['revision'] = candidate
    update(master)
    expect(master.get_by_text('0.6.0 RC · Travel & Routes', exact=True)).to_be_visible(timeout=15000)
    cache_state(master, 'master', MASTER, MASTER_NEW, MASTER_OLD)
    player_update(player, '2.0.0 RC · 06D3')
    cache_state(player, 'player', PLAYER, PLAYER_NEW, PLAYER_OLD)
    expect(player.locator('.header .name')).to_have_text('Viandante sintetico')
    player.wait_for_function("() => VERSION === '2.0.0 RC · Nightmares 0.6.0 RC'")
    assert model_state(master, player) == old_state
    assert player.evaluate("caches.has('fixture-unrelated-cache')")
    checks.update(detection='PASS', activation='PASS', version='PASS', local_data='PASS')

    guest = ctx.new_page()
    guest.goto(base + MASTER)
    expect(guest.locator('#login')).to_be_visible()
    expect(guest.locator('#bottom-nav')).to_be_hidden()
    guest.close()
    checks['master_access'] = 'PASS'

    ctx.set_offline(True)
    player.reload()
    expect(player.locator('.header .name')).to_have_text('Viandante sintetico')
    assert player.evaluate('S.stress') == 4
    button(player, 'Ferite').click()
    expect(button(player, 'Stress')).to_be_visible()
    button(master, 'Viaggi e percorsi').click()
    panel = master.locator('#travel-panel')
    panel.get_by_label('Partenza', exact=True).select_option('crestwood')
    panel.get_by_label('Destinazione', exact=True).select_option('alabastra')
    expect(panel.locator('.travel-figures')).to_contain_text('700 km')
    expect(panel.locator('.travel-figures')).to_contain_text('20,67 giorni di viaggio')
    expect(panel.locator('.travel-figures')).to_contain_text('6 ore di monorotaia')
    expect(panel.locator('.travel-stop')).to_have_text('Sosta tecnica · 1 ora')
    assert model_state(master, player) == old_state
    checks.update(assets='PASS', reference_simulation='PASS', offline='PASS', player_smoke='PASS')
    ctx.set_offline(False)

    selected['revision'] = BASELINE
    update(master)
    expect(master.get_by_text('0.5.0 RC · Rules & DM Screen', exact=True)).to_be_visible(timeout=15000)
    cache_state(master, 'master', MASTER, MASTER_OLD, MASTER_NEW)
    player_update(player, '2.0.0 RC · Nightmares 0.6.0 RC')
    cache_state(player, 'player', PLAYER, PLAYER_OLD, PLAYER_NEW)
    player.wait_for_function("() => VERSION === '2.0.0 RC · 06D3'")
    expect(player.locator('.header .name')).to_have_text('Viandante sintetico')
    expect(button(master, 'Viaggi')).to_be_visible()
    expect(button(master, 'Viaggi e percorsi')).to_have_count(0)
    assert model_state(master, player) == old_state
    assert player.evaluate("caches.has('fixture-unrelated-cache')")
    ctx.close()
    return {'pwa_update': checks, 'rollback': {'baseline': BASELINE, 'version': 'PASS', 'assets': 'PASS',
                                                'local_data': 'PASS', 'unrelated_cache_preserved': 'PASS'}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', required=True)
    parser.add_argument('--candidate', default='HEAD')
    args = parser.parse_args()
    revision = subprocess.check_output(['git', 'rev-parse', '--verify', args.candidate], cwd=ROOT, text=True).strip()
    with serve() as (base, selected), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chrome, chromium_sandbox=True)
        print(json.dumps(run(browser, base, selected, revision)))
        browser.close()


if __name__ == '__main__':
    main()
