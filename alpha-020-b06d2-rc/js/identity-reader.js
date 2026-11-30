import {validUid,DEMO_UID} from './bindings.js';
import {MASTER_PATH} from './environment.js';
const validPg=p=>typeof p==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(p)&&!/^\d+$/.test(p)&&!['__proto__','prototype','constructor'].includes(p);
// Read-only player adapter. Never requests a parent, roster, history, owners or another UID.
export function createIdentityReader(d,db,auth,onState){
 let generation=0,subGeneration=0,bindingGeneration=0,stops=[],bindingStop=null,profileStop=null,connected=false;
 const publish=(status,character=null)=>onState({status,character});
 function clearProfile(){subGeneration++;if(profileStop)profileStop();profileStop=null;}
 function clearBinding(){bindingGeneration++;clearProfile();if(bindingStop)bindingStop();bindingStop=null;}
 function stop(){generation++;connected=false;clearBinding();for(const unsub of stops)unsub();stops=[];publish('signed-out');}
 function start(){stop();const uid=auth.currentUser?.uid;
  if(!validUid(uid)&&uid!==DEMO_UID){publish('unauthorized');return;}
  const g=generation;const current=()=>g===generation&&auth.currentUser?.uid===uid;
  publish('connecting');
  const fail=()=>{if(current()){clearBinding();publish('denied');}};
  stops.push(d.onValue(d.ref(db,'.info/connected'),s=>{
   if(!current())return;const online=s.val()===true;if(online===connected)return;connected=online;clearBinding();
   if(!online){publish('offline');return;}publish('loading');const bg=bindingGeneration;
   bindingStop=d.onValue(d.ref(db,MASTER_PATH+'/bindings/'+uid),snap=>{
    if(!current()||!connected||bg!==bindingGeneration)return;clearProfile();const pg=snap.val();
    if(pg===null){publish('unbound');return;}if(!validPg(pg)){publish('denied');return;}
    const sg=subGeneration;publish('loading');
    profileStop=d.onValue(d.ref(db,MASTER_PATH+'/players/'+pg),profile=>{
     if(!current()||!connected||sg!==subGeneration)return;
     const p=profile.val();if(!p||p.active!==true||typeof p.name!=='string'||!p.name.trim()||p.name.length>80||!Number.isSafeInteger(p.level)||p.level<1){publish('denied');return;}
     publish('bound',{id:pg,name:p.name,level:p.level});
    },()=>{if(current()&&sg===subGeneration){clearProfile();publish('denied');}});
   },()=>{if(current()&&bg===bindingGeneration)fail();});
  },()=>{if(current()){connected=false;fail();}}));
 }
 return {start,stop};
}
