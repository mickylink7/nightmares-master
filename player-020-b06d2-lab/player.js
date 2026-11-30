import {createSessionReader} from '../alpha-020-b06d2-rc/js/session-reader.js';
import {ownSession,joinSession,levelEligible,nextLevelXp} from '../alpha-020-b06d2-rc/js/shared-session.js';
import {firebaseConfig,masterUid} from '../alpha-020-b06d2-rc/js/firebase-config.js';
import {createIdentityReader} from '../alpha-020-b06d2-rc/js/identity-reader.js';
import {createInboxReader} from '../alpha-020-b06d2-rc/js/inbox-reader.js';
import {validUid,DEMO_UID,ownCharacter} from '../alpha-020-b06d2-rc/js/bindings.js';
import {ownInbox,acknowledge} from '../alpha-020-b06d2-rc/js/messages.js';
import {openPreviewArchive} from '../alpha-020-b06d2-rc/js/preview-store.js';
const $=id=>document.getElementById(id);
const labels={'signed-out':'Accesso richiesto.',connecting:'Connessione in corso…',loading:'Identità in verifica…',offline:'Offline: identità non disponibile.',unbound:'Account autenticato, nessun personaggio associato.',denied:'Accesso negato o associazione non valida.',unauthorized:'Account non autorizzato.',bound:'Personaggio associato.'};
let ack=null,join=null,renderEpoch=0,sessionEpoch=0,displayedPg=null;const announced=new Set();
function renderSession(s){const epoch=++sessionEpoch;$('session').hidden=s.status==='idle';$('invite').replaceChildren();$('progress').textContent='';$('level-notice').textContent='';$('session-status').textContent=s.status==='loading'?'Caricamento…':s.status==='denied'?'Sessione non disponibile.':s.status==='ready'?'Nessun invito attivo.':'';if(s.status!=='ready'){if($('level-dialog').open)$('level-dialog').close();return;}
 if(s.progress){const {xp,level}=s.progress,threshold=nextLevelXp(level);$('progress').textContent=`Livello ${level} · ${xp.toLocaleString('it-IT')} EXP`+(threshold===null?'':` / ${threshold.toLocaleString('it-IT')} per il prossimo livello`);if(levelEligible(level,xp)){$('level-notice').textContent='Puoi avanzare di livello! Chiedi conferma al Master.';const key=displayedPg+':'+level;if(displayedPg&&!announced.has(key)){announced.add(key);if(!$('level-dialog').open)$('level-dialog').showModal();}}else{announced.delete(displayedPg+':'+level);if($('level-dialog').open)$('level-dialog').close();}}else $('progress').textContent='EXP non ancora sincronizzati.';
 for(const [sid,v] of Object.entries(s.invites)){const title=document.createElement('h3');title.textContent=v.title;$('invite').append(title);$('session-status').textContent=v.state==='lobby'?(v.joined?'Partecipazione confermata. In attesa del Master.':'Invito alla sessione.'):(v.joined?'Sessione in corso. Partecipante.':'Sessione in corso. Non partecipante.');if(v.state!=='lobby'||v.joined)continue;const b=document.createElement('button');b.textContent='PARTECIPA';b.onclick=async()=>{if(epoch!==sessionEpoch||!join)return;b.disabled=true;try{await join(sid);if(epoch===sessionEpoch)$('session-status').textContent='Partecipazione confermata.';}catch{if(epoch===sessionEpoch){$('session-status').textContent='Partecipazione non confermata. Verifica lo stato.';b.disabled=false;}}};$('invite').append(b);}
}
function render(s){const id=s.character?.id??null;if(displayedPg!==id&&$('level-dialog').open)$('level-dialog').close();displayedPg=id;$('status').textContent=labels[s.status]??'Identità non disponibile.';$('profile').textContent=s.character?`${s.character.name}\nLivello ${s.character.level}\nID: ${s.character.id}`:'';}
function renderMail(s){const epoch=++renderEpoch;$('messages').replaceChildren();$('inbox').hidden=s.status==='idle';$('mail-status').textContent=s.status==='loading'?'Caricamento…':s.status==='denied'?'Casella non disponibile.':s.status==='ready'&&!Object.keys(s.messages).length?'Nessun messaggio.':'';
 if(s.status!=='ready')return;
 for(const [id,m] of Object.entries(s.messages).sort((a,b)=>b[1].createdAt-a[1].createdAt)){
  const item=document.createElement('article'),date=document.createElement('small'),body=document.createElement('p'),button=document.createElement('button');date.textContent=new Date(m.createdAt).toLocaleString('it-IT');body.textContent=m.text;button.textContent=m.read?'Presa visione confermata':'Ho preso visione';button.disabled=m.read;
  button.onclick=async()=>{if(epoch!==renderEpoch||!ack)return;button.disabled=true;try{await ack(id);if(epoch===renderEpoch){button.textContent='Presa visione confermata';$('mail-status').textContent='Ricevuta confermata.';}}catch{if(epoch===renderEpoch){$('mail-status').textContent='Ricevuta non confermata. Verifica la connessione.';button.disabled=false;}}};item.append(date,body,button);$('messages').append(item);
 }
}
function startPreview(){
 if (!navigator.locks) throw Error('LOCKS');
 const archive = openPreviewArchive();
 $('preview').hidden = false;
 let uid = '', character = null, previewEpoch = 0;
 async function refresh(statusMessage) {
  const epoch = ++previewEpoch;
  try {
   const state = await archive.read();
   if (epoch !== previewEpoch) return;
   character = ownCharacter(state,uid);
   render({status:character?'bound':'unbound',character});
   renderMail(character?{status:'ready',messages:ownInbox(state,uid,character.id)}:{status:'idle',messages:{}});
   renderSession(character?{status:'ready',...ownSession(state,uid,character.id)}:{status:'idle'});
   if (statusMessage) $('status').textContent = statusMessage;
  } catch {
   if (epoch !== previewEpoch) return;
   character = null;
   render({status:'denied'});
   renderMail({status:'idle',messages:{}});
   renderSession({status:'idle'});
  }
 }
 $('simulate').onsubmit = e => {
  e.preventDefault();
  const next = $('uid').value.trim();
  character = null;
  uid = next.startsWith('local-test-') && validUid(next) ? next : '';
  void refresh(uid ? undefined : 'Usa un UID fittizio local-test-…');
 };
 archive.subscribe(() => { void refresh(); });
 async function write(change,id) {
  if (!character) throw Error('NOT_BOUND');
  const account = uid, pg = character.id;
  await archive.update(state => {
   if (uid !== account || character?.id !== pg) throw Error('IDENTITY_CHANGED');
   return change(state,account,pg,id);
  });
  await refresh();
 }
 ack = id => write(acknowledge,id);
 join = sid => write(joinSession,sid);
 void refresh();
}
async function main(){
 const paths=['/nightmares-master/player-020-b06d2-lab/','/nightmares-master/player-020-b06d2-lab/index.html'];
 const local=location.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&location.search==='?preview=1'&&[...paths,'/player-020-b06d2-lab/','/player-020-b06d2-lab/index.html'].includes(location.pathname);
 if(local){startPreview();return;}
 if(location.origin!=='https://mickylink7.github.io'||!paths.includes(location.pathname)||location.search!=='')throw Error('ORIGIN');
 if(firebaseConfig?.projectId!=='nightmares-companion'||firebaseConfig.databaseURL!=='https://nightmares-companion-default-rtdb.europe-west1.firebasedatabase.app'||!/^AIza[A-Za-z0-9_-]{35}$/.test(firebaseConfig.apiKey))throw Error('CONFIG');
 const base='https://www.gstatic.com/firebasejs/13.4.0/';const [{initializeApp},a,d]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
 d.forceWebSockets();const app=initializeApp(firebaseConfig,'player-sessions-b06d2'),auth=a.initializeAuth(app,{persistence:a.browserSessionPersistence}),db=d.getDatabase(app);
 const mail=createInboxReader(d,db,auth,renderMail);ack=id=>mail.ack(id);
 const sessions=createSessionReader(d,db,auth,renderSession);join=sid=>sessions.join(sid);const reader=createIdentityReader(d,db,auth,s=>{render(s);mail.setIdentity(s);sessions.setIdentity(s);});
 function clear(){reader.stop();mail.stop();sessions.stop();$('password').value='';$('login').hidden=false;$('logout').hidden=true;}
 a.onAuthStateChanged(auth,async user=>{clear();if(!user)return;if(user.uid===masterUid||(!validUid(user.uid)&&user.uid!==DEMO_UID)){try{await a.signOut(auth);}finally{render({status:'unauthorized'});}return;}$('login').hidden=true;$('logout').hidden=false;reader.start();},()=>{clear();$('submit').disabled=true;render({status:'denied'});});
 $('login').onsubmit=async e=>{e.preventDefault();$('submit').disabled=true;try{await a.signInWithEmailAndPassword(auth,$('email').value.trim(),$('password').value);}catch{$('status').textContent='Accesso non riuscito.';}finally{$('password').value='';$('submit').disabled=false;}};
 $('logout').onclick=async()=>{reader.stop();mail.stop();sessions.stop();$('logout').disabled=true;try{await a.signOut(auth);$('email').value='';}catch{clear();$('submit').disabled=true;$('status').textContent='Disconnessione non confermata: chiudi la scheda.';}finally{$('logout').disabled=false;}};
 $('submit').disabled=false;$('login').hidden=false;render({status:'signed-out'});
}
main().catch(()=>{$('submit').disabled=true;$('login').hidden=true;$('status').textContent='Ambiente non autorizzato o non disponibile. Non inserire credenziali.';});
