"""Optional local-only two-tab browser check. No Firebase credentials or external calls."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import shutil,os,json,tempfile
root=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
master=base+'/alpha-020-b06d2-rc/?preview=1';lab=base+'/player-020-b06d2-lab/?preview=1';key='nightmares-master-b06d2-preview-v1';checks=[]
def check(name,result):
 assert result,name
 checks.append(name);print('PASS',name)
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),headless=True,chromium_sandbox=True);ctx=browser.new_context();errors=[];external=[]
  def route(r):
   if r.request.url.startswith(base+'/'):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route);m=ctx.new_page();m.on('pageerror',lambda e:errors.append(str(e)));m.goto(master);m.locator('#preview-banner').wait_for(state='visible')
  m.get_by_role('button',name='Personaggi',exact=True).click();m.get_by_role('button',name='Carica 7 PG dimostrativi').click();m.get_by_text('Gruppo · 7/7').wait_for();m.get_by_role('button',name='Account',exact=True).click()
  for i in [1,2]:
   m.get_by_label('UID account',exact=True).first.fill('local-test-'+str(i));m.once('dialog',lambda d:d.accept());m.get_by_role('button',name='Associa',exact=True).first.click();m.get_by_text(f'Associazioni · {i}/7').wait_for()
  check('two associations',True)
  a=ctx.new_page();b=ctx.new_page()
  for p,uid in [(a,'local-test-1'),(b,'local-test-2')]:
   p.on('pageerror',lambda e:errors.append(str(e)));p.goto(lab);p.locator('#uid').fill(uid);p.get_by_role('button',name='Simula identità').click();p.get_by_text('Personaggio associato.').wait_for()
  m.get_by_role('button',name='Messaggi',exact=True).click()
  def send(to,text):
   m.get_by_label('Destinatario').select_option(to);m.get_by_label('Testo messaggio').fill(text);m.once('dialog',lambda d:d.accept());m.get_by_role('button',name='Invia',exact=True).click();m.get_by_text('Comunicazione confermata.').wait_for()
  send('demo-1','Segreto soltanto A');a.get_by_text('Segreto soltanto A').wait_for();check('private isolation',b.get_by_text('Segreto soltanto A').count()==0)
  send('all','Broadcast di prova');a.get_by_text('Broadcast di prova').wait_for();b.get_by_text('Broadcast di prova').wait_for();check('broadcast to both',True)
  a.locator('article').filter(has_text='Segreto soltanto A').get_by_role('button',name='Ho preso visione').click();m.get_by_text('PG 1 · Presa visione',exact=True).wait_for();check('receipt visible in Master',True)
  m.get_by_role('button',name='Archivio',exact=True).click();
  with tempfile.TemporaryDirectory() as td:
   with m.expect_download() as downloaded:m.get_by_role('button',name='Esporta backup JSON').click()
   saved=Path(td)/'backup.json';downloaded.value.save_as(saved);backup=json.loads(saved.read_text());check('backup v4 includes receipt',backup['backupVersion']==4 and any(x['read'] for x in backup['archive']['inboxes']['demo-1'].values()))
  m.get_by_role('button',name='Account',exact=True).click();m.once('dialog',lambda d:d.accept());m.get_by_role('button',name='Revoca associazione').first.click();a.get_by_text('Account autenticato, nessun personaggio associato.').wait_for();check('revocation removes displayed mail',a.get_by_text('Segreto soltanto A').count()==0)
  check('no external calls',not external);check('no uncaught page errors',not errors);ctx.close();browser.close()
finally:server.shutdown();server.server_close()
print(f'{len(checks)}/{len(checks)} browser checks passed')
