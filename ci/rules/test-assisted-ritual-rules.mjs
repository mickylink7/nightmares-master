import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { acceptRitual, cancelRitual, configureRitual, resolveRitual } from './ritual-domain.mjs';
import { deliveryPath, playerRitualChanges, ritualChanges, ritualPath } from './ritual-exchange.mjs';
import { identities, preparation, session, terms } from './ritual-fixtures.mjs';

if (process.env.FIREBASE_DATABASE_EMULATOR_HOST !== '127.0.0.1:9000') throw Error('Loopback required');
const legacy = JSON.parse(readFileSync('ritual.rules.json', 'utf8'));
const rules = JSON.parse(readFileSync('assisted-ritual.rules.json', 'utf8'));
const projectId = 'demo-nightmares-b06d2', master = 'NightmaresCISyntheticMaster1';
const id = 'a4'.repeat(16), path = ritualPath + '/' + id, campaign = 'campaign/v1/master';
const lead = terms.celebrant, aide = terms.assistants[0].pg, unrelated = 'fixture-d21';
const personal = (pg, uid = identities[pg]) => deliveryPath(pg, uid) + '/' + id;
let env;

const admin = action => env.withSecurityRulesDisabled(ctx => action(ctx.database().ref()));
function actor(uid, at) {
    const ctx = uid ? env.authenticatedContext(uid) : env.unauthenticatedContext();
    return at ? ctx.database().ref(at) : ctx.database().ref();
}
const publish = (next, previous = null) => assertSucceeds(actor(master).update(ritualChanges(id, previous, next)));
const proposal = () => configureRitual(null, session, 0, terms);
const read = async (pg, uid = identities[pg]) => (await assertSucceeds(actor(uid, personal(pg, uid)).get())).val();
const submit = async (pg, field, delivery) => actor(identities[pg]).update(
    playerRitualChanges(id, delivery ?? await read(pg), identities[pg], pg, field));

before(async () => {
    env = await initializeTestEnvironment({ projectId, database: { host: '127.0.0.1', port: 9000, rules: JSON.stringify(rules) } });
});
after(async () => env?.cleanup());
beforeEach(async () => admin(root => root.set({
    campaign: { v1: { master: { schemaVersion: 1, revision: 3, players: session.players, bindings: session.bindings,
        owners: session.owners, current: { id: session.id, state: 'active', attendance: session.attendance } } } },
    masterAccess: { v1: { [master]: true } },
    masterContent: { v1: { catalog: { synthetic: true } } },
})));

async function resolved() {
    const initial = proposal();
    await publish(initial);
    let record = initial;
    for (const { pg, uid } of Object.values(initial.participants)) {
        await assertSucceeds(submit(pg, 'acceptedRevision'));
        record = acceptRitual(record, session, 1, uid, pg);
    }
    const result = resolveRitual(record, session, 1, preparation);
    await publish(result, record);
    return result;
}

test('all non-ritual historical and private branches remain identical, and R2 stays isolated', () => {
    const outside = candidate => Object.fromEntries(Object.entries(candidate.rules).filter(([key]) => key !== 'rituals'));
    assert.deepEqual(outside(rules), outside(legacy));
    assert.ok(!rules.rules.persistenceLab);
});

test('Master grant and atomic delivery are required for an invitation', async () => {
    const record = proposal(), patch = ritualChanges(id, null, record);
    await assertFails(actor(identities[lead]).update(patch));
    await assertFails(actor(master, path).set(record));
    await admin(root => root.child('masterAccess/v1/' + master).remove());
    await assertFails(actor(master).update(patch));
    await admin(root => root.child('masterAccess/v1/' + master).set(true));
    await publish(record);
    assert.deepEqual(Object.keys(await read(lead)).sort(),
        ['bonus', 'level', 'phase', 'revision', 'seat', 'sessionId', 'share', 'slot', 'spell'].sort());
    await assertFails(actor(identities[aide], personal(lead)).get());
    await assertFails(actor(identities[unrelated], 'rituals/inboxV1').get());
    await assertFails(actor(identities[lead], 'masterContent/v1/catalog').get());
});

test('an edit retires removed notices and invalidates every earlier acceptance', async () => {
    const record = proposal();
    await publish(record);
    const stale = await read(lead);
    await assertSucceeds(submit(lead, 'acceptedRevision'));
    const before = acceptRitual(record, session, 1, identities[lead], lead);
    const next = configureRitual(before, session, 1, { ...terms, assistants: [{ pg: unrelated, share: 2 }] });
    await publish(next, before);
    assert.equal(await read(aide), null);
    assert.equal((await read(unrelated)).seat, 'assistant1');
    assert.equal((await read(lead)).acceptedRevision, undefined);
    await assertFails(submit(lead, 'acceptedRevision', stale));
    await assertSucceeds(submit(lead, 'acceptedRevision'));
});

test('acceptance and manual declaration each require their own phase and both atomic leaves', async () => {
    const record = proposal();
    await publish(record);
    await assertFails(actor(identities[lead], personal(lead) + '/acceptedRevision').set(1));
    await assertFails(actor(identities[lead], path + '/participants/celebrant/acceptedRevision').set(1));
    await assertFails(actor(identities[lead], personal(lead) + '/declaredRevision').set(1));
    await assertSucceeds(submit(lead, 'acceptedRevision'));
    const delivery = await read(lead);
    assert.equal(delivery.acceptedRevision, 1);
    await assertFails(submit(lead, 'acceptedRevision', { ...delivery, acceptedRevision: undefined }));
});

test('cancellation withdraws all notices and no later application is allowed', async () => {
    const record = proposal();
    await publish(record);
    const old = await read(lead);
    await publish(cancelRitual(record, session, 1), record);
    assert.equal(await read(lead), null);
    await assertFails(submit(lead, 'acceptedRevision', old));
    await assertFails(actor(master).update(ritualChanges(id, null, record)));
});

test('resolved terms are immutable and a Player can recover and declare after session close', async () => {
    const record = await resolved();
    await admin(root => root.child(campaign + '/current').remove());
    const leadDelivery = await read(lead);
    assert.equal(leadDelivery.bonus, 2);
    assert.equal((await read(aide)).bonus, 0);
    assert.equal(leadDelivery.level, 2);
    assert.equal(leadDelivery.slot, 7);
    await assertFails(actor(identities[lead], personal(lead) + '/declaredRevision').set(1));
    await assertFails(actor(identities[aide]).update(playerRitualChanges(id, leadDelivery, identities[lead], lead, 'declaredRevision')));
    await assertFails(submit(lead, 'declaredRevision', { ...leadDelivery, revision: 2 }));
    await assertSucceeds(submit(lead, 'declaredRevision'));
    await assertFails(submit(lead, 'declaredRevision', leadDelivery));
    assert.equal((await read(lead)).declaredRevision, 1);
    assert.equal((await actor(master, path + '/participants/celebrant/declaredRevision').get()).val(), 1);
    await assertFails(actor(master).update(ritualChanges(id, record, { ...record, slot: 8 })));
    await assertFails(actor(identities[lead], path + '/participants/celebrant/receipt').set({ applied: true }));
});

test('reassignment and session close deny invalid mutations and preserve resolved scope', async () => {
    await resolved();
    const delivery = await read(lead);
    await admin(root => root.child(campaign + '/bindings/' + identities[lead]).remove());
    await assertFails(actor(identities[lead], personal(lead)).get());
    await assertFails(submit(lead, 'declaredRevision', delivery));
    await admin(root => root.child(campaign + '/current').remove());
    const otherId = 'b7'.repeat(16);
    await assertFails(actor(master).update(ritualChanges(otherId, null, proposal())));
});
