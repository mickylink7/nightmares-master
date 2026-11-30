"""06D3 presentation regression, using the existing local campaign preview."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_player import MASTER_UX, PLAYER, backup, button, defer_notifications, fixture, select, serve, setup_master


def note(text):
    print("PASS | " + text, flush=True)


def dialog(page):
    return page.get_by_role("dialog", name="Sessione lanciata")


def send(master, destination, message):
    master.get_by_label("Destinatario", exact=True).select_option(label=destination)
    master.get_by_label("Testo messaggio", exact=True).fill(message)
    master.once("dialog", lambda prompt: prompt.accept())
    button(master, "Invia").click()
    expect(master.locator(".message-content").get_by_text(message, exact=True)).to_have_count(1)


def run(context, base, screens):
    master = setup_master(context, base, MASTER_UX)
    players = [context.new_page() for _ in range(7)]
    for index, page in enumerate(players, 1):
        page.goto(base + PLAYER + "?preview=1")
        select(page, index)
        expect(page.locator("#campaign-status")).to_contain_text("Anteprima locale")
        if index <= 2:
            name = page.locator("#campaign-status").inner_text().split(" · ")[0]
            backup(page, fixture(page, name, stress=index + 2))
            button(page, "Conferma importazione").click()
    first, second = players[:2]
    button(first, "Stress").click()
    button(second, "Ferite").click()
    button(first, "Impostazioni").click()
    button(first, "Modifica profilo").click()
    personal_form = first.locator('#profileForm [name="player"]')
    personal_form.fill("Modifica personale in corso")
    button(master, "Sessione").click()
    button(master, "Apri lobby").click()
    for page in players:
        expect(dialog(page)).to_be_visible()
        expect(dialog(page).get_by_text("Il Master ha aperto una nuova sessione di gioco.", exact=True)).to_be_visible()
        assert dialog(page).evaluate("element => element.matches(':modal')")
    note("Invito automatico in primo piano per tutti i sette Player associati")

    assert first.locator('nav [data-view="stress"]').evaluate("e=>e.classList.contains('active')")
    assert second.locator('nav [data-view="wounds"]').evaluate("e=>e.classList.contains('active')")
    first.keyboard.press("Escape")
    expect(dialog(first)).to_be_visible()
    note("Invito su moduli diversi e sovrapposto al modulo personale aperto")

    expect(master.get_by_text("In attesa di adesione", exact=True)).to_have_count(7)
    expect(button(master, "Avvia sessione")).to_be_disabled()
    expect(master.locator('.presence-list input[type="checkbox"]')).to_have_count(0)
    first.set_viewport_size({"width": 390, "height": 844})
    if screens:
        first.screenshot(path=screens / "player-invito-390.png", animations="disabled")
    button(dialog(first), "PARTECIPA").click()
    expect(dialog(first)).to_be_hidden()
    expect(master.get_by_text("Presenze · 1/7", exact=True)).to_be_visible()
    note("Una sola interazione conferma l’adesione e aggiorna il contatore Master")

    expect(personal_form).to_have_value("Modifica personale in corso")
    assert first.evaluate("S.stress") == 3
    assert first.locator('nav [data-view="stress"]').evaluate("e=>e.classList.contains('active')")
    note("Dopo la conferma restano aperti schermata e modulo personale, con i dati correnti")

    first.reload()
    select(first, 1)
    first.get_by_text("Partecipazione confermata. In attesa del Master.", exact=True).wait_for()
    expect(dialog(first)).to_be_hidden()
    note("Un invito accettato non ricompare dopo ricarica")

    master.once("dialog", lambda prompt: prompt.accept())
    button(master, "Annulla lobby").click()
    for page in players:
        expect(dialog(page)).to_be_hidden()
        expect(page.get_by_role("button", name="PARTECIPA", exact=True)).to_have_count(0)
    note("L’annullamento chiude i modali pendenti e ritira l’azione")

    button(master, "Apri lobby").click()
    for page in players[:5]:
        button(dialog(page), "PARTECIPA").click()
    expect(master.get_by_text("Presenze · 5/7", exact=True)).to_be_visible()
    expect(master.get_by_text("Presenza confermata", exact=True)).to_have_count(5)
    expect(master.get_by_text("In attesa di adesione", exact=True)).to_have_count(2)
    button(master, "Avvia sessione").click()
    expect(master.get_by_text("Assente all’avvio della sessione", exact=True)).to_have_count(2)
    expect(master.get_by_text("Presenza confermata", exact=True)).to_have_count(5)
    for page in players[5:]:
        expect(dialog(page)).to_be_hidden()
    if screens:
        master.screenshot(path=screens / "master-presenze-desktop.png", animations="disabled")
    note("Indicatori senza comandi manuali, quorum invariato e due assenti all’avvio")

    button(master, "Messaggi").click()
    names = [page.locator("#campaign-status").inner_text().split(" · ")[0] for page in players]
    send(master, names[0], "Messaggio individuale meno recente")
    send(master, "Tutti i PG attivi associati", "Comunicazione broadcast")
    send(master, names[1], "Messaggio individuale più recente")
    expect(master.locator(".message-content")).to_have_text([
        "Messaggio individuale più recente", "Comunicazione broadcast", "Messaggio individuale meno recente"])
    note("Cronologia globale ordinata per createdAt fra destinatari diversi")

    broadcast = master.locator(".message-card").filter(has_text="Comunicazione broadcast")
    expect(broadcast).to_have_count(1)
    broadcast.get_by_text("0/7 prese visione", exact=True).click()
    expect(broadcast.locator(".message-receipts li")).to_have_count(7)
    defer_notifications(second, 2)
    second.locator("#campaign-mail-summary").click()
    second.locator("article").filter(has_text="Comunicazione broadcast").get_by_role("button", name="Ho preso visione").click()
    expect(broadcast.get_by_text("1/7 prese visione", exact=True)).to_be_visible()
    expect(broadcast).to_contain_text("In attesa di presa visione")
    expect(broadcast.locator("details")).to_have_attribute("open", "")
    note("Broadcast unico con rapporto sugli effettivi destinatari e dettaglio espandibile")

    second.locator("article").filter(has_text="Messaggio individuale più recente").get_by_role("button", name="Ho preso visione").click()
    confirmed = master.locator(".message-card").filter(has_text="Messaggio individuale più recente")
    expect(confirmed.get_by_text("Confermata", exact=True)).to_be_visible()
    button(master, "Confermate").click()
    expect(master.locator(".message-content")).to_have_text(["Messaggio individuale più recente"])
    button(master, "In attesa di presa visione").click()
    expect(master.locator(".message-content")).to_have_text(["Comunicazione broadcast", "Messaggio individuale meno recente"])
    button(master, "Tutte").click()
    expect(master.locator(".message-card")).to_have_count(3)
    note("Filtri Tutte, In attesa e Confermate, con broadcast parziale ancora in attesa")
    if screens:
        master.locator(".message-filters").evaluate("element => element.scrollIntoView({block:'start'})")
        master.screenshot(path=screens / "master-messaggi-desktop.png", animations="disabled")

    for width, height in ((390, 844), (844, 390), (768, 1024), (1024, 768)):
        master.set_viewport_size({"width": width, "height": height})
        second.set_viewport_size({"width": width, "height": height})
        for page in (master, second):
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        expect(master.locator(".message-card").first).to_be_visible()
        expect(second.get_by_text("Comunicazione broadcast", exact=True)).to_be_visible()
        if screens and width in (390, 768):
            master.locator(".message-filters").evaluate("element => element.scrollIntoView({block:'start'})")
            master.screenshot(path=screens / f"master-messaggi-{width}.png", animations="disabled")
            if width == 390:
                second.locator("#campaign-mail-summary").scroll_into_view_if_needed()
                second.screenshot(path=screens / "player-messaggi-390.png", animations="disabled")
    note("Messaggi leggibili su smartphone e tablet nei due orientamenti")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--chrome", type=Path)
    parser.add_argument("--screens", type=Path)
    args = parser.parse_args()
    if args.screens:
        args.screens.mkdir(parents=True, exist_ok=True)
    with serve() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chrome, chromium_sandbox=True)
        with browser.new_context(viewport={"width": 1440, "height": 900}) as context:
            context.set_default_timeout(10000)
            context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin + "/") else route.abort())
            run(context, origin, args.screens)
        browser.close()
    print(json.dumps({"PASS": 11, "FAIL": 0, "SKIPPED": 0, "BLOCKED": 0}), flush=True)
