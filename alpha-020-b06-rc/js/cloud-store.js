import {firebaseConfig,masterUid} from './firebase-config.js';
import {readState} from './transaction.js';
import {MASTER_PATH,CLOUD_APP_NAME,resolveEnvironment} from './environment.js';
const base='https://www.gstatic.com/firebasejs/13.4.0/';
export const PATH=MASTER_PATH;
export async function connect(onSession,onState,onConnection,onError){
 if(resolveEnvironment(location)!=='campaign')throw Error('Origine non autorizzata');
 return createCloud(onSession,onState,onConnection,onError,()=>Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]),firebaseConfig,masterUid);
}
// Deliberately read-only: real writes are not enabled before backup/restore acceptance.
export async function createCloud(onSession,onState,onConnection,onError,loadSdk,config,uid){
 if(!config||config.projectId!=='nightmares-companion'||config.databaseURL!=='https://nightmares-companion-default-rtdb.europe-west1.firebasedatabase.app'||!/^AIza[A-Za-z0-9_-]{35}$/.test(config.apiKey)||uid!==masterUid)throw Error('Configurazione non predisposta');
 const [{initializeApp},a,d]=await loadSdk();
 d.forceWebSockets();
 const app=initializeApp(config,CLOUD_APP_NAME),auth=a.initializeAuth(app,{persistence:a.browserSessionPersistence}),db=d.getDatabase(app);
 let stops=[],generation=0,online=false,loaded=false,clockReady=false,offset=0;
 function availability(){onConnection(online&&loaded&&clockReady);}
 function clear(){generation++;for(const stop of stops)stop();stops=[];online=loaded=clockReady=false;offset=0;onConnection(false);onSession(false);}
 a.onAuthStateChanged(auth,async user=>{
  clear();const g=generation;if(!user)return;
  if(user.uid!==uid){onError('Account non autorizzato.');try{await a.signOut(auth);}catch{onError('Accesso negato. Chiudi la scheda.');}return;}
  onSession(true);
  const denied=()=>{if(g===generation){clear();onError('Archivio reale non disponibile o autorizzazione negata.');try{a.signOut(auth).catch(()=>onError('Disconnessione non confermata: chiudi la scheda.'));}catch{onError('Disconnessione non confermata: chiudi la scheda.');}}};
  // No references to campaignTest or inboxes are created by this adapter.
  stops.push(d.onValue(d.ref(db,'.info/connected'),s=>{if(g===generation){online=s.val()===true;availability();}},denied));
  stops.push(d.onValue(d.ref(db,'.info/serverTimeOffset'),s=>{if(g===generation){clockReady=typeof s.val()==='number'&&Number.isFinite(s.val());offset=clockReady?s.val():0;availability();}},denied));
  stops.push(d.onValue(d.ref(db,MASTER_PATH),s=>{if(g===generation){try{onState(readState(s.val()));loaded=true;availability();}catch{denied();}}},denied));
 },()=>{clear();onError('Sessione non verificabile.');});
 return {
  now:()=>Math.round(Date.now()+offset),
  login:async(email,password)=>{const c=await a.signInWithEmailAndPassword(auth,email,password);if(c.user.uid!==uid){await a.signOut(auth);throw Error('Account non autorizzato');}},
  logout:()=>a.signOut(auth),
  submit:async()=>{throw Error('ARCHIVE_READ_ONLY');},
  sendMessage:async()=>{throw Error('COMMUNICATIONS_DISABLED');}
 };
}
