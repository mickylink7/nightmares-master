import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { acceptRitual, configureRitual, resolveRitual } from './ritual-domain.mjs';
import { identities, preparation, session, terms } from './ritual-fixtures.mjs';

const host = '127.0.0.1', port = 9000;
if (process.env.FIREBASE_DATABASE_EMULATOR_HOST !== host + ':' + port) throw Error('Local emulator required');
const projectId = 'demo-nightmares-b06d2';
const baseline = JSON.parse(readFileSync('npc.rules.json', 'utf8'));
const candidate = JSON.parse(readFileSync('ritual.rules.json', 'utf8'));
const master = 'NightmaresCISyntheticMaster1', lead = identities['fixture-a4'], helper = identities['fixture-b9'];
const bystander = identities['fixture-d21'];
const id = '714acb9546414ab8828a8ff63ac80f38';
const path = 'rituals/v1/' + id;
const current = 'campaign/v1/master/current';
const approved = () => configureRitual(null, session, 0, terms);
let environment;

const privileged = action => environment.withSecurityRulesDisabled(ctx => action(ctx.database().ref()));
function ref(uid, at = path) {
    const ctx = uid ? environment.authenticatedContext(uid) : environment.unauthenticatedContext();
    return at ? ctx.database().ref(at) : ctx.database().ref();
}
const ownPath = seat => path + '/participants/' + seat;
const acceptance = (uid, seat) => ref(uid, ownPath(seat) + '/acceptedRevision');
const phase = uid => ref(uid, path + '/phase');

before(async () => {
    environment = await initializeTestEnvironment({ projectId, database: { host, port, rules: JSON.stringify(candidate) } });
});
after(async () => { await environment?.cleanup(); });
beforeEach(async () => {
    const { id, state, attendance, players, owners, bindings } = session;
    await privileged(root => root.set({
        campaign: { v1: { master: { schemaVersion: 1, revision: 3, players, owners, bindings,
            current: { id, state, attendance, startedWith: attendance, title: 'Sessione artificiale', openedAt: 340, startedAt: 880 },
        } } },
        masterAccess: { v1: { [master]: true } },
        masterContent: { v1: { catalog: { synthetic: true } } },
    }));
});

async function open(ritual = approved()) {
    await assertSucceeds(ref(master).set(ritual));
    return ritual;
}

async function confirm(ritual) {
    for (const [seat, { uid, pg }] of Object.entries(ritual.participants)) {
        await assertSucceeds(acceptance(uid, seat).set(ritual.revision));
        ritual = acceptRitual(ritual, session, ritual.revision, uid, pg);
    }
    return ritual;
}

test('projection preserves every 0.7.0 rules branch exactly', () => {
    const projected = structuredClone(candidate);
    assert.ok(projected.rules.rituals?.v1);
    delete projected.rules.rituals;
    assert.deepEqual(projected, baseline);
});

test('only the authorized Master can create a ritual, including a solitary one', async () => {
    const solitary = configureRitual(null, session, 0, { ...terms, slot: 0, level: 0, assistants: [] });
    await assertFails(ref().set(solitary));
    await assertFails(ref(lead).set(solitary));
    await privileged(root => root.child('masterAccess/v1/' + master).remove());
    await assertFails(ref(master).set(solitary));
    await privileged(root => root.child('masterAccess/v1/' + master).set(true));
    await open(solitary);
});

test('rules reject a fourth or repeated participant, mismatched totals, fractional shares and forged UID', async () => {
    const ritual = approved();
    for (const alter of [
        state => { state.total += 1; },
        state => { state.participants.assistant1.share = 1.5; },
        state => { state.participants.assistant2.uid = bystander; },
        state => { state.participants.assistant2 = { ...state.participants.assistant1 }; },
        state => { state.participants.assistant3 = { pg: 'fixture-d21', uid: bystander, share: 1 }; },
        state => { delete state.participants.celebrant; },
        state => { state.participants.assistant2.acceptedRevision = 1; },
        state => { state.spell = 'Fenomeno\nartificiale'; },
        state => { state.spell = ' Fenomeno artificiale'; },
    ]) {
        const invalid = structuredClone(ritual);
        alter(invalid);
        await assertFails(ref(master).set(invalid));
    }
    await open();
});

test('players read only own seat and necessary fields, with Master content and parents denied', async () => {
    await open();
    assert.equal((await assertSucceeds(ref(lead, ownPath('celebrant')).get())).val().share, 4);
    assert.equal((await assertSucceeds(ref(helper, path + '/spell').get())).val(), terms.spell);
    for (const at of ['rituals/v1', path, path + '/participants', path + '/total',
        ownPath('assistant1'), 'masterContent/v1/catalog']) {
        await assertFails(ref(lead, at).get());
    }
    await assertFails(phase(bystander).get());
    await assertFails(phase().get());
});

test('acceptance is confined to the bound PG, excludes attendees outside the ritual and resists replay', async () => {
    await open();
    await assertFails(acceptance(lead, 'assistant1').set(1));
    await assertFails(acceptance(bystander, 'assistant1').set(1));
    await assertFails(acceptance(helper, 'assistant1').set(2));
    await assertSucceeds(acceptance(helper, 'assistant1').set(1));
    await assertFails(acceptance(helper, 'assistant1').set(1));
    await assertFails(acceptance(helper, 'assistant1').remove());
    await assertFails(ref(helper, ownPath('assistant1') + '/share').set(3));
    await assertFails(phase(helper).set('resolved'));
    await assertFails(phase(helper).set('cancelled'));
});

test('editing the shares clears confirmations, with stale writes denied after reconnection', async () => {
    const ritual = await confirm(await open());
    const updated = configureRitual(ritual, session, 1, { ...terms, slot: 8 });
    const stale = structuredClone(updated);
    stale.participants.assistant1.acceptedRevision = 2;
    await assertFails(ref(master).set(stale));
    await assertSucceeds(ref(master).set(updated));
    await assertFails(acceptance(helper, 'assistant1').set(1));
    await assertSucceeds(acceptance(helper, 'assistant1').set(2));
});

test('cancellation is terminal and resolution requires all confirmations and preparation', async () => {
    const ritual = await open();
    await assertFails(ref(master).set({ ...ritual, phase: 'resolved', preparation }));
    await assertFails(ref(master).set({ ...ritual, phase: 'cancelled', preparation }));
    await assertSucceeds(phase(master).set('cancelled'));
    await assertFails(acceptance(lead, 'celebrant').set(1));
    await assertFails(ref(master).set(ritual));
    await assertFails(ref(master).remove());
});

test('resolution freezes the agreed terms and cannot resolve again or be cancelled', async () => {
    const ritual = await confirm(await open());
    const resolved = resolveRitual(ritual, session, 1, preparation);
    await assertFails(ref(master).set({ ...resolved, level: 3 }));
    await assertFails(ref(master).set({ ...resolved, preparation: { ...preparation, preparedMinutes: 9 } }));
    await assertSucceeds(ref(master).set(resolved));
    await assertFails(ref(master).set(resolved));
    await assertFails(phase(master).set('cancelled'));
});

test('a session must already be active, match the ritual and remain active in the post-write state', async () => {
    const ritual = approved();
    await assertFails(ref(master).set({ ...ritual, sessionId: 'fixture-wrong-session' }));
    await privileged(root => root.child(current + '/state').set('lobby'));
    await assertFails(ref(master).set(ritual));
    await privileged(root => root.child(current + '/state').set('active'));
    const confirmed = await confirm(await open());
    const resolved = resolveRitual(confirmed, session, 1, preparation);
    const closeSession = { 'campaign/v1/master/revision': 4, [current]: null };
    await assertFails(ref(master, '').update({ ...closeSession, [path]: resolved }));
    await assertSucceeds(ref(master, '').update(closeSession));
    await assertFails(ref(master).set(resolved));
    await assertFails(phase(lead).get());
});

test('binding changes deny stale Players, and the incoming owner cannot read an old allocation', async () => {
    await open();
    await privileged(root => root.update({
        ['campaign/v1/master/bindings/' + helper]: null,
        ['campaign/v1/master/bindings/' + bystander]: 'fixture-b9',
        'campaign/v1/master/owners/fixture-b9': bystander,
    }));
    await assertFails(acceptance(helper, 'assistant1').set(1));
    await assertFails(ref(helper, ownPath('assistant1')).get());
    await assertFails(ref(bystander, ownPath('assistant1')).get());
});

test('a new connection recovers the resolved allocation outside session, with preparation flags only for the celebrant', async () => {
    const ritual = await confirm(await open());
    await assertSucceeds(ref(master).set(resolveRitual(ritual, session, 1, preparation)));
    await privileged(root => root.child(current).remove());
    const newLeadConnection = ref(lead, path + '/phase');
    assert.equal((await assertSucceeds(newLeadConnection.get())).val(), 'resolved');
    assert.equal((await assertSucceeds(ref(helper, ownPath('assistant1')).get())).val().share, 2);
    await assertSucceeds(ref(lead, path + '/preparation/uninterrupted').get());
    await assertFails(ref(helper, path + '/preparation/uninterrupted').get());
    await assertFails(ref(bystander, ownPath('celebrant')).get());
});

test('application receipts are closed to every actor until atomic persistence is qualified', async () => {
    const ritual = await confirm(await open());
    await assertSucceeds(ref(master).set(resolveRitual(ritual, session, 1, preparation)));
    for (const uid of [lead, helper, bystander, master, undefined]) {
        await assertFails(ref(uid, ownPath('celebrant') + '/receipt').set({ applied: true }));
        await assertFails(ref(uid, ownPath('assistant1') + '/receipt').set({ applied: true }));
    }
});
