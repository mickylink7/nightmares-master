"""Generate 06D2 candidate from the exact reviewed 06D1 rules. Never deploy."""
import argparse,copy,hashlib,json
from pathlib import Path
MASTER='cxGyYjPzcqdTcDN1PrTHWDSlete2'
BASELINE='69a4fcdb552f6f84353c361415ee728706597a2363317017eed4b494769fec1c'
def canonical(r):return json.dumps(r,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode('utf-8')
def generate(current):
 if hashlib.sha256(canonical(current)).hexdigest()!=BASELINE:raise ValueError('06D1 baseline mismatch: no output written')
 candidate=copy.deepcopy(current);m=candidate['rules']['campaign']['v1']['master']
 # Master is a trusted writer; application handles state transitions and full ledger invariants.
 m['.write']=f"auth != null && auth.uid === '{MASTER}' && newData.exists()"
 m['.validate']+=" && newData.child('current').exists() === newData.child('invites').exists() && (!newData.child('current').exists() || newData.child('progress').exists())"
 own=m['inboxes']['$pg']['.read'];root="root.child('campaign/v1/master')";after='newData.parent().parent().parent()'
 safe=lambda var:f"{var}.matches(/^[A-Za-z0-9_-]{{1,80}}$/) && !{var}.matches(/^[0-9]+$/) && {var} !== '__proto__' && {var} !== 'prototype' && {var} !== 'constructor'"
 integer=lambda n:f"newData.isNumber() && newData.val() % 1 == 0 && newData.val() >= {n} && newData.val() <= 9007199254740991"
 m['current']={'.validate':"newData.hasChildren(['id','title','state','openedAt']) && (newData.child('state').val() === 'lobby' || (newData.child('state').val() === 'active' && newData.hasChildren(['startedAt','startedWith','attendance'])))"}
 m['invites']={'.validate':'newData.hasChildren()','$pg':{'.read':own,'.validate':safe('$pg')+" && newData.hasChildren() && newData.parent().parent().child('players').child($pg).child('active').val() === true && newData.parent().parent().child('owners').child($pg).exists()",'$sid':{
 '.validate':safe('$sid')+f" && newData.hasChildren(['title','openedAt','state','joined']) && {after}.child('current/id').val() === $sid && newData.child('title').val() === {after}.child('current/title').val() && newData.child('openedAt').val() === {after}.child('current/openedAt').val() && newData.child('state').val() === {after}.child('current/state').val() && ((newData.child('state').val() === 'lobby' && !newData.child('startedAt').exists()) || (newData.child('state').val() === 'active' && newData.child('startedAt').exists() && newData.child('startedAt').val() === {after}.child('current/startedAt').val()))",
 'title':{'.validate':'newData.isString() && newData.val().length > 0 && newData.val().length <= 120'},'openedAt':{'.validate':integer(1)},'startedAt':{'.validate':integer(1)},'state':{'.validate':"newData.val() === 'lobby' || newData.val() === 'active'"},'joined':{'.validate':'newData.isBoolean()','.write':own+f" && {root}.child('current/id').val() === $sid && {root}.child('current/state').val() === 'lobby' && data.parent().child('state').val() === 'lobby' && data.exists() && data.val() === false && newData.val() === true"},'$other':{'.validate':False}}}}
 m['progress']={'.validate':'newData.hasChildren()','$pg':{'.read':own,'.validate':safe('$pg')+" && newData.hasChildren(['xp','level']) && newData.parent().parent().child('players').child($pg).exists() && newData.child('level').val() === newData.parent().parent().child('players').child($pg).child('level').val()",'xp':{'.validate':integer(0)},'level':{'.validate':integer(1)},'$other':{'.validate':False}}}
 return candidate
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('current',type=Path);p.add_argument('candidate',type=Path);a=p.parse_args()
 if a.current.resolve()==a.candidate.resolve() or a.candidate.exists():raise SystemExit('Choose a fresh separate candidate path')
 try:
  candidate=generate(json.loads(a.current.read_text(encoding='utf-8-sig')))
  with a.candidate.open('x',encoding='utf-8') as f:json.dump(candidate,f,ensure_ascii=False,indent=2);f.write('\n')
 except (ValueError,OSError) as exc:raise SystemExit(str(exc))
 print('06D2 candidate generated. NOT DEPLOYED.')
