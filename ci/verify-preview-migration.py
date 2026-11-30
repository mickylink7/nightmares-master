"""Migration check extracted from the inline Mission 002 Playwright command.

Run with the pinned Playwright and a sandbox-capable Chromium. Pass the release repository
root, including the 06D1 and 06D2 directories used by the Preview harness.
"""

import argparse
import asyncio
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.async_api import async_playwright, expect


async def migration(module, base, chrome):
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            executable_path=str(chrome), headless=True, chromium_sandbox=True
        )
        try:
            context = await browser.new_context(service_workers="block")
            await context.route(
                "**/*",
                lambda route: route.continue_()
                if route.request.url.startswith(base + "/")
                else route.abort(),
            )
            await context.route_web_socket("**/*", lambda ws: ws.close())
            page = await context.new_page()
            await page.goto(f"{base}/alpha-020-b06d2-rc/?preview=1")
            await page.evaluate("""async key => {
              const {transition} = await import('/alpha-020-b06d2-rc/js/transaction.js');
              const legacy = transition(null, 0, [{type:'ADD_PLAYER', id:'legacy-demo', name:'PG fittizio precedente'}]);
              localStorage.setItem(key,JSON.stringify(legacy));
            }""", module.MASTER_KEY)
            await page.reload()
            await module.button(page, "Personaggi").click()
            await expect(page.get_by_text("PG fittizio precedente", exact=True)).to_be_visible()

            revision = await page.evaluate("""async key => {
              const {openPreviewArchive} = await import('/alpha-020-b06d2-rc/js/preview-store.js');
              const {transition} = await import('/alpha-020-b06d2-rc/js/transaction.js');
              const store = openPreviewArchive();
              const next = await store.update(current => transition(current,current.revision,[{type:'ADD_PLAYER',id:'new-demo',name:'Nuovo PG fittizio'}]));
              localStorage.removeItem(key);
              return next.revision;
            }""", module.MASTER_KEY)
            assert revision == 2
            await page.reload()
            await module.button(page, "Personaggi").click()
            await expect(page.get_by_text("PG fittizio precedente", exact=True)).to_be_visible()
            await expect(page.get_by_text("Nuovo PG fittizio", exact=True)).to_be_visible()
        finally:
            await browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repository", type=Path, help="Nightmares 06D2 release repository root")
    parser.add_argument("--chrome", type=Path, required=True)
    args = parser.parse_args()
    repo = args.repository.resolve()
    harness = repo / "build06d2-tools" / "test_mission001_preview.py"
    spec = spec_from_file_location("preview_harness", harness)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    with TemporaryDirectory(prefix="nightmares-mission002-fixed-browser-") as temporary:
        with module.served_preview(repo, Path(temporary)) as base:
            asyncio.run(migration(module, base, args.chrome))
    print("PASS | Migrazione del vecchio snapshot e persistenza dopo rimozione della copia localStorage")


if __name__ == "__main__":
    main()
