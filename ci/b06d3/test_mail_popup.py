"""Focused UX-009 regression through the existing Master and Player preview."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_player import MASTER_UX, PLAYER, PREVIEW_KEY, backup, button, fixture, select, serve, setup_master
from test_ux import send


def check(context, origin, screens):
    master = setup_master(context, origin, MASTER_UX)
    button(master, "Messaggi").click()
    send(master, "PG 1", "Storico sintetico")
    page = context.new_page()
    page.goto(origin + PLAYER + "?preview=1")
    select(page, 1)
    mailbox = page.locator("#campaign-mail-summary")
    mailbox.get_by_text("1 da leggere", exact=False).wait_for()
    notification = page.get_by_role("dialog", name="Nuova comunicazione", exact=True)
    reader = page.get_by_role("dialog", name="Comunicazione riservata", exact=True)
    invite = page.get_by_role("dialog", name="Sessione lanciata", exact=True)
    expect(notification).to_be_hidden()
    print("PASS | Lo storico non genera un pop-up", flush=True)

    backup(page, fixture(page, "PG 1", stress=4))
    button(page, "Conferma importazione").click()
    button(page, "Stress").click()
    button(page, "Impostazioni").click()
    button(page, "Modifica profilo").click()
    personal = page.locator('#profileForm [name="player"]')
    personal.fill("Bozza personale sintetica")
    send(master, "PG 1", "Da leggere più tardi")
    expect(notification.get_by_text("Hai ricevuto una comunicazione riservata dal Master.", exact=True)).to_be_visible()
    expect(notification.get_by_text("Da leggere più tardi", exact=True)).to_have_count(0)
    assert notification.evaluate("el=>el.matches(':modal')")
    if screens:
        page.screenshot(path=screens / 'player-nuova-comunicazione.png', animations='disabled')
    button(notification, "LEGGI DOPO").click()
    expect(notification).to_be_hidden()
    expect(personal).to_have_value("Bozza personale sintetica")
    assert page.evaluate("S.stress") == 4
    expect(mailbox).to_contain_text("2 da leggere")
    assert master.evaluate(f"Object.values(JSON.parse(localStorage.getItem({PREVIEW_KEY!r})).inboxes['demo-1']).every(m=>!m.read)")
    print("PASS | LEGGI DOPO lascia il messaggio non letto e preserva la bozza personale", flush=True)

    send(master, "PG 1", "Da aprire subito")
    button(notification, "LEGGI").click()
    expect(reader.get_by_text("Da aprire subito", exact=True)).to_be_visible()
    expect(button(reader, "LEGGI")).to_be_hidden()
    expect(button(reader, "LEGGI DOPO")).to_be_hidden()
    expect(reader.get_by_text("Da leggere più tardi", exact=True)).to_have_count(0)
    assert master.evaluate(f"Object.values(JSON.parse(localStorage.getItem({PREVIEW_KEY!r})).inboxes['demo-1']).every(m=>!m.read)")
    if screens:
        page.screenshot(path=screens / 'player-comunicazione-aperta.png', animations='disabled')
    button(reader, "Ho preso visione").click()
    expect(reader.get_by_text("Presa visione confermata.", exact=True)).to_be_visible()
    expect(mailbox).to_contain_text("2 da leggere")
    button(reader, "Chiudi comunicazione").click()
    expect(personal).to_have_value("Bozza personale sintetica")
    assert page.locator('nav [data-view="stress"]').evaluate("e=>e.classList.contains('active')")
    print("PASS | LEGGI apre il messaggio esatto e la ricevuta richiede la conferma esplicita", flush=True)

    page.reload()
    select(page, 1)
    expect(mailbox).to_contain_text("2 da leggere")
    expect(notification).to_be_hidden()
    context.set_offline(True)
    expect(page.locator("#campaign-status")).to_contain_text("Offline", ignore_case=True)
    context.set_offline(False)
    expect(mailbox).to_contain_text("2 da leggere")
    expect(notification).to_be_hidden()
    print("PASS | Nessuna ripetizione dopo ricarica e riconnessione", flush=True)

    master.evaluate("""async () => {
        const {openPreviewArchive}=await import('../alpha-020-b06d2-rc/js/preview-store.js');
        const {sendMessage}=await import('../alpha-020-b06d2-rc/js/messages.js');
        await openPreviewArchive().update(state=>{
            sendMessage(state,{id:'popup-a',text:'Primo messaggio simultaneo',at:10,recipients:['demo-1']});
            return sendMessage(state,{id:'popup-b',text:'Secondo messaggio simultaneo',at:11,recipients:['demo-1']});
        });
    }""")
    expect(notification).to_be_visible()
    expect(page.locator("dialog:modal")).to_have_count(1)
    button(master, "Sessione").click()
    button(master, "Apri lobby").click()
    expect(invite).to_be_visible()
    expect(notification).to_be_hidden()
    expect(page.locator("dialog:modal")).to_have_count(1)
    if screens:
        page.screenshot(path=screens / 'player-priorita-invito.png', animations='disabled')
    master.once("dialog", lambda item: item.accept())
    button(master, "Annulla lobby").click()
    expect(invite).to_be_hidden()
    button(notification, "LEGGI").click()
    expect(reader.get_by_text("Primo messaggio simultaneo", exact=True)).to_be_visible()
    button(reader, "Chiudi comunicazione").click()
    expect(notification).to_be_visible()
    expect(page.locator("dialog:modal")).to_have_count(1)
    button(notification, "LEGGI").click()
    expect(reader.get_by_text("Secondo messaggio simultaneo", exact=True)).to_be_visible()
    button(reader, "Chiudi comunicazione").click()
    expect(notification).to_be_hidden()
    expect(page.locator("dialog:modal")).to_have_count(0)
    expect(mailbox).to_contain_text("4 da leggere")
    print("PASS | Messaggi simultanei in sequenza e priorità all’invito di sessione", flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', type=Path)
    parser.add_argument('--screens', type=Path)
    args = parser.parse_args()
    if args.screens:
        args.screens.mkdir(parents=True, exist_ok=True)
    with serve() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chrome, chromium_sandbox=True)
        with browser.new_context(viewport={"width": 390, "height": 844}) as ctx:
            ctx.set_default_timeout(10000)
            ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin + '/') else route.abort())
            check(ctx, origin, args.screens)
        browser.close()
    print(json.dumps({"PASS": 5, "FAIL": 0, "SKIPPED": 0, "BLOCKED": 0}), flush=True)
