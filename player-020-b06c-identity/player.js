import {firebaseConfig,masterUid} from '../alpha-020-b06c-rc/js/firebase-config.js';
import {createIdentityReader} from '../alpha-020-b06c-rc/js/identity-reader.js';
import {validUid,DEMO_UID} from '../alpha-020-b06c-rc/js/bindings.js';
const $=id=>document.getElementById(id);
const labels={'signed-out':'Accesso richiesto.',connecting:'Connessione in corso…',loading:'Identità in verifica…',offline:'Offline: identità non disponibile.',unbound:'Account autenticato, nessun personaggio associato.',denied:'Accesso negato o associazione non valida.',unauthorized:'Account non autorizzato.',bound:'Personaggio associato.'};
const render=s=>{$('status').textContent=labels[s.status]??'Identità non disponibile.';$('profile').textContent=s.character?`${s.character.name}\nLivello ${s.character.level}\nID: ${s.character.id}`:'';};
async function main(){
 if(location.origin!=='https://mickylink7.github.io'||!['/nightmares-master/player-020-b06c-identity/','/nightmares-master/player-020-b06c-identity/index.html'].includes(location.pathname)||location.search!=='')throw Error('ORIGIN');
 if(firebaseConfig?.projectId!=='nightmares-companion'||firebaseConfig.databaseURL!=='https://nightmares-companion-default-rtdb.europe-west1.firebasedatabase.app'||!/^AIza[A-Za-z0-9_-]{35}$/.test(firebaseConfig.apiKey))throw Error('CONFIG');
 const base='https://www.gstatic.com/firebasejs/13.4.0/';const [{initializeApp},a,d]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
 d.forceWebSockets();const app=initializeApp(firebaseConfig,'player-identity-b06c'),auth=a.initializeAuth(app,{persistence:a.browserSessionPersistence}),db=d.getDatabase(app),reader=createIdentityReader(d,db,auth,render);
 function clear(){reader.stop();$('password').value='';$('login').hidden=false;$('logout').hidden=true;}
 a.onAuthStateChanged(auth,async user=>{clear();if(!user)return;if(user.uid===masterUid||(!validUid(user.uid)&&user.uid!==DEMO_UID)){try{await a.signOut(auth);}finally{render({status:'unauthorized'});}return;}$('login').hidden=true;$('logout').hidden=false;reader.start();},()=>{clear();$('submit').disabled=true;render({status:'denied'});});
 $('login').onsubmit=async e=>{e.preventDefault();$('submit').disabled=true;try{await a.signInWithEmailAndPassword(auth,$('email').value.trim(),$('password').value);}catch{$('status').textContent='Accesso non riuscito.';}finally{$('password').value='';$('submit').disabled=false;}};
 $('logout').onclick=async()=>{reader.stop();$('logout').disabled=true;try{await a.signOut(auth);$('email').value='';}catch{clear();$('submit').disabled=true;$('status').textContent='Disconnessione non confermata: chiudi la scheda.';}finally{$('logout').disabled=false;}};
 $('submit').disabled=false;render({status:'signed-out'});
}
main().catch(()=>{$('submit').disabled=true;$('status').textContent='Ambiente non autorizzato o non disponibile. Non inserire credenziali.';});
