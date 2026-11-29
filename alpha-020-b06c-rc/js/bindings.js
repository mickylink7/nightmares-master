import {masterUid} from './firebase-config.js';
export const DEMO_UID='llr6YTSUnAXZLWGspG6x5djIlsx1';
const bad=['__proto__','prototype','constructor'];
const own=(o,k)=>Object.hasOwn(o,k);
export const validUid=u=>typeof u==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(u)&&!/^\d+$/.test(u)&&!bad.includes(u)&&u!==masterUid&&u!==DEMO_UID;
export const validCampaignUid=u=>validUid(u)&&!u.startsWith('local-test-');
export function validateBindings(map,players){
 if(!map||typeof map!=='object'||Array.isArray(map)||![Object.prototype,null].includes(Object.getPrototypeOf(map)))throw Error('INVALID_BINDINGS');
 const seen=new Set();for(const [uid,pg] of Object.entries(map)){
  if(!validUid(uid)||typeof pg!=='string'||!own(players,pg)||players[pg].active!==true||seen.has(pg))throw Error('INVALID_BINDINGS');seen.add(pg);
 }
 return map;
}
export function validateOwners(owners,bindings){
 if(!owners||typeof owners!=='object'||Array.isArray(owners)||![Object.prototype,null].includes(Object.getPrototypeOf(owners)))throw Error('INVALID_OWNERS');
 if(Object.keys(owners).length!==Object.keys(bindings).length||Object.entries(bindings).some(([u,pg])=>!own(owners,pg)||owners[pg]!==u))throw Error('INVALID_OWNERS');return owners;
}
export function campaignBindings(s){if(Object.keys(s.bindings??{}).some(u=>!validCampaignUid(u)))throw Error('INVALID_CAMPAIGN_UID');return s;}
export function applyBinding(s,c){
 if(s.current)throw Error('ROSTER_LOCKED');
 const map={...(s.bindings??{})};
 if(!validUid(c.uid))throw Error('INVALID_UID');
 if(c.type==='UNBIND'){
  if(!own(map,c.uid)||map[c.uid]!==c.pg)throw Error('BINDING_CHANGED');delete map[c.uid];
 }else if(c.type==='BIND'){
  if(typeof c.pg!=='string'||!own(s.players,c.pg)||!s.players[c.pg].active)throw Error('UNKNOWN_PLAYER');
  if(own(map,c.uid)||Object.values(map).includes(c.pg))throw Error('BINDING_EXISTS');map[c.uid]=c.pg;
 }else throw Error('INVALID_COMMAND');
 if(Object.keys(map).length){s.bindings=map;s.owners=Object.fromEntries(Object.entries(map).map(([u,pg])=>[pg,u]));}else{delete s.bindings;delete s.owners;}return s;
}
// Atomic retirement: history and character ID stay intact; access is revoked in the same revision.
export function archiveCharacter(s,c){
 if(s.current)throw Error('ROSTER_LOCKED');
 if(typeof c.pg!=='string'||!own(s.players,c.pg)||!s.players[c.pg].active)throw Error('UNKNOWN_PLAYER');
 if(!['retired','deceased'].includes(c.reason))throw Error('INVALID_ARCHIVE_REASON');
 const uid=s.owners?.[c.pg];
 if(uid!==undefined)applyBinding(s,{type:'UNBIND',uid,pg:c.pg});
 s.players[c.pg].active=false;s.players[c.pg].archiveReason=c.reason;
 return s;
}
export function ownCharacter(s,uid){if(!validUid(uid)||!own(s.bindings??{},uid))return null;const pg=s.bindings[uid],p=s.players[pg];if(!p?.active||s.owners?.[pg]!==uid)return null;return {id:pg,name:p.name,level:p.level};}
