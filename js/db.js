import { DATA_STORES, PORTABLE_KEYS } from './backup.js';
// IndexedDB wrapper. Everything the app knows lives on this device; sync (later, optional) only copies it.
const DB_NAME = 'english-os';
const VERSION = 1;
const STORES = DATA_STORES;

let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function run(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onabort = () => reject(t.error || new Error('Storage transaction aborted'));
    t.onerror = () => reject(t.error);
  }));
}

function transaction(stores, mode, work) {
  return open().then(database => new Promise((resolve, reject) => {
    const tx = database.transaction(stores, mode);
    let failure;
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure || tx.error || new Error('Storage transaction aborted'));
    work(tx, error => { failure = error; tx.abort(); });
  }));
}

export async function exportLearning() {
  const backup = { format: 'english-os', version: 1, records: {}, learning: {} };
  await transaction([...STORES, 'kv'], 'readonly', tx => {
    for (const name of STORES) {
      const request = tx.objectStore(name).getAll();
      request.onsuccess = () => { backup.records[name] = request.result; };
    }
    for (const key of PORTABLE_KEYS) {
      const request = tx.objectStore('kv').get(key);
      request.onsuccess = () => { if (request.result !== undefined) backup.learning[key] = request.result; };
    }
  });
  return backup;
}

export function restoreLearning(backup) {
  return transaction([...STORES, 'kv'], 'readwrite', (tx, abort) => {
    function add(store, key, value) {
      const request = store.get(key);
      request.onsuccess = () => {
        if (request.result === undefined) {
          if (store.keyPath) store.add(value);
          else store.add(value, key);
        } else if (JSON.stringify(request.result) !== JSON.stringify(value)) {
          abort(new Error('The backup conflicts with learning data on this device. Restore it into an empty browser profile.'));
        }
      };
    }
    for (const name of STORES) {
      const store = tx.objectStore(name);
      for (const record of backup.records[name]) add(store, record.id, record);
    }
    const kv = tx.objectStore('kv');
    for (const [key, value] of Object.entries(backup.learning)) add(kv, key, value);
  });
}

export const db = {
  all: store => run(store, 'readonly', s => s.getAll()),
  put: (store, rec) => run(store, 'readwrite', s => { s.put(rec); }),
  putMany: (store, list) => run(store, 'readwrite', s => { for (const r of list) s.put(r); }),
  del: (store, id) => run(store, 'readwrite', s => { s.delete(id); }),
  get: key => run('kv', 'readonly', s => s.get(key)),
  set: (key, val) => run('kv', 'readwrite', s => { s.put(val, key); }),
  finishSession: session => transaction(['sessions', 'kv'], 'readwrite', tx => {
    tx.objectStore('sessions').put(session);
    const kv = tx.objectStore('kv');
    const current = kv.get('session-draft');
    current.onsuccess = () => { if (current.result?.id === session.id) kv.delete('session-draft'); };
  }),
  saveFeedback: (session, cards, mistakes) => open().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(STORES, 'readwrite');
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error || new Error('Feedback could not be saved'));
    transaction.objectStore('sessions').put(session);
    for (const card of cards) transaction.objectStore('cards').put(card);
    for (const mistake of mistakes) transaction.objectStore('mistakes').put(mistake);
  })),
  wipe: () => Promise.all([...STORES, 'kv'].map(st => run(st, 'readwrite', s => { s.clear(); }))),
};

export async function requestPersistence() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch { /* unsupported */ }
  return false;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
