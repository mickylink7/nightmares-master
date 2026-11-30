"""Playwright smoke and multi-tab validation for Nightmares 06D2 Preview."""

import argparse
import asyncio
import json
import re
import shutil
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.async_api import async_playwright, expect


CHECKS_06D2 = [
    "Accesso locale alle plance",
    "Associazione di sette PG dimostrativi",
    "Apertura della lobby",
    "Ricezione degli inviti",
    "Conferme simultanee",
    "Quorum minimo di cinque partecipanti",
    "Avvio della sessione",
    "Congelamento delle presenze",
    "Impossibilità di partecipare dopo l'avvio",
    "Persistenza del timer",
    "Comunicazioni durante la sessione",
    "Chiusura della sessione",
    "Distribuzione degli EXP",
    "Gestione del resto non assegnato",
    "Prevenzione della doppia attribuzione",
    "Aggiornamento degli EXP personali",
    "Notifica di avanzamento di livello",
    "Conferma dell'avanzamento da parte del Master",
    "Backup e ripristino",
]
CHECKS_06D1 = ["Regressione delle funzionalità 06D1"]
MASTER_KEY = "nightmares-master-b06d2-preview-v1"
PREVIEW = "?preview=1"


def indicator(level, experience, threshold):
    # Both grouped and ungrouped four-digit numbers occur in Italian ICU data.
    def digits(number):
        value = str(number)
        return value[0] + r"\.?" + value[1:] if len(value) == 4 else value

    return re.compile(rf"^Livello {level} · {digits(experience)} EXP / {digits(threshold)} per il prossimo livello$")


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def stage_preview(source, site):
    for version in ("06d2", "06d1"):
        master = f"alpha-020-b{version}-rc"
        player = f"player-020-b{version}-lab"
        (site / master / "js").mkdir(parents=True)
        (site / player).mkdir()
        shutil.copyfile(source / master / "index.html", site / master / "index.html")
        for name in ("index.html", "player.js"):
            shutil.copyfile(source / player / name, site / player / name)
        for module in (source / master / "js").glob("*.js"):
            if module.name != "firebase-config.js":
                shutil.copyfile(module, site / master / "js" / module.name)
        (site / master / "js" / "firebase-config.js").write_text(
            "export const firebaseConfig = null;\nexport const masterUid = null;\n",
            encoding="utf-8",
        )


@contextmanager
def served_preview(source, sandbox):
    site = sandbox / "site"
    stage_preview(source, site)
    handler = partial(QuietHandler, directory=str(site))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            thread.join()


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


async def confirmed_click(page, label):
    page.once("dialog", lambda dialog: dialog.accept())
    await button(page, label).click()


async def simulate(player, number):
    await player.locator("#uid").fill(f"local-test-{number}")
    await button(player, "Simula identità").click()
    await expect(player.get_by_text("Personaggio associato.", exact=True)).to_be_visible()


async def bind_roster(master, size):
    await button(master, "Personaggi").click()
    await button(master, "Carica 7 PG dimostrativi").click()
    await expect(master.get_by_text("Gruppo · 7/7")).to_be_visible()
    await button(master, "Account").click()
    for number in range(1, size + 1):
        row = master.locator(".player-line").filter(has=master.get_by_text(f"PG {number}", exact=True))
        await row.get_by_label("UID account", exact=True).fill(f"local-test-{number}")
        master.once("dialog", lambda dialog: dialog.accept())
        await button(row, "Associa").click()
        await expect(master.get_by_text(f"Associazioni · {number}/7")).to_be_visible()


async def snapshot(page, key=MASTER_KEY):
    return await page.evaluate("key => JSON.parse(localStorage.getItem(key))", key)


async def send(master, to, message):
    await master.get_by_label("Destinatario").select_option(to)
    await master.get_by_label("Testo messaggio").fill(message)
    await confirmed_click(master, "Invia")
    await expect(master.get_by_text("Comunicazione confermata.")).to_be_visible()


async def check_messages(master, players, key, prefix):
    private = f"{prefix} · messaggio privato fittizio"
    broadcast = f"{prefix} · messaggio collettivo fittizio"
    await button(master, "Messaggi").click()
    await send(master, "demo-1", private)
    await expect(players[0].get_by_text(private, exact=True)).to_be_visible()
    await send(master, "all", broadcast)
    for player in players:
        await expect(player.get_by_text(broadcast, exact=True)).to_be_visible()
    for player in players[1:]:
        await expect(player.get_by_text(private, exact=True)).to_have_count(0)
    before = await snapshot(master, key)
    article = players[0].locator("article").filter(has_text=private)
    await button(article, "Ho preso visione").click()
    await expect(master.get_by_text("PG 1 · Presa visione", exact=True)).to_be_visible()
    after = await snapshot(master, key)
    assert after["revision"] == before["revision"], "lettura: revisione differente"
    assert any(entry["read"] for entry in after["inboxes"]["demo-1"].values())


async def download(master, label, path):
    async with master.expect_download() as completed:
        await button(master, label).click()
    await (await completed.value).save_as(path)
    return json.loads(path.read_text(encoding="utf-8"))


async def queue_preview_writes(master, actions):
    # Hold the same Web Lock the application uses until all tabs have queued
    # their UI actions. This avoids foreground-tab arbitration by Chrome.
    await master.evaluate("""key => new Promise(locked => {
      void navigator.locks.request(key, () => new Promise(release => {
        window.releaseTestJoinLock = release;
        locked();
      }));
    })""", MASTER_KEY)
    try:
        await asyncio.gather(*actions)
        await master.wait_for_function("""async ([key, count]) => {
          const locks = await navigator.locks.query();
          return locks.pending.filter(lock => lock.name === key).length === count;
        }""", arg=[MASTER_KEY, len(actions)])
    finally:
        await master.evaluate("() => window.releaseTestJoinLock()")


async def confirm_joins(master, players):
    await queue_preview_writes(master, [
        button(player, "PARTECIPA").evaluate("button => button.click()")
        for player in players
    ])
    await asyncio.gather(*(
        expect(player.locator("#session-status")).to_have_text(re.compile(r"^Partecipazione confermata\."))
        for player in players
    ))


async def validate_06d2(page, base, folder, result):
    master_url = f"{base}/alpha-020-b06d2-rc/{PREVIEW}"
    player_url = f"{base}/player-020-b06d2-lab/{PREVIEW}"
    master = await page()
    await master.goto(master_url)
    await expect(master.locator("#preview-banner")).to_be_visible()
    players = [await page() for _ in range(7)]
    await asyncio.gather(*(player.goto(player_url) for player in players))
    await asyncio.gather(*(expect(player.locator("#preview")).to_be_visible() for player in players))
    result.pass_check()

    await bind_roster(master, 7)
    await asyncio.gather(*(simulate(player, i) for i, player in enumerate(players, 1)))
    result.pass_check()

    await button(master, "Sessione").click()
    await master.get_by_label("Titolo della sessione").fill("Sessione fittizia 06D2")
    await button(master, "Apri lobby").click()
    await expect(master.get_by_text("Lobby aperta.", exact=True)).to_be_visible()
    session_id = (await snapshot(master))["current"]["id"]
    result.pass_check()

    for player in players:
        await expect(player.get_by_role("heading", name="Sessione fittizia 06D2")).to_be_visible()
        await expect(player.locator("#session-status")).to_have_text("Invito alla sessione.")
        await expect(button(player, "PARTECIPA")).to_be_enabled()
    result.pass_check()

    await confirm_joins(master, players[:4])
    await expect(master.get_by_text("Presenze · 4/7")).to_be_visible()
    lobby = await snapshot(master)
    joined = {pg for pg, invites in lobby["invites"].items() if invites[session_id]["joined"]}
    assert joined == {f"demo-{i}" for i in range(1, 5)}, f"Conferme registrate: {sorted(joined)}"
    result.pass_check()

    await expect(button(master, "Avvia sessione")).to_be_disabled()
    await button(players[4], "PARTECIPA").click()
    await expect(master.get_by_text("Presenze · 5/7")).to_be_visible()
    await expect(button(master, "Avvia sessione")).to_be_enabled()
    result.pass_check()

    await button(master, "Avvia sessione").click()
    await expect(master.get_by_text("Sessione avviata.", exact=True)).to_be_visible()
    await expect(players[4].locator("#session-status")).to_have_text("Sessione in corso. Partecipante.")
    result.pass_check()

    active = (await snapshot(master))["current"]
    participants = {f"demo-{i}" for i in range(1, 6)}
    assert set(active["startedWith"]) == set(active["attendance"]) == participants
    checkboxes = await master.get_by_role("checkbox").all()
    assert len(checkboxes) == 7
    for checkbox in checkboxes:
        await expect(checkbox).to_be_disabled()
    result.pass_check()

    for player in players[5:]:
        await expect(player.locator("#session-status")).to_have_text("Sessione in corso. Non partecipante.")
        await expect(button(player, "PARTECIPA")).to_have_count(0)
    result.pass_check()

    clock = master.locator("[data-live-clock]")
    await expect(clock).not_to_have_text("00:00:00")
    clock_before_reload = await clock.inner_text()
    await master.reload()
    await button(master, "Sessione").click()
    await expect(clock).to_have_text(re.compile(r"^\d{2}:\d{2}:\d{2}$"))
    assert await clock.inner_text() >= clock_before_reload
    assert (await snapshot(master))["current"]["startedAt"] == active["startedAt"]
    await expect(clock).not_to_have_text(clock_before_reload)
    result.pass_check()

    await check_messages(master, players, MASTER_KEY, "Sessione attiva")
    assert (await snapshot(master))["current"]["state"] == "active"
    result.pass_check()

    second_master = await page()
    await second_master.goto(master_url)
    for tab in (master, second_master):
        await button(tab, "Sessione").click()
        await button(tab, "Concludi sessione").click()
        await tab.get_by_label("EXP complessivi").fill("5003")
        await expect(tab.get_by_text(re.compile(r"^Distribuiti: 5\.?000 EXP · Resto non assegnato: 3 EXP$"))).to_be_visible()
        tab.once("dialog", lambda dialog: dialog.accept())

    print("INFO | Riepilogo mostrato | " + await master.locator(".award-list + p").inner_text(), flush=True)
    await queue_preview_writes(master, [
        button(tab, "Conferma e archivia").evaluate("button => button.click()")
        for tab in (master, second_master)
    ])
    await expect(master.get_by_role("heading", name="Nessuna sessione attiva").last).to_be_visible()
    archived = await snapshot(master)
    session = archived["sessions"][session_id]
    assert session["state"] == "closed" and "current" not in archived and "invites" not in archived
    result.pass_check()

    assert session["awards"] == {participant: 1000 for participant in participants}
    result.pass_check()

    assert session["totalXp"] == 5003 and session["remainder"] == 3
    result.pass_check()

    await expect(button(second_master, "Conferma e archivia")).to_have_count(0)
    assert list(archived["sessions"]) == [session_id]
    assert sum(state["xp"] for state in archived["progress"].values()) == 5000
    result.pass_check()

    for player in players[:5]:
        await expect(player.locator("#progress")).to_have_text(indicator(1, 1000, 1000))
    for player in players[5:]:
        await expect(player.locator("#progress")).to_have_text(indicator(1, 0, 1000))
    result.pass_check()

    for player in players[:5]:
        await expect(player.get_by_role("dialog")).to_be_visible()
        await expect(player.locator("#level-notice")).to_have_text(
            "Puoi avanzare di livello! Chiedi conferma al Master."
        )
        await button(player, "Ho capito").click()
    for player in players[5:]:
        await expect(player.get_by_role("dialog")).to_be_hidden()
        await expect(player.locator("#level-notice")).to_be_empty()
    result.pass_check()

    await button(master, "Personaggi").click()
    first = master.locator(".player-line").filter(has=master.get_by_text("PG 1", exact=True))
    await expect(button(first, "Conferma livello 2")).to_be_enabled()
    master.once("dialog", lambda dialog: dialog.accept())
    await button(first, "Conferma livello 2").click()
    await expect(players[0].locator("#progress")).to_have_text(indicator(2, 1000, 3000))
    await expect(players[0].locator("#level-notice")).to_be_empty()
    await expect(players[1].locator("#progress")).to_have_text(indicator(1, 1000, 1000))
    result.pass_check()

    await button(master, "Archivio").click()
    backup_file = folder / "preview-fittizio.json"
    backup = await download(master, "Esporta backup JSON", backup_file)
    assert backup["backupVersion"] == 4 and backup["archive"]["progress"]["demo-1"] == {"xp": 1000, "level": 2}
    await button(master, "Sessione").click()
    await button(master, "Apri lobby").click()
    await expect(master.get_by_text("Lobby aperta.", exact=True)).to_be_visible()
    await button(master, "Archivio").click()
    await master.locator('input[type="file"]').set_input_files(backup_file)
    await expect(master.get_by_text("Chiudi o annulla la sessione corrente prima del ripristino.")).to_be_visible()
    await button(master, "Sessione").click()
    await confirmed_click(master, "Annulla lobby")
    await expect(master.get_by_text("Lobby annullata.", exact=True)).to_be_visible()
    await button(master, "Account").click()
    master.once("dialog", lambda dialog: dialog.accept())
    await button(master, "Revoca associazione").first.click()
    await expect(players[0].get_by_text("Account autenticato, nessun personaggio associato.")).to_be_visible()
    await button(master, "Archivio").click()
    await master.locator('input[type="file"]').set_input_files(backup_file)
    await expect(master.get_by_text("Backup verificato. Nessuna modifica eseguita.")).to_be_visible()
    safety = await download(master, "Scarica copia di sicurezza dello stato corrente", folder / "prima-del-ripristino.json")
    assert "local-test-1" not in safety["archive"]["bindings"]
    await expect(button(master, "Sostituisci archivio")).to_be_disabled()
    await master.get_by_label("Ho verificato di aver salvato la copia di sicurezza.").check()
    await master.get_by_label("Digita RIPRISTINA per confermare").fill("RIPRISTINA")
    await confirmed_click(master, "Sostituisci archivio")
    await expect(master.get_by_text(re.compile(r"^Ripristino confermato"))).to_be_visible()
    await expect(players[0].locator("#progress")).to_have_text(indicator(2, 1000, 3000))
    restored = await snapshot(master)
    assert restored["sessions"] == backup["archive"]["sessions"]
    assert restored["inboxes"] == backup["archive"]["inboxes"]
    assert restored["progress"] == backup["archive"]["progress"]
    result.pass_check()


async def validate_06d1(page, base, folder, result):
    key = "nightmares-master-b06d1-preview-v1"
    master = await page()
    await master.goto(f"{base}/alpha-020-b06d1-rc/{PREVIEW}")
    await expect(master.locator("#preview-banner")).to_be_visible()
    await bind_roster(master, 2)
    players = [await page(), await page()]
    for number, player in enumerate(players, 1):
        await player.goto(f"{base}/player-020-b06d1-lab/{PREVIEW}")
        await simulate(player, number)
    await check_messages(master, players, key, "Regressione 06D1")
    await button(master, "Archivio").click()
    backup = await download(master, "Esporta backup JSON", folder / "regressione-fittizia.json")
    assert backup["backupVersion"] == 3 and any(row["read"] for row in backup["archive"]["inboxes"]["demo-1"].values())
    await button(master, "Account").click()
    master.once("dialog", lambda dialog: dialog.accept())
    await button(master, "Revoca associazione").first.click()
    await expect(players[0].get_by_text("Account autenticato, nessun personaggio associato.")).to_be_visible()
    await expect(players[0].locator("#messages article")).to_have_count(0)
    assert await snapshot(master) is None, "chiave di anteprima 06D2 condivisa con la 06D1"
    result.pass_check()


class Result:
    def __init__(self, checks):
        self.checks = checks
        self.status = []

    def record(self, status, detail=""):
        name = self.checks[len(self.status)]
        self.status.append(status)
        print(f"{status} | {name}{detail}", flush=True)

    def pass_check(self):
        self.record("PASS")


async def run(browser, base, folder, checks, suite):
    result = Result([*checks, "Isolamento di rete e assenza di errori JavaScript non gestiti"])
    external = []
    errors = []
    context = await browser.new_context(service_workers="block")
    context.set_default_timeout(6500)
    context.set_default_navigation_timeout(10000)

    async def block_external(route):
        if route.request.url.startswith(f"{base}/"):
            await route.continue_()
        else:
            external.append(route.request.url)
            await route.abort()

    async def block_ws(socket):
        external.append(socket.url)
        await socket.close()

    async def page():
        tab = await context.new_page()
        tab.on("pageerror", lambda error: errors.append(str(error)))
        return tab

    await context.route("**/*", block_external)
    await context.route_web_socket("**/*", block_ws)
    try:
        await suite(page, base, folder, result)
    except Exception as error:
        result.record("FAIL", f" | {type(error).__name__}: {error}")
    finally:
        while len(result.status) < len(checks):
            result.record("BLOCKED", " | dipende dal controllo precedente")
        result.record("FAIL" if external or errors else "PASS", f" | richieste esterne={len(external)}, errori pagina={errors!r}")
        await context.close()
    return result.status


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="repository con le directory originali 06D1 e 06D2")
    parser.add_argument("--chrome", type=Path, help="binario Chrome locale da usare al posto del canale di sistema")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="nightmares-06d2-preview-") as temporary:
        folder = Path(temporary)
        with served_preview(args.source, folder) as base:
            async with async_playwright() as playwright:
                options = {"executable_path": args.chrome} if args.chrome else {"channel": "chrome"}
                browser = await playwright.chromium.launch(headless=True, chromium_sandbox=True, **options)
                try:
                    results = await run(browser, base, folder, CHECKS_06D2, validate_06d2)
                    results += await run(browser, base, folder, CHECKS_06D1, validate_06d1)
                finally:
                    await browser.close()
    counts = {key: results.count(key) for key in ("PASS", "FAIL", "SKIPPED", "BLOCKED")}
    print(json.dumps(counts), flush=True)
    return 1 if counts["FAIL"] or counts["BLOCKED"] else 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
