/* IndexedDB only. All notebooks, pages, strokes, and imported PDFs stay on-device. */
const DB_NAME = 'statute-notebook';
const DB_VERSION = 1;

const DEFAULT_NOTEBOOKS = [
  { name: 'แพ่ง', type: 'statute', color: 'p' },
  { name: 'วิแพ่ง', type: 'statute', color: 'vp' },
  { name: 'อาญา', type: 'statute', color: 'a' },
  { name: 'วิอาญา', type: 'statute', color: 'va' },
  { name: 'กม.พิเศษ', type: 'statute', color: 'sp' },
];

function uid(prefix) {
  const r = (crypto.randomUUID && crypto.randomUUID()) ||
    (Date.now().toString(16) + Math.random().toString(16).slice(2));
  return prefix + r.replace(/-/g, '').slice(0, 16);
}

let _db;
let _open = null;

function openDb() {
  if (_db) return Promise.resolve(_db);
  if (_open) return _open;
  _open = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('notebooks')) {
        db.createObjectStore('notebooks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('pages')) {
        const s = db.createObjectStore('pages', { keyPath: 'id' });
        s.createIndex('byNote', 'notebookId', { unique: false });
      }
      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => { _db = req.result; resolve(_db); };
    req.onerror = () => reject(req.error);
  });
  return _open;
}

function tx(stores, mode, fn) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    t.oncomplete = () => resolve(ctx.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('aborted'));
    const ctx = { result: undefined };
    const storesObj = {};
    for (const n of stores) storesObj[n] = t.objectStore(n);
    Promise.resolve(fn(storesObj, ctx)).catch(reject);
  }));
}

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const DB = {
  uid,
  async seedIfEmpty() {
    return tx(['notebooks', 'pages', 'meta'], 'readwrite', async (s, ctx) => {
      const existing = await req(s.notebooks.getAll());
      if (existing && existing.length) { ctx.result = existing; return; }
      const now = Date.now();
      const books = [];
      for (const d of DEFAULT_NOTEBOOKS) {
        const id = uid('n_');
        const pageId = uid('p_');
        const book = {
          id, name: d.name, type: d.type, color: d.color,
          created: now, updated: now, pageCount: 1, pdfId: null,
          lastPage: 0, divider: 0.38, hideSheet: false, hideWriting: false,
        };
        const page = emptyPage(id, pageId, 0);
        s.notebooks.put(book);
        s.pages.put(page);
        books.push(book);
      }
      s.meta.put({ key: 'seeded', value: true });
      ctx.result = books;
    });
  },
  allNotebooks() {
    return tx(['notebooks'], 'readonly', async (s, ctx) => {
      const list = await req(s.notebooks.getAll());
      list.sort((a, b) => (b.updated || 0) - (a.updated || 0));
      ctx.result = list;
    });
  },
  getNotebook(id) {
    return tx(['notebooks'], 'readonly', async (s, ctx) => {
      ctx.result = await req(s.notebooks.get(id));
    });
  },
  putNotebook(book) {
    book.updated = Date.now();
    return tx(['notebooks'], 'readwrite', (s, ctx) => {
      s.notebooks.put(book);
      ctx.result = book;
    });
  },
  async createNotebook(name, type) {
    const now = Date.now();
    const id = uid('n_');
    const colors = type === 'exam' ? ['ex'] : ['p', 'vp', 'a', 'va', 'sp'];
    const book = {
      id, name: name.trim(), type, color: colors[Math.floor(Math.random() * colors.length)],
      created: now, updated: now, pageCount: 1, pdfId: null,
      lastPage: 0, divider: 0.38, hideSheet: false, hideWriting: false,
    };
    if (type === 'exam') book.color = 'ex';
    const page = emptyPage(id, uid('p_'), 0);
    await tx(['notebooks', 'pages'], 'readwrite', (s) => {
      s.notebooks.put(book);
      s.pages.put(page);
    });
    return book;
  },
  async deleteNotebook(id) {
    await tx(['notebooks', 'pages', 'files'], 'readwrite', async (s) => {
      const book = await req(s.notebooks.get(id));
      const pages = await req(s.pages.index('byNote').getAll(id));
      for (const p of pages) s.pages.delete(p.id);
      if (book && book.pdfId) s.files.delete(book.pdfId);
      s.notebooks.delete(id);
    });
  },
  pagesOf(notebookId) {
    return tx(['pages'], 'readonly', async (s, ctx) => {
      const list = await req(s.pages.index('byNote').getAll(notebookId));
      list.sort((a, b) => a.index - b.index);
      ctx.result = list;
    });
  },
  getPage(id) {
    return tx(['pages'], 'readonly', async (s, ctx) => {
      ctx.result = await req(s.pages.get(id));
    });
  },
  putPage(page) {
    page.updated = Date.now();
    return tx(['pages', 'notebooks'], 'readwrite', async (s, ctx) => {
      s.pages.put(page);
      const book = await req(s.notebooks.get(page.notebookId));
      if (book) {
        book.updated = page.updated;
        s.notebooks.put(book);
      }
      ctx.result = page;
    });
  },
  async addPage(notebookId, afterIndex) {
    const pages = await DB.pagesOf(notebookId);
    const idx = (afterIndex == null ? pages.length - 1 : afterIndex) + 1;
    for (const p of pages) {
      if (p.index >= idx) { p.index += 1; await DB.putPage(p); }
    }
    const page = emptyPage(notebookId, uid('p_'), idx);
    await DB.putPage(page);
    const book = await DB.getNotebook(notebookId);
    if (book) {
      book.pageCount = pages.length + 1;
      book.lastPage = idx;
      await DB.putNotebook(book);
    }
    return page;
  },
  async saveFile(notebookId, name, blob, pageCount) {
    const book = await DB.getNotebook(notebookId);
    const id = book.pdfId || uid('f_');
    const rec = { id, notebookId, name, type: 'pdf', blob, pageCount };
    await tx(['files', 'notebooks'], 'readwrite', (s) => {
      s.files.put(rec);
      book.pdfId = id;
      book.updated = Date.now();
      s.notebooks.put(book);
    });
    return rec;
  },
  getFile(id) {
    if (!id) return Promise.resolve(null);
    return tx(['files'], 'readonly', async (s, ctx) => {
      ctx.result = await req(s.files.get(id));
    });
  },
};

function emptyPage(notebookId, id, index) {
  return {
    id, notebookId, index,
    title: '', date: thaiDate(new Date()),
    strokes: [], paperW: 0,
    updated: Date.now(),
  };
}

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
function toThaiNum(n) {
  return String(n).replace(/\d/g, d => TH_DIGITS[d]);
}
function thaiDate(d) {
  const day = toThaiNum(d.getDate());
  const mon = TH_MONTHS[d.getMonth()];
  const year = toThaiNum((d.getFullYear() + 543) % 100);
  return `${day} ${mon} ${year}`;
}

window.DB = DB;
window.thaiDate = thaiDate;
window.toThaiNum = toThaiNum;
