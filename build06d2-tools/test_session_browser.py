"""Optional local-only UI check. Uses isolated storage and seven fictitious identities."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import shutil,os
root=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
master=base+'/alpha-020-b06d2-rc/?preview=1';lab=base+'/player-020-b06d2-lab/?preview=1';key='nightmares-master-b06d2-preview-v1'
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),headless=True,chromium_sandbox=True);ctx=browser.new_context();errors=[];external=[]
  def route(r):
   if r.request.url.startswith(base+'/'):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route);m=ctx.new_page();m.on('pageerror',lambda e:errors.append(str(e)));m.goto(master);m.locator('#preview-banner').wait_for(state='visible')
  # Compute numeric labels with the current browser's Italian locale data.
  thousand,five_thousand=m.evaluate("() => [1000,5000].map(n => n.toLocaleString('it-IT'))")
  m.get_by_role('button',name='Personaggi',exact=True).click();m.get_by_role('button',name='Carica 7 PG dimostrativi').click();m.get_by_text('Gruppo · 7/7').wait_for();m.get_by_role('button',name='Account',exact=True).click()
  for i in range(1,8):
   m.get_by_label('UID account',exact=True).first.fill('local-test-'+str(i));m.once('dialog',lambda d:d.accept());m.get_by_role('button',name='Associa',exact=True).first.click();m.get_by_text(f'Associazioni · {i}/7').wait_for()
  players=[]
  for i in range(1,8):
   p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(lab);p.locator('#uid').fill('local-test-'+str(i));p.get_by_role('button',name='Simula identità').click();p.get_by_text('Personaggio associato.').wait_for();players.append(p)
  m.get_by_role('button',name='Sessione',exact=True).click();m.get_by_role('button',name='Apri lobby').click();m.get_by_text('Lobby aperta.',exact=True).wait_for()
  for p in players[:4]:p.get_by_role('button',name='PARTECIPA').click();p.get_by_text('Partecipazione confermata. In attesa del Master.').wait_for()
  m.get_by_text('Presenze · 4/7').wait_for();assert m.get_by_role('button',name='Avvia sessione').is_disabled()
  players[4].get_by_role('button',name='PARTECIPA').click();m.get_by_text('Presenze · 5/7').wait_for();m.get_by_role('button',name='Avvia sessione').click();m.get_by_text('Sessione avviata.').wait_for();players[5].get_by_text('Sessione in corso. Non partecipante.').wait_for()
  assert not players[5].get_by_role('button',name='PARTECIPA').count();m.get_by_role('button',name='Concludi sessione').click();m.get_by_label('EXP complessivi').fill('5003');m.get_by_text(f'Distribuiti: {five_thousand} EXP · Resto non assegnato: 3 EXP').wait_for();m.once('dialog',lambda d:d.accept());m.get_by_role('button',name='Conferma e archivia').click()
  for p in players[:5]:p.get_by_role('dialog').wait_for(state='visible');p.get_by_role('button',name='Ho capito').click();p.get_by_text(f'Livello 1 · {thousand} EXP / {thousand} per il prossimo livello').wait_for()
  for p in players[5:]:p.get_by_text(f'Livello 1 · 0 EXP / {thousand} per il prossimo livello').wait_for();assert not p.get_by_role('dialog').is_visible()
  s=m.evaluate(f'JSON.parse(localStorage.getItem({key!r}))');assert 'current' not in s;assert len(s['sessions'])==1;assert sum(s['progress'][f'demo-{i}']['xp'] for i in range(1,8))==5000
  assert not external and not errors,(external,errors);ctx.close();browser.close();print('Shared-session UI check PASS')
finally:server.shutdown();server.server_close()
