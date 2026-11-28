// Test-only, two fixed boxes; no real user provisioning or reassignment.
export const MASTER='cxGyYjPzcqdTcDN1PrTHWDSlete2';
export const PLAYER='llr6YTSUnAXZLWGspG6x5djIlsx1';
export const BOXES=['demo-1','demo-2'];
export const ROOT='campaignTest/v1/inboxes';
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);
export function parseInbox(raw){
 if(raw==null)return [];
 if(typeof raw!=='object'||Array.isArray(raw))throw Error('INVALID_INBOX');
 return Object.entries(raw).map(([id,m])=>{if(!validId(id)||!m||typeof m!=='object'||Object.keys(m).length!==3||typeof m.text!=='string'||!m.text.length||m.text.length>500||!Number.isSafeInteger(m.createdAt)||m.createdAt<=0||typeof m.read!=='boolean')throw Error('INVALID_MESSAGE');return {id,text:m.text,createdAt:m.createdAt,read:m.read};}).sort((a,b)=>b.createdAt-a.createdAt||b.id.localeCompare(a.id));
}
export function createMessaging(d,db,auth,role,onState,onError){
 if(!['master','player'].includes(role))throw Error('INVALID_ROLE');
 const allowed=role==='master'?BOXES:['demo-1'],identity=role==='master'?MASTER:PLAYER;
 let stops=[],generation=0,online=false,loaded=new Set(),boxes={},fault=false,active=false,busy=false;
 const publish=()=>onState({boxes:structuredClone(boxes),ready:active&&online&&!fault&&loaded.size===allowed.length,pending:busy});
 const authorized=()=>active&&auth.currentUser?.uid===identity;
 function stop(){generation++;active=online=busy=fault=false;loaded=new Set();boxes={};for(const fn of stops)fn();stops=[];publish();}
 function start(){stop();if(auth.currentUser?.uid!==identity)throw Error('UNAUTHORIZED');active=true;const g=generation;const fail=()=>{if(g===generation){fault=true;publish();onError('Caselle non disponibili o autorizzazione negata.');}};stops.push(d.onValue(d.ref(db,'.info/connected'),s=>{if(g===generation){online=s.val()===true;publish();}},fail));for(const box of allowed)stops.push(d.onValue(d.ref(db,ROOT+'/'+box),s=>{if(g===generation){try{boxes[box]=parseInbox(s.val());loaded.add(box);publish();}catch{fail();}}},fail));publish();}
 async function operation(fn){if(!authorized()||!online||fault||loaded.size!==allowed.length||busy)throw Error('NOT_READY');const g=generation;busy=true;publish();try{await fn();if(g!==generation)throw Error('SESSION_CHANGED');}finally{if(g===generation){busy=false;publish();}}}
 async function send(box,text){if(role!=='master'||!allowed.includes(box))throw Error('UNAUTHORIZED');if(typeof text!=='string'||!text.trim()||text.trim().length>500)throw Error('INVALID_TEXT');return operation(async()=>{const target=d.push(d.ref(db,ROOT+'/'+box));await d.set(target,{text:text.trim(),createdAt:d.serverTimestamp(),read:false});});}
 async function acknowledge(id){if(role!=='player'||!validId(id)||!boxes['demo-1']?.some(m=>m.id===id&&!m.read))throw Error('INVALID_ACK');return operation(()=>d.set(d.ref(db,ROOT+'/demo-1/'+id+'/read'),true));}
 return {start,stop,send,acknowledge};
}
