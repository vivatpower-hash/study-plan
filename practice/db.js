/* IndexedDB storage — everything stays on this device. */
const DB_NAME = 'exam-practice';
const DB_VER = 2; // v2: + tabsets, tsprog (existing stores untouched)
let _db = null;

function idbOpen() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('questions')) db.createObjectStore('questions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains('attempts')) {
        const s = db.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true });
        s.createIndex('qid', 'qid');
      }
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'qid' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
      if (!db.objectStoreNames.contains('tabsets')) db.createObjectStore('tabsets', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('tsprog')) db.createObjectStore('tsprog', { keyPath: 'id' });
    };
    r.onsuccess = () => { _db = r.result; _db.onversionchange = () => { try { _db.close(); } catch (e) {} _db = null; }; res(_db); };
    r.onerror = () => rej(r.error);
  });
}

function _tx(store, mode, fn) {
  return idbOpen().then(db => new Promise((res, rej) => {
    const tx = db.transaction(store, mode);
    const s = tx.objectStore(store);
    let out, err = null;
    Promise.resolve().then(() => fn(s)).then(v => { out = v; }, e => { err = e; try { tx.abort(); } catch (x) {} });
    tx.oncomplete = () => (err ? rej(err) : res(out));
    tx.onerror = e => { err = err || tx.error || (e.target && e.target.error) || new Error('IndexedDB error'); };
    tx.onabort = () => rej(err || tx.error || new Error('IndexedDB aborted'));
  }));
}
function _req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error || new Error('IndexedDB request failed')); }); }

const DB = {
  async get(store, key) { let v; await _tx(store, 'readonly', s => _req(s.get(key)).then(x => { v = x; })); return v; },
  async all(store) { let v; await _tx(store, 'readonly', s => _req(s.getAll()).then(x => { v = x; })); return v || []; },
  async put(store, val) { let k; await _tx(store, 'readwrite', s => _req(s.put(val)).then(x => { k = x; })); return k; },
  async del(store, key) { await _tx(store, 'readwrite', s => _req(s.delete(key))); },
  async putMany(store, vals) { await _tx(store, 'readwrite', s => Promise.all(vals.map(v => _req(s.put(v))))); },
  async byIndex(store, idx, key) { let v; await _tx(store, 'readonly', s => _req(s.index(idx).getAll(key)).then(x => { v = x; })); return v || []; },
  async meta(k, v) {
    if (v === undefined) { const r = await DB.get('meta', k); return r ? r.v : undefined; }
    await DB.put('meta', { k, v });
  },
};
window.DB = DB;
