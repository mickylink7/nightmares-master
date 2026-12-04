import assert from 'node:assert/strict';
import { before, after, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

const host = '127.0.0.1', port = 9000;
if (process.env.FIREBASE_DATABASE_EMULATOR_HOST !== host + ':' + port) throw Error('Local emulator required');
const projectId = 'demo-nightmares-b06d2';
const master = 'NightmaresCISyntheticMaster1', active = 'NPCFixtureActive3', inactive = 'NPCFixtureInactive8';
const stranger = 'NPCFixtureStranger12', revoked = 'NPCFixtureUnbound19';
const path = 'masterContent/v1/npcs';
const flag = 'masterAccess/v1/' + master;
const ids = ['7', 'b', 'c', 'e'].map(value => value.repeat(32));
const first = { id: 'n013-' + ids[0], name: 'Figura artificiale 13', notes: 'Riga sintetica A\nRiga sintetica B' };
const second = { id: 'n021-' + ids[1], name: 'Figura artificiale 21', race: 'Stirpe sintetica' };
const envelope = (revision, kind, entries) => ({
    revision, mutation: { kind, id: ids[revision - 1] }, ...(entries && { data: { entries } }),
});
const baseline = JSON.parse(readFileSync('world.rules.json', 'utf8'));
const candidate = JSON.parse(readFileSync('npc.rules.json', 'utf8'));
let env;

before(async () => { env = await initializeTestEnvironment({ projectId, database: { host, port, rules: JSON.stringify(candidate) } }); });
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
    await env.withSecurityRulesDisabled(ctx => ctx.database().ref().set({
        campaign: { v1: { master: {
            schemaVersion: 1, revision: 2, bindings: { [active]: 'art-a', [inactive]: 'art-b' },
            owners: { 'art-a': active, 'art-b': inactive },
            players: { 'art-a': { active: true }, 'art-b': { active: false } },
        } } },
        masterAccess: { v1: { [master]: true } },
        masterContent: { v1: { catalog: { fixture: { title: 'Esempio sintetico' } }, market: { revision: 3 } } },
    }));
});
function ref(uid, at = path) {
    const ctx = uid ? env.authenticatedContext(uid) : env.unauthenticatedContext();
    return at ? ctx.database().ref(at) : ctx.database().ref();
}
async function setFlag(value) {
    await env.withSecurityRulesDisabled(ctx => ctx.database().ref(flag).set(value));
}
async function initialize() {
    await assertSucceeds(ref(master).set(envelope(1, 'save', { n013: first })));
}

test('P0 · the only structural Rules extension is the NPC registry branch', () => {
    const projected = structuredClone(candidate);
    assert.ok(projected.rules.masterContent.v1.npcs);
    delete projected.rules.masterContent.v1.npcs;
    assert.deepEqual(projected, baseline);
});

for (const [name, uid] of [['active Player', active], ['inactive Player', inactive], ['unbound Player', revoked],
    ['other authenticated account', stranger], ['anonymous', undefined]]) {
    test(`P0 · ${name} cannot read or write the registry, descendants or ancestors`, async () => {
        await initialize();
        for (const at of [path, path + '/data/entries/n013', path + '/data/entries/n013/name',
            path + '/revision', 'masterContent/v1', 'masterContent', '']) {
            await assertFails(ref(uid, at).get());
        }
        await assertFails(ref(uid).set(envelope(2, 'save', { n013: first })));
        await assertFails(ref(uid, path + '/data/entries/n013/name').set('Valore artificiale'));
        await assertFails(ref(uid, 'masterContent/v1').set({ npcs: envelope(2, 'restore') }));
    });
}

test('P0 · missing and revoked flags deny Master reads and writes', async () => {
    await initialize();
    for (const value of [false, null]) {
        await setFlag(value);
        await assertFails(ref(master).get());
        await assertFails(ref(master, path + '/data/entries/n013/name').get());
        await assertFails(ref(master).set(envelope(2, 'restore')));
    }
});

test('P0 · an authorized Master reads the registry and leaves an absent node uninitialized', async () => {
    const missing = await assertSucceeds(ref(master).get());
    assert.equal(missing.val(), null);
    await assertFails(ref(master).set(envelope(1, 'save')));
    await assertFails(ref(master).set(envelope(1, 'delete')));
    await initialize();
    assert.equal((await assertSucceeds(ref(master, path + '/data/entries/n013/name').get())).val(), first.name);
    await assertFails(ref(master, 'masterContent/v1').get());
    await assertFails(ref(master, 'masterContent').get());
    await assertFails(ref(master, '').get());
});

test('P0 · a revisioned create, edit and final delete preserve a valid empty envelope', async () => {
    await initialize();
    const edited = { ...first, name: 'Figura sintetica rinominata', sex: 'Femminile', occupation: 'Mestiere artificiale' };
    await assertSucceeds(ref(master, '').update({ [path]: envelope(2, 'save', { n013: edited }) }));
    assert.equal((await ref(master).get()).val().data.entries.n013.id, first.id);
    await assertSucceeds(ref(master).set(envelope(3, 'delete')));
    assert.deepEqual((await ref(master).get()).val(), envelope(3, 'delete'));
    await assertFails(ref(master).remove());
});

test('P0 · stale revisions, skipped revisions, and reused mutation receipts are rejected', async () => {
    await initialize();
    await assertFails(ref(master).set(envelope(1, 'restore')));
    await assertFails(ref(master).set(envelope(3, 'restore')));
    await assertFails(ref(master).set({ ...envelope(2, 'restore'), mutation: { id: ids[0], kind: 'restore' } }));
    assert.equal((await ref(master, path + '/revision').get()).val(), 1);
});

test('P0 · concurrent Masters competing for a revision produce exactly one committed write', async () => {
    await initialize();
    const revisions = await Promise.allSettled([
        ref(master).set(envelope(2, 'save', { n013: { ...first, name: 'Figura sintetica A' } })),
        ref(master).set({ ...envelope(2, 'save', { n013: { ...first, name: 'Figura sintetica B' } }),
            mutation: { id: ids[2], kind: 'save' } }),
    ]);
    assert.equal(revisions.filter(outcome => outcome.status === 'fulfilled').length, 1);
    assert.equal((await ref(master, path + '/revision').get()).val(), 2);
});

test('P0 · isolated fragment mutations and incompatible path updates are refused', async () => {
    await initialize();
    await assertFails(ref(master, path + '/data/entries/n013/name').set('Altra figura'));
    await assertFails(ref(master, path + '/revision').set(2));
    await assertFails(ref(master, path + '/data').remove());
    await assertFails(ref(master, '').update({ [path]: envelope(2, 'restore'), 'masterContent/v1/catalog': null }));
    assert.equal((await ref(master, path + '/revision').get()).val(), 1);
});

test('P0 · rejects malformed records, invalid IDs, unknown fields and size/type violations', async () => {
    const bad = [
        { ...first, name: ' \t ' }, { ...first, name: '\u00a0 ' }, { ...first, name: null }, { ...first, name: 'x'.repeat(121) },
        { ...first, race: 'x'.repeat(81) }, { ...first, age: 2 }, { ...first, sex: 'Casuale' },
        { ...first, notes: 'x'.repeat(701) }, { ...first, occupation: 'A\nB' },
        { ...first, level: 2 }, { ...first, id: 'n021-' + ids[0] },
    ];
    for (const [index, record] of bad.entries()) {
        await assert.rejects(ref(master).set(envelope(1, 'save', { n013: record })), /permission_denied/i,
            'Invalid record case ' + index + ' was not rejected');
    }
    await assertFails(ref(master).set(envelope(1, 'save', { n401: { ...first, id: 'n401-' + ids[0] } })));
    await assertFails(ref(master).set({ ...envelope(1, 'save'), data: 'invalid' }));
    await assertFails(ref(master).set({ ...envelope(1, 'save'), foreign: 123 }));
    assert.equal((await ref(master).get()).val(), null);
});

test('P0 · ID is immutable on ordinary updates and restored records are installed atomically', async () => {
    await initialize();
    const replacement = { ...first, id: 'n013-' + ids[3], name: 'Figura da backup artificiale' };
    await assertFails(ref(master).set(envelope(2, 'save', { n013: replacement })));
    const restored = envelope(2, 'restore', { n013: replacement, n021: second });
    await assertSucceeds(ref(master).set(restored));
    assert.deepEqual((await ref(master).get()).val(), restored);
    await assertFails(ref(active, path + '/data/entries/n021').get());
});

test('P0 · older clients still read their authorized branches without granting access to NPCs', async () => {
    await initialize();
    assert.equal((await ref(master, 'masterContent/v1/market/revision').get()).val(), 3);
    const catalog = (await ref(master, 'masterContent/v1/catalog').get()).val();
    assert.equal(catalog.fixture.title, 'Esempio sintetico');
    await assertFails(ref(active, 'masterContent/v1/catalog').get());
    await assertFails(ref(master, 'masterAccess/v1/' + master).set(false));
    await assertSucceeds(ref(master).set(envelope(2, 'restore', { n021: second })));
    assert.deepEqual((await ref(master, 'masterContent/v1/catalog').get()).val(), catalog);
});