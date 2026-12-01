"""Verify the Master calendar graphic using the normal calendar controls."""
import argparse
import json
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from test_browser import MASTER, button, serve


def run(args):
    with serve() as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chrome)
        page = browser.new_page(viewport={'width': 1440, 'height': 1400})
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
        page.goto(base + MASTER + '?preview=1')
        button(page, 'Calendario').click()
        wheel = page.locator('.calendar-structure')
        arcs = wheel.locator('circle[data-period]')
        expect(arcs).to_have_count(5)
        colors = ['#92a99b', '#cbb47b', '#ac8064', '#788ca5', '#e1d6b7']
        model = page.evaluate("""async () => {
            const {PERIODS, YEAR_DAYS} = await import('../player-030-calendar-rc/calendar.mjs');
            return {PERIODS, YEAR_DAYS};
        }""")
        year_days = model['YEAR_DAYS']
        start = 0
        for index, (name, length) in enumerate(model['PERIODS']):
            arc = arcs.nth(index)
            expect(arc).to_have_attribute('data-period', name)
            expect(arc).to_have_attribute('stroke', colors[index])
            expect(arc).to_have_attribute('pathLength', str(year_days))
            expect(arc).to_have_attribute('stroke-dasharray', f'{length} {year_days - length}')
            expect(arc).to_have_attribute('stroke-dashoffset', str(-start))
            expect(wheel.locator('li').nth(index)).to_contain_text(f'{length} giorni')
            start += length
        assert start == year_days
        print('PASS | Proporzioni, colori e legenda dei cinque periodi', flush=True)

        marker = wheel.locator('[data-calendar-marker]')
        expect(marker).to_have_count(0)
        expect(wheel.get_by_text('Anno da impostare', exact=True)).to_be_visible()
        expect(wheel.get_by_text(f'{year_days} giorni', exact=True)).to_be_visible()
        expect(wheel.get_by_text('72 settimane ordinarie · 5 giorni senza attribuzione settimanale')).to_be_visible()
        print('PASS | Struttura leggibile anche prima della data iniziale', flush=True)

        button(page, 'Imposta data iniziale').click()
        expect(wheel.locator('.calendar-wheel-year')).to_have_text('400')
        expect(wheel.get_by_text('d.C.', exact=True)).to_be_visible()
        print('PASS | Anno corrente e notazione al centro dell’anello', flush=True)

        def angle():
            return float(re.search(r'rotate\(([-.\d]+) ', marker.get_attribute('transform')).group(1))

        expect(marker).to_be_visible()
        current = angle()
        button(page, '+1 giorno').click()
        expect(page.locator('.calendar-current')).to_contain_text('Giorno 95')
        assert abs(angle() - current - 360 / year_days) < 1e-8
        print('PASS | Cuspide aggiornata con il giorno corrente', flush=True)

        for count, label in [(16, 'Giorni Fuori dal Tempo'), (5, 'Giorno 1 · Soglia · 401 d.C.')]:
            page.get_by_label('Altri giorni').fill(str(count))
            button(page, 'Avanza').click()
            expect(page.locator('.calendar-current')).to_contain_text(label)
            if count == 16:
                assert 355 < angle() < 360
        expect(wheel.locator('.calendar-wheel-year')).to_have_text('401')
        assert abs(angle() - 180 / year_days) < 1e-8
        print('PASS | Cuspide e anno attraversano il confine tra periodi e anni', flush=True)

        operations = page.get_by_role('heading', name='Date di nascita', exact=True)
        expect(operations).to_be_visible()
        assert wheel.bounding_box()['x'] > operations.bounding_box()['x']
        if args.screens:
            args.screens.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=args.screens / 'calendario-master-desktop.png', full_page=True)
        for width in (768, 390, 320):
            page.set_viewport_size({'width': width, 'height': 844})
            assert wheel.bounding_box()['y'] > operations.bounding_box()['y']
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
            expect(wheel.get_by_text('Giorni Fuori dal Tempo', exact=True)).to_be_visible()
        if args.screens:
            page.set_viewport_size({'width': 390, 'height': 844})
            wheel.screenshot(path=args.screens / 'calendario-master-responsive.png')
        print('PASS | Struttura a destra su desktop e sotto i comandi su schermi ridotti', flush=True)
        print(json.dumps({'PASS': 6, 'FAIL': 0, 'SKIPPED': 0, 'BLOCKED': 0}), flush=True)
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', required=True)
    parser.add_argument('--screens', type=Path)
    run(parser.parse_args())
