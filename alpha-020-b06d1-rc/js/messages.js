// Communications are addressed to immutable character IDs, never player display names.
export const MESSAGE_LIMIT=1000, TEXT_LIMIT=500;
const own=(o,k)=>Object.hasOwn(o,k);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
export const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x)&&!/^[0-9]+$/.test(x)&&!['__proto__','prototype','constructor'].includes(x);
export function validateInbox(inbox){
 if(!obj(inbox))throw Error('INVALID_INBOX');
 for(const [id,m] of Object.entries(inbox))if(!safeId(id)||!obj(m)||Object.keys(m).length!==3||!own(m,'text')||!own(m,'createdAt')||!own(m,'read')||typeof m.text!=='string'||!m.text.trim()||m.text.trim()!==m.text||m.text.length>TEXT_LIMIT||!Number.isSafeInteger(m.createdAt)||m.createdAt<1||typeof m.read!=='boolean')throw Error('INVALID_MESSAGE');
 return inbox;
}
export function validateInboxes(inboxes,players){
 if(!obj(inboxes))throw Error('INVALID_INBOX');let count=0;
 for(const [pg,inbox] of Object.entries(inboxes)){
  if(!safeId(pg)||!own(players,pg)||!Object.keys(validateInbox(inbox)).length)throw Error('INVALID_INBOX');count+=Object.keys(inbox).length;
 }
 if(count>MESSAGE_LIMIT)throw Error('MESSAGE_LIMIT');return inboxes;
}
export function sendMessage(s,c){
 if(!safeId(c.id)||typeof c.text!=='string'||!c.text.trim()||c.text.trim().length>TEXT_LIMIT||!Number.isSafeInteger(c.at)||c.at<1)throw Error('INVALID_MESSAGE');
 if(!Array.isArray(c.recipients)||!c.recipients.length||c.recipients.length>7||new Set(c.recipients).size!==c.recipients.length)throw Error('INVALID_RECIPIENTS');
 const recipients=c.recipients;
 for(const pg of recipients){if(!safeId(pg)||!own(s.players,pg)||s.players[pg].active!==true||!own(s.owners??{},pg)||s.bindings?.[s.owners[pg]]!==pg)throw Error('UNBOUND_RECIPIENT');}
 const boxes=s.inboxes??{};
 // A send action uses one ID across all copies; reject reuse, even to another recipient.
 if(Object.values(boxes).some(inbox=>own(inbox,c.id)))throw Error('MESSAGE_EXISTS');
 const count=Object.values(boxes).reduce((n,inbox)=>n+Object.keys(inbox).length,0);
 if(count+recipients.length>MESSAGE_LIMIT)throw Error('MESSAGE_LIMIT');
 for(const pg of recipients){(boxes[pg]??={})[c.id]={text:c.text.trim(),createdAt:c.at,read:false};}
 s.inboxes=boxes;return s;
}
export function ownInbox(s,uid,pg){
 if(!safeId(pg)||!own(s.players,pg)||!s.players[pg].active||!own(s.bindings??{},uid)||s.bindings[uid]!==pg||s.owners?.[pg]!==uid)throw Error('NOT_BOUND');
 return s.inboxes?.[pg]??{};
}
export function acknowledge(s,uid,pg,id){
 const inbox=ownInbox(s,uid,pg);if(!safeId(id)||!own(inbox,id))throw Error('UNKNOWN_MESSAGE');
 if(inbox[id].read!==false)throw Error('ALREADY_READ');inbox[id].read=true;return s;
}
export function deliveryCount(s){return Object.values(s.inboxes??{}).reduce((n,x)=>n+Object.keys(x).length,0);}
// On the same master revision, the only legal player change is false -> true.
// A late SDK transaction result must never regress a receipt already shown.
export function mergeReceipts(old,next){
 if(old.revision!==next.revision)return next;
 const merged=structuredClone(next);
 for(const [pg,box] of Object.entries(old.inboxes??{}))for(const [id,m] of Object.entries(box)){
  const n=merged.inboxes?.[pg]?.[id];if(n&&m.read&&n.text===m.text&&n.createdAt===m.createdAt)n.read=true;
 }
 return merged;
}
