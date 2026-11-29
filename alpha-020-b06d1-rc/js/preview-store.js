import {acknowledge} from './messages.js';
import {transition} from './transaction.js';
import {validateArchive,verifyBackup,restoreTransition} from './backup.js';
import {PREVIEW_KEY,resolveEnvironment} from './environment.js';
const KEY=PREVIEW_KEY;
export function previewStore(onState,onConnection,onError){
 if(!navigator.locks||resolveEnvironment(location)!=='preview')throw Error('Anteprima richiede localhost e Web Locks');
 function raw(){return JSON.parse(localStorage.getItem(KEY)??'null');}
 function read(){try{onState(validateArchive(raw()));onConnection(true);}catch{onConnection(false);onError('Archivio dimostrativo non leggibile. Nessuna scrittura eseguita.');}}
 window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null)read();});
 read();
 return {ack:(uid,pg,id)=>navigator.locks.request(KEY,()=>{const next=validateArchive(acknowledge(validateArchive(raw()),uid,pg,id));localStorage.setItem(KEY,JSON.stringify(next));return next;}),now:()=>Date.now(),snapshot:()=>navigator.locks.request(KEY,()=>validateArchive(raw())),
 restore:async(expected,backup)=>{const checked=await verifyBackup(backup,'preview');const before=validateArchive(expected);return navigator.locks.request(KEY,()=>{const next=restoreTransition(raw(),before,checked.archive,checked.backupVersion);localStorage.setItem(KEY,JSON.stringify(next));return next;});},
 submit:(expected,commands)=>navigator.locks.request(KEY,()=>{
   const stored=raw();validateArchive(stored);const next=transition(stored,expected,commands);validateArchive(next);localStorage.setItem(KEY,JSON.stringify(next));return next;
 })};
}
