"""Browser qualification on loopback with synthetic registries and identities."""
import argparse
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'b06d3'))
from test_player import Handler, ROOT, button, select, setup_master


MASTER = '/alpha-050-rules-rc/'
PLAYER = '/player-050-rules-rc/'


class RulesHandler(Handler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith((MASTER, PLAYER, '/alpha-030-calendar-rc/', '/player-030-calendar-rc/')) and '..' not in path and '%' not in path:
            return SimpleHTTPRequestHandler.do_GET(self)
        return super().do_GET()


@contextmanager
def serve():
    with ThreadingHTTPServer(('127.0.0.1', 0), lambda *a, **kw: RulesHandler(*a, directory=ROOT, **kw)) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()


def fixture():
    layouts = {
        3: (17, 29, 43, 61, 83), 5: (13,), 6: (23, 71), 10: (19, 31, 47),
        12: (11,), 15: (37, 59), 19: (41,), 20: (53, 67, 89), 24: (73,),
    }
    return {'kind': 'nightmares-pressure-seed', 'version': 1, 'data': {'current': 'place-3', 'places': {
        f'place-{n}': {'label': f'Stazione di prova {n:02}', 'pressure': None if n in (8, 14, 22) else 0,
            'circles': {f'circle-{i}': {'capacity': capacity, 'load': 0,
                                      'failed': False, 'compromised': (n + i) % 7 == 0}
                        for i, capacity in enumerate(layouts.get(n, ()), 1)}}
        for n in range(1, 25)}}}


def run(args):
    with serve() as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chrome)
        ctx = browser.new_context(viewport={'width': 1440, 'height': 1080})
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
        master = setup_master(ctx, base, MASTER)
        args.screens.mkdir(parents=True, exist_ok=True)
        button(master, 'Combattimento').click()
        combat = master.locator('#combat-module')
        marker = combat.evaluate('(node) => (node.dataset.testMarker = "live")')
        assert marker == 'live'
        button(master, 'DM Screen').click()
        dm = master.locator('#dm-dialog')
        dm.get_by_label('Cerca una regola').fill('imboscata')
        button(dm.get_by_role('navigation', name='Regole disponibili'), 'Iniziativa e sorpresa').click()
        expect(dm.get_by_text('Tira 1d20', exact=False)).to_be_visible()
        dm.get_by_label('Cerca una regola').fill('convalescenza')
        button(dm.get_by_role('navigation', name='Regole disponibili'), 'Trattamento e convalescenza').click()
        button(dm, 'Chiudi DM Screen').click()
        expect(combat).to_have_attribute('data-test-marker', 'live')
        button(master, 'DM Screen').click()
        expect(dm.get_by_role('heading', name='Trattamento e convalescenza')).to_be_visible()
        button(dm, '← Indietro').click()
        expect(dm.get_by_role('heading', name='Iniziativa e sorpresa')).to_be_visible()
        master.screenshot(path=args.screens / 'm008-dm-desktop.png', animations='disabled')
        button(dm, 'Chiudi DM Screen').click()
        print('PASS | DM Screen contestuale, sinonimi, navigazione indietro e riapertura senza rimontare il combattimento')

        button(master, 'Pressione').click()
        registry = master.locator('#world-pressure')
        data = fixture()
        places = data['data']['places']
        assert len(places) == 24
        assert sum(len(place['circles']) for place in places.values()) == 19
        assert sum(bool(place['circles']) for place in places.values()) == 9
        registry.get_by_label('Seed privato del registro').set_input_files({
            'name': 'scenario-demo.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()})
        master.once('dialog', lambda dialog: dialog.accept())
        button(registry, 'Importa seed').click()
        expect(registry.locator('.world-pressure-value')).to_have_text('0 / 100')
        expect(registry.locator('.world-circle')).to_have_count(5)
        master.screenshot(path=args.screens / 'm008-pressure-desktop.png', animations='disabled')
        print('PASS | Registro artificiale, valori iniziali e griglia dei Cerchi')

        player = ctx.new_page()
        player.goto(base + PLAYER + '?preview=1')
        select(player, 1)
        expect(player.locator('#campaign-place')).to_have_text('Località · Stazione di prova 03')
        registry.get_by_label('Località', exact=True).select_option('place-14')
        expect(registry.locator('.world-pressure-value')).to_have_text('Pressione crollata')
        registry.get_by_label('Località', exact=True).select_option('place-17')
        button(registry, 'Imposta come località corrente').click()
        expect(player.locator('#campaign-place')).to_have_text('Località · Stazione di prova 17')
        expect(player.get_by_text('Capacità residua', exact=False)).to_have_count(0)
        print('PASS | Proiezione in anteprima sul Player associato e aggiornamento della località')

        button(master, 'Prezzi').click()
        market = master.locator('#world-market')
        market.get_by_label('Ricerca').fill('corda')
        expect(market.get_by_role('status').first).to_contain_text('risultat')
        choose = market.locator('details.world-price-detail').first
        assert choose.evaluate('''item => {
            const star=item.parentElement.querySelector(':scope > button').getBoundingClientRect();
            const row=item.querySelector('summary').getBoundingClientRect();
            return Math.abs((star.top+star.height/2)-(row.top+row.height/2))<row.height/2;
        }''')
        choose.locator('summary').click()
        expect(choose.get_by_text('Prezzo originale', exact=False)).to_be_visible()
        master.screenshot(path=args.screens / 'm008-prices-desktop.png', animations='disabled')
        master.set_viewport_size({'width': 412, 'height': 890})
        master.screenshot(path=args.screens / 'm008-prices-mobile.png', animations='disabled')
        print('PASS | Catalogo bilingue, ricerca e prezzo originale consultabile in viewport ridotto')

        offline = browser.new_context()
        public = offline.new_page()
        public.goto(base + MASTER)
        public.evaluate('navigator.serviceWorker.ready')
        public.wait_for_function('Boolean(navigator.serviceWorker.controller)')
        offline.set_offline(True)
        public.reload()
        button(public, 'Apri DM Screen').click()
        public.get_by_label('Cerca una regola').fill('d100')
        button(public, 'Difetti acquisiti · tabella d100').click()
        expect(public.locator('#dm-dialog tbody tr')).to_have_count(100)
        public.get_by_label('Cerca una regola').fill('prezzi')
        button(public.get_by_role('navigation', name='Regole disponibili'), 'Prezzi e servizi').click()
        public.get_by_text('Catalogo prezzi SRD 3.5', exact=True).click()
        expect(public.get_by_role('status').last).to_contain_text('278 risultati')
        print('PASS | Compendio, tutte le 100 righe del d100 e prezzi pubblici disponibili offline')
        print(json.dumps({'PASS': 5, 'FAIL': 0, 'SKIPPED': 0, 'BLOCKED': 0}))
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', required=True)
    parser.add_argument('--screens', required=True, type=Path)
    run(parser.parse_args())
