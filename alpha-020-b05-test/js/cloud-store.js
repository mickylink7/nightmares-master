import {createMessaging} from './message-service.js';
import {firebaseConfig,masterUid} from './firebase-config.js';
import {readState,transition} from './transaction.js';
const base='https://www.gstatic.com/firebasejs/13.4.0/';
export const PATH='campaignTest/v1/master';
export async function connect(onSession,onState,onConnection,onError,onMail=()=>{}){
 if(location.origin!=='https://mickylink7.github.io'||!['/nightmares-master/alpha-020-b05-test/','/nightmares-master/alpha-020-b05-test/index.html'].includes(location.pathname))throw Error('Origine non autorizzata');
 return createCloud(onSession,onState,onConnection,onError,()=>Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]),firebaseConfig,masterUid,onMail);
}
// Dependency-injected for deterministic tests; real entry point checks origin and project.
export async function createCloud(onSession,onState,onConnection,onError,loadSdk,firebaseConfig,masterUid,onMail=null){
 if(!firebaseConfig||firebaseConfig.projectId!=='nightmares-companion'||firebaseConfig.databaseURL!=='https://nightmares-companion-default-rtdb.europe-west1.firebasedatabase.app'||!/^AIza[A-Za-z0-9_-]{35}$/.test(firebaseConfig.apiKey)||masterUid!=='cxGyYjPzcqdTcDN1PrTHWDSlete2')throw Error('Configurazione non predisposta');
 const [{initializeApp},a,d]=await loadSdk();
 d.forceWebSockets();
 const app=initializeApp(firebaseConfig,'master-companion-b05-test'),auth=a.initializeAuth(app,{persistence:a.browserSessionPersistence}),db=d.getDatabase(app),target=d.ref(db,PATH);
 const mail=onMail?createMessaging(d,db,auth,'master',onMail,onError):null;
 let stops=[],generation=0,online=false,loaded=false,clockReady=false,offset=0;
 function availability(){onConnection(online&&loaded&&clockReady);}
 function clear(){generation++;mail?.stop();for(const stop of stops)stop();stops=[];online=loaded=clockReady=false;offset=0;onConnection(false);onSession(false);}
 a.onAuthStateChanged(auth,async user=>{
  clear();const g=generation;if(!user)return;
  if(user.uid!==masterUid){onError('Account non autorizzato.');try{await a.signOut(auth);}catch{onError('Accesso negato. Chiudi la scheda.');}return;}
  onSession(true);mail?.start();
  const denied=()=>{if(g===generation){loaded=false;availability();onError('Dati non disponibili o autorizzazione negata.');}};
  stops.push(d.onValue(d.ref(db,'.info/connected'),s=>{if(g===generation){online=s.val()===true;availability();}},denied));
  stops.push(d.onValue(d.ref(db,'.info/serverTimeOffset'),s=>{if(g===generation){clockReady=typeof s.val()==='number'&&Number.isFinite(s.val());offset=clockReady?s.val():0;availability();}},denied));
  stops.push(d.onValue(target,s=>{if(g===generation){try{onState(readState(s.val()));loaded=true;availability();}catch{denied();}}},denied));
 },()=>{clear();onError('Sessione non verificabile.');});
 return {
  sendMessage:(box,text)=>{if(!mail)throw Error('NOT_READY');return mail.send(box,text);},
  now:()=>Math.round(Date.now()+offset),
  login:async(email,password)=>{const c=await a.signInWithEmailAndPassword(auth,email,password);if(c.user.uid!==masterUid){await a.signOut(auth);throw Error('Account non autorizzato');}},
  logout:()=>a.signOut(auth),
  submit:async(expected,commands)=>{
   if(auth.currentUser?.uid!==masterUid||!online||!loaded||!clockReady)throw Error('NOT_READY');
   const g=generation;
   // get() before transaction primes cache; revision mismatch is never silently rebased.
   const first=await d.get(target);if(g!==generation||!online)throw Error('NOT_READY');
   if(readState(first.val()).revision!==expected)throw Error('REVISION_CONFLICT');
   let reason='TRANSACTION_ABORTED';
   const result=await d.runTransaction(target,raw=>{try{if(g!==generation||!online||!loaded||!clockReady)throw Error('NOT_READY');return transition(raw,expected,commands);}catch(e){reason=e.message;return undefined;}},{applyLocally:false});
   if(g!==generation)throw Error('NOT_READY');
   if(!result.committed)throw Error(reason);
   return readState(result.snapshot.val());
  }
 };
}
