// Solo autenticazione Master e stato connessione. Nessuna lettura o scrittura di dati campagna.
import { firebaseConfig, masterUid } from './firebase-config.js';
const base='https://www.gstatic.com/firebasejs/13.4.0/';
export async function connect(onSession,onConnection,onError){
 if(firebaseConfig.projectId!=='nightmares-companion'||firebaseConfig.databaseURL!=='https://nightmares-companion-default-rtdb.europe-west1.firebasedatabase.app'||!/^AIza[A-Za-z0-9_-]{35}$/.test(firebaseConfig.apiKey)||masterUid!=='cxGyYjPzcqdTcDN1PrTHWDSlete2')throw Error('Configurazione non valida');
 const [{initializeApp},a,d]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
 const app=initializeApp(firebaseConfig,'master-companion-alpha'),auth=a.initializeAuth(app,{persistence:a.browserSessionPersistence}),db=d.getDatabase(app);
 let stopConnection=()=>{},generation=0;
 function reset(){generation++;stopConnection();stopConnection=()=>{};onConnection(false);onSession(false);}
 a.onAuthStateChanged(auth,async user=>{
   reset();const token=generation;
   if(!user)return;
   if(user.uid!==masterUid){onError('Questo account non è autorizzato alla plancia del Master.');try{await a.signOut(auth)}catch{onError('Accesso negato. Chiudi questa sessione.')}return;}
   onSession(true);
   stopConnection=d.onValue(d.ref(db,'.info/connected'),s=>{if(token===generation)onConnection(s.val()===true);},()=>{if(token===generation)onConnection(false);});
 },()=>{reset();onError('Impossibile verificare la sessione.');});
 return {login:async(email,password)=>{const credential=await a.signInWithEmailAndPassword(auth,email,password);if(credential.user.uid!==masterUid){await a.signOut(auth);throw Error('Account non autorizzato');}},logout:()=>a.signOut(auth)};
}
