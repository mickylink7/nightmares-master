import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';

const host = '127.0.0.1', port = 9100;
const projectId = 'demo-nightmares-ritual-r2';
if (process.env.FIREBASE_DATABASE_EMULATOR_HOST !== host + ':' + port) throw Error('R2 loopback required');
const baseline = JSON.parse(readFileSync('ritual.rules.json', 'utf8'));
const candidate = JSON.parse(readFileSync('persistence.rules.json', 'utf8'));
const master = 'NightmaresCISyntheticMaster1', player = 'FixturePlayer17', otherPlayer = 'FixturePlayer51';
const a = 'FixtureCopyA', b = 'FixtureCopyB', otherCopy = 'FixtureOtherCopy';
const pg = 'fixture-pg17', otherPg = 'fixture-pg51', path = 'persistenceLab/v1/' + pg;
const otherPath = 'persistenceLab/v1/' + otherPg;
const first = 'a'.repeat(32), second = 'b'.repeat(32), openId = 'c'.repeat(32);
const campaign = 'campaign/v1/master';
const grant = (copyUid = a, enabled = true, epoch = 1) => ({ playerUid: player, copyUid, epoch, enabled });
const operation = (copyUid = a, epoch = 1, phase = 'reserved', seat = 'celebrant') => ({ copyUid, epoch, phase, seat });
const record = (id, at = path) => at + '/operations/' + id;
const reserve = (id, entry = operation()) => ({ pending: id, ['operations/' + id]: entry });
const confirm = id => ({ pending: 'none', ['operations/' + id + '/phase']: 'confirmed' });
let environment;

function actor(uid, at = path) {
    const ctx = uid ? environment.authenticatedContext(uid) : environment.unauthenticatedContext();
    return ctx.database().ref(at);
}
const admin = action => environment.withSecurityRulesDisabled(ctx => action(ctx.database().ref()));
const grantAt = (value = grant()) => assertSucceeds(actor(master, path + '/grant').set(value));

before(async () => {
    environment = await initializeTestEnvironment({ projectId, database: { host, port, rules: JSON.stringify(candidate) } });
});
after(async () => environment?.cleanup());
beforeEach(async () => {
    const ritual = phase => ({ phase, participants: {
        celebrant: { pg, uid: player, share: 4 },
        assistant1: { pg: otherPg, uid: otherPlayer, share: 1 },
    } });
    await admin(root => root.set({
        campaign: { v1: { master: { schemaVersion: 1, revision: 1,
            bindings: { [player]: pg, [otherPlayer]: otherPg },
            owners: { [pg]: player, [otherPg]: otherPlayer },
            players: { [pg]: { active: true }, [otherPg]: { active: true } },
        } } },
        masterAccess: { v1: { [master]: true } },
        rituals: { v1: { [first]: ritual('resolved'), [second]: ritual('resolved'), [openId]: ritual('open') } },
    }));
});

test('only the isolated additive branch differs and original receipts remain closed', async () => {
    const projected = structuredClone(candidate);
    assert.ok(projected.rules.persistenceLab.v1);
    delete projected.rules.persistenceLab;
    assert.deepEqual(projected, baseline);
    await assertFails(actor(player, 'rituals/v1/' + first + '/participants/celebrant/receipt').set({ applied: true }));
});

test('Master enrollment binds an independent copy to the active campaign association', async () => {
    const target = path + '/grant';
    await assertFails(actor(player, target).set(grant()));
    await assertFails(actor(master, target).set(grant(player)));
    await assertFails(actor(master, target).set({ ...grant(), playerUid: otherPlayer }));
    await admin(root => root.child('masterAccess/v1/' + master).set(false));
    await assertFails(actor(master, target).set(grant()));
    await admin(root => root.child('masterAccess/v1/' + master).set(true));
    await grantAt();
    assert.deepEqual((await assertSucceeds(actor(a, target).get())).val(), grant());
    await assertFails(actor(player, target).get());
    await assertFails(actor(b, target).get());
});

test('reservation requires resolved allocation and atomic pointer, including after session close', async () => {
    await grantAt();
    await assertFails(actor(a, record(first)).set(operation()));
    await assertFails(actor(a, path + '/pending').set(first));
    await assertFails(actor(a).update(reserve(openId)));
    await assertFails(actor(a).update(reserve(first, operation(a, 1, 'reserved', 'assistant1'))));
    await assertFails(actor(a).update(reserve(first, { ...operation(), load: 21 })));
    const attempts = await Promise.allSettled([actor(a).update(reserve(first)), actor(a).update(reserve(second))]);
    assert.equal(attempts.filter(x => x.status === 'fulfilled').length, 1);
    const id = (await assertSucceeds(actor(a, path + '/pending').get())).val();
    assert.ok([first, second].includes(id));
    assert.deepEqual((await assertSucceeds(actor(a, record(id)).get())).val(), operation());
    await assertFails(actor(a).update(reserve(id)));
});

test('another device with the same Player association cannot reserve or confirm the active copy’s operation', async () => {
    await grantAt();
    await assertFails(actor(player).update(reserve(first)));
    await assertFails(actor(b).update(reserve(first, operation(b))));
    await assertFails(actor().update(reserve(first)));
    await assertSucceeds(actor(a).update(reserve(first)));
    await assertFails(actor(b).update(confirm(first)));
    await assertFails(actor(player).update(confirm(first)));
    await assertFails(actor(b, record(first) + '/phase').get());
});

test('a copy authorised for another PG cannot send or read this PG’s receipt', async () => {
    await grantAt();
    await assertSucceeds(actor(master, otherPath + '/grant').set({ ...grant(otherCopy), playerUid: otherPlayer }));
    await assertSucceeds(actor(a).update(reserve(first)));
    await assertFails(actor(otherCopy).update(confirm(first)));
    await assertFails(actor(otherCopy, record(first)).get());
    await assertFails(actor(otherCopy, otherPath).update(reserve(first, operation(otherCopy))));
    await assertSucceeds(actor(otherCopy, otherPath).update(reserve(first, operation(otherCopy, 1, 'reserved', 'assistant1'))));
    await assertSucceeds(actor(otherCopy, otherPath).update(confirm(first)));
    assert.equal((await actor(a, record(first) + '/phase').get()).val(), 'reserved');
});

test('confirmation is atomic and immutable, with re-read available after a lost response', async () => {
    await grantAt();
    await assertSucceeds(actor(a).update(reserve(first)));
    await assertFails(actor(a, path + '/pending').set('none'));
    await assertFails(actor(a, record(first) + '/phase').set('confirmed'));
    await assertFails(actor(a).update({ ...confirm(first), ['operations/' + first + '/epoch']: 2 }));
    await assertSucceeds(actor(a).update(confirm(first)));
    const reconnect = actor(a, record(first));
    assert.deepEqual((await assertSucceeds(reconnect.get())).val(), operation(a, 1, 'confirmed'));
    await assertFails(actor(a).update(confirm(first)));
    await assertFails(actor(a).update(reserve(first)));
    await assertFails(actor(master, record(first)).remove());
});

test('revocation blocks pending writes and transfer until an explicit reconciliation', async () => {
    await grantAt();
    await assertSucceeds(actor(a).update(reserve(first)));
    await grantAt(grant(a, false));
    await assertFails(actor(a).update(confirm(first)));
    await assertFails(actor(master, path + '/grant').set(grant(b, true, 2)));
    await assertFails(actor(master, path + '/pending').set('none'));
    await grantAt(grant());
    await assertSucceeds(actor(a).update(confirm(first)));
    await grantAt(grant(a, false));
    await grantAt(grant(b, true, 2));
    await assertFails(actor(a).update(reserve(second)));
    await assertFails(actor(b).update(reserve(first, operation(b, 2))));
    assert.equal((await assertSucceeds(actor(b, record(first) + '/phase').get())).val(), 'confirmed');
    await assertFails(actor(b, record(first)).get());
    await assertSucceeds(actor(b).update(reserve(second, operation(b, 2))));
});

test('changed account association revokes even the copy authority and preserves the pending operation', async () => {
    await grantAt();
    await assertSucceeds(actor(a).update(reserve(first)));
    await admin(root => root.child(campaign + '/bindings/' + player).remove());
    await assertFails(actor(a).update(confirm(first)));
    await assertFails(actor(a, record(first)).get());
    assert.equal((await assertSucceeds(actor(master, path + '/pending').get())).val(), first);
});
