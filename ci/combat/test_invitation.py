"""Combat requests, header status and local turn notices using preview fixtures."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_browser import MASTER, PLAYER, button, select, serve, setup_master
from test_player import backup, fixture


def run(args):
    with serve() as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chrome)
        ctx = browser.new_context(viewport={'width': 1440, 'height': 1130})
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
        master = setup_master(ctx, base, MASTER)
        button(master, 'Sessione').click()
        button(master, 'Apri lobby').click()
        players = []
        for n in range(1, 7):
            page = ctx.new_page()
            page.goto(base + PLAYER + '?preview=1')
            select(page, n)
            if n <= 5:
                button(page, 'PARTECIPA').click()
            players.append(page)
        expect(master.get_by_text('Presenze \u00b7 5/7')).to_be_visible()
        button(master, 'Avvia sessione').click()
        owner = players[0]
        owner.set_viewport_size({'width': 390, 'height': 844})
        backup(owner, fixture(owner, 'PG 1'))
        button(owner, 'Conferma importazione').click()
        button(master, 'Messaggi').click()
        master.get_by_label('Destinatario').select_option(label='PG 1')
        master.get_by_label('Testo messaggio').fill('Messaggio sintetico COMBAT')
        master.once('dialog', lambda dialog: dialog.accept())
        button(master, 'Invia').click()
        mail = owner.locator('#mail-notification-dialog')
        expect(mail).to_be_visible()

        button(master, 'Combattimento').click()
        app = master.locator('#combat-module')
        popup = owner.locator('#combat-notification-dialog')
        button(app, 'CHIAMA COMBATTIMENTO').click()
        expect(players[1].locator('#combat-notification-dialog')).to_be_visible()
        expect(players[5].locator('#combat-notification-dialog')).to_be_hidden()
        expect(popup).to_be_hidden()
        button(mail, 'LEGGI DOPO').click()
        expect(popup.get_by_text('INIZIO COMBATTIMENTO', exact=True)).to_be_visible()
        expect(popup.locator('.combat-modal-icon')).to_have_text('\u2694\ufe0e')
        if args.screens:
            args.screens.mkdir(parents=True, exist_ok=True)
            owner.screenshot(path=args.screens / 'player-richiesta-iniziativa.png')
        popup.locator('input').fill('26')
        button(popup, 'CONFERMA INIZIATIVA').click()
        expect(popup).to_be_hidden()
        expect(owner.locator('#campaign-combat [data-combat-state]')).to_have_text('26 \u00b7 In attesa dell’avvio')
        if args.screens:
            owner.screenshot(path=args.screens / 'player-iniziativa-ricevuta.png')
        expect(app.get_by_text('Risposte Player 1/5 \u00b7 Iniziative mancanti 4')).to_be_visible()
        pg1 = app.locator('.combat-entry').filter(has_text='PG 1')
        expect(pg1.locator('.combat-initiative')).to_have_text('26')
        print('PASS | Richiesta personale solo ai presenti, precedenza comunicazioni e ricezione iniziativa', flush=True)

        def manual(name, total):
            app.locator('.combat-entry').filter(has_text=name).locator('button').click()
            detail = app.locator('#combat-detail')
            button(detail, 'Modifica iniziativa').click()
            detail.get_by_label('Iniziativa', exact=True).fill(total)
            button(detail, 'Salva iniziativa').click()

        manual('PG 2', '18')
        expect(owner.locator('#campaign-combat [data-combat-state]')).to_have_text('26 \u00b7 In attesa dell’avvio')
        modal2 = players[1].locator('#combat-notification-dialog')
        modal2.locator('input').fill('17')
        button(modal2, 'CONFERMA INIZIATIVA').click()
        expect(app.get_by_text('Risposte Player 2/5 \u00b7 Iniziative mancanti 3')).to_be_visible()
        pg2 = app.locator('.combat-entry').filter(has_text='PG 2')
        expect(pg2.locator('.combat-initiative')).to_have_text('18')
        expect(app.get_by_text('Valore ricevuto dal Player \u00b7 17')).to_be_visible()
        app.locator('.combat-entry').filter(has_text='PG 3').locator('button').click()
        button(app.locator('#combat-detail'), 'Escludi').click()
        expect(players[2].locator('#combat-notification-dialog')).to_be_hidden()
        button(app, 'Bestiario').click()
        app.get_by_label('Cerca in italiano o inglese').fill('lupo wolf')
        creature = app.locator('details').filter(has_text='Lupo \u00b7 Wolf')
        creature.locator('summary').click()
        creature.get_by_label('Iniziativa facoltativa').fill('15')
        button(creature, 'Inserisci nel combattimento').click()
        expect(app.locator('.combat-entry').filter(has_text='Lupo')).to_have_count(1)
        if args.screens:
            master.screenshot(path=args.screens / 'master-risposte-iniziativa.png')
        print('PASS | Correzione Master, iniziativa mancante, esclusione, Bestiario simultaneo e avvio senza quorum', flush=True)

        button(owner, 'Stress').click()
        button(app, 'Avvia combattimento').click()
        expect(players[3].locator('#combat-notification-dialog')).to_be_hidden()
        expect(popup.get_by_text('Turno di PG 1', exact=True)).to_be_visible()
        indicator = owner.locator('.header #campaign-combat')
        expect(indicator.locator('[data-combat-state]')).to_have_text('\u00c8 il tuo turno')
        expect(indicator.locator('[data-combat-round]')).to_have_text('1')
        if args.screens:
            owner.screenshot(path=args.screens / 'player-inizio-turno.png')
        before = owner.evaluate("localStorage.getItem('nightmares-combat-040-public')")
        button(popup, 'AGISCI').click()
        expect(popup).to_be_hidden()
        assert owner.evaluate("localStorage.getItem('nightmares-combat-040-public')") == before
        expect(app.locator('.combat-current')).to_contain_text('Turno \u00b7 PG 1')
        owner.reload()
        select(owner, 1)
        expect(indicator.locator('[data-combat-state]')).to_have_text('\u00c8 il tuo turno')
        expect(indicator.locator('[data-combat-round]')).to_have_text('1')
        expect(popup).to_be_hidden()
        ctx.set_offline(True)
        expect(indicator).to_be_hidden()
        ctx.set_offline(False)
        expect(indicator.locator('[data-combat-state]')).to_have_text('\u00c8 il tuo turno')
        expect(indicator.locator('[data-combat-round]')).to_have_text('1')
        expect(popup).to_be_hidden()
        if args.screens:
            owner.screenshot(path=args.screens / 'player-indicatore-turno.png')
        print('PASS | Indicatore in intestazione, AGISCI locale e nessun duplicato dopo ricarica o riconnessione', flush=True)

        button(app, 'PROSSIMO TURNO').click()
        expect(modal2.get_by_text('Turno di PG 2', exact=True)).to_be_visible()
        button(app, 'PROSSIMO TURNO').click()
        expect(modal2).to_be_hidden()
        expect(indicator.locator('[data-combat-state]')).to_have_text('In attesa del turno')
        if args.screens:
            owner.screenshot(path=args.screens / 'player-indicatore-attesa.png')
        master.once('dialog', lambda dialog: dialog.accept())
        button(app, 'TERMINA COMBATTIMENTO').click()
        expect(indicator).to_be_hidden()
        button(app, 'CHIAMA COMBATTIMENTO').click()
        expect(popup.get_by_text('INIZIO COMBATTIMENTO', exact=True)).to_be_visible()
        master.once('dialog', lambda dialog: dialog.accept())
        button(app, 'Annulla preparazione').click()
        for player in players:
            expect(player.locator('#combat-notification-dialog')).to_be_hidden()
        expect(indicator).to_be_hidden()
        print('PASS | Avvisi obsoleti chiusi al passaggio, alla fine e all’annullamento', flush=True)
        print(json.dumps({'PASS': 4, 'FAIL': 0, 'SKIPPED': 0, 'BLOCKED': 0}), flush=True)
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', required=True)
    parser.add_argument('--screens', type=Path)
    run(parser.parse_args())
