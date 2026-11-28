import {initialState,normalize,apply} from './session-domain.js';
export function readState(raw){
 if(raw===null||raw===undefined)return {...initialState(),revision:0};
 const s=normalize(raw);
 if(!Number.isSafeInteger(s.revision)||s.revision<1)throw Error('INVALID_REVISION');
 for(const field of ['players','sessions'])if(typeof s[field]!=='object'||Array.isArray(s[field]))throw Error('INVALID_SCHEMA');
 return s;
}
// Pure transaction callback. Never rebase a user's action onto an unseen revision.
export function transition(raw,expected,commands){
 const s=readState(raw);
 if(!Number.isSafeInteger(expected)||expected<0||!Array.isArray(commands)||!commands.length)throw Error('INVALID_COMMAND');
 if(s.revision!==expected)throw Error('REVISION_CONFLICT');
 if(!Number.isSafeInteger(s.revision+1))throw Error('REVISION_OVERFLOW');
 let next=s;for(const c of commands)next=apply(next,c);
 return {...next,revision:s.revision+1};
}
