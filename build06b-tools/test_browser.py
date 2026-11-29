"""Optional browser smoke tests: Python playwright and installed Chromium required."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import os
import shutil
import tempfile
import json
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
preview=base+'/alpha-020-b06b-rc/?preview=1'
oldkey='nightmares-master-b06-preview-v1'
newkey='nightmares-master-b06b-preview-v1'
checks=[]
def check(name, value):
    assert value, name
    checks.append(name)
    print('PASS', name)
try:
    with sync_playwright() as pw:
        exe=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium') or shutil.which('chrome')
        browser=pw.chromium.launch(executable_path=exe,headless=True,args=['--no-sandbox'])
        ctx=browser.new_context()
        external=[]; errors=[]
        def route(r):
            if r.request.url.startswith(base+'/'): r.continue_()
            else: external.append(r.request.url); r.abort()
        ctx.route('**/*',route)
        p=ctx.new_page(); p.on('pageerror',lambda e: errors.append(str(e))); p.goto(preview)
        p.locator('#preview-banner').wait_for(state='visible')
        check('preview banner visible and real banner hidden',p.locator('#real-banner').is_hidden())
        p.evaluate('(key)=>localStorage.setItem(key,"baseline-sentinel")',oldkey)
        p.get_by_role('button',name='Personaggi',exact=True).click()
        check('new preview starts empty',p.get_by_text('Nessun personaggio registrato.').is_visible())
        p.get_by_role('button',name='Carica 7 PG dimostrativi').click()
        p.get_by_text('Gruppo · 7/7').wait_for()
        check('new preview saves only isolated key',p.evaluate('([a,b])=>localStorage.getItem(a)==="baseline-sentinel"&&JSON.parse(localStorage.getItem(b)).revision===1',[oldkey,newkey]))
        p.get_by_role('button',name='Sessione',exact=True).click(); p.get_by_role('button',name='Apri lobby').click()
        p.get_by_text('Lobby aperta',exact=True).wait_for()
        for i in range(5):
            p.get_by_role('checkbox').nth(i).check()
        p.get_by_role('button',name='Avvia sessione').click(); p.get_by_text('Sessione in corso',exact=True).wait_for()
        p.get_by_role('button',name='Concludi sessione').click(); p.get_by_label('EXP complessivi').fill('503')
        p.once('dialog',lambda d:d.accept());p.get_by_role('button',name='Conferma e archivia').click()
        p.get_by_text('Sessione 1 · Conclusa').wait_for()
        check('session closure and XP persisted',p.evaluate('(k)=>{let s=JSON.parse(localStorage.getItem(k));let a=Object.values(s.sessions)[0];return a.totalXp===503&&a.remainder===3&&Object.values(a.awards).every(x=>x===100)&&Object.keys(a.awards).length===5}',newkey))
        p.reload();p.get_by_role('button',name='Personaggi',exact=True).click()
        check('reload restores roster and XP',p.get_by_text('100 EXP · Livello 1',exact=True).count()==5)
        p.get_by_role('button',name='Messaggi',exact=True).click();check('communications disabled',p.get_by_text('Non attive in Build 06B').is_visible() and p.get_by_role('button',name='Invia messaggio').count()==0)
        p.get_by_role('button',name='Archivio',exact=True).click()
        with tempfile.TemporaryDirectory() as folder:
            with p.expect_download() as downloaded:
                p.get_by_role('button',name='Esporta backup JSON').click()
            saved=Path(folder)/'archive.json';downloaded.value.save_as(saved)
            b=json.loads(saved.read_text(encoding='utf-8'));check('export includes preview environment and XP ledger',b['environment']=='preview' and b['archive']['sessions'] and len(b['sha256'])==64)
            # Change state after export; restore previous level.
            p.get_by_role('button',name='Personaggi',exact=True).click()
            p.get_by_label('Livello manuale').first.fill('2');p.get_by_role('button',name='Conferma livello').first.click();p.get_by_text('100 EXP · Livello 2',exact=True).wait_for()
            p.get_by_role('button',name='Archivio',exact=True).click()
            p.locator('input[type=file]').set_input_files(str(saved));p.get_by_text('Backup verificato. Nessuna modifica eseguita.').wait_for()
            with p.expect_download() as safety:
                p.get_by_role('button',name='Scarica copia di sicurezza dello stato corrente').click()
            safety_path=Path(folder)/'safety.json';safety.value.save_as(safety_path);check('safety backup contains newer revision',json.loads(safety_path.read_text())['archive']['revision']>b['archive']['revision'])
            check('restore blocked before confirmation',p.get_by_role('button',name='Sostituisci archivio').is_disabled())
            p.get_by_label('Ho verificato di aver salvato la copia di sicurezza.').check();p.get_by_label('Digita RIPRISTINA per confermare').fill('RIPRISTINA');p.once('dialog',lambda d:d.accept());p.get_by_role('button',name='Sostituisci archivio').click();p.get_by_text('Ripristino confermato',exact=False).wait_for()
            p.reload();p.get_by_role('button',name='Personaggi',exact=True).click();check('restore persists original XP and levels',p.get_by_text('100 EXP · Livello 1',exact=True).count()==5)
            p.get_by_role('button',name='Archivio',exact=True).click();b['archive']['players']['demo-1']['name']='Alterato';bad=Path(folder)/'bad.json';bad.write_text(json.dumps(b));p.locator('input[type=file]').set_input_files(str(bad));p.get_by_text('Impronta SHA-256 non corrispondente.').wait_for();check('tampered file rejected before restore',p.get_by_role('button',name='Sostituisci archivio').count()==0)
        p.goto(base+'/alpha-020-b06b-rc/?preview=1&path=campaign/v1')
        check('ambiguous local URL blocked',p.locator('#login-button').is_disabled() and p.locator('#workspace').is_hidden())
        check('local preview makes no external network requests',not external)
        check('no uncaught browser errors',not errors)
        ctx.close();browser.close()
finally:
    server.shutdown();server.server_close()
print(f'{len(checks)}/{len(checks)} browser checks passed')
