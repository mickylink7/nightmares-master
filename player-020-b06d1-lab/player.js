import {firebaseConfig,masterUid} from '../alpha-020-b06d1-rc/js/firebase-config.js';
import {createIdentityReader} from '../alpha-020-b06d1-rc/js/identity-reader.js';
import {createInboxReader} from '../alpha-020-b06d1-rc/js/inbox-reader.js';
import {validUid,DEMO_UID,ownCharacter} from '../alpha-020-b06d1-rc/js/bindings.js';
import {ownInbox,acknowledge} from '../alpha-020-b06d1-rc/js/messages.js';
import {validateArchive} from '../alpha-020-b06d1-rc/js/backup.js';
import {PREVIEW_KEY} from '../alpha-020-b06d1-rc/js/environment.js';
const $=id=>document.getElementById(id);
const labels={'signed-out':'Accesso richiesto.',connecting:'Connessione in corso…',loading:'Identità in verifica…',offline:'Offline: identità non disponibile.',unbound:'Account autenticato, nessun personaggio associato.',denied:'Accesso negato o associazione non valida.',unauthorized:'Account non autorizzato.',bound:'Personaggio associato.'};
let ack=null,renderEpoch=0;
function render(s){$('status').textContent=labels[s.status]??'Identità non disponibile.';$('profile').textContent=s.character?`${s.character.name}\nLivello ${s.character.level}\nID: ${s.character.id}`:'';}
function renderMail(s){const epoch=++renderEpoch;$('messages').replaceChildren();$('inbox').hidden=s.status==='idle';$('mail-status').textContent=s.status==='loading'?'Caricamento…':s.status==='denied'?'Casella non disponibile.':s.status==='ready'&&!Object.keys(s.messages).length?'Nessun messaggio.':'';
 if(s.status!=='ready')return;
 for(const [id,m] of Object.entries(s.messages).sort((a,b)=>b[1].createdAt-a[1].createdAt)){
  const item=document.createElement('article'),date=document.createElement('small'),body=document.createElement('p'),button=document.createElement('button');date.textContent=new Date(m.createdAt).toLocaleString('it-IT');body.textContent=m.text;button.textContent=m.read?'Presa visione confermata':'Ho preso visione';button.disabled=m.read;
  button.onclick=async()=>{if(epoch!==renderEpoch||!ack)return;button.disabled=true;try{await ack(id);if(epoch===renderEpoch){button.textContent='Presa visione confermata';$('mail-status').textContent='Ricevuta confermata.';}}catch{if(epoch===renderEpoch){$('mail-status').textContent='Ricevuta non confermata. Verifica la connessione.';button.disabled=false;}}};item.append(date,body,button);$('messages').append(item);
 }
}
function startPreview(){
 if(!navigator.locks)throw Error('LOCKS');$('preview').hidden=false;let uid='',character=null;
 const raw=()=>validateArchive(JSON.parse(localStorage.getItem(PREVIEW_KEY)??'null'));
 function refresh(){try{const s=raw();character=ownCharacter(s,uid);render({status:character?'bound':'unbound',character});renderMail(character?{status:'ready',messages:ownInbox(s,uid,character.id)}:{status:'idle',messages:{}});}catch{character=null;render({status:'denied'});renderMail({status:'idle',messages:{}});}}
 $('simulate').onsubmit=e=>{e.preventDefault();const next=$('uid').value.trim();if(!next.startsWith('local-test-')||!validUid(next)){uid='';refresh();$('status').textContent='Usa un UID fittizio local-test-…';return;}uid=next;refresh();};
 window.addEventListener('storage',e=>{if(e.key===PREVIEW_KEY||e.key===null)refresh();});
 ack=async id=>{if(!character)throw Error('NOT_BOUND');const u=uid,p=character.id;await navigator.locks.request(PREVIEW_KEY,()=>{if(uid!==u||character?.id!==p)throw Error('IDENTITY_CHANGED');const next=validateArchive(acknowledge(raw(),u,p,id));localStorage.setItem(PREVIEW_KEY,JSON.stringify(next));});refresh();};refresh();
}
async function main(){
 const paths=['/nightmares-master/player-020-b06d1-lab/','/nightmares-master/player-020-b06d1-lab/index.html'];
 const local=location.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&location.search==='?preview=1'&&[...paths,'/player-020-b06d1-lab/','/player-020-b06d1-lab/index.html'].includes(location.pathname);
 if(local){startPreview();return;}
 if(location.origin!=='https://mickylink7.github.io'||!paths.includes(location.pathname)||location.search!=='')throw Error('ORIGIN');
 if(firebaseConfig?.projectId!=='nightmares-companion'||firebaseConfig.databaseURL!=='https://nightmares-companion-default-rtdb.europe-west1.firebasedatabase.app'||!/^AIza[A-Za-z0-9_-]{35}$/.test(firebaseConfig.apiKey))throw Error('CONFIG');
 const base='https://www.gstatic.com/firebasejs/13.4.0/';const [{initializeApp},a,d]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
 d.forceWebSockets();const app=initializeApp(firebaseConfig,'player-communications-b06d1'),auth=a.initializeAuth(app,{persistence:a.browserSessionPersistence}),db=d.getDatabase(app);
 const mail=createInboxReader(d,db,auth,renderMail);ack=id=>mail.ack(id);
 const reader=createIdentityReader(d,db,auth,s=>{render(s);mail.setIdentity(s);});
 function clear(){reader.stop();mail.stop();$('password').value='';$('login').hidden=false;$('logout').hidden=true;}
 a.onAuthStateChanged(auth,async user=>{clear();if(!user)return;if(user.uid===masterUid||(!validUid(user.uid)&&user.uid!==DEMO_UID)){try{await a.signOut(auth);}finally{render({status:'unauthorized'});}return;}$('login').hidden=true;$('logout').hidden=false;reader.start();},()=>{clear();$('submit').disabled=true;render({status:'denied'});});
 $('login').onsubmit=async e=>{e.preventDefault();$('submit').disabled=true;try{await a.signInWithEmailAndPassword(auth,$('email').value.trim(),$('password').value);}catch{$('status').textContent='Accesso non riuscito.';}finally{$('password').value='';$('submit').disabled=false;}};
 $('logout').onclick=async()=>{reader.stop();mail.stop();$('logout').disabled=true;try{await a.signOut(auth);$('email').value='';}catch{clear();$('submit').disabled=true;$('status').textContent='Disconnessione non confermata: chiudi la scheda.';}finally{$('logout').disabled=false;}};
 $('submit').disabled=false;$('login').hidden=false;render({status:'signed-out'});
}
main().catch(()=>{$('submit').disabled=true;$('login').hidden=true;$('status').textContent='Ambiente non autorizzato o non disponibile. Non inserire credenziali.';});
