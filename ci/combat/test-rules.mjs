import assert from 'node:assert/strict';
import { before, after, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

const host = '127.0.0.1';
const port = 9000;
if (process.env.FIREBASE_DATABASE_EMULATOR_HOST !== `${host}:${port}`) throw Error('Local emulator required');
const projectId = 'demo-nightmares-b06d2';
const master = 'NightmaresCISyntheticMaster1';
const path = 'combat/v1';
const archive = 'campaign/v1/master';
const device = '00000000-0000-4000-8000-000000000001';
const version = '00000000-0000-4000-8000-000000000002';
const rules = readFileSync('combat.rules.json', 'utf8');
let env;
const state = revision => ({ revision, device, stamp: version,
    views: { a: { round: 1, ownTurn: true }, b: { round: 1, ownTurn: false } } });

before(async () => { env = await initializeTestEnvironment({ projectId, database: { host, port, rules } }); });
after(async () => { await env?.cleanup(); });

async function seed(write) {
    await env.withSecurityRulesDisabled(ctx => write(ctx.database().ref()));
}

beforeEach(async () => {
    await seed(root => root.set({ campaign: { v1: { master: {
        schemaVersion: 1, revision: 3, bindings: { a: 'pg-a', b: 'pg-b' }, owners: { 'pg-a': 'a', 'pg-b': 'b' },
        players: {
            'pg-a': { name: 'PG A', active: true, baseXp: 0, level: 1 },
            'pg-b': { name: 'PG B', active: true, baseXp: 0, level: 1 },
        },
    } } } }));
});

function ref(uid, suffix = '') {
    const context = uid ? env.authenticatedContext(uid) : env.unauthenticatedContext();
    return context.database().ref(path + suffix);
}

const init = () => assertSucceeds(ref(master).set(state(1)));

test('Master pubblica una revisione atomica', async () => {
    await init();
    await assertSucceeds(ref(master).set(state(2)));
    assert.deepEqual((await ref(master).once('value')).val(), state(2));
});

test('Player legge esclusivamente la propria proiezione', async () => {
    await init();
    assert.deepEqual((await ref('a', '/views/a').once('value')).val(), { round: 1, ownTurn: true });
    for (const suffix of ['', '/views', '/views/b', '/device']) await assertFails(ref('a', suffix).once('value'));
});

test('Anonimi e utenti non associati ricevono rifiuto', async () => {
    await init();
    for (const uid of [null, 'unbound']) await assertFails(ref(uid, '/views/a').once('value'));
});

test('Revoca e archiviazione negano la lettura del dato precedentemente pubblicato', async () => {
    await init();
    await seed(root => root.child(archive + '/owners/pg-a').remove());
    await assertFails(ref('a', '/views/a').once('value'));
    await seed(root => root.child(archive + '/players/pg-b/active').set(false));
    await assertFails(ref('b', '/views/b').once('value'));
});

test('Un Player non pubblica o conclude lo scontro', async () => {
    await init();
    await assertFails(ref('a').set(state(2)));
    await assertFails(ref('a', '/views/a/round').set(2));
});

test('Rifiuto di revisioni obsolete, tipi errati e campi privati', async () => {
    await init();
    await assertFails(ref(master).set(state(1)));
    await assertFails(ref(master).set({ ...state(2), enemies: { hp: 12 } }));
    await assertFails(ref(master).set({ ...state(2), views: { a: { round: 1, ownTurn: false, name: 'X' } } }));
    await assertFails(ref(master).set({ ...state(2), views: { a: { round: 0, ownTurn: false } } }));
});

test('Conclusione rimuove tutte le viste senza rimuovere i dati permanenti', async () => {
    await init();
    await assertSucceeds(ref(master).set({ revision: 2, device, stamp: version }));
    assert.equal((await ref('a', '/views/a').once('value')).val(), null);
    assert.equal((await env.authenticatedContext(master).database().ref(archive + '/revision').once('value')).val(), 3);
});
