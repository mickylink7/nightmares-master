import {readState,transition} from './transaction.js';
import {PREVIEW_KEY,resolveEnvironment} from './environment.js';
const KEY=PREVIEW_KEY;
export function previewStore(onState,onConnection,onError){
 if(!navigator.locks||resolveEnvironment(location)!=='preview')throw Error('Anteprima richiede localhost e Web Locks');
 function raw(){return JSON.parse(localStorage.getItem(KEY)??'null');}
 function read(){try{onState(readState(raw()));onConnection(true);}catch{onConnection(false);onError('Archivio dimostrativo non leggibile. Nessuna scrittura eseguita.');}}
 window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null)read();});
 read();
 return {now:()=>Date.now(),submit:(expected,commands)=>navigator.locks.request(KEY,()=>{
   const next=transition(raw(),expected,commands);localStorage.setItem(KEY,JSON.stringify(next));return next;
 })};
}
