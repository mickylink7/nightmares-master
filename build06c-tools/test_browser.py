"""Optional Playwright test. No Firebase calls or real credentials."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import os,shutil,tempfile,json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
preview=base+'/alpha-020-b06c-rc/?preview=1';old='nightmares-master-b06b-preview-v1';key='nightmares-master-b06c-preview-v1';checks=[]
def check(name,result):
    assert result,name
    checks.append(name);print('PASS',name)
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),headless=True,args=['--no-sandbox']);ctx=browser.new_context();external=[];errors=[]
        def route(r):
            if r.request.url.startswith(base+'/'):r.continue_()
            else:external.append(r.request.url);r.abort()
        ctx.route('**/*',route);p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(preview);p.locator('#preview-banner').wait_for(state='visible');check('preview banner and no real login',p.locator('#real-banner').is_hidden());p.evaluate('(k)=>localStorage.setItem(k,"sentinel")',old)
        p.get_by_role('button',name='Personaggi',exact=True).click();p.get_by_role('button',name='Carica 7 PG dimostrativi').click();p.get_by_text('Gruppo · 7/7').wait_for();p.get_by_role('button',name='Account',exact=True).click();p.get_by_text('Associazioni · 0/7').wait_for();check('empty identity registry',True)
        def bind(i,uid):
            p.get_by_label('UID account',exact=True).nth(i).fill(uid);p.once('dialog',lambda d:d.accept());p.get_by_role('button',name='Associa',exact=True).nth(i).click()
        bind(0,'local-test-1');p.get_by_text('Associazioni · 1/7').wait_for();check('both indices persisted',p.evaluate('(k)=>{let s=JSON.parse(localStorage.getItem(k));return s.bindings["local-test-1"]==="demo-1"&&s.owners["demo-1"]==="local-test-1"}',key))
        bind(0,'local-test-1');p.get_by_text('Account o personaggio già associato.',exact=False).wait_for();check('duplicate UID rejected',p.get_by_text('Associazioni · 1/7').is_visible())
        p.get_by_role('button',name='Verifica identità').click();check('local identity resolves correct PG',p.get_by_text('PG 1 · Livello 1 · ID demo-1').is_visible())
        p.get_by_label('UID da simulare').fill('local-test-99');p.get_by_role('button',name='Verifica identità').click();check('unknown UID no profile',p.get_by_text('Nessun PG associato.',exact=True).is_visible())
        p.get_by_role('button',name='Archivio',exact=True).click()
        with tempfile.TemporaryDirectory() as td:
            with p.expect_download() as downloaded:p.get_by_role('button',name='Esporta backup JSON').click()
            saved=Path(td)/'backup.json';downloaded.value.save_as(saved);b=json.loads(saved.read_text());check('backup version 2 and indices',b['backupVersion']==2 and b['archive']['bindings']['local-test-1']=='demo-1' and b['archive']['owners']['demo-1']=='local-test-1')
            p.get_by_role('button',name='Account',exact=True).click();p.once('dialog',lambda d:d.accept());p.get_by_role('button',name='Revoca associazione').click();p.get_by_text('Associazioni · 0/7').wait_for();check('revocation removes both indices',p.evaluate('(k)=>{let s=JSON.parse(localStorage.getItem(k));return !s.bindings&&!s.owners}',key))
            p.get_by_role('button',name='Archivio',exact=True).click();p.locator('input[type=file]').set_input_files(str(saved));p.get_by_text('Backup verificato. Nessuna modifica eseguita.').wait_for();check('permission change warning shown',p.get_by_text('ATTENZIONE: il ripristino cambia le autorizzazioni',exact=False).is_visible())
            with p.expect_download() as safety:p.get_by_role('button',name='Scarica copia di sicurezza dello stato corrente').click()
            safety.value.save_as(Path(td)/'safety.json');check('restore gated',p.get_by_role('button',name='Sostituisci archivio').is_disabled());p.get_by_label('Ho verificato di aver salvato la copia di sicurezza.').check();p.get_by_label('Digita RIPRISTINA per confermare').fill('RIPRISTINA');p.once('dialog',lambda d:d.accept());p.get_by_role('button',name='Sostituisci archivio').click();p.get_by_text('Ripristino confermato',exact=False).wait_for();p.reload();p.get_by_role('button',name='Account',exact=True).click();p.get_by_text('Associazioni · 1/7').wait_for();check('restored identity persists',p.get_by_text('UID: local-test-1',exact=True).is_visible())
        p.get_by_role('button',name='Sessione',exact=True).click();p.get_by_role('button',name='Apri lobby').click();p.get_by_text('Lobby aperta',exact=True).wait_for();p.get_by_role('button',name='Account',exact=True).click();check('lobby locks binding changes',p.get_by_role('button',name='Revoca associazione').is_disabled() and p.get_by_role('button',name='Associa',exact=True).first.is_disabled())
        check('prior preview preserved',p.evaluate('(k)=>localStorage.getItem(k)==="sentinel"',old));p.goto(base+'/player-020-b06c-identity/');check('identity lab blocks non-hosted origin',p.locator('#submit').is_disabled());check('no external requests',not external);check('no uncaught browser errors',not errors);ctx.close();browser.close()
finally:server.shutdown();server.server_close()
print(f'{len(checks)}/{len(checks)} browser checks passed')
