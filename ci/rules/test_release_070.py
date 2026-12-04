"""Test the actual 0.6.0 -> 0.7.0 -> 0.6.0 Master and Player PWA update paths."""
import argparse
import json
import subprocess

from playwright.sync_api import expect, sync_playwright

from test_travel_pwa_release import (
    MASTER, PLAYER, ROOT, backup, button, cache_state, fixture, model_state,
    player_update, serve, update, wait_controller,
)
from test_utility_ui import calculator_example, metric, names_list, open_tool, utility_nav

BASELINE = 'ea8169d3ef58b84523ed7ba6991ae071dc14fce8'
MASTER_OLD, MASTER_NEW = 'p0-2-travel-060-rc', 'p0-2-070-rc'
PLAYER_OLD, PLAYER_NEW = 'p0-1-060-rc', 'p0-1-070-rc'
OLD_VERSION = '2.0.0 RC · Nightmares 0.6.0 RC'
NEW_VERSION = '2.0.0 RC · Nightmares 0.7.0 RC'


def run(browser, base, selected, candidate):
    selected['revision'] = BASELINE
    with browser.new_context(service_workers='allow', viewport={'width': 1280, 'height': 900}) as ctx:
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
        master, player = ctx.new_page(), ctx.new_page()
        master.goto(base + MASTER + '?preview=1')
        player.goto(base + PLAYER + '?preview=1')
        wait_controller(master, MASTER)
        wait_controller(player, PLAYER)
        cache_state(master, 'master', MASTER, MASTER_OLD)
        cache_state(player, 'player', PLAYER, PLAYER_OLD)
        master.reload()
        expect(master.get_by_text('0.6.0 RC · Travel & Routes', exact=True)).to_be_visible()
        assert player.evaluate('VERSION') == OLD_VERSION
        button(master, 'Personaggi').click()
        button(master, 'Carica 7 PG dimostrativi').click()
        expect(master.get_by_text('Gruppo · 7/7')).to_be_visible()
        backup(player, fixture(player, 'Viandante artificiale RC7', stress=4))
        button(player, 'Conferma importazione').click()
        expect(player.locator('.header .name')).to_have_text('Viandante artificiale RC7')
        saved = model_state(master, player)
        assert saved['master'] and saved['player'][0] and saved['player'][1:] == [4, 2, 1, 18]
        player.evaluate("caches.open('fixture-unrelated-cache')")

        selected['revision'] = candidate
        with master.expect_event('load', timeout=15000):
            update(master)
        expect(master.get_by_text('0.7.0 RC · Generators & Registers', exact=True)).to_be_visible()
        cache_state(master, 'master', MASTER, MASTER_NEW, MASTER_OLD)
        player_update(player, OLD_VERSION)
        cache_state(player, 'player', PLAYER, PLAYER_NEW, PLAYER_OLD)
        player.wait_for_function('version => VERSION === version', arg=NEW_VERSION)
        assert model_state(master, player) == saved

        ctx.set_offline(True)
        player.reload()
        expect(player.locator('.header .name')).to_have_text('Viandante artificiale RC7')
        assert model_state(master, player) == saved
        button(player, 'Ferite').click()
        expect(button(player, 'Stress')).to_be_visible()
        names = open_tool(master, 'names')
        button(names, 'Genera nomi').click()
        expect(names_list(names).get_by_role('listitem')).to_have_count(5)
        expect(names.locator('[data-npc-register]').first).to_be_disabled()
        trauma = open_tool(master, 'trauma')
        calculator_example(trauma)
        expect(metric(trauma, 'CD Tempra finale')).to_have_text('20')
        button(master, 'Viaggi e percorsi').click()
        travel = master.locator('#travel-panel')
        travel.get_by_label('Partenza', exact=True).select_option('crestwood')
        travel.get_by_label('Destinazione', exact=True).select_option('alabastra')
        expect(travel.locator('.travel-figures')).to_contain_text('700 km')
        utility_nav(master).click()
        master.locator('#utility-page').get_by_role('button', name='Registro PNG').click()
        expect(master.get_by_text('Connessione assente.', exact=False)).to_be_visible()

        ctx.set_offline(False)
        selected['revision'] = BASELINE
        with master.expect_event('load', timeout=15000):
            update(master)
        cache_state(master, 'master', MASTER, MASTER_OLD, MASTER_NEW)
        expect(master.get_by_text('0.6.0 RC · Travel & Routes', exact=True)).to_be_visible()
        player_update(player, NEW_VERSION)
        cache_state(player, 'player', PLAYER, PLAYER_OLD, PLAYER_NEW)
        player.wait_for_function('version => VERSION === version', arg=OLD_VERSION)
        assert model_state(master, player) == saved
        assert player.evaluate("caches.has('fixture-unrelated-cache')")
    return dict.fromkeys(('baseline_060', 'master_activation', 'player_consent', 'local_sheets',
                          'scoped_caches', 'player_smoke', 'offline_three_tools',
                          'offline_npc_denied', 'application_rollback_060'), 'PASS')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', required=True)
    args = parser.parse_args()
    candidate = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    with serve() as (base, selected), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chrome, chromium_sandbox=True)
        print(json.dumps(run(browser, base, selected, candidate)))
        browser.close()