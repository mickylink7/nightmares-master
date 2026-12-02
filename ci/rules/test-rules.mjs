import assert from 'node:assert/strict';
import { before, after, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

const host='127.0.0.1', port=9000;
if(process.env.FIREBASE_DATABASE_EMULATOR_HOST!==host+':'+port)throw Error('Local emulator required');
const projectId='demo-nightmares-b06d2', master='NightmaresCISyntheticMaster1';
const archive='campaign/v1/master';
const rules=readFileSync('world.rules.json','utf8');
let env;
const document=(revision=1,label='Area A')=>({revision,place:{label},
    data:{current:'first',places:{first:{label,pressure:5,note:'synthetic note'}},history:{one:{kind:'pressure'}}}});

before(async()=>{env=await initializeTestEnvironment({projectId,database:{host,port,rules}});});
after(async()=>{await env?.cleanup();});
beforeEach(async()=>{
    await env.withSecurityRulesDisabled(ctx=>ctx.database().ref().set({campaign:{v1:{master:{
        schemaVersion:1,revision:1,bindings:{member:'p1',inactive:'p2'},owners:{p1:'member',p2:'inactive'},
        players:{p1:{active:true},p2:{active:false}},
    }}}}));
});
function ref(uid,path){
    const ctx=uid?env.authenticatedContext(uid):env.unauthenticatedContext();
    return ctx.database().ref(path);
}
const read=(uid,path)=>ref(uid,path).once('value');
const seed=()=>assertSucceeds(ref(master,'pressure/v1').set(document()));

test('Master sets atomic registry revisions and changes the published locality',async()=>{
    await seed();
    await assertSucceeds(ref(master,'pressure/v1').set(document(2,'Area B')));
    assert.deepEqual((await read(master,'pressure/v1')).val(),document(2,'Area B'));
});
test('associated active Player receives exactly the locality label',async()=>{
    await seed();
    assert.deepEqual((await read('member','pressure/v1/place')).val(),{label:'Area A'});
    for(const path of ['pressure','pressure/v1','pressure/v1/data','pressure/v1/data/history','pressure/v1/data/places/first'])
        await assertFails(read('member',path));
});
test('inactive, unassociated, revoked and anonymous sessions cannot read the locality',async()=>{
    await seed();
    for(const uid of [null,'inactive','unbound'])await assertFails(read(uid,'pressure/v1/place'));
    await env.withSecurityRulesDisabled(ctx=>ctx.database().ref(archive+'/bindings/member').remove());
    await assertFails(read('member','pressure/v1/place'));
});
test('Player cannot change the pressure registry, projection or market',async()=>{
    await seed();
    for(const path of ['pressure/v1/place','pressure/v1/data','market/v1'])
        await assertFails(ref('member',path).set({label:'Area B'}));
    for(const uid of [null,'member','unbound'])await assertFails(read(uid,'market/v1'));
});
test('projection stays strictly aligned to the selected locality',async()=>{
    await seed();
    for(const place of [{label:'Mismatch'},{label:'Area A',pressure:5},{}])
        await assertFails(ref(master,'pressure/v1').set({...document(2),place}));
    await assertFails(ref(master,'pressure/v1').set(document()));
    await assertFails(ref(master,'pressure/v1').remove());
    await assertSucceeds(ref(master,'pressure/v1').set({revision:2,data:{places:{first:{label:'Area A',pressure:5}}}}));
    assert.equal((await read('member','pressure/v1/place')).val(),null);
});
test('Master market values are revisioned independently of the locality',async()=>{
    await seed();
    const market={revision:1,data:{entries:{custom:{price:'Variabile',note:'synthetic note'}}}};
    await assertSucceeds(ref(master,'market/v1').set(market));
    assert.deepEqual((await read(master,'market/v1')).val(),market);
    await assertFails(ref(master,'market/v1').set(market));
    assert.equal((await read(master,'pressure/v1/revision')).val(),1);
});
