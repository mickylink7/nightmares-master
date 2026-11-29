import {sendMessage} from './messages.js';
import {initialState,normalize,apply} from './session-domain.js';
import {validateArchive} from './backup.js';
import {applyBinding,archiveCharacter,campaignBindings,validCampaignUid} from './bindings.js';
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
 let next=validateArchive(s);for(const c of commands)next=c.type==='SEND_MESSAGE'?sendMessage(structuredClone(next),c):['BIND','UNBIND'].includes(c.type)?applyBinding(structuredClone(next),c):c.type==='ARCHIVE_PLAYER'?archiveCharacter(structuredClone(next),c):apply(next,c);
 return validateArchive({...next,revision:s.revision+1});
}

// Cloud roster, bindings, lifecycle and sending. No ordinary session/XP mutations yet.
export function bindingTransition(raw,expected,commands){
 const before=campaignBindings(validateArchive(raw));
 if(!Array.isArray(commands)||commands.length!==1||!['ADD_PLAYER','BIND','UNBIND','ARCHIVE_PLAYER','SEND_MESSAGE'].includes(commands[0]?.type))throw Error('ARCHIVE_READ_ONLY');
 const c=commands[0];if(before.current)throw Error('ROSTER_LOCKED');
 if(c.type==='ADD_PLAYER'&&(!c.id?.startsWith('pg-')||c.level!==1||c.baseXp!==0))throw Error('INVALID_PLAYER');
 if(['BIND','UNBIND'].includes(c.type)&&!validCampaignUid(c.uid))throw Error('INVALID_UID');
 return campaignBindings(transition(raw,expected,commands));
}
