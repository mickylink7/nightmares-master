import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveEnvironment,MASTER_PATH,PREVIEW_KEY,CLOUD_APP_NAME} from '../alpha-020-b06d2-rc/js/environment.js';
import {createCloud} from '../alpha-020-b06d2-rc/js/cloud-store.js';
import {firebaseConfig,masterUid} from '../alpha-020-b06d2-rc/js/firebase-config.js';
import {transition} from '../alpha-020-b06d2-rc/js/transaction.js';
import {xpTotal} from '../alpha-020-b06d2-rc/js/session-domain.js';
const hosted='https://mickylink7.github.io/nightmares-master/alpha-020-b06d2-rc/';
const local='http://localhost:8000/alpha-020-b06d2-rc/';
for(const [url,want] of [[hosted,'campaign'],[hosted+'index.html','campaign'],[hosted+'?preview=1','blocked'],[hosted+'?path=campaignTest/v1','blocked'],[local+'?preview=1','preview'],[local+'index.html?preview=1','preview'],['http://127.0.0.1:8000/alpha-020-b06d2-rc/?preview=1','preview'],['http://[::1]:8000/alpha-020-b06d2-rc/?preview=1','preview'],[local,'blocked'],[local+'?preview=1&path=campaign/v1','blocked'],[local.replace('localhost','example.com')+'?preview=1','blocked'],[hosted.replace('https:','http:'),'blocked'],[hosted.replace('alpha-020-b06d2-rc','alpha-020-b05-test'),'blocked'],['https://evil.example/nightmares-master/alpha-020-b06d2-rc/','blocked'],[hosted.replace('mickylink7.github.io','mickylink7.github.io.example.com'),'blocked']]){
 test('environment '+url,()=>assert.equal(resolveEnvironment(new URL(url)),want));
}
test('isolated namespaces',()=>{assert.equal(MASTER_PATH,'campaign/v1/master');assert.notEqual(PREVIEW_KEY,'nightmares-master-b04-preview-v1');assert.notEqual(CLOUD_APP_NAME,'master-companion-b05-test');});
async function mock(){
 let authChanged,authError; const auth={currentUser:null}; const paths=[],listeners=new Map(),events=[],unsub=[];
 const a={browserSessionPersistence:'session',initializeAuth:()=>auth,onAuthStateChanged:(_,fn,err)=>{authChanged=fn;authError=err;},signInWithEmailAndPassword:async()=>({user:auth.currentUser}),signOut:async()=>{auth.currentUser=null;await authChanged(null);}};
 const d={forceWebSockets(){},getDatabase:()=>({}),ref:(_,path)=>{paths.push(path);return path;},onValue:(p,fn,err)=>{listeners.set(p,{fn,err});return()=>{unsub.push(p);listeners.delete(p);};}};
 const load=async()=>[{initializeApp:(_,name)=>{assert.equal(name,CLOUD_APP_NAME);return {}; }},a,d];
 const api=await createCloud(v=>events.push(['session',v]),v=>events.push(['state',v]),v=>events.push(['ready',v]),v=>events.push(['error',v]),load,firebaseConfig,masterUid);
 return {api,paths,listeners,events,unsub,async authenticate(uid){auth.currentUser=uid?{uid}:null;await authChanged(auth.currentUser);},emit(path,v){listeners.get(path).fn({val:()=>v});},authError:()=>authError()};
}
test('no database references until authorized Master',async()=>{const m=await mock();assert.deepEqual(m.paths,[]);await m.authenticate('player-test');assert.deepEqual(m.paths,[]);assert.ok(m.events.some(e=>e[0]==='error'));});
test('Master subscribes only to real aggregate and connection metadata',async()=>{const m=await mock();await m.authenticate(masterUid);assert.deepEqual(m.paths,['.info/connected','.info/serverTimeOffset',MASTER_PATH]);m.emit('.info/connected',true);m.emit('.info/serverTimeOffset',0);assert.notDeepEqual(m.events.at(-1),['ready',true]);m.emit(MASTER_PATH,null);assert.deepEqual(m.events.at(-1),['ready',true]);assert.deepEqual(m.events.find(e=>e[0]==='state')[1],{schemaVersion:1,players:{},sessions:{},revision:0});});
test('production session commands and obsolete message entrypoint fail closed',async()=>{const m=await mock();await m.authenticate(masterUid);await assert.rejects(m.api.submit(0,[{type:'OPEN_LOBBY'}]),/ARCHIVE_READ_ONLY/);await assert.rejects(m.api.sendMessage('demo-1','text'),/COMMUNICATIONS_DISABLED/);});
test('signout removes listeners; late callbacks ignored',async()=>{const m=await mock();await m.authenticate(masterUid);const late=m.listeners.get(MASTER_PATH).fn;await m.api.logout();const before=m.events.length;late({val:()=>null});assert.equal(m.events.length,before);assert.equal(m.listeners.size,0);assert.deepEqual(m.events.at(-1),['session',false]);});
test('permission denial clears session and subscriptions',async()=>{const m=await mock();await m.authenticate(masterUid);m.listeners.get(MASTER_PATH).err();assert.equal(m.listeners.size,0);assert.ok(m.events.some(e=>e[0]==='error'));assert.deepEqual(m.events.at(-1),['session',false]);});
test('invalid archive does not become an empty valid archive',async()=>{const m=await mock();await m.authenticate(masterUid);m.emit(MASTER_PATH,{schemaVersion:999});assert.equal(m.listeners.size,0);assert.ok(!m.events.some(e=>e[0]==='state'));});
test('reject invalid Firebase config before SDK initialization',async()=>{let called=false;await assert.rejects(createCloud(()=>{},()=>{},()=>{},()=>{},async()=>{called=true;}, {...firebaseConfig,projectId:'wrong'},masterUid),/Configurazione/);assert.equal(called,false);});
test('existing domain quorum/XP flow intact',()=>{let s=transition(null,0,Array.from({length:7},(_,i)=>({type:'ADD_PLAYER',id:'demo-'+i,name:'PG '+i})));s=transition(s,1,[{type:'OPEN_LOBBY',id:'s',title:'Test',at:10},{type:'ATTENDANCE',id:'s',present:['demo-0','demo-1','demo-2','demo-3','demo-4']}]);s=transition(s,2,[{type:'START',id:'s',at:20}]);s=transition(s,3,[{type:'FINALIZE',id:'s',at:30,totalXp:503}]);assert.equal(s.sessions.s.remainder,3);assert.equal(xpTotal(s,'demo-0'),100);assert.equal(xpTotal(s,'demo-6'),0);s=transition(s,4,[{type:'FINALIZE',id:'s',at:30,totalXp:503}]);assert.equal(xpTotal(s,'demo-0'),100);});

test('preview storage: isolated key, locked transactions, conflicts and invalid origin',async()=>{
 const {previewStore,openPreviewArchive}=await import('../alpha-020-b06d2-rc/js/preview-store.js');
 const {validateArchive}=await import('../alpha-020-b06d2-rc/js/backup.js');
 const prev='nightmares-master-b04-preview-v1', data=new Map([[prev,'baseline-sentinel']]),locks=[],listeners=[],channels=[];
 const globals={
  location:new URL(local+'?preview=1'),
  localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},
  BroadcastChannel:class {
   constructor(key){channels.push(key);}
   addEventListener(event,fn){listeners.push([event,fn]);}
   postMessage(){}
  },
  navigator:{locks:{request:(key,fn)=>{locks.push(key);return Promise.resolve().then(fn);}}},
 };
 const makeArchive=()=>openPreviewArchive(async change=>{
  const current=validateArchive(JSON.parse(globals.localStorage.getItem(PREVIEW_KEY)));
  return change ? validateArchive(change(current)) : current;
 });
 const original=Object.fromEntries(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 try{
  for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true});
  const states=[],connections=[],errors=[];const store=previewStore(s=>states.push(s),v=>connections.push(v),v=>errors.push(v),makeArchive);
  await store.snapshot();
  assert.equal(states[0].revision,0);assert.equal(connections[0],true);
  const next=await store.submit(0,[{type:'ADD_PLAYER',id:'demo-1',name:'PG 1'}]);
  assert.equal(next.revision,1);assert.equal(data.get(prev),'baseline-sentinel');assert.equal(JSON.parse(data.get(PREVIEW_KEY)).players['demo-1'].name,'PG 1');assert.deepEqual(locks,[PREVIEW_KEY]);
  await assert.rejects(store.submit(0,[{type:'ADD_PLAYER',id:'demo-2',name:'PG 2'}]),/REVISION_CONFLICT/);assert.equal(JSON.parse(data.get(PREVIEW_KEY)).revision,1);
  assert.deepEqual(channels,[PREVIEW_KEY]);assert.equal(listeners[0][0],'message');assert.equal(states.length,1);
  await listeners[0][1]();assert.equal(states.at(-1).revision,1);
  globalThis.location=new URL(hosted);assert.throws(()=>previewStore(()=>{},()=>{},()=>{},makeArchive),/Anteprima/);
  globalThis.location=new URL(local+'?preview=1');data.set(PREVIEW_KEY,'{broken');
  const broken=previewStore(()=>{},v=>connections.push(v),v=>errors.push(v),makeArchive);
  await assert.rejects(broken.snapshot());assert.equal(connections.at(-1),false);assert.equal(errors.length,1);
  await assert.rejects(broken.submit(0,[{type:'OPEN_LOBBY'}]));assert.equal(data.get(PREVIEW_KEY),'{broken');
 }finally{for(const [k,v] of Object.entries(original)){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}}
});
