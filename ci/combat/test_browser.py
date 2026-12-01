"""Combat scenarios on loopback with existing synthetic preview accounts."""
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


MASTER = '/alpha-040-combat-rc/'
PLAYER = '/player-040-combat-rc/'


class CombatHandler(Handler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith((MASTER, PLAYER)) and '..' not in path and '%' not in path:
            return SimpleHTTPRequestHandler.do_GET(self)
        return super().do_GET()


@contextmanager
def serve():
    with ThreadingHTTPServer(('127.0.0.1', 0), lambda *a, **kw: CombatHandler(*a, directory=ROOT, **kw)) as server:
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
        ctx = browser.new_context(viewport={'width': 1440, 'height': 1130})
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
        master = setup_master(ctx, base, MASTER)
        players = []
        for n in range(1, 6):
            page = ctx.new_page()
            page.goto(base + PLAYER + '?preview=1')
            select(page, n)
            expect(page.locator('#campaign-status')).to_contain_text('Anteprima locale')
            players.append(page)
        button(master, 'Sessione').click()
        button(master, 'Apri lobby').click()
        for page in players:
            button(page, 'PARTECIPA').click()
        expect(master.get_by_text('Presenze · 5/7')).to_be_visible()
        button(master, 'Avvia sessione').click()
        button(master, 'Combattimento').click()
        app = master.locator('#combat-module')
        button(app, 'CHIAMA COMBATTIMENTO').click()
        expect(app.locator('.combat-entry')).to_have_count(5)
        expect(app.locator('.combat-entry').first).to_contain_text('PG 1')
        expect(app.get_by_text('Turno ·', exact=False)).to_have_count(0)
        print('PASS | Chiamata e recupero dei soli cinque PG presenti nella sessione attiva', flush=True)

        button(app, 'Bestiario').click()
        app.get_by_label('Cerca in italiano o inglese').fill('wolf')
        creature = app.locator('details').filter(has_text='Lupo · Wolf')
        creature.locator('summary').click()
        expect(creature.get_by_label('PF per creatura')).to_have_value('13')
        creature.get_by_label('PF per creatura').fill('22')
        creature.get_by_label('Quantità').fill('2')
        creature.get_by_label('Iniziativa facoltativa').fill('30')
        button(creature, 'Inserisci nel combattimento').click()
        wolves = app.locator('.combat-entry').filter(has_text='Lupo')
        expect(wolves).to_have_count(2)
        expect(app.locator('.combat-hp')).to_have_count(0)
        wolves.first.get_by_text('PF', exact=True).click()
        expect(wolves.first.get_by_label('PF attuali')).to_have_value('22')
        wolves.first.get_by_label('Gestisci PF').check()
        wolves.first.get_by_label('PF attuali').fill('0')
        button(wolves.first, 'Salva PF').click()
        wolves.last.get_by_text('PF', exact=True).click()
        expect(wolves.last.get_by_label('PF attuali')).to_have_value('22')
        button(app, 'Mostra PF').click()
        expect(app.locator('.combat-hp')).to_have_text('PF 0 / 22')
        button(app, 'Nascondi PF').click()
        print('PASS | Ricerca bilingue, PF modificabili e indipendenza delle copie', flush=True)

        button(app, 'Avvia combattimento').click()
        indicator = players[0].locator('#campaign-combat')
        expect(indicator).to_have_text('Combattimento attivo · Round 1 · In attesa del proprio turno')
        expect(app.locator('.combat-current')).to_contain_text('Turno · Lupo')
        button(app, 'Turno successivo').click()
        button(app, 'Turno successivo').click()
        expect(indicator).to_have_text('Combattimento attivo · Round 1 · È il tuo turno')
        assert 'Lupo' not in indicator.inner_text()
        assert players[0].locator('#campaign-combat button').count() == 0
        print('PASS | Indicatore live esclusivamente personale e scontro avviabile con PF mancanti o a zero', flush=True)

        if args.screens:
            args.screens.mkdir(parents=True, exist_ok=True)
            master.screenshot(path=args.screens / 'master-combattimento.png')
            players[0].set_viewport_size({'width': 390, 'height': 844})
            indicator.screenshot(path=args.screens / 'player-indicatore-combattimento.png')
        master.reload()
        button(master, 'Combattimento').click()
        expect(app.locator('.combat-current')).to_contain_text('Turno · PG 1')
        expect(app.locator('.combat-entry')).to_have_count(7)
        print('PASS | Persistenza dello scontro e del turno dopo ricarica', flush=True)

        ctx.set_offline(True)
        expect(indicator).to_be_hidden()
        master.once('dialog', lambda dialog: dialog.accept())
        button(app, 'TERMINA COMBATTIMENTO').click()
        expect(button(app, 'CHIAMA COMBATTIMENTO')).to_be_visible()
        ctx.set_offline(False)
        expect(players[0].locator('#campaign-status')).to_contain_text('Anteprima locale')
        master.wait_for_function("localStorage.getItem('nightmares-combat-040-public') === '{}'")
        expect(indicator).to_be_hidden()
        print('PASS | Conclusione incondizionata offline e rimozione dell’indicatore al ripristino', flush=True)

        pwa = players[0]
        pwa.wait_for_function('navigator.serviceWorker.controller !== null')
        assert pwa.evaluate('navigator.serviceWorker.controller.scriptURL').endswith(PLAYER + 'sw.js')
        assert pwa.evaluate("async () => !!(await caches.match('./combat-indicator.mjs'))")
        print('PASS | Scope PWA e cache dedicati alla 0.4.0', flush=True)
        print(json.dumps({'PASS': 6, 'FAIL': 0, 'SKIPPED': 0, 'BLOCKED': 0}), flush=True)
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', required=True)
    parser.add_argument('--screens', type=Path)
    run(parser.parse_args())
