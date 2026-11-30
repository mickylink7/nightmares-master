import {MASTER_PATH} from './environment.js';
import {validCampaignUid} from './bindings.js';
import {safeId} from './messages.js';
import {validateInviteBox,validateProgress} from './shared-session.js';
// Only the two own-PG projections are read. Player can confirm a unique lobby invitation once.
export function createSessionReader(d,db,auth,publish){
 let stops=[],generation=0,pg=null,uid=null,invites=null,progress=null,progressReady=false;
 function clear(status='idle'){generation++;for(const stop of stops)stop();stops=[];pg=uid=invites=progress=null;progressReady=false;publish({status,invites:{},progress:null});}
 function render(){if(invites!==null&&progressReady)publish({status:'ready',invites:structuredClone(invites),progress:structuredClone(progress)});}
 function setIdentity(identity){const p=identity?.character?.id,u=auth.currentUser?.uid;if(identity?.status!=='bound'||!safeId(p)||!validCampaignUid(u)){clear();return;}if(pg===p&&uid===u)return;clear('loading');pg=p;uid=u;const g=generation;const current=()=>g===generation&&auth.currentUser?.uid===u;const denied=()=>{if(current())clear('denied');};
 stops.push(d.onValue(d.ref(db,MASTER_PATH+'/invites/'+p),s=>{if(!current())return;try{invites=structuredClone(validateInviteBox(s.val()??{}));render();}catch{denied();}},denied));
 if(!current())return;
 stops.push(d.onValue(d.ref(db,MASTER_PATH+'/progress/'+p),s=>{if(!current())return;try{const value=s.val();progress=value===null?null:structuredClone(validateProgress(value));progressReady=true;render();}catch{denied();}},denied));
 }
 async function join(sid){const v=invites?.[sid];if(!pg||!uid||auth.currentUser?.uid!==uid||!safeId(sid)||v?.state!=='lobby'||v.joined!==false)throw Error('JOIN_NOT_AVAILABLE');const g=generation,u=uid,p=pg;const current=()=>g===generation&&auth.currentUser?.uid===u&&pg===p;const result=await d.runTransaction(d.ref(db,MASTER_PATH+'/invites/'+p+'/'+sid+'/joined'),old=>current()&&(old===null||old===false)?true:undefined,{applyLocally:false});if(!current())throw Error('IDENTITY_CHANGED');if(!result.committed||result.snapshot.val()!==true)throw Error('JOIN_NOT_CONFIRMED');return true;}
 return {setIdentity,join,stop:clear};
}
