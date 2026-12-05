import { evaluateRitualShare } from '../../alpha-050-rules-rc/js/ritual-domain.mjs';

const stores = ['sheet', 'operations', 'outbox'];
const current = 'current';
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const validOperation = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);

function requireState(condition, error) {
    if (!condition) throw Error(error);
}

function transaction(db, mode, action, beforeCommit) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : {});
        let result, failure;
        const guard = callback => value => {
            try { callback(value); }
            catch (error) {
                failure = error;
                tx.abort();
            }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure ?? tx.error ?? Error('TRANSACTION_ABORTED'));
        const read = (store, key, callback) => {
            const request = key === undefined ? tx.objectStore(store).getAll() : tx.objectStore(store).get(key);
            request.onsuccess = guard(() => callback(request.result));
        };
        guard(() => action({
            read,
            put: (store, key, value) => tx.objectStore(store).put(value, key),
            add: (store, key, value) => tx.objectStore(store).add(value, key),
            remove: (store, key) => tx.objectStore(store).delete(key),
            finish: value => { result = value; },
            prepared: () => beforeCommit?.(tx),
        }))();
    });
}

function checkSheet(sheet) {
    requireState(sheet?.version === 2 && sheet.profile && Array.isArray(sheet.zones) &&
        Number.isSafeInteger(sheet.load) && sheet.load >= 0 &&
        Number.isSafeInteger(sheet.stress) && sheet.stress >= 0 && sheet.stress <= 10, 'INVALID_FIXTURE_SHEET');
}

export async function openPlayerStore(scope, options = {}) {
    const { environment, playerUid, pg, installationId, copyUid, epoch } = scope;
    requireState(environment === 'synthetic' && [playerUid, pg, installationId, copyUid].every(validId) &&
        Number.isSafeInteger(epoch) && epoch > 0, 'INVALID_SCOPE');
    const name = JSON.stringify(['ritual-persistence-lab', environment, playerUid, pg, installationId]);
    const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => stores.forEach(store => request.result.createObjectStore(store));
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
    db.onversionchange = () => db.close();
    const identity = { environment, playerUid, pg, installationId, copyUid, epoch };
    const sameCopy = other => other && Object.keys(identity).every(key => other[key] === identity[key]);
    const write = action => transaction(db, 'readwrite', action, options.beforeCommit);
    const inspect = action => transaction(db, 'readonly', action);
    const activeRecord = row => {
        requireState(row && sameCopy(row.identity), 'RECONCILIATION_REQUIRED');
        return row;
    };
    const nextRevision = row => {
        requireState(Number.isSafeInteger(row.revision + 1), 'REVISION_EXHAUSTED');
        return row.revision + 1;
    };

    return {
        close: () => db.close(),
        // A separate enrollment or explicit reconciliation supplies the opening fixture.
        enrollFixture: (sheet, disposition) => write(tx => tx.read('sheet', current, row => {
            requireState(!row && ['new-pg', 'reconciled-by-supervisor'].includes(disposition), 'ENROLLMENT_REQUIRED');
            checkSheet(sheet);
            tx.add('sheet', current, { identity, revision: 1, checkpoint: 0, sheet, undo: null });
            tx.finish({ status: 'saved' });
        })),
        read: () => inspect(tx => tx.read('sheet', current, row => {
            if (row) activeRecord(row);
            tx.finish(row ?? null);
        })),
        personal: (change, expectedRevision) => write(tx => tx.read('sheet', current, row => {
            activeRecord(row);
            requireState(expectedRevision === undefined || row.revision === expectedRevision, 'STALE_PERSONAL_REVISION');
            const sheet = structuredClone(row.sheet);
            requireState(change(sheet) === undefined, 'SYNCHRONOUS_PERSONAL_CHANGE_REQUIRED');
            checkSheet(sheet);
            const revision = nextRevision(row);
            tx.put('sheet', current, { ...row, revision, sheet, undo: row.sheet });
            tx.prepared();
            tx.finish({ status: 'saved', revision });
        })),
        undo: expectedRevision => write(tx => tx.read('sheet', current, row => {
            activeRecord(row);
            requireState(row.revision === expectedRevision && row.undo, 'UNDO_UNAVAILABLE');
            tx.put('sheet', current, { ...row, revision: nextRevision(row), sheet: row.undo, undo: null });
            tx.finish({ status: 'saved' });
        })),
        apply: (allocation, reservation, effectiveMagic) => write(tx => tx.read('sheet', current, row => {
            activeRecord(row);
            const { id, seat, ritual } = allocation;
            const participant = ritual.participants?.[seat];
            requireState(validOperation(id) && participant?.pg === pg && participant.uid === playerUid &&
                reservation.id === id && reservation.seat === seat && reservation.copyUid === copyUid &&
                reservation.epoch === epoch, 'INVALID_RESERVATION');
            tx.read('operations', id, seen => {
                if (seen) {
                    requireState(seen.seat === seat && seen.epoch === epoch, 'RECONCILIATION_REQUIRED');
                    tx.finish({ status: 'duplicate', evaluation: seen.evaluation });
                    return;
                }
                requireState(reservation.phase === 'reserved', 'RECONCILIATION_REQUIRED');
                requireState(!row.sheet.pendingCast && !row.sheet.backlash, 'PERSONAL_MAGIC_PENDING');
                const evaluation = evaluateRitualShare(ritual, pg, { ...effectiveMagic(row.sheet), load: row.sheet.load });
                const checkpoint = row.checkpoint + 1;
                requireState(Number.isSafeInteger(checkpoint), 'CHECKPOINT_EXHAUSTED');
                const receipt = { id, seat, copyUid, epoch, phase: 'confirmed' };
                tx.add('operations', id, { ...receipt, checkpoint, evaluation, rollPending: evaluation.dc !== null });
                tx.add('outbox', id, receipt);
                tx.put('sheet', current, { ...row, revision: nextRevision(row), checkpoint, undo: null,
                    sheet: { ...row.sheet, load: evaluation.after } });
                tx.prepared();
                tx.finish({ status: 'saved', evaluation });
            });
        })),
        operations: () => inspect(tx => tx.read('operations', undefined, tx.finish)),
        outbox: () => inspect(tx => tx.read('outbox', undefined, tx.finish)),
        acknowledge: remote => write(tx => tx.read('sheet', current, row => {
            activeRecord(row);
            requireState(validOperation(remote.id), 'INVALID_CONFIRMATION');
            tx.read('operations', remote.id, operation => {
                requireState(operation && ['id', 'seat', 'epoch', 'copyUid', 'phase'].every(key => operation[key] === remote[key]),
                    'INVALID_CONFIRMATION');
                tx.remove('outbox', remote.id);
                tx.finish({ status: 'confirmed' });
            });
        })),
        exportSnapshot: () => inspect(tx => tx.read('sheet', current, row => {
            activeRecord(row);
            const { checkpoint, revision, sheet } = row;
            tx.finish({ format: 'ritual-persistence-lab/1', identity, checkpoint, revision, sheet });
        })),
        restoreSnapshot: (backup, expectedRevision) => write(tx => tx.read('sheet', current, row => {
            activeRecord(row);
            requireState(row.revision === expectedRevision, 'STALE_RESTORE');
            requireState(backup?.format === 'ritual-persistence-lab/1' && sameCopy(backup.identity) &&
                backup.checkpoint === row.checkpoint && Number.isSafeInteger(backup.revision) &&
                backup.revision > 0 && backup.revision <= row.revision, 'RECONCILIATION_REQUIRED');
            checkSheet(backup.sheet);
            tx.read('outbox', undefined, pending => {
                requireState(!pending.length, 'RECEIPT_PENDING');
                if (JSON.stringify(backup.sheet) === JSON.stringify(row.sheet)) {
                    tx.finish({ status: 'unchanged' });
                    return;
                }
                tx.put('sheet', current, { ...row, revision: nextRevision(row), sheet: backup.sheet, undo: null });
                tx.finish({ status: 'saved' });
            });
        })),
    };
}
