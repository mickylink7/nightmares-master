import { openPlayerStore } from './player-store.mjs';

const scope = {
    environment: 'synthetic', playerUid: 'FixturePlayer17', pg: 'fixture-pg17',
    installationId: 'fixture-installation-a', copyUid: 'FixtureCopyA', epoch: 1,
};
const sheet = {
    version: 2, profile: { name: 'Figura sintetica 17', magic: {} },
    zones: Array.from({ length: 6 }, () => ({ grade: 0 })),
    load: 5, stress: 1, clock: 20, pendingCast: null, backlash: null, history: [],
};
const allocation = {
    id: 'a'.repeat(32), seat: 'celebrant',
    ritual: { phase: 'resolved', level: 2, slot: 4, participants: {
        celebrant: { pg: scope.pg, uid: scope.playerUid, share: 4 },
    }, preparation: { conditionsAdequate: true, uninterrupted: true } },
};
const reservation = { id: allocation.id, seat: allocation.seat, copyUid: scope.copyUid, epoch: 1, phase: 'reserved' };
const effective = state => ({ personalLimit: 7, concentrationBonus: 4 - state.stress });

globalThis.lab = {
    sheet, scope, allocation, reservation, status: 'idle',
    async open(overrides = {}, fault) {
        lab.release = false;
        lab.staged = false;
        lab.store = await openPlayerStore({ ...scope, ...overrides }, {
            beforeCommit(tx) {
                if (fault === 'constraint') tx.objectStore('sheet').add({}, 'current');
                if (fault === 'hold') {
                    // Queue an actual request each time so transaction completion cannot precede tab teardown.
                    const hold = () => {
                        const request = tx.objectStore('sheet').get('current');
                        request.onsuccess = () => {
                            lab.staged = true;
                            if (!lab.release) hold();
                        };
                    };
                    hold();
                }
            },
        });
    },
    apply(details = reservation, terms = allocation) {
        return lab.store.apply(terms, details, effective);
    },
    begin(operation) {
        lab.status = 'pending';
        lab.work = operation.then(result => {
            lab.status = result.status;
            return result;
        }, error => {
            lab.status = 'error';
            return { error: error.message, name: error.name };
        });
    },
    async attempt(operation) {
        try { return await operation; }
        catch (error) { return { error: error.message, name: error.name }; }
    },
};
