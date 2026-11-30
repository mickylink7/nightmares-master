import {before, after, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {initializeTestEnvironment, assertFails, assertSucceeds} from '@firebase/rules-unit-testing';

const projectId='demo-nightmares-b06d2';
const host='127.0.0.1', port=9000;
if (!['127.0.0.1:9000','localhost:9000'].includes(process.env.FIREBASE_DATABASE_EMULATOR_HOST)) {
  throw Error('Run only via npm test with the local database emulator.');
}
const raw=readFileSync(new URL('./database.rules.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'90e0557fa8a668c18b9c0d946fac24d5509c6cecba50d54f130b2c757056481c','Candidate changed: review before testing.');
const rules=raw.toString('utf8').replace(/^\uFEFF/,'');
const M='NightmaresCISyntheticMaster1', D='NightmaresCISyntheticPlayer1';
const A='emulator-player-A', B='emulator-player-B', C='emulator-unbound';
const P='campaign/v1/master';
let env;
before(async()=>{env=await initializeTestEnvironment({projectId,database:{host,port,rules}});});
after(async()=>{if(env) await env.cleanup();});
const empty=()=>({schemaVersion:1,revision:2});
const pg=(name,baseXp=0)=>({name,active:true,baseXp,level:1});
const paired=()=>({schemaVersion:1,revision:3,players:{'pg-a':pg('Test A',100),'pg-b':pg('Test B')},bindings:{[A]:'pg-a',[B]:'pg-b'},owners:{'pg-a':A,'pg-b':B}});
const next=()=>({...paired(),revision:4});
const fixture=async state=>env.withSecurityRulesDisabled(async ctx=>{
  await ctx.database().ref().set({campaign:{v1:{master:state}},campaignTest:{v1:{master:{schemaVersion:1,revision:1},inboxes:{'demo-1':{msg:{text:'Test',createdAt:Date.now(),read:false}},'demo-2':{msg:{text:'Private',createdAt:Date.now(),read:false}}}}},poc:{stress:2}});
});
const db=uid=>(uid===null?env.unauthenticatedContext():env.authenticatedContext(uid)).database();
const read=(uid,path)=>db(uid).ref(path).once('value');
const write=(uid,state)=>db(uid).ref(P).set(state);
const okRead=async(uid,path,expected)=>{const s=await assertSucceeds(read(uid,path));assert.deepEqual(s.val(),expected);};
const deniedRead=(uid,path)=>assertFails(read(uid,path));
const deniedWrite=(uid,state)=>assertFails(write(uid,state));
const cases=[];
const add=(name,fn)=>cases.push([name,fn]);
add('Master reads full archive',async()=>{await fixture(paired());await okRead(M,P,paired());});
add('Master creates two consistent bindings in one write from revision 2',async()=>{await fixture(empty());await assertSucceeds(write(M,paired()));await okRead(M,P,paired());});
add('Player A reads own binding',async()=>{await fixture(paired());await okRead(A,P+'/bindings/'+A,'pg-a');});
add('Player B reads own binding',async()=>{await fixture(paired());await okRead(B,P+'/bindings/'+B,'pg-b');});
add('Player A reads own PG',async()=>{await fixture(paired());await okRead(A,P+'/players/pg-a',pg('Test A',100));});
add('Player B reads own PG',async()=>{await fixture(paired());await okRead(B,P+'/players/pg-b',pg('Test B'));});
add('Cross-player reads denied in both directions',async()=>{await fixture(paired());await deniedRead(A,P+'/players/pg-b');await deniedRead(B,P+'/players/pg-a');});
add('Other UID binding denied',async()=>{await fixture(paired());await deniedRead(A,P+'/bindings/'+B);});
add('Player cannot read complete bindings or owners',async()=>{await fixture(paired());await deniedRead(A,P+'/bindings');await deniedRead(A,P+'/owners');await deniedRead(A,P+'/owners/pg-a');});
add('Player cannot read aggregate, roster or sessions',async()=>{await fixture(paired());for(const path of [P,'campaign/v1',P+'/players',P+'/sessions'])await deniedRead(A,path);});
add('Unbound account reads own absent binding only',async()=>{await fixture(paired());await okRead(C,P+'/bindings/'+C,null);await deniedRead(C,P+'/players/pg-a');});
add('Anonymous reads denied',async()=>{await fixture(paired());await deniedRead(null,P+'/bindings/'+A);await deniedRead(null,P+'/players/pg-a');});
add('Player Test remains unbound in real archive',async()=>{await fixture(paired());await okRead(D,P+'/bindings/'+D,null);await deniedRead(D,P+'/players/pg-a');});
add('Player cannot edit own profile or binding',async()=>{await fixture(paired());await assertFails(db(A).ref(P+'/players/pg-a/level').set(2));await assertFails(db(A).ref(P+'/bindings/'+A).set('pg-b'));await deniedWrite(A,next());});
add('Anonymous aggregate write denied',async()=>{await fixture(paired());await deniedWrite(null,next());});
add('Stale revision denied',async()=>{await fixture(paired());await deniedWrite(M,paired());});
add('Skipped revision denied',async()=>{await fixture(paired());await deniedWrite(M,{...next(),revision:5});});
add('Aggregate deletion denied',async()=>{await fixture(paired());await deniedWrite(M,null);});
add('Open lobby in incoming archive denied',async()=>{await fixture(paired());await deniedWrite(M,{...next(),current:{id:'s',title:'Test',state:'lobby',openedAt:1}});});
add('Missing reverse index denied on full write',async()=>{await fixture(paired());const s=next();delete s.owners['pg-a'];await deniedWrite(M,s);});
add('Missing forward index denied on full write',async()=>{await fixture(paired());const s=next();delete s.bindings[A];await deniedWrite(M,s);});
add('Incorrect reverse link denied',async()=>{await fixture(paired());const s=next();s.owners['pg-a']=B;await deniedWrite(M,s);});
add('Nonexistent PG denied',async()=>{await fixture(paired());const s=next();s.bindings[A]='pg-unknown';delete s.owners['pg-a'];s.owners['pg-unknown']=A;await deniedWrite(M,s);});
add('Inactive PG with binding denied',async()=>{await fixture(paired());const s=next();s.players['pg-a'].active=false;await deniedWrite(M,s);});
add('Invalid archiveReason or active archived PG denied',async()=>{await fixture(paired());let s=next();s.players['pg-a'].archiveReason='deceased';await deniedWrite(M,s);s=next();s.players['pg-a'].active=false;s.players['pg-a'].archiveReason='other';delete s.bindings[A];delete s.owners['pg-a'];await deniedWrite(M,s);});
add('Reserved identities cannot be bound',async()=>{await fixture(paired());for(const uid of [D,M,'local-test-1','123']){const s=next();delete s.bindings[A];s.bindings[uid]='pg-a';s.owners['pg-a']=uid;await deniedWrite(M,s);}});
add('Revocation removes access but preserves other player',async()=>{await fixture(paired());const s=next();delete s.bindings[A];delete s.owners['pg-a'];await assertSucceeds(write(M,s));await okRead(A,P+'/bindings/'+A,null);await deniedRead(A,P+'/players/pg-a');await okRead(B,P+'/players/pg-b',pg('Test B'));});
add('Archive deceased PG and reuse UID on new PG, XP stays on old PG',async()=>{await fixture(paired());const s=next();delete s.bindings[A];delete s.owners['pg-a'];s.players['pg-a'].active=false;s.players['pg-a'].archiveReason='deceased';await assertSucceeds(write(M,s));await deniedRead(A,P+'/players/pg-a');const r=structuredClone(s);r.revision=5;r.players['pg-new']=pg('Test New');r.bindings[A]='pg-new';r.owners['pg-new']=A;await assertSucceeds(write(M,r));await okRead(A,P+'/players/pg-new',pg('Test New'));await deniedRead(A,P+'/players/pg-a');await okRead(M,P+'/players/pg-a',s.players['pg-a']);});
add('Retired PG loses access',async()=>{await fixture(paired());const s=next();s.players['pg-b'].active=false;s.players['pg-b'].archiveReason='retired';delete s.bindings[B];delete s.owners['pg-b'];await assertSucceeds(write(M,s));await deniedRead(B,P+'/players/pg-b');await okRead(A,P+'/players/pg-a',pg('Test A',100));});
add('Inconsistent seeded indices fail closed on profile read',async()=>{const s=paired();delete s.owners['pg-a'];await fixture(s);await deniedRead(A,P+'/players/pg-a');await okRead(B,P+'/players/pg-b',pg('Test B'));});
add('Inactive seeded PG fails closed even with matching indices',async()=>{const s=paired();s.players['pg-a'].active=false;await fixture(s);await deniedRead(A,P+'/players/pg-a');});
add('Build 05 and POC reads retain authorization',async()=>{await fixture(paired());await okRead(M,'campaignTest/v1/master',{schemaVersion:1,revision:1});await assertSucceeds(read(D,'campaignTest/v1/inboxes/demo-1'));await deniedRead(D,'campaignTest/v1/inboxes/demo-2');await deniedRead(D,'campaignTest/v1/master');await okRead(D,'poc/stress',2);});
for(const [name,fn] of cases)test(name,{timeout:30000},fn);
// B06C supplemental regression, retained exactly as a boundary check.
test('Master parent SET denied',async()=>{await fixture(empty());await assertFails(db(M).ref('campaign/v1').set({master:{schemaVersion:1,revision:3}}));await okRead(M,P,empty());});
test('Master parent SET with unauthorized sibling denied',async()=>{await fixture(empty());await assertFails(db(M).ref('campaign/v1').set({master:{schemaVersion:1,revision:3},probe:true}));await okRead(M,P,empty());});
test('Master parent UPDATE targeting authorized child allowed',async()=>{await fixture(empty());await assertSucceeds(db(M).ref('campaign/v1').update({master:{schemaVersion:1,revision:3}}));await okRead(M,P,{schemaVersion:1,revision:3});});
const msg=(text='Privato')=>({text,createdAt:1700000000000,read:false});
const mailed=()=>({...paired(),revision:4,inboxes:{'pg-a':{'msg-1':msg('Segreto A')},'pg-b':{'msg-1':msg('Segreto B')}}});
const inbox=(pg='pg-a')=>P+'/inboxes/'+pg;
const receipt=(pg='pg-a')=>inbox(pg)+'/msg-1/read';
const receiptUpdate=v=>(v===null||v===false)?true:undefined;
test('Master sends two private deliveries atomically',async()=>{await fixture(paired());await assertSucceeds(write(M,mailed()));await okRead(M,P,mailed());});
test('Players read own inboxes only, never parent collection',async()=>{await fixture(mailed());await okRead(A,inbox(),mailed().inboxes['pg-a']);await okRead(B,inbox('pg-b'),mailed().inboxes['pg-b']);await deniedRead(A,inbox('pg-b'));await deniedRead(B,inbox());await deniedRead(A,P+'/inboxes');});
test('Unbound and anonymous inbox reads denied',async()=>{await fixture(mailed());for(const u of [null,C,D])await deniedRead(u,inbox());});
test('Player confirms only own unread message; revision unchanged',async()=>{await fixture(mailed());await assertSucceeds(db(A).ref(receipt()).set(true));const s=mailed();s.inboxes['pg-a']['msg-1'].read=true;await okRead(M,P,s);});
test('SDK transaction can acknowledge with applyLocally false',async()=>{await fixture(mailed());const ref=db(A).ref(receipt());assert.equal((await ref.once('value')).val(),false);const result=await assertSucceeds(ref.transaction(receiptUpdate,undefined,false));assert.equal(result.committed,true);await okRead(M,receipt(),true);});
test('Player cannot confirm another inbox',async()=>{await fixture(mailed());await assertFails(db(A).ref(receipt('pg-b')).set(true));await okRead(M,receipt('pg-b'),false);});
test('Receipt cannot be reset, deleted, repeated or created',async()=>{await fixture(mailed());await assertSucceeds(db(A).ref(receipt()).set(true));for(const value of [false,null,true,'true',1])await assertFails(db(A).ref(receipt()).set(value));await assertFails(db(A).ref(inbox()+'/msg-unknown/read').set(true));await okRead(M,receipt(),true);});
test('Player cannot modify text, timestamp or add a new message',async()=>{await fixture(mailed());for(const [path,value] of [['msg-1/text','Altera'],['msg-1/createdAt',1],['msg-new',msg()],['msg-1',msg()]])await assertFails(db(A).ref(inbox()+'/'+path).set(value));await okRead(M,inbox(),mailed().inboxes['pg-a']);});
test('Player cannot combine own receipt with forbidden profile or revision changes',async()=>{await fixture(mailed());for(const key of ['players/pg-a/level','revision'])await assertFails(db(A).ref(P).update({'inboxes/pg-a/msg-1/read':true,[key]:99}));await okRead(M,P,mailed());});
test('Revocation removes inbox read and receipt write permission',async()=>{await fixture(mailed());const s=mailed();s.revision++;delete s.bindings[A];delete s.owners['pg-a'];await assertSucceeds(write(M,s));await deniedRead(A,inbox());await assertFails(db(A).ref(receipt()).set(true));await okRead(B,inbox('pg-b'),s.inboxes['pg-b']);});
test('Archived PG messages preserved; new PG does not inherit them',async()=>{await fixture(mailed());const s=mailed();s.revision++;delete s.bindings[A];delete s.owners['pg-a'];s.players['pg-a'].active=false;s.players['pg-a'].archiveReason='deceased';s.players['pg-new']=pg('Nuovo');s.bindings[A]='pg-new';s.owners['pg-new']=A;await assertSucceeds(write(M,s));await deniedRead(A,inbox());await assertFails(db(A).ref(receipt()).set(true));await okRead(A,inbox('pg-new'),null);await okRead(M,inbox(),s.inboxes['pg-a']);});
test('Master rejects malformed messages and unknown inbox character',async()=>{await fixture(paired());for(const change of [s=>s.inboxes['pg-a']['msg-1'].text='',s=>s.inboxes['pg-a']['msg-1'].read='no',s=>s.inboxes['pg-a']['msg-1'].createdAt=-1,s=>s.inboxes['pg-a']['msg-1'].extra=true,s=>s.inboxes['pg-x']={'msg-1':msg()}]){const s=mailed();change(s);await deniedWrite(M,s);}});
test('Master cannot send without advancing revision',async()=>{await fixture(paired());const s=mailed();s.revision=3;await deniedWrite(M,s);});
test('An invalid double index denies message access and receipt',async()=>{const s=mailed();delete s.owners['pg-a'];await fixture(s);await deniedRead(A,inbox());await assertFails(db(A).ref(receipt()).set(true));});

// A cold cache can yield null; never rely on that value to authorize creation.
test('Cold receipt transaction cannot create a missing flag',async()=>{await fixture(mailed());const ref=db(A).ref(inbox()+'/msg-unknown/read');await assertFails(ref.transaction(receiptUpdate,undefined,false));await okRead(M,inbox(),mailed().inboxes['pg-a']);});
async function notCommitted(promise){let r;try{r=await promise;}catch(e){assert.match(String(e.code??e.message),/permission.denied/i);return;}assert.equal(r.committed,false);}
test('Cold receipt transaction cannot commit an already confirmed flag',async()=>{const s=mailed();s.inboxes['pg-a']['msg-1'].read=true;await fixture(s);await notCommitted(db(A).ref(receipt()).transaction(receiptUpdate,undefined,false));await okRead(M,P,s);});
test('Cold receipt transaction cannot acknowledge another PG',async()=>{await fixture(mailed());await notCommitted(db(A).ref(receipt('pg-b')).transaction(receiptUpdate,undefined,false));await okRead(M,P,mailed());});
test('Two simultaneous receipt transactions commit exactly once',async()=>{await fixture(mailed());const ref1=db(A).ref(receipt()),ref2=db(A).ref(receipt());const results=await Promise.allSettled([ref1.transaction(receiptUpdate,undefined,false),ref2.transaction(receiptUpdate,undefined,false)]);assert.equal(results.filter(r=>r.status==='fulfilled'&&r.value.committed===true).length,1);for(const r of results){if(r.status==='rejected')assert.match(String(r.reason.code??r.reason.message),/permission.denied/i);else assert.equal(typeof r.value.committed,'boolean');}const s=mailed();s.inboxes['pg-a']['msg-1'].read=true;await okRead(M,P,s);});

// 06D2: seven bound characters, separate private invitations, five confirmations.
const SS='session-1', TM=1700000000000;
const PGS=Array.from({length:7},(_,i)=>'pg-sync-'+i), US=PGS.map((_,i)=>'emulator-sync-'+i);
function rosterSync(){return {schemaVersion:1,revision:10,players:Object.fromEntries(PGS.map((p,i)=>[p,pg('PG '+i)])),bindings:Object.fromEntries(US.map((u,i)=>[u,PGS[i]])),owners:Object.fromEntries(PGS.map((p,i)=>[p,US[i]])),progress:Object.fromEntries(PGS.map(p=>[p,{xp:0,level:1}]))};}
function lobbySync(n=0){const s=rosterSync();s.revision=11;s.current={id:SS,title:'Veglia',state:'lobby',openedAt:TM};s.invites=Object.fromEntries(PGS.map((p,i)=>[p,{[SS]:{title:'Veglia',openedAt:TM,state:'lobby',joined:i<n}}]));return s;}
function activeSync(){const s=lobbySync(5);s.revision=12;const attendance=Object.fromEntries(PGS.slice(0,5).map(p=>[p,true]));Object.assign(s.current,{state:'active',startedAt:TM+1000,attendance,startedWith:attendance});for(const b of Object.values(s.invites))Object.assign(b[SS],{state:'active',startedAt:TM+1000});return s;}
function closedSync(){const s=activeSync();s.revision=13;s.sessions={[SS]:{...s.current,state:'closed',endedAt:TM+2000,durationMs:1000,totalXp:5003,awards:Object.fromEntries(PGS.slice(0,5).map(p=>[p,1000])),remainder:3}};delete s.current;delete s.invites;for(const p of PGS.slice(0,5))s.progress[p].xp=1000;return s;}
const inv=(i=0)=>P+'/invites/'+PGS[i], jp=(i=0,id=SS)=>inv(i)+'/'+id+'/joined', pr=(i=0)=>P+'/progress/'+PGS[i];
test('Master creates shared lobby with private invitations and projections',async()=>{await fixture(rosterSync());await assertSucceeds(write(M,lobbySync()));await okRead(M,P,lobbySync());});
test('Player reads only own invitations and XP projection',async()=>{await fixture(lobbySync());await okRead(US[0],inv(),lobbySync().invites[PGS[0]]);await okRead(US[0],pr(),{xp:0,level:1});for(const path of [inv(1),pr(1),P+'/invites',P+'/progress',P+'/current',P+'/sessions'])await deniedRead(US[0],path);});
test('Unbound and anonymous cannot read invitation or progress',async()=>{await fixture(lobbySync());for(const u of [null,C,D])for(const path of [inv(),pr()])await deniedRead(u,path);});
test('Own invitation join keeps revision unchanged',async()=>{await fixture(lobbySync());await assertSucceeds(db(US[0]).ref(jp()).set(true));await okRead(M,P,lobbySync(1));});
test('Cold SDK transaction confirms existing invitation',async()=>{await fixture(lobbySync());const result=await assertSucceeds(db(US[0]).ref(jp()).transaction(receiptUpdate,undefined,false));assert.equal(result.committed,true);await okRead(M,P,lobbySync(1));});
test('Other player, unbound and anonymous cannot join',async()=>{await fixture(lobbySync());for(const u of [US[1],C,D,null])await assertFails(db(u).ref(jp()).set(true));await okRead(M,P,lobbySync());});
test('Player cannot forge invitation, change metadata or edit XP',async()=>{await fixture(lobbySync());for(const [path,value] of [[jp(0,'wrong-session'),true],[inv()+'/'+SS+'/title','Falso'],[inv()+'/'+SS+'/state','active'],[inv()+'/'+SS+'/openedAt',1],[pr()+'/xp',90000],[pr()+'/level',20],[P+'/current/state','active']])await assertFails(db(US[0]).ref(path).set(value));await okRead(M,P,lobbySync());});
test('Join cannot be repeated, reset, deleted or cast to a string',async()=>{await fixture(lobbySync(1));for(const value of [false,null,true,'true',1])await assertFails(db(US[0]).ref(jp()).set(value));await okRead(M,P,lobbySync(1));});
test('Simultaneous joins from two PGs preserve both and revision',async()=>{await fixture(lobbySync());await Promise.all([assertSucceeds(db(US[0]).ref(jp()).transaction(receiptUpdate,undefined,false)),assertSucceeds(db(US[1]).ref(jp(1)).transaction(receiptUpdate,undefined,false))]);await okRead(M,P,lobbySync(2));});
test('Concurrent confirmations for one invitation commit exactly once',async()=>{await fixture(lobbySync());const results=await Promise.allSettled([db(US[0]).ref(jp()).transaction(receiptUpdate,undefined,false),db(US[0]).ref(jp()).transaction(receiptUpdate,undefined,false)]);assert.equal(results.filter(r=>r.status==='fulfilled'&&r.value.committed===true).length,1);for(const r of results)if(r.status==='rejected')assert.match(String(r.reason.code??r.reason.message),/permission.denied/i);await okRead(M,P,lobbySync(1));});
test('Atomic join mixed with forbidden XP write denied',async()=>{await fixture(lobbySync());await assertFails(db(US[0]).ref(P).update({['invites/'+PGS[0]+'/'+SS+'/joined']:true,['progress/'+PGS[0]+'/xp']:1000}));await okRead(M,P,lobbySync());});
test('Master starts lobby, publishes active projections; late join denied',async()=>{await fixture(lobbySync(5));await assertSucceeds(write(M,activeSync()));await okRead(US[0],inv(),activeSync().invites[PGS[0]]);await assertFails(db(US[5]).ref(jp(5)).set(true));await okRead(M,P,activeSync());});
test('Master finalizes session and publishes XP privately; stale invitation denied',async()=>{await fixture(activeSync());await assertSucceeds(write(M,closedSync()));await okRead(US[0],pr(),{xp:1000,level:1});await okRead(US[5],pr(5),{xp:0,level:1});await okRead(US[0],inv(),null);await assertFails(db(US[0]).ref(jp()).set(true));await deniedRead(US[0],pr(5));await okRead(M,P,closedSync());});
test('Master cancels lobby and removes invitations',async()=>{await fixture(lobbySync(3));const s=rosterSync();s.revision=12;s.sessions={[SS]:{id:SS,title:'Veglia',openedAt:TM,state:'cancelled',cancelledAt:TM+1000,attendance:Object.fromEntries(PGS.slice(0,3).map(p=>[p,true]))}};await assertSucceeds(write(M,s));await okRead(US[0],inv(),null);await assertFails(db(US[3]).ref(jp(3)).set(true));await okRead(M,P,s);});
test('Master updates player level and matching XP projection atomically',async()=>{await fixture(closedSync());const s=closedSync();s.revision++;s.players[PGS[0]].level=2;s.progress[PGS[0]].level=2;await assertSucceeds(write(M,s));await okRead(US[0],pr(),{xp:1000,level:2});});
test('Master malformed invite, negative XP, inconsistent level, missing current rejected',async()=>{await fixture(rosterSync());for(const change of [s=>delete s.current,s=>delete s.invites,s=>delete s.progress,s=>s.invites[PGS[0]][SS].state='active',s=>s.invites[PGS[0]][SS].title='Other',s=>s.progress[PGS[0]].xp=-1,s=>s.progress[PGS[0]].level=2]){const s=lobbySync();change(s);await deniedWrite(M,s);}});
test('Revoked or archived account loses private XP and invite read',async()=>{await fixture(closedSync());const s=closedSync();s.revision++;delete s.bindings[US[0]];delete s.owners[PGS[0]];s.players[PGS[0]].active=false;s.players[PGS[0]].archiveReason='deceased';await assertSucceeds(write(M,s));await deniedRead(US[0],pr());await deniedRead(US[0],inv());await okRead(M,pr(),{xp:1000,level:1});});
test('Receipt remains available during active session and preserves revision',async()=>{const s=activeSync();s.inboxes={[PGS[0]]:{'msg-sync':msg()}};await fixture(s);const path=P+'/inboxes/'+PGS[0]+'/msg-sync/read';await assertSucceeds(db(US[0]).ref(path).set(true));s.inboxes[PGS[0]]['msg-sync'].read=true;await okRead(M,P,s);});
