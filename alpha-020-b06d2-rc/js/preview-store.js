import {acknowledge} from './messages.js';
import {transition} from './transaction.js';
import {validateArchive,verifyBackup,restoreTransition} from './backup.js';
import {PREVIEW_KEY,resolveEnvironment} from './environment.js';

const KEY = PREVIEW_KEY;
const STORE = 'archive';
const RECORD = 'campaign';

function openIndexedArchive() {
  const opened = new Promise((resolve, reject) => {
    const request = indexedDB.open(KEY, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });

  return async change => {
    const db = await opened;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, change ? 'readwrite' : 'readonly');
      const store = transaction.objectStore(STORE);
      const request = store.get(RECORD);
      let next;
      let failure;
      request.onsuccess = () => {
        try {
          // Existing 06D2 previews are imported on their first successful write.
          const current = validateArchive(request.result ?? JSON.parse(localStorage.getItem(KEY) ?? 'null'));
          next = change ? validateArchive(change(current)) : current;
          if (change) store.put(next, RECORD);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(next);
      transaction.onabort = () => reject(failure ?? transaction.error ?? Error('PREVIEW_TRANSACTION_ABORTED'));
    });
  };
}

export function openPreviewArchive(transact = openIndexedArchive()) {
  const channel = new BroadcastChannel(KEY);
  return {
    read: () => transact(),
    subscribe: listener => channel.addEventListener('message', listener),
    update: change => navigator.locks.request(KEY, async () => {
      // Web Locks serialize commands, while the IndexedDB transaction reads the
      // committed snapshot independently of the tab's localStorage cache.
      const next = await transact(change);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // The legacy snapshot is best effort. IndexedDB already committed.
      }
      channel.postMessage(null);
      return next;
    }),
  };
}

export function previewStore(onState,onConnection,onError,makeArchive = openPreviewArchive) {
  if (!navigator.locks || resolveEnvironment(location) !== 'preview') throw Error('Anteprima richiede localhost e Web Locks');
  const archive = makeArchive();
  async function read() {
    try {
      onState(await archive.read());
      onConnection(true);
    } catch {
      onConnection(false);
      onError('Archivio dimostrativo non leggibile. Nessuna scrittura eseguita.');
    }
  }
  archive.subscribe(read);
  void read();
  return {
    ack: (uid,pg,id) => archive.update(current => acknowledge(current,uid,pg,id)),
    now: () => Date.now(),
    snapshot: () => archive.read(),
    restore: async (expected,backup) => {
      const checked = await verifyBackup(backup,'preview');
      const before = validateArchive(expected);
      return archive.update(current => restoreTransition(current,before,checked.archive,checked.backupVersion));
    },
    submit: (expected,commands) => archive.update(current => transition(current.revision === 0 ? null : current,expected,commands)),
  };
}
