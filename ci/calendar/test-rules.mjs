import assert from 'node:assert/strict';
import { before, after, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

const host = '127.0.0.1';
const port = 9000;
if (process.env.FIREBASE_DATABASE_EMULATOR_HOST !== `${host}:${port}`) throw Error('Local emulator required');
const projectId = 'demo-nightmares-b06d2';
const master = 'NightmaresCISyntheticMaster1';
const one = 'calendar-synthetic-a';
const two = 'calendar-synthetic-b';
const path = 'calendar/v1';
const start = 146343;
const archive = 'campaign/v1/master';
const rules = readFileSync('calendar.rules.json', 'utf8');
let env;

before(async () => { env = await initializeTestEnvironment({ projectId, database: { host, port, rules } }); });
after(async () => { await env?.cleanup(); });

async function seed(write) {
    await env.withSecurityRulesDisabled(ctx => write(ctx.database().ref()));
}

beforeEach(async () => {
    await seed(root => root.set({ campaign: { v1: { master: {
        schemaVersion: 1, revision: 3, bindings: { [one]: 'pg-a', [two]: 'pg-b' },
        owners: { 'pg-a': one, 'pg-b': two },
        players: {
            'pg-a': { name: 'PG sintetico A', active: true, baseXp: 0, level: 1 },
            'pg-b': { name: 'PG sintetico B', active: true, baseXp: 0, level: 1 },
        },
    } } } }));
});

function ref(uid, suffix = '') {
    const context = uid ? env.authenticatedContext(uid) : env.unauthenticatedContext();
    return context.database().ref(path + suffix);
}

const state = revision => ({ revision, clock: { date: start }, births: { 'pg-a': 145000, 'pg-b': 144000 } });
const init = () => assertSucceeds(ref(master).set(state(1)));

test('Master initializes the calendar and updates it with an ordered revision', async () => {
    await init();
    await assertSucceeds(ref(master).set({ ...state(2), clock: { date: start + 5, from: start } }));
    assert.equal((await ref(master).once('value')).val().clock.date, start + 5);
});

test('associated Player reads shared clock and own birth only', async () => {
    await init();
    assert.deepEqual((await ref(one, '/clock').once('value')).val(), { date: start });
    assert.equal((await ref(one, '/births/pg-a').once('value')).val(), 145000);
    for (const suffix of ['', '/births', '/births/pg-b']) await assertFails(ref(one, suffix).once('value'));
});

test('calendar reads require active reciprocal association', async () => {
    await init();
    for (const uid of [null, 'unbound-synthetic']) await assertFails(ref(uid, '/clock').once('value'));
    await seed(root => root.child(archive + '/players/pg-a/active').set(false));
    await assertFails(ref(one, '/clock').once('value'));
    await seed(root => root.update({
        [archive + '/players/pg-a/active']: true, [archive + '/owners/pg-a']: null,
    }));
    await assertFails(ref(one, '/births/pg-a').once('value'));
});

test('even an associated Player cannot change clock, birth or calendar state', async () => {
    await init();
    await assertFails(ref(one, '/clock/date').set(start + 1));
    await assertFails(ref(one, '/births/pg-a').set(start));
    await assertFails(ref(one).set(state(2)));
});

test('rejects invalid dates, unknown fields and an invalid advance interval', async () => {
    for (const date of [start - 1, start + 0.5, 3650000]) {
        await assertFails(ref(master).set({ revision: 1, clock: { date } }));
    }
    await assertFails(ref(master).set({ revision: 1, clock: { date: start, extra: true } }));
    await assertFails(ref(master).set({ revision: 1, clock: { date: start, from: start } }));
    await assertFails(ref(master).set({ revision: 1, births: { 'pg-a': -1 } }));
    await assertFails(ref(master).set({ revision: 1, surprise: true }));
});

test('stale numbers and whole-calendar deletion are denied', async () => {
    await init();
    await assertFails(ref(master).set(state(1)));
    await assertFails(ref(master).set(state(3)));
    await assertFails(ref(master).set(null));
    await assertSucceeds(ref(master).set({ revision: 2 }));
    assert.equal((await ref(one, '/births/pg-a').once('value')).val(), null);
});
