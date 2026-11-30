import {MASTER_PATH} from './environment.js';
import {safeId,validateInbox} from './messages.js';
import {validCampaignUid} from './bindings.js';
// Independent of the DOM. Only a verified identity may open a character's inbox.
export function createInboxReader(d,db,auth,onInbox){
 let generation=0,stop=null,pg=null,uid=null,box=null;
 function clear(status='idle'){
  generation++;if(stop)stop();stop=null;pg=null;uid=null;box=null;onInbox({status,messages:{}});
 }
 function setIdentity(identity){
  const next=identity?.character?.id,u=auth.currentUser?.uid;
  if(identity?.status!=='bound'||!safeId(next)||!validCampaignUid(u)){clear();return;}
  if(next===pg&&u===uid)return;
  clear('loading');pg=next;uid=u;
  const g=generation,current=()=>g===generation&&auth.currentUser?.uid===u;
  stop=d.onValue(d.ref(db,MASTER_PATH+'/inboxes/'+next),snap=>{
   if(!current())return;
   try{box=structuredClone(validateInbox(snap.val()??{}));onInbox({status:'ready',messages:structuredClone(box)});}
   catch{clear('denied');}
  },()=>{if(current())clear('denied');});
 }
 async function ack(id){
  if(!pg||!uid||auth.currentUser?.uid!==uid||!box||!safeId(id)||!Object.hasOwn(box,id)||box[id].read!==false)throw Error('NOT_READY');
  const g=generation,u=uid,p=pg;
  const current=()=>g===generation&&auth.currentUser?.uid===u&&pg===p;
  // Firebase may initially pass null on a cold cache; server rules still require an existing false flag.
  const result=await d.runTransaction(d.ref(db,MASTER_PATH+'/inboxes/'+p+'/'+id+'/read'),old=>current()&&(old===null||old===false)?true:undefined,{applyLocally:false});
  if(!current())throw Error('IDENTITY_CHANGED');
  if(!result.committed||result.snapshot.val()!==true)throw Error('RECEIPT_NOT_CONFIRMED');
  return true;
 }
 return {setIdentity,ack,stop:clear};
}
