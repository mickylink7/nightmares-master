"""World & Calendar checks with a synthetic roster and isolated browser profile."""
import argparse
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import sys
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'b06d3'))
from test_player import Handler, ROOT, backup, button, fixture, select, setup_master


MASTER = '/alpha-030-calendar-rc/'
PLAYER = '/player-030-calendar-rc/'
CACHE = re.search(r"const CACHE=PREFIX\+'([^']+)';", (ROOT / PLAYER[1:] / 'sw.js').read_text(encoding='utf-8')).group(1)
UPDATE = CACHE + '-fixture'


class CalendarHandler(Handler):
    changed = False

    def do_GET(self):
        path = urlsplit(self.path).path
        if not path.startswith((MASTER, PLAYER)) or '..' in path or '%' in path:
            return super().do_GET()
        if path == PLAYER + 'sw.js' and self.changed:
            raw = (ROOT / path[1:]).read_bytes().replace(f"PREFIX+'{CACHE}'".encode(), f"PREFIX+'{UPDATE}'".encode())
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.end_headers()
            self.wfile.write(raw)
            return
        SimpleHTTPRequestHandler.do_GET(self)


@contextmanager
def serve():
    with ThreadingHTTPServer(('127.0.0.1', 0), lambda *a, **kw: CalendarHandler(*a, directory=ROOT, **kw)) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()


def run(args):
    with serve() as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chrome)
        shared = browser.new_context(accept_downloads=True)
        shared.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
        errors = []
        master = setup_master(shared, base, MASTER)
        master.on('pageerror', lambda error: errors.append(str(error)))
        button(master, 'Calendario').click()
        start_year = master.locator('#master-calendar > section').first.get_by_label('Anno d.C.')
        expect(start_year).to_have_value('400')
        expect(start_year).to_be_disabled()
        button(master, 'Imposta data iniziale').click()
        expect(master.locator('.calendar-current')).to_contain_text('Giorno 94 · Veglia · 400 d.C.')
        button(master, 'Home').click()
        expect(master.locator('#master-calendar-date')).to_contain_text('Giorno 94')
        button(master, 'Calendario').click()
        print('PASS | Data iniziale scelta dal Master e visibile in Home', flush=True)

        first = master.locator('#master-calendar details').filter(has_text='PG 1')
        first.locator('summary').click()
        first.get_by_label('Anno d.C.').fill('399')
        first.get_by_label('Giorno').fill('95')
        button(first, 'Salva nascita').click()
        expect(first.locator('summary')).to_contain_text('Giorno 95 · Veglia · 399 d.C.')
        player = shared.new_page()
        player.on('pageerror', lambda error: errors.append(str(error)))
        player.goto(base + PLAYER + '?preview=1')
        select(player, 1)
        calendar = player.locator('#campaign-calendar')
        expect(calendar.locator('[data-calendar-date]')).to_contain_text('Giorno 94')
        expect(calendar.locator('[data-calendar-birth]')).to_contain_text('0 anni')
        button(master, '+1 giorno').click()
        expect(calendar.locator('[data-calendar-date]')).to_contain_text('Giorno 95')
        expect(calendar.locator('[data-calendar-birth]')).to_contain_text('1 anno')
        expect(calendar.locator('[data-calendar-birthday]')).to_be_visible()
        expect(master.get_by_text('PG 1 · Giorno 95 · Veglia · 400 d.C.', exact=False)).to_be_visible()
        assert calendar.locator('button, input, select').count() == 0
        print('PASS | Sincronizzazione live, nascita privata, età e compleanno nel Player', flush=True)

        if args.screens:
            args.screens.mkdir(parents=True, exist_ok=True)
            master.screenshot(path=args.screens / 'master-calendario.png', full_page=True)
            player.set_viewport_size({'width': 390, 'height': 844})
            calendar.locator('summary').click()
            calendar.screenshot(path=args.screens / 'player-calendario.png')

        for text, day in [('+5 giorni', 'Giorno 100'), ('+10 giorni', 'Giorno 110')]:
            button(master, text).click()
            expect(master.locator('.calendar-current')).to_contain_text(day)
        master.get_by_label('Altri giorni').fill('6')
        button(master, 'Avanza').click()
        expect(calendar.locator('[data-calendar-date]')).to_contain_text('Giorno 1 · Soglia · 401 d.C.')
        correction = master.locator('details').filter(has_text='Correggi la data')
        correction.locator('summary').click()
        correction.get_by_label('Giorno').fill('2')
        master.once('dialog', lambda dialog: dialog.dismiss())
        button(correction, 'Correggi data').click()
        expect(master.locator('.calendar-current')).to_contain_text('Giorno 1 · Soglia')
        master.once('dialog', lambda dialog: dialog.accept())
        button(correction, 'Correggi data').click()
        expect(calendar.locator('[data-calendar-date]')).to_contain_text('Giorno 2 · Soglia')
        print('PASS | Avanzamenti multipli, cambio d’anno e conferma della correzione', flush=True)

        button(master, 'Archivio').click()
        with master.expect_download() as downloaded:
            button(master, 'Esporta backup calendario').click()
        sidecar = Path(downloaded.value.path()).read_bytes()
        assert json.loads(sidecar)['format'] == 'nightmares-calendar'
        button(master, 'Calendario').click()
        button(master, '+5 giorni').click()
        expect(calendar.locator('[data-calendar-date]')).to_contain_text('Giorno 7 · Soglia')
        button(master, 'Archivio').click()
        master.once('dialog', lambda dialog: dialog.accept())
        master.get_by_label('Ripristina da backup calendario').set_input_files({
            'name': 'calendar-synthetic.json', 'mimeType': 'application/json', 'buffer': sidecar})
        expect(calendar.locator('[data-calendar-date]')).to_contain_text('Giorno 2 · Soglia')
        master.reload()
        expect(master.locator('#master-calendar-date')).to_contain_text('Giorno 2 · Soglia')
        assert not errors, errors
        print('PASS | Backup, ripristino e persistenza dopo ricarica', flush=True)

        pwa = browser.new_context()
        page = pwa.new_page()
        page.goto(base + PLAYER)
        backup(page, fixture(page, 'Scheda Calendario sintetica'))
        button(page, 'Conferma importazione').click()
        expect(page.locator('.header .name')).to_have_text('Scheda Calendario sintetica')
        page.evaluate('navigator.serviceWorker.ready')
        page.wait_for_function('navigator.serviceWorker.controller !== null')
        assert page.evaluate("navigator.serviceWorker.controller.scriptURL").endswith(PLAYER + 'sw.js')
        assert page.evaluate("async cache => (await caches.keys()).some(key=>key.endsWith(':'+cache))", CACHE)
        assert page.evaluate("(async()=> Boolean(await caches.match('./calendar.mjs')) && Boolean(await caches.match('./calendar-panel.mjs')))()")
        page.evaluate("caches.open('stable-cache-sentinel')")
        CalendarHandler.changed = True
        page.evaluate("navigator.serviceWorker.ready.then(reg => reg.update().then(() => null))")
        expect(page.get_by_text('Aggiornamento disponibile', exact=True)).to_be_visible()
        button(page, 'Aggiorna').click()
        button(page, 'Applica aggiornamento').click()
        page.wait_for_function("async ([next,prev]) => (await caches.keys()).some(k=>k.endsWith(':'+next))"
                               " && !(await caches.keys()).some(k=>k.endsWith(':'+prev))", arg=[UPDATE, CACHE])
        assert page.evaluate("caches.has('stable-cache-sentinel')")
        pwa.set_offline(True)
        page.reload(wait_until='domcontentloaded')
        assert page.get_by_role('button', name='Impostazioni').is_visible()
        expect(page.locator('.header .name')).to_have_text('Scheda Calendario sintetica')
        print('PASS | Scope separato, aggiornamento PWA e riapertura offline della scheda', flush=True)
        browser.close()
        print(json.dumps({'PASS': 5, 'FAIL': 0, 'SKIPPED': 0, 'BLOCKED': 0}), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', required=True)
    parser.add_argument('--screens', type=Path)
    run(parser.parse_args())
