import {readState,transition} from './transaction.js';
const KEY='nightmares-master-b04-preview-v1';
export function previewStore(onState,onConnection,onError){
 if(!navigator.locks||!['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw Error('Anteprima richiede localhost e Web Locks');
 function raw(){return JSON.parse(localStorage.getItem(KEY)??'null');}
 function read(){try{onState(readState(raw()));onConnection(true);}catch{onConnection(false);onError('Archivio dimostrativo non leggibile. Nessuna scrittura eseguita.');}}
 window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null)read();});
 read();
 return {now:()=>Date.now(),submit:(expected,commands)=>navigator.locks.request(KEY,()=>{
   const next=transition(raw(),expected,commands);localStorage.setItem(KEY,JSON.stringify(next));return next;
 })};
}
