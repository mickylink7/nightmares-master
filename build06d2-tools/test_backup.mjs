import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBackup,verifyBackup,parseBackup,validateArchive,archiveSummary,restoreTransition,canonical,MAX_BACKUP_BYTES} from '../alpha-020-b06d2-rc/js/backup.js';
import {transition} from '../alpha-020-b06d2-rc/js/transaction.js';
import {xpTotal} from '../alpha-020-b06d2-rc/js/session-domain.js';
import {createCloud} from '../alpha-020-b06d2-rc/js/cloud-store.js';
import {firebaseConfig,masterUid} from '../alpha-020-b06d2-rc/js/firebase-config.js';
import {MASTER_PATH,PREVIEW_KEY} from '../alpha-020-b06d2-rc/js/environment.js';
const empty=validateArchive(null),time=1700000000000;
function fixture(){let s=transition(null,0,Array.from({length:7},(_,i)=>({type:'ADD_PLAYER',id:'pg-'+i,name:'PG '+i})));s=transition(s,1,[{type:'OPEN_LOBBY',id:'s-1',title:'Test',at:10},{type:'ATTENDANCE',id:'s-1',present:['pg-0','pg-1','pg-2','pg-3','pg-4']},{type:'START',id:'s-1',at:20}]);return transition(s,2,[{type:'FINALIZE',id:'s-1',at:30,totalXp:503}]);}
const sample=fixture();
const copy=()=>structuredClone(sample);
const backup=(env='preview',state=sample)=>makeBackup(state,env,time);
test('closed archive roundtrip with exact XP ledger and digest',async()=>{const b=await backup();assert.deepEqual(await parseBackup(JSON.stringify(b),'preview'),b);assert.equal(xpTotal(b.archive,'pg-0'),100);assert.equal(xpTotal(b.archive,'pg-6'),0);assert.equal(b.archive.sessions['s-1'].remainder,3);assert.equal(b.sha256.length,64);});
test('empty archive roundtrip and RTDB omitted maps',async()=>{const b=await backup('campaign',null);assert.deepEqual(b.archive,empty);assert.deepEqual(validateArchive({schemaVersion:1,revision:1}),{...empty,revision:1});});
test('archive summary',()=>assert.deepEqual(archiveSummary(sample),{revision:3,players:7,activePlayers:7,sessions:1,closed:1,current:null}));
test('metadata and reformatting',async()=>{const b=await backup();const reversed=Object.fromEntries(Object.entries(b).reverse());assert.deepEqual(await parseBackup(JSON.stringify(reversed,null,4),'preview'),b);assert.equal(b.exportedAt,new Date(time).toISOString());});
test('reject wrong environment both directions',async()=>{await assert.rejects(verifyBackup(await backup(),'campaign'),/ENVIRONMENT_MISMATCH/);await assert.rejects(verifyBackup(await backup('campaign'),'preview'),/ENVIRONMENT_MISMATCH/);});
test('reject digest altered',async()=>{const b=await backup();b.archive.players['pg-0'].name='Alterato';await assert.rejects(verifyBackup(b,'preview'),/DIGEST_MISMATCH/);});
test('reject metadata tamper',async()=>{const b=await backup();b.environment='campaign';await assert.rejects(verifyBackup(b,'campaign'),/DIGEST_MISMATCH/);});
test('reject future format, extra fields and bad JSON',async()=>{let b=await backup();await assert.rejects(verifyBackup({...b,backupVersion:5},'preview'),/BACKUP_VERSION/);await assert.rejects(verifyBackup({...b,password:'secret'},'preview'),/INVALID_SCHEMA/);await assert.rejects(parseBackup('{oops','preview'),/INVALID_JSON/);});
test('reject excessive file',async()=>{await assert.rejects(parseBackup(' '.repeat(MAX_BACKUP_BYTES+1),'preview'),/BACKUP_TOO_LARGE/);});
for(const [name,mutate] of [
 ['negative XP',s=>s.players['pg-0'].baseXp=-1],['unknown player',s=>s.sessions['s-1'].attendance['pg-99']=true],['wrong award',s=>s.sessions['s-1'].awards['pg-0']=101],['wrong remainder',s=>s.sessions['s-1'].remainder=0],['missing award',s=>delete s.sessions['s-1'].awards['pg-0']],['wrong duration',s=>s.sessions['s-1'].durationMs=11],['bad quorum',s=>delete s.sessions['s-1'].startedWith['pg-0']],['duplicate current id',s=>s.current={...s.sessions['s-1'],state:'lobby'}],['XP overflow',s=>s.players['pg-0'].baseXp=Number.MAX_SAFE_INTEGER],['numeric RTDB ID',s=>s.players['0']={name:'N',active:false,baseXp:0,level:1}],['prototype key',s=>Object.defineProperty(s.players,'__proto__',{value:{},enumerable:true})],['unknown archive field',s=>s.token='secret'],['revision zero with data',s=>s.revision=0],['eight active players',s=>s.players.extra={name:'N',active:true,baseXp:0,level:1}],['wrong session key',s=>s.sessions['s-1'].id='s-2']]){
 test('reject '+name,()=>{const s=copy();mutate(s);assert.throws(()=>validateArchive(s));});
}
test('restore replaces and never adds XP; monotonically advances destination revision',()=>{let old=copy();old.revision=20;let restored=restoreTransition(old,old,sample);assert.equal(restored.revision,21);assert.equal(xpTotal(restored,'pg-0'),100);restored=restoreTransition(restored,restored,sample);assert.equal(restored.revision,22);assert.equal(xpTotal(restored,'pg-0'),100);});
test('restore empty backup removes roster and history without deletion of revision',()=>{const next=restoreTransition(sample,sample,empty);assert.deepEqual(next,{...empty,revision:4});});
test('restore stale revision or same revision with changed content denied',()=>{assert.throws(()=>restoreTransition(sample,{...sample,revision:2},empty),/REVISION_CONFLICT/);const other=copy();other.players['pg-0'].level=2;assert.throws(()=>restoreTransition(other,sample,empty),/REVISION_CONFLICT/);});
test('destination open session blocks restore; active backup can be restored locally',async()=>{const open=transition(sample,3,[{type:'OPEN_LOBBY',id:'s-2',title:'Nuova',at:40}]);assert.throws(()=>restoreTransition(open,open,sample),/RESTORE_SESSION_OPEN/);const b=await backup('preview',open);assert.equal(restoreTransition(sample,sample,b.archive).current.id,'s-2');});
test('cancelled session and omitted empty attendance normalize correctly',()=>{let s=transition(sample,3,[{type:'OPEN_LOBBY',id:'s-2',title:'Nuova',at:40},{type:'CANCEL_LOBBY',id:'s-2',at:41}]);delete s.sessions['s-2'].attendance;assert.deepEqual(validateArchive(s).sessions['s-2'].attendance,{});});
test('revision overflow denied',()=>{const s={...sample,revision:Number.MAX_SAFE_INTEGER};assert.throws(()=>restoreTransition(s,s,sample),/REVISION_OVERFLOW/);});
// Cloud fake deliberately models server denial and conflict separately. No live Firebase access.
async function cloud(){let authChanged,raw=null,denied=false,conflict=false,tx=0;const auth={currentUser:null},listeners=new Map();const a={initializeAuth:()=>auth,onAuthStateChanged:(_,fn)=>authChanged=fn,signInWithEmailAndPassword:async()=>({user:auth.currentUser}),signOut:async()=>{auth.currentUser=null;await authChanged(null);}};const snap=()=>({val:()=>structuredClone(raw)});const d={forceWebSockets(){},getDatabase:()=>({}),ref:(_,p)=>p,onValue:(p,fn)=>{listeners.set(p,fn);return()=>listeners.delete(p);},get:async p=>{assert.equal(p,MASTER_PATH);return snap();},runTransaction:async(p,fn,opt)=>{tx++;assert.equal(p,MASTER_PATH);assert.equal(opt.applyLocally,false);if(denied)throw Error('PERMISSION_DENIED');if(conflict)raw={schemaVersion:1,revision:1};const next=fn(structuredClone(raw));if(next===undefined)return {committed:false,snapshot:snap()};raw=next;return {committed:true,snapshot:snap()};}};const api=await createCloud(()=>{},()=>{},()=>{},()=>{},async()=>[{initializeApp:()=>({})},a,d],firebaseConfig,masterUid);return {api,async login(){auth.currentUser={uid:masterUid};await authChanged(auth.currentUser);listeners.get('.info/connected')({val:()=>true});listeners.get('.info/serverTimeOffset')({val:()=>0});listeners.get(MASTER_PATH)(snap());},offline(){listeners.get('.info/connected')({val:()=>false});},deny(){denied=true;},conflict(){conflict=true;},raw:()=>raw,tx:()=>tx};}
test('cloud snapshot and valid restore use exact master path, no optimistic commit',async()=>{const m=await cloud();await m.login();assert.deepEqual(await m.api.snapshot(),empty);const next=await m.api.restore(empty,await backup('campaign'));assert.equal(next.revision,1);assert.equal(xpTotal(next,'pg-0'),100);assert.equal(m.tx(),1);});
test('cloud rejects unauthenticated and disconnected operations',async()=>{const m=await cloud();await assert.rejects(m.api.snapshot(),/NOT_READY/);await m.login();m.offline();await assert.rejects(m.api.restore(empty,await backup('campaign')),/NOT_READY/);assert.equal(m.tx(),0);});
test('cloud denies preview and active session backups before transaction',async()=>{const m=await cloud();await m.login();await assert.rejects(m.api.restore(empty,await backup()),/ENVIRONMENT_MISMATCH/);const open=transition(sample,3,[{type:'OPEN_LOBBY',id:'s-2',title:'Nuova',at:40}]);await assert.rejects(m.api.restore(empty,await backup('campaign',open)),/RESTORE_SOURCE_SESSION_OPEN/);assert.equal(m.tx(),0);});
test('cloud rules denial does not report restore',async()=>{const m=await cloud();await m.login();m.deny();await assert.rejects(m.api.restore(empty,await backup('campaign')),/PERMISSION_DENIED/);assert.equal(m.raw(),null);});
test('cloud concurrent update aborts transaction without overwrite',async()=>{const m=await cloud();await m.login();m.conflict();await assert.rejects(m.api.restore(empty,await backup('campaign')),/REVISION_CONFLICT/);assert.deepEqual(m.raw(),{schemaVersion:1,revision:1});});
test('preview restore locked, wrong environment rejected, old key preserved',async()=>{
 const {previewStore,openPreviewArchive}=await import('../alpha-020-b06d2-rc/js/preview-store.js');
 const old='nightmares-master-b06-preview-v1', data=new Map([[old,'sentinel']]),lock=[];
 const globals={
  location:new URL('http://localhost:8000/alpha-020-b06d2-rc/?preview=1'),
  localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},
  BroadcastChannel:class {addEventListener(){} postMessage(){}},
  navigator:{locks:{request:(k,f)=>{lock.push(k);return Promise.resolve().then(f);}}},
 };
 let state=validateArchive(null);
 const makeArchive=()=>openPreviewArchive(async change=>{
  if(change) state=validateArchive(change(structuredClone(state)));
  return structuredClone(state);
 });
 const previous=Object.fromEntries(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 try{
  for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
  const store=previewStore(()=>{},()=>{},()=>{},makeArchive);
  assert.deepEqual(await store.snapshot(),empty);
  await assert.rejects(store.restore(empty,await backup('campaign')),/ENVIRONMENT_MISMATCH/);
  const restored=await store.restore(empty,await backup());
  assert.equal(restored.revision,1);assert.equal(data.get(old),'sentinel');
  assert.equal(JSON.parse(data.get(PREVIEW_KEY)).revision,1);
  await assert.rejects(store.restore(empty,await backup()),/REVISION_CONFLICT/);
  assert.deepEqual(lock,[PREVIEW_KEY,PREVIEW_KEY]);
 }finally{
  for(const [k,d] of Object.entries(previous)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}
 }
});
