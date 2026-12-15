/* ฝึกทำข้อสอบเก่า — all data lives in this device's IndexedDB. The site ships no questions. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const TH = '๐๑๒๓๔๕๖๗๘๙';
const th = s => String(s).replace(/[0-9]/g, d => TH[d]);
const ar = s => String(s == null ? '' : s).replace(/[๐-๙]/g, ch => String(TH.indexOf(ch)));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = sec => { sec = Math.max(0, Math.floor(sec)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
const EXAM_ORDER = ['ผู้ช่วยผู้พิพากษา', 'อัยการผู้ช่วย', 'เนติ'];
const EXAM_SHORT = { 'ผู้ช่วยผู้พิพากษา': 'ผช.', 'อัยการผู้ช่วย': 'อัยการ', 'เนติ': 'เนติ' };
const norm = s => ar(s).replace(/\s+/g, ' ').trim();
const keyOf = o => [o.exam, o.sanam, o.year, o.subject, o.no].map(norm).join('|');
const baseKey = id => String(id).split('#')[0];

function toast(msg, ms) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms || 2400);
}
function dialog(title, bodyHtml, buttons) {
  return new Promise(res => {
    $('mTitle').textContent = title; $('mBody').innerHTML = bodyHtml || '';
    const box = $('mBtns'); box.innerHTML = '';
    buttons.forEach(b => {
      const el = document.createElement('button');
      el.className = 'pill ' + (b.cls || 'gray'); el.textContent = b.label;
      el.onclick = () => { $('modal').hidden = true; res(b.v); };
      box.appendChild(el);
    });
    $('modal').hidden = false;
    dialog._res = res;
  });
}
function show(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === view));
}
let persisted = false;
function askPersist() { if (!persisted && navigator.storage && navigator.storage.persist) { persisted = true; navigator.storage.persist().catch(() => {}); } }

/* ---------- Pencil / gesture guards (laws-app lessons) ---------- */
function stylusTouchFrom(e) {
  const l = e.touches || [];
  for (let i = 0; i < l.length; i++) if (l[i].touchType === 'stylus') return l[i];
  const c = e.changedTouches || [];
  for (let i = 0; i < c.length; i++) if (c[i].touchType === 'stylus') return c[i];
  return null;
}
['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener('selectstart', e => {
  if (!e.target.closest || !e.target.closest('input,textarea,.qbody')) e.preventDefault();
});
document.addEventListener('dblclick', e => { if (!e.target.closest('input,textarea')) e.preventDefault(); }, { passive: false });

/* =====================================================================
   PICKER
   ===================================================================== */
const S = { qs: [], drafts: new Set(), sel: null, f: { subj: 'all', model: false, done: 'all' }, minutes: 25 };
const MIN_CYCLE = [25, 30, 20, 15, 0];

async function loadAll() {
  S.qs = await DB.all('questions');
  S.drafts = new Set((await DB.all('drafts')).map(d => d.qid));
  renderPicker();
}
function subjects() {
  const set = new Set(S.qs.map(q => q.subject).filter(Boolean));
  const pref = ['แพ่ง', 'อาญา', 'วิ.แพ่ง', 'วิ.อาญา', 'พยาน'];
  return [...set].sort((a, b) => ((pref.indexOf(a) + 1 || 99) - (pref.indexOf(b) + 1 || 99)) || a.localeCompare(b, 'th'));
}
function filtered() {
  return S.qs.filter(q => (S.f.subj === 'all' || q.subject === S.f.subj)
    && (!S.f.model || q.is_model)
    && (S.f.done === 'all' || (S.f.done === 'done' ? q.done : !q.done)));
}
function groupKey(q) { return [q.exam || 'อื่น ๆ', q.sanam || '', q.year || ''].join('|'); }
function cmpQ(a, b) {
  const ea = EXAM_ORDER.indexOf(a.exam), eb = EXAM_ORDER.indexOf(b.exam);
  return ((ea < 0 ? 9 : ea) - (eb < 0 ? 9 : eb))
    || (Number(ar(b.year)) || 0) - (Number(ar(a.year)) || 0)
    || String(a.sanam || '').localeCompare(String(b.sanam || ''), 'th')
    || (Number(ar(a.no)) || 0) - (Number(ar(b.no)) || 0)
    || String(a.subject || '').localeCompare(String(b.subject || ''), 'th');
}
function renderPicker() {
  // subject chips
  const sc = $('subjChips'); sc.innerHTML = '';
  ['all', ...subjects()].forEach(s => {
    const b = document.createElement('button');
    b.className = 'chip' + (S.f.subj === s ? ' on' : '');
    b.textContent = s === 'all' ? 'ทุกวิชา' : s;
    b.onclick = () => { S.f.subj = s; saveFilter(); renderPicker(); };
    sc.appendChild(b);
  });
  $('fModel').classList.toggle('on', S.f.model);
  document.querySelectorAll('#fDone button').forEach(b => b.classList.toggle('on', b.dataset.v === S.f.done));
  const doneN = S.qs.filter(q => q.done).length;
  $('pickSub').textContent = S.qs.length
    ? `ในเครื่อง ${th(S.qs.length)} ข้อ · ทำแล้ว ${th(doneN)} · แบบหลัก ${th(S.qs.filter(q => q.is_model).length)}`
    : 'เลือกข้อ · เขียน · จับเวลา · เทียบธง';

  const list = $('pickList'); list.innerHTML = '';
  if (!S.qs.length) {
    list.innerHTML = `<div class="empty"><h2>ยังไม่มีข้อสอบในเครื่องนี้</h2>
      <div>ถ่ายโจทย์แบบหลักจากหนังสือ หรือนำเข้าไฟล์คลังข้อสอบส่วนตัว<br><span class="muted">แอปนี้ไม่มีโจทย์หรือธงติดมา ข้อมูลทั้งหมดอยู่ในเครื่องนี้เท่านั้น</span></div>
      <div class="row"><button class="pill pink big" data-act="cap">+ ถ่ายโจทย์</button><button class="pill mint big" data-act="imp">นำเข้าไฟล์</button></div></div>`;
    list.querySelector('[data-act=cap]').onclick = () => openCapture(null);
    list.querySelector('[data-act=imp]').onclick = () => $('importFile').click();
    updateBar(); return;
  }
  const qs = filtered().sort(cmpQ);
  if (!qs.length) { list.innerHTML = '<div class="empty"><h2>ไม่มีข้อที่ตรงกับตัวกรอง</h2></div>'; updateBar(); return; }
  let cur = null, grid = null;
  for (const q of qs) {
    const gk = groupKey(q);
    if (gk !== cur) {
      cur = gk;
      const g = document.createElement('div'); g.className = 'grp';
      const n = qs.filter(x => groupKey(x) === gk);
      g.innerHTML = `<h2>${esc(q.exam || 'อื่น ๆ')} · ${esc(q.sanam || '-')}${q.year ? ' · ' + th(esc(q.year)) : ''} <small>${th(n.filter(x => x.done).length)}/${th(n.length)} ข้อ</small></h2>`;
      grid = document.createElement('div'); grid.className = 'cards'; g.appendChild(grid); list.appendChild(g);
    }
    grid.appendChild(card(q));
  }
  updateBar();
}
function card(q) {
  const el = document.createElement('div');
  el.className = 'qc' + (S.sel === q.id ? ' sel' : ''); el.dataset.id = q.id;
  const snip = (q.question_text || '').replace(/\s+/g, ' ').slice(0, 160);
  const imgs = (q.images || []).length;
  const draft = S.drafts.has(q.id);
  el.innerHTML = `<div class="t"><span class="no">ข้อ ${th(esc(q.no || '-'))}</span>${q.subject ? `<span class="sj">${esc(q.subject)}</span>` : ''}${q.is_model ? '<span title="แบบหลัก">★</span>' : ''}<span class="st">${q.done ? '✅' : draft ? '✏️' : ''}</span></div>
    ${q.pattern ? `<div class="pat">แบบ: ${esc(q.pattern)}</div>` : ''}
    <div class="sn">${snip ? th(esc(snip)) : `<i class="muted">โจทย์เป็นภาพ ${th(imgs)} หน้า</i>`}</div>
    <div class="ft">${q.done ? `<span class="ok">ทำแล้ว ${th(q.attempts || 1)} ครั้ง${q.last_secs ? ' · ล่าสุด ' + mmss(q.last_secs) : ''}</span>` : draft ? '<span>มีร่างค้างไว้</span>' : '<span>ยังไม่ทำ</span>'}
    <button class="ed">แก้ไข</button></div>`;
  el.onclick = e => {
    if (e.target.closest('.ed')) { e.stopPropagation(); openCapture(q); return; }
    if (S.sel === q.id) { openPractice(q.id); return; }
    S.sel = q.id;
    document.querySelectorAll('.qc.sel').forEach(x => x.classList.remove('sel'));
    el.classList.add('sel'); updateBar();
  };
  return el;
}
function qLabel(q) { if (q.ts) return q.label; return `${EXAM_SHORT[q.exam] || q.exam || ''} ${q.sanam || ''} ${q.year ? th(q.year) : ''} · ${q.subject || ''} ข้อ ${th(q.no || '-')}`.replace(/\s+/g, ' ').trim(); }
function updateBar() {
  const q = S.qs.find(x => x.id === S.sel);
  $('pickBar').hidden = !q;
  if (q) $('pickSel').textContent = (q.is_model ? '★ ' : '') + qLabel(q);
  $('timeChip').textContent = S.minutes ? `⏱ ${th(S.minutes)} นาที` : '⏱ ไม่จับเวลา (นับขึ้น)';
}
function saveFilter() { DB.meta('filter', S.f); }
$('fModel').onclick = () => { S.f.model = !S.f.model; saveFilter(); renderPicker(); };
document.querySelectorAll('#fDone button').forEach(b => b.onclick = () => { S.f.done = b.dataset.v; saveFilter(); renderPicker(); });
$('timeChip').onclick = () => { S.minutes = MIN_CYCLE[(MIN_CYCLE.indexOf(S.minutes) + 1) % MIN_CYCLE.length]; DB.meta('minutes', S.minutes); updateBar(); };
$('startBtn').onclick = () => S.sel && openPractice(S.sel);
$('captureBtn').onclick = () => openCapture(null);
$('importBtn').onclick = () => $('importFile').click();

/* =====================================================================
   IMAGES
   ===================================================================== */
const urlCache = new Map();
/* images are stored as ArrayBuffer (works in Safari private mode too) */
const imgBlob = r => r.blob || new Blob([r.buf], { type: r.type || 'image/jpeg' });
const imgRec = async blob => ({ buf: await blob.arrayBuffer(), type: blob.type || 'image/jpeg', at: Date.now() });
async function imgURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const r = await DB.get('images', id);
  if (!r) return null;
  const u = URL.createObjectURL(imgBlob(r)); urlCache.set(id, u); return u;
}
function loadImgEl(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
/* draw part [y0,y1] (fractions) of an image into a canvas */
async function cropCanvas(src, y0, y1) {
  const img = await loadImgEl(src);
  const W = img.naturalWidth, H = img.naturalHeight;
  const sy = Math.round(H * y0), sh = Math.max(1, Math.round(H * (y1 - y0)));
  const s = Math.min(1, 1400 / W);
  const c = document.createElement('canvas'); c.className = 'qimg';
  c.width = Math.round(W * s); c.height = Math.round(sh * s);
  c.getContext('2d').drawImage(img, 0, sy, W, sh, 0, 0, c.width, c.height);
  return c;
}
async function appendImages(box, q, want) {
  for (const im of (q.images || [])) {
    let y0 = 0, y1 = 1;
    if (want === 'q') { if (im.role === 'flag') continue; y0 = im.startY || 0; if (im.role === 'both') y1 = im.splitY || 1; }
    else { if (im.role === 'q') continue; if (im.role === 'both') y0 = im.splitY || 0; y1 = im.endY || 1; }
    if (y1 - y0 < 0.02) continue;
    const u = await imgURL(im.img); if (!u) continue;
    try { box.appendChild(await cropCanvas(u, y0, y1)); } catch (e) { /* skip */ }
  }
}

/* =====================================================================
   PRACTICE
   ===================================================================== */
const P = { q: null, ink: null, qink: null, notes: { strokes: [], paperW: 0 }, lastInk: 'paper', penColor: '#1b2433', penWidth: 0.5, pages: [], cur: 0, t: null, tab: 'q', revealed: false, fold: false, split: 'third', liveSplit: false, saveT: 0 };
const PEN_COLOR_KEY = 'practice-pen-color';
function penPalette() {
  return [window.PEN_BLACK || '#1b2433', window.PEN_BLUE || window.PEN_COLOR || '#1238B0', window.PEN_RED || '#C8102E'];
}
function normPenColor(c) {
  const pal = penPalette();
  const hit = pal.find(x => x.toLowerCase() === String(c || '').toLowerCase());
  return hit || pal[0];
}
function loadPenColor() {
  try {
    const v = localStorage.getItem(PEN_COLOR_KEY);
    if (v) return normPenColor(v);
  } catch (e) {}
  return penPalette()[0];
}
function savePenColor(c) {
  try { localStorage.setItem(PEN_COLOR_KEY, c); } catch (e) {}
}
function setPenColor(c, persist) {
  P.penColor = normPenColor(c);
  const style = { color: P.penColor };
  if (P.ink) P.ink.setTool(style);
  if (P.qink) P.qink.setTool(style);
  document.querySelectorAll('#inkColors .ink-swatch').forEach(b => {
    b.classList.toggle('on', b.dataset.color === P.penColor);
  });
  if (persist !== false) savePenColor(P.penColor);
}

function ink() {
  if (P.ink) return P.ink;
  const paper = $('paper');
  P.ink = new InkSurface(paper, $('inkCommitted'), $('inkLive'));
  P.penColor = loadPenColor();
  P.ink.setTool({ tool: 'pen', width: 0.5, color: P.penColor });
  setPenColor(P.penColor, false);
  P.ink.onChange = () => {
    P.pages[P.cur] = { strokes: P.ink.getStrokes().slice(), paperW: P.ink.paperW };
    P.lastInk = 'paper';
    queueSaveDraft(); updateUndo();
  };
  // Pencil: stop iOS from turning stylus touches into scroll / selection / magnifier.
  const stack = $('paperStack');
  const guard = e => { if (stylusTouchFrom(e)) e.preventDefault(); };
  stack.addEventListener('touchstart', guard, { passive: false });
  stack.addEventListener('touchmove', guard, { passive: false });
  stack.addEventListener('contextmenu', e => e.preventDefault());
  if (window.ResizeObserver) new ResizeObserver(() => {
    if (!$('vPrac').classList.contains('on')) return;
    if (P.liveSplit) return; // live drag: CSS height only; ink.resize() runs on snap
    const stack = $('paperStack');
    const top = stack ? stack.scrollTop : 0;
    P.ink.resize();
    if (stack) stack.scrollTop = top;
  }).observe(paper);
  return P.ink;
}
function qink() {
  if (P.qink) return P.qink;
  const inner = $('qInner'), live = $('qInkLive'), body = $('qBody');
  P.qink = new InkSurface(inner, $('qInkCommitted'), live, {
    mode: 'notes', stack: body, contentEl: $('qText'), hitEl: inner,
  });
  P.qink.setTool({
    tool: (P.ink && P.ink.tool) || 'pen',
    color: P.penColor || loadPenColor(),
    width: P.penWidth || 0.5,
  });
  P.qink.onChange = () => {
    P.notes = { strokes: P.qink.getStrokes().slice(), paperW: P.qink.paperW };
    P.lastInk = 'notes';
    queueSaveDraft(); updateUndo();
  };
  const guard = e => { if (stylusTouchFrom(e)) e.preventDefault(); };
  body.addEventListener('touchstart', guard, { passive: false });
  body.addEventListener('touchmove', guard, { passive: false });
  body.addEventListener('contextmenu', e => e.preventDefault());
  if (window.ResizeObserver) new ResizeObserver(() => {
    if (!$('vPrac').classList.contains('on')) return;
    if (P.liveSplit) return;
    if ((P.tab === 'f' || P.tab === 's') && P.t && (P.t.state === 'stopped' || (P.q && P.q.ts))) return;
    const top = body.scrollTop;
    P.qink.resize();
    body.scrollTop = top;
  }).observe(inner);
  return P.qink;
}
function snapshotNotes() {
  if (P.qink) P.notes = { strokes: P.qink.getStrokes().slice(), paperW: P.qink.paperW };
  const n = P.notes || { strokes: [], paperW: 0 };
  return { strokes: (n.strokes || []).slice(), paperW: n.paperW || 0 };
}
function loadNotes() {
  const n = P.notes || { strokes: [], paperW: 0 };
  qink().setStrokes(n.strokes || [], n.paperW);
  updateUndo();
}
function updateUndo() {
  const s = P.lastInk === 'notes' ? P.qink : P.ink;
  $('undoBtn').disabled = !(s && s.canUndo());
}

async function openPractice(id, pseudo) {
  const q = pseudo || await DB.get('questions', id);
  if (!q) { toast('ไม่พบข้อนี้'); return; }
  P.q = q; if (!q.ts) S.sel = id;
  const d = await DB.get('drafts', id);
  if (d) {
    P.pages = d.pages && d.pages.length ? d.pages : [{ strokes: [] }];
    P.t = d.timer; P.revealed = !!d.revealed;
    P.notes = d.notes && Array.isArray(d.notes.strokes)
      ? { strokes: d.notes.strokes.slice(), paperW: d.notes.paperW || 0 }
      : { strokes: [], paperW: 0 };
  } else {
    P.pages = [{ strokes: [] }];
    P.t = { state: 'idle', acc: 0, since: 0, limit: q.ts ? q.limitSecs : S.minutes * 60 };
    P.revealed = false;
    P.notes = { strokes: [], paperW: 0 };
  }
  P.cur = 0; P.tab = q.ts ? (q.keepTab || 'q') : (P.revealed ? 'f' : 'q'); P.fold = false; P.split = (q.ts && q.keepSplit) || 'third'; P.liveSplit = false;
  P.lastInk = 'paper';
  $('pracTitle').textContent = qLabel(q);
  $('pracSub').textContent = [q.is_model ? '★ แบบหลัก' : '', q.pattern ? 'แบบ: ' + q.pattern : '', (q.topic || []).join(', '), q.done ? `เคยทำ ${th(q.attempts || 1)} ครั้ง` : ''].filter(Boolean).join(' · ') || 'เขียนตอบบนกระดาษเส้น';
  if (q.ts) $('pracSub').textContent = q.sub || '';
  tsChrome(q);
  show('vPrac');
  if (q.ts) { DB.meta('openQ', null); DB.meta('openTs', { key: q.key, itemId: q.itemId, mode: q.mode }); } else { DB.meta('openTs', null); DB.meta('openQ', id); }
  const k = ink(); qink();
  renderTimer(); renderPane(); renderPages(); renderPracBar();
  requestAnimationFrame(() => { applyQSplit(P.split || 'third'); loadPage(0); loadNotes(); });
}
function loadPage(i) {
  P.cur = i;
  const pg = P.pages[i] || { strokes: [] };
  P.ink.setStrokes(pg.strokes || [], pg.paperW);
  $('paperStack').scrollTop = 0;
  renderPages(); updateUndo();
}
const MAX_PAGES = 3;
function canAddPage() { return P.pages.length < MAX_PAGES; }
function addPage() {
  if (!canAddPage()) return;
  P.pages.push({ strokes: [] });
  loadPage(P.pages.length - 1);
  queueSaveDraft();
}
function syncPaperEnd() {
  const msg = $('paperEndMsg'), btn = $('paperEndAdd');
  if (!msg) return;
  if (P.pages.length >= MAX_PAGES) {
    msg.textContent = 'หน้าสุดท้าย (' + th(MAX_PAGES) + '/' + th(MAX_PAGES) + ')';
    if (btn) btn.hidden = true;
  } else {
    msg.textContent = 'หมดหน้า · กด + เพื่อขึ้นหน้าใหม่';
    if (btn) btn.hidden = false;
  }
}
function renderPages() {
  const box = $('pages'); box.innerHTML = '<span class="lbl">หน้า</span>';
  P.pages.forEach((_, i) => {
    const b = document.createElement('button'); b.textContent = th(i + 1);
    b.className = i === P.cur ? 'on' : ''; b.onclick = () => loadPage(i); box.appendChild(b);
  });
  if (canAddPage()) {
    const add = document.createElement('button'); add.className = 'add'; add.textContent = '+';
    add.onclick = addPage; box.appendChild(add);
  } else {
    const add = document.createElement('button'); add.className = 'add'; add.textContent = '+';
    add.disabled = true; add.title = 'ข้อละไม่เกิน ๓ หน้า'; box.appendChild(add);
  }
  syncPaperEnd();
}
if ($('paperEndAdd')) $('paperEndAdd').onclick = addPage;
document.querySelectorAll('.tools .tool[data-tool]').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tools .tool[data-tool]').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  const tool = { tool: b.dataset.tool, width: b.dataset.w ? Number(b.dataset.w) : undefined };
  if (tool.tool !== 'eraser') {
    tool.color = P.penColor || loadPenColor();
    if (tool.width) P.penWidth = tool.width;
  }
  ink().setTool(tool);
  qink().setTool(tool);
});
document.querySelectorAll('#inkColors .ink-swatch').forEach(b => {
  b.onclick = () => setPenColor(b.dataset.color);
});
setPenColor(loadPenColor(), false);
$('undoBtn').onclick = () => {
  const s = P.lastInk === 'notes' ? qink() : ink();
  s.undo();
  updateUndo();
};

/* timer */
const elapsed = () => P.t.acc + (P.t.state === 'running' ? (Date.now() - P.t.since) / 1000 : 0);
function renderTimer() {
  if (!P.t) return;
  const el = elapsed(), lim = P.t.limit, box = $('timer');
  let txt, over = false;
  if (lim > 0) { const rem = lim - el; if (rem >= 0) txt = mmss(Math.ceil(rem - 1e-6)); else { over = true; txt = '+' + mmss(-rem); } }
  else txt = mmss(el);
  $('tVal').textContent = txt;
  box.classList.toggle('over', over);
  box.classList.toggle('paused', P.t.state === 'paused');
  box.classList.toggle('done', P.t.state === 'stopped' && !over);
  const st = P.t.state;
  $('tPlay').textContent = st === 'running' ? '❚❚ พัก' : st === 'paused' ? '▶ ต่อ' : '▶ เริ่ม';
  $('tPlay').disabled = st === 'stopped';
  $('tStop').disabled = st === 'stopped';
  document.querySelector('#timer .tbtns').hidden = st === 'stopped';
}
setInterval(() => { if ($('vPrac').classList.contains('on') && P.t && P.t.state === 'running') renderTimer(); }, 250);
$('tPlay').onclick = () => {
  const t = P.t;
  if (t.state === 'running') { t.acc = elapsed(); t.state = 'paused'; }
  else if (t.state !== 'stopped') { t.since = Date.now(); t.state = 'running'; }
  renderTimer(); saveDraft();
};
$('tStop').onclick = async () => {
  const t = P.t;
  if (!P.q.ts && t.state === 'idle' && !P.pages.some(p => (p.strokes || []).length)) {
    const v = await dialog('ยังไม่ได้เริ่มเขียน', 'หยุดเลยเพื่อดูธงหรือไม่? (หยุดแล้วจับเวลาต่อไม่ได้)', [{ label: 'ยกเลิก', v: 0 }, { label: 'หยุดและดูธง', v: 1, cls: 'yel' }]);
    if (!v) return;
  }
  t.acc = elapsed(); t.state = 'stopped';
  renderTimer(); renderPracBar(); renderPane(); saveDraft();
};
function resultText() {
  const el = elapsed(), lim = P.t.limit;
  if (lim > 0 && el > lim) return { cls: 'over', s: `ใช้เวลา ${mmss(el)} · เกิน +${mmss(el - lim)}` };
  return { cls: 'ok', s: `ใช้เวลา ${mmss(el)}${lim ? ' · ทันเวลา' : ''}` };
}
function renderPracBar() {
  const stopped = P.t.state === 'stopped';
  const hint = $('pracHint');
  if (stopped) { const r = resultText(); hint.className = 'res ' + r.cls; hint.textContent = r.s; }
  else { hint.className = 'hint'; hint.textContent = 'เขียนด้วย Pencil · โน้ตได้บนโจทย์ · นิ้วเลื่อนหน้า'; }
  const rb = $('revealBtn');
  rb.disabled = !stopped;
  rb.textContent = stopped ? (P.tab === 'f' && !P.fold ? '📄 ดูโจทย์' : '🏳 ดูธง') : '🔒 กดดูธง (หลังหยุดเวลา)';
  $('finishBtn').hidden = !stopped;
  const ts = !!(P.q && P.q.ts);
  rb.hidden = ts; $('tsDoneBtn').hidden = !ts;
  if (ts) {
    $('finishBtn').hidden = true;
    const d = tsIsDone(P.q.key, P.q.itemId), b = $('tsDoneBtn');
    b.classList.toggle('on', d); b.textContent = d ? '✓ ทำแล้ว' : '☐ ทำแล้ว';
    if (!stopped) hint.textContent = (P.q.mode === 'jot' ? 'จับประเด็น ๕ นาที' : 'เขียนเต็ม ๒๕ นาที') + ' · ธง/ข้อสรุป เปิดดูได้ตลอด';
  }
}
$('revealBtn').onclick = () => {
  if (P.t.state !== 'stopped') return;
  const toFlag = !(P.tab === 'f' && !P.fold);
  P.tab = toFlag ? 'f' : 'q'; P.fold = false; if (toFlag) P.revealed = true;
  renderPane(); renderPracBar(); saveDraft();
};
document.querySelectorAll('#qTabs button').forEach(b => b.onclick = () => {
  if (b.dataset.t === 'f' && P.t.state !== 'stopped' && !(P.q && P.q.ts)) { toast('กด ■ หยุดเวลาก่อน จึงดูธงได้'); return; }
  P.tab = b.dataset.t; if (P.tab === 'f') P.revealed = true;
  renderPane(); renderPracBar();
});
$('qFold').onclick = ev => {
  if (ev && ev.pointerType === 'pen') return;
  applyQSplit(P.split === 'full' ? 'third' : P.split === 'third' ? 'collapsed' : 'third');
};
['qTabs', 'qFold', 'qRail', 'flagTab', 'revealBtn', 'modeTabs'].forEach(id => {
  const el = $(id);
  if (!el) return;
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen') { e.preventDefault(); e.stopPropagation(); }
  }, true);
});

$('qRail').onclick = () => { applyQSplit('third'); };

/* —— question/paper split: 3 snap points, live CSS height, ink.resize on snap —— */
const SPLIT_MIN_PAPER = 72;
const SPLIT_COLLAPSED = 54;

function splitLimits() {
  const main = $('pracMain'), handle = $('splitHandle');
  const tools = document.querySelector('#vPrac .tools');
  const bar = document.querySelector('#vPrac .pracbar');
  const H = main ? main.clientHeight : 0;
  const chrome = (handle ? handle.offsetHeight : 28) + (tools ? tools.offsetHeight : 56) + (bar ? bar.offsetHeight : 56);
  const max = Math.max(SPLIT_COLLAPSED, H - chrome - SPLIT_MIN_PAPER);
  const third = Math.max(SPLIT_COLLAPSED, Math.min(Math.round(H / 3), max));
  return { collapsed: SPLIT_COLLAPSED, third, full: Math.min(neededQuestionHeight(), max), max };
}

function neededQuestionHeight() {
  const pane = $('qpane'), body = $('qBody'), head = pane && pane.querySelector('.qhead');
  if (!pane || !body) return 200;
  const prevH = pane.style.height;
  const wasMin = pane.classList.contains('split-min');
  const prevLive = P.liveSplit;
  P.liveSplit = true; // probe layout only; don't let ResizeObserver resize ink
  pane.classList.remove('split-min');
  pane.style.height = ((head ? head.offsetHeight : SPLIT_COLLAPSED) + 80) + 'px';
  void pane.offsetHeight;
  // Measure the text only — the notes canvas is absolutely positioned and must not inflate "full".
  const text = $('qText');
  const contentH = text ? text.offsetHeight : body.scrollHeight;
  const need = (head ? head.offsetHeight : SPLIT_COLLAPSED) + contentH + 4;
  if (wasMin) pane.classList.add('split-min');
  pane.style.height = prevH;
  P.liveSplit = prevLive;
  return need;
}

function resizeInkKeepScroll() {
  const stack = $('paperStack');
  const top = stack ? stack.scrollTop : 0;
  if (P.ink) P.ink.resize();
  if (stack) stack.scrollTop = top;
  const body = $('qBody');
  const qTop = body ? body.scrollTop : 0;
  if (P.qink) P.qink.resize();
  if (body) body.scrollTop = qTop;
  syncPaperEnd();
}

function setPaneHeight(px, live, lim) {
  const pane = $('qpane');
  if (!pane) return;
  lim = lim || splitLimits();
  px = Math.max(lim.collapsed, Math.min(lim.max, px));
  const isMin = px <= lim.collapsed + 8;
  pane.classList.toggle('split-min', isMin);
  pane.style.height = Math.round(px) + 'px';
  if (!live) resizeInkKeepScroll();
}

function applyQSplit(name) {
  const lim = splitLimits();
  const px = name === 'collapsed' ? lim.collapsed : name === 'full' ? lim.full : lim.third;
  P.split = name === 'full' || name === 'collapsed' ? name : 'third';
  setPaneHeight(px, false, lim);
}

function cycleSplit() {
  applyQSplit(P.split === 'third' ? 'full' : P.split === 'full' ? 'collapsed' : 'third');
}

function snapQSplit(px, drag) {
  const lim = (drag && drag.lim) || splitLimits();
  const order = ['collapsed', 'third', 'full'];
  const hs = [lim.collapsed, lim.third, lim.full];
  const start = drag && order.includes(drag.startSplit) ? drag.startSplit : P.split;
  const si = Math.max(0, order.indexOf(start));
  const FLICK = 550; // px/s, finger up (vy < 0) shrinks the question pane
  const travel = drag ? Math.abs(px - drag.h0) : 0;
  // Only a SHORT flick steps one snap. A long drag (full→collapsed in one go) uses nearest.
  if (drag && Math.abs(drag.vy) >= FLICK && travel < 160) {
    const dir = drag.vy < 0 ? -1 : 1;
    applyQSplit(order[Math.max(0, Math.min(2, si + dir))]);
    return;
  }
  let bestI = 0, bestD = Infinity;
  for (let i = 0; i < 3; i++) {
    const ad = Math.abs(hs[i] - px);
    if (ad < bestD) { bestD = ad; bestI = i; }
  }
  applyQSplit(order[bestI]);
}

(function initSplit() {
  const h = $('splitHandle');
  if (!h) return;
  let drag = null;

  function onDown(e) {
    if (e.pointerType === 'pen') return;          // Pencil writes only on the paper
    if (e.pointerType !== 'touch' && e.pointerType !== 'mouse') return;
    if ((P.ink && P.ink.drawing) || (P.qink && P.qink.drawing)) return;
    if (!h.contains(e.target) && e.target !== h) return;
    e.preventDefault();
    try { h.setPointerCapture(e.pointerId); } catch (err) {}
    const lim = splitLimits(); // cache now; do not remeasure (and shrink the pane) mid-drag
    P.liveSplit = true;
    const body = $('qBody');
    if (body) body.style.pointerEvents = 'none'; // stop qbody scroll from stealing the finger on iOS
    drag = {
      id: e.pointerId, y0: e.clientY, h0: $('qpane').getBoundingClientRect().height,
      t0: e.timeStamp || Date.now(), lastY: e.clientY, lastT: e.timeStamp || Date.now(),
      vy: 0, lim, startSplit: P.split, moved: false
    };
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    const now = e.timeStamp || Date.now();
    const dt = Math.max(1, now - drag.lastT);
    drag.vy = (e.clientY - drag.lastY) / dt * 1000;
    drag.lastY = e.clientY;
    drag.lastT = now;
    if (Math.abs(e.clientY - drag.y0) > 8) drag.moved = true;
    // live CSS height only — never call ink.resize or neededQuestionHeight here
    setPaneHeight(drag.h0 + (e.clientY - drag.y0), true, drag.lim);
  }
  function onEnd(e) {
    if (!drag || (e.pointerId != null && e.pointerId !== drag.id)) return;
    const d = drag;
    drag = null;
    P.liveSplit = false;
    const body = $('qBody');
    if (body) body.style.pointerEvents = '';
    const nowH = $('qpane').getBoundingClientRect().height;
    const elapsed = (e.timeStamp || Date.now()) - d.t0;
    if (!d.moved && elapsed < 450) { cycleSplit(); return; }
    snapQSplit(nowH, d); // ink.resize() once, on snap
  }

  h.addEventListener('pointerdown', onDown);
  // document capture: iOS often drops setPointerCapture once the finger leaves the handle into the scrolling question
  document.addEventListener('pointermove', onMove, { capture: true, passive: false });
  document.addEventListener('pointerup', onEnd, { capture: true });
  document.addEventListener('pointercancel', onEnd, { capture: true });
  window.addEventListener('resize', () => {
    if (!$('vPrac').classList.contains('on') || P.liveSplit) return;
    applyQSplit(P.split || 'third');
  });
})();

async function renderPane() {
  const q = P.q, pane = $('qpane'), body = $('qBody'), text = $('qText'), inner = $('qInner');
  const stopped = P.t.state === 'stopped' || !!q.ts; // tabset pages: ธง/ข้อสรุป never locked
  if (P.tab === 's' && !q.ts) P.tab = 'q';
  const fv = (P.tab === 'f' || P.tab === 's') && stopped;
  pane.classList.toggle('flag-open', fv);
  $('qRail').textContent = fv ? (P.tab === 's' ? '› ข้อสรุป' : '› ธง') : '› โจทย์';
  const ft = $('flagTab');
  ft.classList.toggle('locked', !stopped); ft.classList.toggle('f', stopped);
  ft.textContent = stopped ? 'ธง' : '🔒 ธง';
  document.querySelectorAll('#qTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === P.tab));
  const notesOn = !fv;
  if (inner) inner.classList.toggle('notes-off', !notesOn);
  const token = (renderPane._n = (renderPane._n || 0) + 1);
  const dest = text || body;
  dest.innerHTML = ''; body.scrollTop = 0;
  if (P.tab === 'q' || !stopped) {
    const m = document.createElement('div'); m.className = 'meta'; m.textContent = qLabel(q) + (q.topic && q.topic.length ? ' · ' + q.topic.join(', ') : '');
    dest.appendChild(m);
    if (q.question_text) { const t = document.createElement('div'); t.textContent = q.question_text; dest.appendChild(t); }
    const ib = document.createElement('div'); dest.appendChild(ib);
    const nImg = (q.images || []).filter(im => im.role !== 'flag').length;
    if (q.question_text && nImg) {
      // text is OCR (may have slips): original page photo on demand
      const tg = document.createElement('button'); tg.className = 'pill gray imgtoggle';
      tg.textContent = `ดูภาพต้นฉบับ (${th(nImg)})`;
      tg.onclick = async () => { tg.remove(); await appendImages(ib, q, 'q'); if (P.qink) P.qink.resize(); };
      ib.appendChild(tg);
    } else await appendImages(ib, q, 'q');
    if (token !== renderPane._n) return;
    if (!q.question_text && !ib.childNodes.length) dest.insertAdjacentHTML('beforeend', '<div class="lockbox">ไม่มีข้อความโจทย์ — กด “แก้ไข” ในหน้าเลือกข้อเพื่อเพิ่ม</div>');
    if (P.tab === 'f' && !stopped) dest.insertAdjacentHTML('beforeend', '<div class="lockbox">🔒 ธงซ่อนอยู่ · กด ■ หยุดเวลาก่อน</div>');
    if (P.split) requestAnimationFrame(() => { applyQSplit(P.split); if (notesOn && P.qink) P.qink.resize(); });
    return;
  }
  if (P.tab === 's') {
    const w = document.createElement('div'); w.className = 'sumwrap';
    w.innerHTML = q.link ? '<div class="pane-blk l"><h3>' + (q.link.sections && q.link.sections.length ? 'มาตราที่ธงใช้' : 'ข้อสรุป <small>· ประเด็น → มาตราที่ธงใช้ → ข้อเท็จจริง → สรุป</small>') + '</h3>' + chainHTML(q.link) + '</div>'
      : '<div class="lockbox">ข้อนี้ยังไม่มีข้อสรุป</div>';
    dest.appendChild(w);
    if (P.split) requestAnimationFrame(() => applyQSplit(P.split));
    return;
  }
  // flag tab (only after stop; tabset pages always)
  const hasFlagImgs = (q.images || []).some(im => im.role !== 'q');
  if (q.flag_text) { const f = document.createElement('div'); f.className = 'flagbox'; f.textContent = q.flag_text; dest.appendChild(f); }
  if (hasFlagImgs) {
    const ib = document.createElement('div'); dest.appendChild(ib);
    if (q.flag_text) { const tg = document.createElement('button'); tg.className = 'pill gray imgtoggle'; tg.textContent = 'ดูภาพธงต้นฉบับ'; tg.onclick = async () => { tg.remove(); await appendImages(ib, q, 'f'); }; ib.appendChild(tg); }
    else { await appendImages(ib, q, 'f'); if (token !== renderPane._n) return; }
  }
  const link = q.flag_url || q.source_url;
  if (!q.flag_text && !hasFlagImgs) {
    if (link) {
      dest.insertAdjacentHTML('beforeend', `<div class="srcbox"><b>ข้อนี้ไม่มีธงเก็บไว้ในเครื่อง</b><br>เปิดหน้าต้นทางเพื่อเทียบธง${q.source_name ? '<br><span class="muted">' + esc(q.source_name) + '</span>' : ''}${q.has_thong_at_source === false ? '<br><span class="muted">(ต้นทางอาจไม่มีธง)</span>' : ''}<br><a class="pill green" href="${esc(link)}" target="_blank" rel="noopener noreferrer">เปิดหน้าต้นทาง ↗</a></div>`);
    } else dest.insertAdjacentHTML('beforeend', '<div class="lockbox">ยังไม่มีธงสำหรับข้อนี้ — เพิ่มได้ที่ “แก้ไข”</div>');
  } else if (link) {
    dest.insertAdjacentHTML('beforeend', `<div style="margin-top:10px;white-space:normal"><a class="pill gray" href="${esc(link)}" target="_blank" rel="noopener noreferrer">หน้าต้นทาง ↗</a></div>`);
  }
  if (P.split) requestAnimationFrame(() => applyQSplit(P.split));
}

/* drafts */
function queueSaveDraft() { clearTimeout(P.saveT); P.saveT = setTimeout(saveDraft, 400); }
async function saveDraft() {
  if (!P.q) return;
  clearTimeout(P.saveT);
  if (P.ink && P.pages[P.cur] !== undefined) P.pages[P.cur] = { strokes: P.ink.getStrokes().slice(), paperW: P.ink.paperW };
  const t = Object.assign({}, P.t);
  await DB.put('drafts', { qid: P.q.id, pages: P.pages, notes: snapshotNotes(), timer: t, revealed: P.revealed, at: Date.now() });
  S.drafts.add(P.q.id); askPersist();
}
$('pracBack').onclick = async () => {
  if (P.q && P.q.ts) { await saveDraft(); DB.meta('openTs', null); P.q = null; show('vTs'); await renderTs(); return; }
  await saveDraft(); DB.meta('openQ', null); P.q = null;
  show('vPick'); await loadAll();
};
$('finishBtn').onclick = async () => {
  await saveDraft();
  const q = P.q, secs = Math.round(elapsed());
  await DB.put('attempts', { qid: q.id, at: Date.now(), secs, limit: P.t.limit, over: P.t.limit > 0 && secs > P.t.limit, pages: P.pages, notes: snapshotNotes() });
  q.done = true; q.attempts = (q.attempts || 0) + 1; q.last_secs = secs; q.last_at = Date.now();
  await DB.put('questions', q);
  await DB.del('drafts', q.id); S.drafts.delete(q.id);
  DB.meta('openQ', null); P.q = null;
  toast('บันทึกแล้ว ✓ ' + resultText().s);
  show('vPick'); await loadAll();
};
document.addEventListener('visibilitychange', () => { if (document.hidden && P.q) saveDraft(); });
window.addEventListener('pagehide', () => { if (P.q) saveDraft(); });

/* =====================================================================
   CAPTURE / EDIT
   ===================================================================== */
const C = { edit: null, pages: [], lines: null, at: null, conf: null, touched: new Set(), model: true };
const F = { exam: 'fExam', sanam: 'fSanam', year: 'fYear', subject: 'fSubj', no: 'fNo', topic: 'fTopic', pattern: 'fPattern', url: 'fUrl', q: 'tQ', f: 'tF' };
Object.entries(F).forEach(([k, id]) => $(id).addEventListener('input', () => { C.touched.add(k); $(id).classList.remove('need'); }));
$('fExam').addEventListener('change', () => { C.touched.add('exam'); $('fExam').classList.remove('need'); });
$('fModel2').onclick = () => { C.model = !C.model; $('fModel2').classList.toggle('on', C.model); };

async function openCapture(q) {
  C.edit = q ? q.id : null; C.pages = []; C.lines = null; C.at = null; C.conf = null; C.touched = new Set();
  $('capTitle').textContent = q ? 'แก้ไขข้อ' : 'ถ่ายโจทย์เข้าคลัง';
  $('capDelete').hidden = !q;
  Object.values(F).forEach(id => { $(id).value = ''; $(id).classList.remove('need'); });
  if (q) {
    $('fExam').value = q.exam || ''; $('fSanam').value = q.sanam || ''; $('fYear').value = q.year || '';
    $('fSubj').value = q.subject || ''; $('fNo').value = q.no || ''; $('fTopic').value = (q.topic || []).join(', ');
    $('fPattern').value = q.pattern || ''; $('fUrl').value = q.flag_url || q.source_url || '';
    $('tQ').value = q.question_text || ''; $('tF').value = q.flag_text || '';
    C.model = !!q.is_model;
    for (const im of (q.images || [])) {
      const r = await DB.get('images', im.img);
      if (r) C.pages.push({ imgId: im.img, blob: imgBlob(r), role: im.role, splitY: im.splitY || null, startY: im.startY || null, endY: im.endY || null });
    }
    ['exam', 'sanam', 'year', 'subject', 'no', 'q', 'f'].forEach(k => C.touched.add(k));
  } else {
    const last = (await DB.meta('lastCap')) || {};
    if (last.exam && [...$('fExam').options].some(o => o.value === last.exam)) $('fExam').value = last.exam;
    $('fSanam').value = last.sanam || ''; $('fYear').value = last.year || ''; $('fSubj').value = last.subject || '';
    if (last.no && /^\d+$/.test(ar(last.no))) $('fNo').value = String(Number(ar(last.no)) + 1);
    C.model = true;
  }
  $('fModel2').classList.toggle('on', C.model);
  $('ocrProg').hidden = true; $('splitInfo').innerHTML = '';
  renderThumbs(); show('vCap');
}
const ROLE_LBL = { q: 'โจทย์', both: 'โจทย์ + ธง', flag: 'ธง' };
function renderThumbs() {
  const box = $('thumbs'); box.innerHTML = '';
  C.pages.forEach((p, i) => {
    if (!p.url) p.url = URL.createObjectURL(p.blob);
    const d = document.createElement('div'); d.className = 'th';
    d.innerHTML = `<img src="${p.url}" alt=""><span class="pg">หน้า ${th(i + 1)}</span>${p.role === 'both' && p.splitY ? `<div class="splitline" style="top:${(p.splitY * 100).toFixed(1)}%"></div>` : ''}${p.startY ? `<div class="splitline st" style="top:${(p.startY * 100).toFixed(1)}%"></div>` : ''}${p.endY ? `<div class="splitline en" style="top:${(p.endY * 100).toFixed(1)}%"></div>` : ''}<button class="x" aria-label="ลบภาพ">×</button><button class="role">${ROLE_LBL[p.role]} ⇄</button>`;
    d.querySelector('.x').onclick = () => { C.pages.splice(i, 1); C.lines = null; C.at = null; renderThumbs(); $('splitInfo').innerHTML = ''; };
    d.querySelector('.role').onclick = () => {
      p.role = p.role === 'q' ? 'both' : p.role === 'both' ? 'flag' : 'q';
      if (p.role === 'both' && !p.splitY) p.splitY = 0.5;
      if (p.role === 'q') p.endY = null; if (p.role === 'flag') p.startY = null;
      renderThumbs();
    };
    box.appendChild(d);
  });
  $('ocrBtn').disabled = !C.pages.length;
}
async function addFiles(files) {
  for (const f of files) {
    try { const s = await OCR.storedCopy(f); C.pages.push({ blob: s.blob, role: C.pages.length ? 'flag' : 'q', splitY: null }); }
    catch (e) { toast('เปิดรูปไม่ได้'); }
  }
  C.lines = null; C.at = null;
  renderThumbs();
  $('splitInfo').innerHTML = C.pages.length ? '<span class="muted">กด “อ่านข้อความ” เพื่อแยกโจทย์/ธงอัตโนมัติ หรือกด “เก็บเฉพาะภาพ”</span>' : '';
}
$('camFile').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
$('picFile').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };

$('ocrBtn').onclick = async () => {
  if (!C.pages.length) return;
  if (!window.Tesseract) { toast('ตัวอ่านข้อความยังโหลดไม่เสร็จ ลองใหม่อีกครั้ง'); return; }
  const btn = $('ocrBtn'); btn.disabled = true;
  $('ocrProg').hidden = false; $('ocrBar').style.width = '2%';
  $('ocrMsg').textContent = 'กำลังเตรียมตัวอ่านภาษาไทย (ครั้งแรกใช้เวลาสักครู่)…';
  const t0 = performance.now();
  try {
    const r = await OCR.recognizePages(C.pages.map(p => p.blob), (frac, k, status) => {
      if (frac < 0) { $('ocrMsg').textContent = 'กำลังโหลดโมเดลภาษาไทย…'; return; }
      $('ocrBar').style.width = Math.round(frac * 100) + '%';
      $('ocrMsg').textContent = `อ่านหน้า ${th(k + 1)}/${th(C.pages.length)} · ${th(Math.round(frac * 100))}%`;
    });
    C.lines = r.pages; C.conf = r.confidence;
    $('ocrBar').style.width = '100%';
    $('ocrMsg').textContent = `อ่านเสร็จ ${th(((performance.now() - t0) / 1000).toFixed(1))} วินาที · อ่านในเครื่องนี้ ไม่ได้อัปโหลด`;
    const g = OCR.guessMeta(C.lines);
    const setIf = (k, id, v) => { if (v && !C.touched.has(k)) $(id).value = v; };
    setIf('exam', 'fExam', g.exam); setIf('sanam', 'fSanam', g.sanam); setIf('year', 'fYear', g.year);
    setIf('subject', 'fSubj', g.subject); setIf('no', 'fNo', g.no);
    C.at = OCR.split(C.lines);
    applySplit();
    window.__ocrResult = { guess: g, at: C.at, conf: C.conf, pages: C.lines.map(p => p.length), qLen: $('tQ').value.length, fLen: $('tF').value.length };
  } catch (e) {
    console.error(e);
    $('ocrMsg').textContent = 'อ่านข้อความไม่สำเร็จ — ใช้ “เก็บเฉพาะภาพ” ได้';
    window.__ocrResult = { error: String(e) };
  } finally { btn.disabled = false; }
};
function applySplit() {
  const info = $('splitInfo');
  const no = ar($('fNo').value);
  if (C.at) {
    const { p, i } = C.at, line = C.lines[p][i];
    const t = OCR.textsFromSplit(C.lines, C.at, no);
    C.pages.forEach((pg, k) => {
      if (k < p) pg.role = 'q';
      else if (k > p) pg.role = 'flag';
      else if (line.y0 < 0.05) pg.role = 'flag';
      else { pg.role = 'both'; pg.splitY = Math.max(0.02, line.y0 - 0.005); }
      pg.startY = t.start && t.start.p === k && t.start.y > 0.03 && pg.role !== 'flag' ? Math.max(0, t.start.y - 0.01) : null;
      pg.endY = t.stop && t.stop.p === k && pg.role !== 'q' ? Math.max(0.02, t.stop.y - 0.005) : null;
    });
    if (!C.touched.has('q')) $('tQ').value = t.q;
    if (!C.touched.has('f')) $('tF').value = t.f;
    info.innerHTML = `<span class="ok">✓ พบ “ธงคำตอบ” ที่หน้า ${th(p + 1)} บรรทัด ${th(i + 1)}</span> · ความมั่นใจ OCR ~${th(C.conf || 0)}% · ตรวจ/แก้ข้อความก่อนบันทึก <button class="pill gray" id="pickLine">เปลี่ยนจุดแยก</button>`;
  } else {
    const t = OCR.textsFromSplit(C.lines, null, no);
    C.pages.forEach((pg, k) => { pg.role = 'q'; pg.splitY = null; pg.endY = null; pg.startY = t.start && t.start.p === k && t.start.y > 0.03 ? Math.max(0, t.start.y - 0.01) : null; });
    if (!C.touched.has('q')) $('tQ').value = t.q;
    info.innerHTML = `<span class="warn">ไม่พบคำว่า “ธงคำตอบ”</span> — ตอนนี้ใส่ทั้งหมดเป็นโจทย์ <button class="pill yel" id="pickLine">แตะบรรทัดที่ธงเริ่ม</button>`;
  }
  $('pickLine').onclick = pickSplitLine;
  renderThumbs();
}
async function pickSplitLine() {
  if (!C.lines) return;
  let html = '<div class="muted">แตะบรรทัดแรกของธงคำตอบ</div><div class="linepick">';
  C.lines.forEach((ls, p) => {
    html += `<div class="pgh">หน้า ${th(p + 1)}</div>`;
    ls.forEach((l, i) => { html += `<button data-p="${p}" data-i="${i}">${esc(OCR.fixThai(l.text)).slice(0, 90) || '…'}</button>`; });
  });
  html += '</div>';
  const pr = dialog('เลือกจุดเริ่มธง', html, [{ label: 'ไม่มีธงในภาพ', v: 'none', cls: 'lav' }, { label: 'ยกเลิก', v: null }]);
  $('mBody').querySelectorAll('.linepick button').forEach(b => b.onclick = () => {
    $('modal').hidden = true; dialog._res({ p: +b.dataset.p, i: +b.dataset.i });
  });
  const v = await pr;
  if (!v) return;
  C.touched.delete('q'); C.touched.delete('f');
  if (v === 'none') { C.at = null; $('tF').value = ''; applySplit(); $('splitInfo').innerHTML = '<span class="ok">ทุกหน้าเป็นโจทย์ (ไม่มีธงในภาพ)</span> <button class="pill gray" id="pickLine">เปลี่ยนจุดแยก</button>'; $('pickLine').onclick = pickSplitLine; return; }
  C.at = v; applySplit();
}

function readForm() {
  return {
    exam: $('fExam').value.trim(), sanam: norm($('fSanam').value), year: norm($('fYear').value),
    subject: norm($('fSubj').value), no: norm($('fNo').value),
    topic: $('fTopic').value.split(/[,،]/).map(s => s.trim()).filter(Boolean),
    pattern: $('fPattern').value.trim(), url: $('fUrl').value.trim(),
    q: OCR.fixThai($('tQ').value).trim(), f: OCR.fixThai($('tF').value).trim(),
  };
}
async function saveCapture(imgOnly) {
  const v = readForm();
  let bad = false;
  if (!v.exam) { $('fExam').classList.add('need'); bad = true; }
  if (!v.sanam) { $('fSanam').classList.add('need'); bad = true; }
  if (bad) { toast('กรอก “การสอบ” และ “สนาม” ก่อน'); return; }
  if (imgOnly && !C.pages.length) { toast('ยังไม่มีภาพ'); return; }
  if (!imgOnly && !v.q && !C.pages.length) { toast('ยังไม่มีโจทย์ — ถ่ายภาพหรือพิมพ์ข้อความ'); return; }
  const key = keyOf(v);
  const all = await DB.all('questions');
  const same = all.filter(x => baseKey(x.id) === key && x.id !== C.edit);
  let id = C.edit && baseKey(C.edit) === key ? C.edit : key;
  let old = C.edit ? all.find(x => x.id === C.edit) : null;
  if (same.length) {
    const ch = await dialog('มีข้อนี้อยู่แล้ว', `<b>${esc(qLabel(Object.assign({}, v)))}</b><br>มีในเครื่องแล้ว ${th(same.length)} รายการ จะทำอย่างไร?`,
      [{ label: 'ยกเลิก', v: null }, { label: 'เก็บทั้งสอง', v: 'both', cls: 'lav' }, { label: 'แทนที่ของเดิม', v: 'replace', cls: 'red' }]);
    if (!ch) return;
    if (ch === 'replace') { id = same[0].id; const tgt = same[0]; await removeImages(tgt, C.pages.map(p => p.imgId)); old = old || tgt; if (C.edit && C.edit !== id) await DB.del('questions', C.edit); }
    else { let n = 2; const ids = new Set(all.map(x => x.id)); while (ids.has(key + '#' + n)) n++; id = key + '#' + n; }
  }
  // store images
  const images = [];
  for (const p of C.pages) {
    if (!p.imgId) p.imgId = await DB.put('images', await imgRec(p.blob));
    images.push({ img: p.imgId, role: p.role, splitY: p.role === 'both' ? p.splitY : null, startY: p.startY || null, endY: p.endY || null });
  }
  if (C.edit && old && old.id === C.edit) await removeImages(old, images.map(i => i.img));
  const keep = old && (old.id === id || old.id === C.edit) ? old : null;
  const rec = {
    id, exam: v.exam, sanam: v.sanam, year: v.year, subject: v.subject, no: v.no, topic: v.topic,
    is_model: C.model, pattern: v.pattern,
    question_text: imgOnly ? '' : v.q, flag_text: imgOnly ? '' : v.f,
    flag_url: v.url || (keep && keep.flag_url) || '', source_url: v.url || (keep && keep.source_url) || '',
    source_name: keep ? keep.source_name || '' : '', has_thong_at_source: keep ? keep.has_thong_at_source : undefined,
    images, origin: keep ? keep.origin || 'capture' : 'capture',
    done: keep ? !!keep.done : false, attempts: keep ? keep.attempts || 0 : 0, last_secs: keep ? keep.last_secs : undefined,
    created: keep ? keep.created || Date.now() : Date.now(), updated: Date.now(),
  };
  await DB.put('questions', rec);
  if (C.edit && C.edit !== id) await DB.del('questions', C.edit);
  if (!C.edit) await DB.meta('lastCap', { exam: v.exam, sanam: v.sanam, year: v.year, subject: v.subject, no: v.no });
  askPersist();
  S.sel = id;
  toast(C.edit ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มเข้าคลังแล้ว ✓');
  C.pages.forEach(p => p.url && URL.revokeObjectURL(p.url));
  show('vPick'); await loadAll();
}
async function removeImages(q, keepIds) {
  for (const im of (q.images || [])) if (!keepIds.includes(im.img)) { await DB.del('images', im.img); urlCache.delete(im.img); }
}
const safeSave = async imgOnly => { try { await saveCapture(imgOnly); } catch (e) { console.error(e); toast('บันทึกไม่สำเร็จ: ' + (e && e.message || e), 5000); } };
$('capSave').onclick = () => safeSave(false);
$('capImgOnly').onclick = () => safeSave(true);
$('capCancel').onclick = $('capBack').onclick = () => { show('vPick'); loadAll(); };
$('capDelete').onclick = async () => {
  const q = await DB.get('questions', C.edit); if (!q) return;
  const ok = await dialog('ลบข้อนี้?', esc(qLabel(q)) + '<br>ภาพ ร่าง และประวัติการทำของข้อนี้จะถูกลบจากเครื่อง', [{ label: 'ยกเลิก', v: 0 }, { label: 'ลบ', v: 1, cls: 'red' }]);
  if (!ok) return;
  await removeImages(q, []);
  await DB.del('questions', q.id); await DB.del('drafts', q.id);
  for (const a of await DB.byIndex('attempts', 'qid', q.id)) await DB.del('attempts', a.id);
  if (S.sel === q.id) S.sel = null;
  toast('ลบแล้ว'); show('vPick'); loadAll();
};

/* =====================================================================
   IMPORT (JSON / CSV) — private file, stays on this device
   ===================================================================== */
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter(r => r.some(x => x)).map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] || ''])));
}
const SUBJ_MAP = { 'วิแพ่ง': 'วิ.แพ่ง', 'วิอาญา': 'วิ.อาญา' };
function fromCSVRow(r) {
  let sanam = r.sanam || '';
  if (r.exam === 'เนติ' && r.session) sanam = (r.session + ' ' + sanam).trim();
  return {
    exam: r.exam, sanam, year: r.year, subject: SUBJ_MAP[r.subject] || r.subject, no: r.q_no || r.no,
    topic: (r.topic || '').split(/[;,|]/).map(s => s.trim()).filter(Boolean),
    question_text: r.question_text, flag_text: r.flag_text || '', source_url: r.url || r.source_url || '', flag_url: r.url || '',
    source_name: r.source_name || '', note: r.note || '', has_thong_at_source: r.has_thong ? r.has_thong === 'y' : undefined,
  };
}
function normItem(it) {
  const o = {
    exam: norm(it.exam), sanam: norm(it.sanam != null ? it.sanam : it['สนาม']), year: norm(it.year),
    subject: norm(SUBJ_MAP[it.subject] || it.subject), no: norm(it.no), topic: Array.isArray(it.topic) ? it.topic : (it.topic ? [String(it.topic)] : []),
    question_text: OCR.fixThai(it.question_text || '').trim(), flag_text: OCR.fixThai(it.flag_text || '').trim(),
    source_url: it.source_url || '', flag_url: it.flag_url || it.source_url || '', source_name: it.source_name || '',
    note: it.note || '', has_thong_at_source: it.has_thong_at_source, is_model: !!it.is_model, pattern: it.pattern || '',
    images: [], origin: 'import', done: false, attempts: 0, created: Date.now(), updated: Date.now(),
  };
  o.id = keyOf(o);
  return o;
}
$('importFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  let items = [], tsFile = null;
  try {
    const text = await file.text();
    if (/\.csv$/i.test(file.name) || /^\uFEFF?[a-z_]+,/.test(text)) items = parseCSV(text).filter(r => (r.question_text || '').trim()).map(fromCSVRow);
    else {
      const d = JSON.parse(text);
      if (d && !Array.isArray(d) && (d.format === 'exam-tabset' || (Array.isArray(d.sets) && d.sets.some(x => x && x.format === 'exam-tabset')))) tsFile = d;
      else items = Array.isArray(d) ? d : (d.items || []);
    }
    if (tsFile) await importTabset(tsFile);
  } catch (err) { toast('อ่านไฟล์ไม่ได้: ' + err.message, 4000); return; }
  if (tsFile) return;
  items = items.filter(x => x && (x.question_text || x.flag_text)).map(normItem).filter(x => x.exam);
  if (!items.length) { toast('ไม่พบข้อที่มีข้อความโจทย์ในไฟล์', 3500); return; }
  const all = await DB.all('questions'); const have = new Map(all.map(x => [x.id, x]));
  const clash = items.filter(x => have.has(x.id));
  let mode = 'skip';
  if (clash.length) {
    mode = await dialog('นำเข้าข้อสอบ', `ไฟล์มี ${th(items.length)} ข้อ · ซ้ำกับที่มีอยู่ ${th(clash.length)} ข้อ<br><span class="muted">ซ้ำ = การสอบ + สนาม + ปี + วิชา + ข้อ ตรงกัน</span>`,
      [{ label: 'ยกเลิก', v: null }, { label: 'ข้ามข้อที่ซ้ำ', v: 'skip', cls: 'mint' }, { label: 'เก็บทั้งสอง', v: 'both', cls: 'lav' }, { label: 'แทนที่', v: 'replace', cls: 'red' }]);
    if (!mode) return;
  }
  const ids = new Set(all.map(x => x.id)); const out = []; let skipped = 0;
  for (const it of items) {
    if (ids.has(it.id)) {
      if (mode === 'skip') { skipped++; continue; }
      if (mode === 'replace') {
        const o = have.get(it.id);
        if (o) Object.assign(it, { done: o.done, attempts: o.attempts, last_secs: o.last_secs, is_model: o.is_model || it.is_model, pattern: o.pattern || it.pattern, created: o.created });
      } else { let n = 2; while (ids.has(it.id + '#' + n)) n++; it.id = it.id + '#' + n; }
    }
    ids.add(it.id); out.push(it);
  }
  await DB.putMany('questions', out); askPersist();
  toast(`นำเข้าแล้ว ${th(out.length)} ข้อ${skipped ? ' · ข้าม ' + th(skipped) : ''}`, 3500);
  window.__importResult = { added: out.length, skipped };
  loadAll();
};


/* =====================================================================
   TABSETS — ข้อสอบศาล (วิชา → ข้อใหญ่ → ข้อย่อย) / อัยการ (ปี → วิชา → ข้อ)
   stores: tabsets {key, exam, subject, main | year, items[]}, tsprog {id, done}
   ink: drafts qid = 'ts:' + setKey + '#' + itemId + ':' + mode (full | jot)
   ===================================================================== */
const COURT = [['แพ่ง', 6], ['อาญา', 4], ['วิ.แพ่ง', 6], ['วิ.อาญา', 4], ['กม.พิเศษ', 10], ['พยาน', 0], ['พระธรรมนูญ', 0], ['รัฐธรรมนูญ', 0]];
const TS_LIMIT = { full: 25 * 60, jot: 5 * 60 };
const T = { sets: [], prog: new Map(), exam: null, subject: null, group: null };
function normTsSubj(s) {
  const raw = String(s == null ? '' : s).trim(), c = raw.replace(/\s+/g, '');
  if (!c) return '';
  if (/^วิ\.?(แพ่ง|พ\.?$)|วิธีพิจารณาความแพ่ง/.test(c)) return 'วิ.แพ่ง';
  if (/^วิ\.?(อาญา|อ\.?$)|วิธีพิจารณาความอาญา/.test(c)) return 'วิ.อาญา';
  if (/พิเศษ/.test(c)) return 'กม.พิเศษ';
  if (/^(กฎหมาย|กม\.?)?แพ่ง/.test(c)) return 'แพ่ง';
  if (/^(กฎหมาย|กม\.?)?อาญา/.test(c)) return 'อาญา';
  return raw;
}
function courtSubjectList() {
  const list = COURT.map(([sj, n]) => [sj, n]);
  const known = new Set(list.map(x => x[0]));
  T.sets.forEach(s => {
    if (s.exam !== 'court' || !s.subject || known.has(s.subject)) return;
    known.add(s.subject);
    list.push([s.subject, 0]);
  });
  return list;
}
const tsKey = s => s.exam === 'court' ? ['court', s.subject, s.main].join('|') : ['prosecutor', s.year].join('|');
const tsUid = (key, id) => key + '#' + id;
const tsIsDone = (key, id) => !!(T.prog.get(tsUid(key, id)) || {}).done;
const natCmp = (a, b) => { const x = String(a).split(/[^0-9]+/).map(Number), y = String(b).split(/[^0-9]+/).map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return String(a).localeCompare(String(b)); };
async function loadTs() {
  T.sets = await DB.all('tabsets');
  T.prog = new Map((await DB.all('tsprog')).map(p => [p.id, p]));
}
function tsStat(sets) { let n = 0, d = 0; sets.forEach(s => s.items.forEach(it => { n++; if (tsIsDone(s.key, it.id)) d++; })); return { n, d }; }
/* hub is painted SYNCHRONOUSLY (before any IndexedDB call) so it can never be a blank page */
function homeErrHTML() {
  return '<div class="hnote err"><div class="hn">⚠️ เปิดฐานข้อมูลข้อสอบในเครื่องไม่ได้</div><div class="hd">ลองปิดแอปแล้วเปิดใหม่ หรือกดลองใหม่ — ถ้ายังไม่ได้ ยังนำเข้าไฟล์ข้อสอบ (.json) ใหม่ได้</div><div class="hrow"><button class="bigimp" data-act="retry">ลองใหม่</button><button class="bigimp alt" data-act="import">นำเข้าไฟล์ข้อสอบ (.json)</button></div></div>';
}
function homeEmptyHTML() {
  return '<div class="hnote"><div class="hi">📂</div><div class="hn">ยังไม่มีไฟล์ข้อสอบในเครื่องนี้</div><div class="hd">นำเข้าไฟล์ข้อสอบ (.json) ครั้งเดียว แล้วเลือกวิชาที่จะทำได้เลย</div><div class="hrow"><button class="bigimp" data-act="import">นำเข้าไฟล์ข้อสอบ (.json)</button></div></div>';
}
function wireHome() {
  const hm = $('homeMain');
  hm.querySelectorAll('[data-act="import"]').forEach(b => b.onclick = () => $('importFile').click());
  hm.querySelectorAll('[data-act="retry"]').forEach(b => b.onclick = () => location.reload());
  hm.querySelectorAll('[data-go]').forEach(b => b.onclick = async () => {
    const g = b.dataset.go;
    if (g === 'old') { show('vPick'); await loadAll(); return; }
    T.exam = g; T.subject = null; T.group = null;
    show('vTs'); renderTs();
  });
}
function paintHome(c, p, nOld, state) {
  const cnt = x => state === 'loading' ? 'กำลังโหลด…' : state === 'err' ? 'อ่านข้อมูลไม่ได้' : x.n ? 'ทำแล้ว ' + th(x.d) + '/' + th(x.n) : 'ยังไม่ได้นำเข้า';
  const top = state === 'err' ? homeErrHTML() : (state === 'ok' && !c.n && !p.n && !nOld) ? homeEmptyHTML() : '';
  $('homeMain').innerHTML = top +
    '<button class="hcard court" data-go="court"><span class="hi">⚖️</span><span class="hn">ข้อสอบศาล</span><span class="hd">แพ่ง · อาญา · วิ.แพ่ง · วิ.อาญา · กม.พิเศษ · พยาน · พระธรรมนูญ · รัฐธรรมนูญ</span><span class="hc">' + cnt(c) + '</span></button>' +
    '<button class="hcard pros" data-go="prosecutor"><span class="hi">🏛️</span><span class="hn">ข้อสอบอัยการ</span><span class="hd">แยกตามปี · ในแต่ละปีแยกวิชา</span><span class="hc">' + cnt(p) + '</span></button>' +
    '<button class="hcard old" data-go="old"><span class="hi">⏱️</span><span class="hn">ฝึกเขียนจับเวลา</span><span class="hd">ข้อสอบที่ถ่าย/นำเข้าแบบเดิม</span><span class="hc gray">' + (state === 'ok' ? th(nOld) + ' ข้อ' : state === 'loading' ? 'กำลังโหลด…' : 'อ่านข้อมูลไม่ได้') + '</span></button>';
  wireHome();
}
const ZERO = () => ({ n: 0, d: 0 });
async function renderHome() {
  let c = ZERO(), p = ZERO(), nOld = 0, state = 'ok';
  try {
    await loadTs();
    nOld = (await DB.all('questions')).length;
    c = tsStat(T.sets.filter(s => s.exam === 'court')); p = tsStat(T.sets.filter(s => s.exam === 'prosecutor'));
  } catch (e) { console.error(e); state = 'err'; }
  paintHome(c, p, nOld, state);
}
function gridHTML(set, items) {
  return '<div class="bgrid">' + items.map(it => {
    const d = tsIsDone(set.key, it.id);
    return '<button class="qb ' + (d ? 'done' : 'todo') + '" data-key="' + esc(set.key) + '" data-id="' + esc(it.id) + '"><span class="num">' + esc(it.id) + '</span>' +
      (it.topic ? '<span class="tp">' + String(it.topic).split(/\s*·\s*/).filter(Boolean).map(x => '<span class="tpp">' + esc(x) + '</span>').join(' · ') + '</span>' : '') + (d ? '<span class="stt">✓</span>' : '') + '</button>';
  }).join('') + '</div>';
}
function bindGrid(main) {
  main.querySelectorAll('.qb').forEach(b => b.onclick = () => openTsItem(b.dataset.key, b.dataset.id, 'full'));
}
function tsEmpty(msg) { return '<div class="empty"><h2>' + msg + '</h2><div>กด “นำเข้า” แล้วเลือกไฟล์ชุดข้อสอบ (.json)<br><span class="muted">ไฟล์อยู่ในเครื่องนี้เท่านั้น</span></div></div>'; }
async function renderTs() {
  await loadTs();
  const main = $('tsMain'), tabs = $('tsTabs');
  main.innerHTML = ''; tabs.innerHTML = ''; tabs.hidden = true;
  if (T.exam === 'court' && !T.subject) {
    $('tsTitle').textContent = 'ข้อสอบศาล'; $('tsSub').textContent = 'เลือกวิชา'; $('tsBack').textContent = '‹ ชุดข้อสอบ';
    main.innerHTML = '<div class="scards">' + courtSubjectList().map(([sj, n]) => {
      const sets = T.sets.filter(s => s.exam === 'court' && s.subject === sj), st = tsStat(sets);
      const mains = new Set(sets.map(s => s.main)).size;
      const shown = n > 0 ? n : mains;
      return '<button class="scard' + (sets.length ? '' : ' off') + '" data-s="' + esc(sj) + '"><span class="sn">' + esc(sj) + '</span><span class="sd">' + th(shown) + ' ข้อใหญ่ · นำเข้าแล้ว ' + th(sets.length) + '</span><span class="sc">' + (st.n ? 'ทำแล้ว ' + th(st.d) + '/' + th(st.n) : 'ยังไม่ได้นำเข้า') + '</span></button>';
    }).join('') + '</div>';
    main.querySelectorAll('.scard').forEach(b => b.onclick = () => { T.subject = b.dataset.s; T.group = null; renderTs(); });
    return;
  }
  if (T.exam === 'court') {
    const sets = T.sets.filter(s => s.exam === 'court' && s.subject === T.subject);
    const ph = (COURT.find(c => c[0] === T.subject) || [0, 0])[1];
    const present = [...new Set(sets.map(s => s.main))].sort((a, b) => a - b);
    let mains;
    if (ph > 0) {
      const N = Math.max(ph, ...(present.length ? present : [0]));
      mains = []; for (let i = 1; i <= N; i++) mains.push(i);
    } else {
      mains = present;
    }
    if (T.group == null) T.group = present.length ? present[0] : 1;
    tabs.hidden = false;
    mains.forEach(i => {
      const has = sets.some(s => s.main === i);
      const b = document.createElement('button'); b.className = 'tab' + (i === T.group ? ' on' : '') + (has ? '' : ' off');
      b.innerHTML = 'ข้อ ' + th(i) + (has ? '' : '<small>ยังไม่นำเข้า</small>');
      b.onclick = () => { T.group = i; renderTs(); };
      tabs.appendChild(b);
    });
    const set = sets.find(s => s.main === T.group);
    $('tsTitle').textContent = 'ศาล · ' + T.subject + ' · ข้อ ' + th(T.group); $('tsBack').textContent = '‹ เลือกวิชา';
    if (!set) { $('tsSub').textContent = 'ยังไม่ได้นำเข้า'; main.innerHTML = tsEmpty('ข้อนี้ยังไม่ได้นำเข้า'); return; }
    const st = tsStat([set]); $('tsSub').textContent = 'ทำแล้ว ' + th(st.d) + '/' + th(st.n);
    main.innerHTML = gridHTML(set, set.items); bindGrid(main);
    return;
  }
  // prosecutor
  const sets = T.sets.filter(s => s.exam === 'prosecutor').sort((a, b) => b.year - a.year);
  $('tsBack').textContent = '‹ ชุดข้อสอบ';
  if (!sets.length) { $('tsTitle').textContent = 'ข้อสอบอัยการ'; $('tsSub').textContent = 'ยังไม่ได้นำเข้า'; main.innerHTML = tsEmpty('ยังไม่มีข้อสอบอัยการ'); return; }
  if (T.group == null || !sets.some(s => s.year === T.group)) T.group = sets[0].year;
  tabs.hidden = false;
  sets.forEach(s => { const b = document.createElement('button'); b.className = 'tab' + (s.year === T.group ? ' on' : ''); b.textContent = 'ปี ' + th(s.year); b.onclick = () => { T.group = s.year; renderTs(); }; tabs.appendChild(b); });
  const set = sets.find(s => s.year === T.group), st = tsStat([set]);
  $('tsTitle').textContent = 'อัยการ · ปี ' + th(set.year); $('tsSub').textContent = 'ทำแล้ว ' + th(st.d) + '/' + th(st.n);
  const order = []; set.items.forEach(it => { if (!order.includes(it.subject)) order.push(it.subject); });
  main.innerHTML = order.map(sj => {
    const its = set.items.filter(it => it.subject === sj), d = its.filter(it => tsIsDone(set.key, it.id)).length;
    return '<div class="secttl"><h2>' + esc(sj) + '</h2><small>ทำแล้ว ' + th(d) + '/' + th(its.length) + '</small></div>' + gridHTML(set, its);
  }).join('');
  bindGrid(main);
}
$('tsBack').onclick = () => {
  if (T.exam === 'court' && T.subject) { T.subject = null; T.group = null; renderTs(); return; }
  show('vHome'); renderHome();
};
$('homeBtn').onclick = () => { show('vHome'); renderHome(); };
$('importBtnH').onclick = $('importBtnT').onclick = () => $('importFile').click();
function tsLabel(s, it) {
  return s.exam === 'court' ? 'ศาล · ' + s.subject + ' ข้อ ' + it.id : 'อัยการ ' + th(s.year) + ' · ' + (it.subject || '') + ' ข้อ ' + it.id;
}
function tsEnterSet(s) { T.exam = s.exam; T.subject = s.exam === 'court' ? s.subject : null; T.group = s.exam === 'court' ? s.main : s.year; }
async function openTsItem(key, itemId, mode, keep) {
  const s = T.sets.find(x => x.key === key) || await DB.get('tabsets', key);
  const it = s && s.items.find(x => String(x.id) === String(itemId));
  if (!it) { toast('ไม่พบข้อนี้'); return; }
  tsEnterSet(s);
  mode = mode === 'jot' ? 'jot' : 'full';
  const uid = tsUid(key, it.id);
  const pq = { id: 'ts:' + uid + ':' + mode, ts: true, uid, key, itemId: it.id, mode, label: tsLabel(s, it),
    sub: [it.topic, it.source_line].filter(Boolean).join(' · '), question_text: it.question || '', flag_text: it.flag || '',
    link: it.link || null, topic: it.source_line ? [it.source_line] : [], images: [], limitSecs: TS_LIMIT[mode],
    keepSplit: keep && keep.split, keepTab: keep && keep.tab };
  await openPractice(pq.id, pq);
}
function tsChrome(q) {
  const ts = !!q.ts;
  $('modeTabs').hidden = !ts; $('sumTab').hidden = !ts;
  if (ts) document.querySelectorAll('#modeTabs button').forEach(b => { b.classList.toggle('on', b.dataset.m === q.mode); b.classList.toggle('j', b.dataset.m === 'jot'); });
}
document.querySelectorAll('#modeTabs button').forEach(b => b.onclick = async ev => {
  if (ev && ev.pointerType === 'pen') return;
  const q = P.q; if (!q || !q.ts || b.dataset.m === q.mode) return;
  await saveDraft();
  openTsItem(q.key, q.itemId, b.dataset.m, { split: P.split, tab: P.tab });
});
$('tsDoneBtn').onclick = async () => {
  const q = P.q; if (!q || !q.ts) return;
  const d = !tsIsDone(q.key, q.itemId), rec = { id: q.uid, done: d, at: Date.now() };
  await DB.put('tsprog', rec); T.prog.set(q.uid, rec); askPersist();
  renderPracBar(); toast(d ? 'บันทึกว่าทำแล้ว ✓' : 'ยกเลิกเครื่องหมายทำแล้ว');
};
function chainHTML(link) {
  if (link.sections && link.sections.length) {
    return link.sections.map(s => '<div class="issue secline"><div class="it">' + esc(s) + '</div></div>').join('');
  }
  let h = '';
  (link.issues || []).forEach(is => {
    h += '<div class="issue"><div class="it">' + esc(is.title) + '</div><div class="chain">';
    (is.chain || []).forEach(n => {
      if (n[0] === 'sec') {
        h += '<div class="node sec"><span class="k">มาตราที่ธงใช้</span><div class="sn">' + esc(n[1]) + '</div><div class="g">' + esc(n[2]) + '</div></div><div class="arr">↓</div>';
        h += '<div class="node fact"><span class="k">ข้อเท็จจริงในโจทย์</span><div class="g">' + esc(n[3]) + '</div></div>';
      } else h += '<div class="node txt"><span class="k">ข้อเท็จจริง / การนับเวลา</span><div class="g">' + esc(n[1]) + '</div></div>';
      h += '<div class="arr">↓</div>';
    });
    h += '<div class="node concl"><span class="k">สรุป</span><div class="g">' + esc(is.conclude) + '</div></div></div></div>';
  });
  if (link.extras && link.extras.length) h += '<div class="extras"><h4>มาตราที่เกี่ยวข้อง (ไม่ได้อยู่ในธง)</h4><ul>' + link.extras.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
  return h;
}
async function importTabset(d) {
  const list = Array.isArray(d.sets) ? d.sets : [d];
  let nSets = 0, nNew = 0, nUpd = 0;
  for (const raw of list) {
    const exam = /pros|อัยการ/i.test(String(raw.exam || '')) ? 'prosecutor' : 'court';
    const s = { exam };
    if (exam === 'court') { s.subject = normTsSubj(raw.subject); s.main = Number(raw.main) || 1; if (!s.subject) throw new Error('ไฟล์ไม่ระบุวิชา'); }
    else { s.year = Number(raw.year); if (!s.year) throw new Error('ไฟล์ไม่ระบุปี'); }
    s.key = tsKey(s);
    const old = await DB.get('tabsets', s.key);
    const items = old ? old.items.slice() : [];
    const pos = new Map(items.map((x, i) => [String(x.id), i]));
    for (const it of raw.items || []) {
      if (!it || it.id == null) continue;
      const o = { id: String(it.id), topic: String(it.topic || ''), question: String(it.question || ''), source_line: String(it.source_line || ''),
        flag: String(it.flag || ''), link: it.link && Array.isArray(it.link.issues) ? it.link : null };
      if (exam === 'prosecutor') o.subject = normTsSubj(it.subject || raw.subject) || 'อื่น ๆ';
      if (pos.has(o.id)) { const i = pos.get(o.id); items[i] = Object.assign({}, items[i], o); nUpd++; }
      else { pos.set(o.id, items.length); items.push(o); nNew++; }
    }
    items.sort((a, b) => natCmp(a.id, b.id));
    Object.assign(s, { items, title: String(raw.title || (old && old.title) || ''), created: old ? old.created : Date.now(), updated: Date.now() });
    await DB.put('tabsets', s); nSets++;
  }
  askPersist(); await loadTs();
  toast('นำเข้าชุดข้อสอบแล้ว · ใหม่ ' + th(nNew) + ' ข้อ' + (nUpd ? ' · อัปเดต ' + th(nUpd) : '') + ' (ไม่ลบเครื่องหมาย/ลายมือเดิม)', 4000);
  window.__importResult = { tabset: true, sets: nSets, added: nNew, updated: nUpd };
  if ($('vTs').classList.contains('on')) renderTs(); else if ($('vHome').classList.contains('on')) renderHome();
}

/* opened from the study plan: practice/?from=plan&day=..&label=.. (same as the laws reader pattern) */
const PLAN = { fromPlan: false };
(function planContext() {
  let sp; try { sp = new URLSearchParams(location.search); } catch (e) { return; }
  if (sp.get('from') !== 'plan') return;
  const day = (sp.get('day') || '').trim(), label = (sp.get('label') || '').trim();
  const txt = ['📌 มาจากแผน', day, label].filter(Boolean).join(' · ');
  document.querySelectorAll('.planbar').forEach(b => { b.querySelector('.pb-txt').textContent = txt; b.hidden = false; });
  document.querySelectorAll('.planback').forEach(a => { a.hidden = false; });
  const hb = document.querySelector('#vHome .hdr a.back:not(.planback)');
  if (hb) { hb.textContent = '‹ กลับแผน'; }
  document.body.classList.add('from-plan');
  PLAN.fromPlan = true; PLAN.subj = (sp.get('subj') || '').trim(); PLAN.set = (sp.get('set') || '').trim();
})();


/* from the study plan with &subj=..(&set=court|prosecutor): open that subject's exam screen directly */
const subjKey = s => normTsSubj(String(s == null ? '' : s)).replace(/[\s.]/g, '');
function planHint(msg) {
  document.querySelectorAll('.planbar .pb-hint').forEach(h => { h.textContent = msg; });
}
async function planJump() {
  await loadTs();
  const qs = await DB.all('questions');
  if (!T.sets.length && !qs.length) {
    show('vHome');
    planHint('ยังไม่มีไฟล์ข้อสอบในเครื่องนี้ — กด “นำเข้า” มุมขวาบนเพื่อใส่ไฟล์ .json ก่อน');
    return;
  }
  const want = subjKey(PLAN.subj);
  if (!want && !PLAN.set) return;            // no subject in the link -> home hub as before
  const courtHas = sj => T.sets.some(s => s.exam === 'court' && subjKey(s.subject) === subjKey(sj));
  const prosYears = sj => T.sets.filter(s => s.exam === 'prosecutor' && (!sj || s.items.some(it => subjKey(it.subject) === subjKey(sj)))).sort((a, b) => b.year - a.year);
  const openCourt = async sj => {
    T.exam = 'court'; T.group = null;
    T.subject = sj ? (courtSubjectList().map(x => x[0]).find(x => subjKey(x) === subjKey(sj)) || sj) : null;
    show('vTs'); await renderTs();
  };
  const openPros = async sj => {
    const ys = prosYears(sj);
    T.exam = 'prosecutor'; T.subject = null; T.group = ys.length ? ys[0].year : null;
    show('vTs'); await renderTs();
    if (sj && ys.length) {
      const h = [...$('tsMain').querySelectorAll('.secttl h2')].find(e => subjKey(e.textContent) === subjKey(sj));
      if (h) h.closest('.secttl').scrollIntoView({ block: 'start' });
    }
  };
  const order = PLAN.set === 'prosecutor' ? ['prosecutor', 'court'] : ['court', 'prosecutor'];
  if (want) {
    for (const kind of order) {
      if (kind === 'court' && courtHas(PLAN.subj)) { await openCourt(PLAN.subj); return; }
      if (kind === 'prosecutor' && prosYears(PLAN.subj).length) { await openPros(PLAN.subj); return; }
    }
    const bank = qs.find(q => subjKey(q.subject) === want);
    if (bank) {
      S.f = Object.assign({}, S.f, { subj: bank.subject }); S.sel = null;
      show('vPick'); renderPicker(); return;
    }
  }
  // subject not imported anywhere (or link names only the exam set): open that exam's subject list / latest year
  if (order[0] === 'prosecutor' && T.sets.some(s => s.exam === 'prosecutor')) { await openPros(null); return; }
  if (T.sets.some(s => s.exam === 'court')) { await openCourt(want ? PLAN.subj : null); return; }
  if (T.sets.some(s => s.exam === 'prosecutor')) { await openPros(null); return; }
  if (qs.length) { show('vPick'); renderPicker(); return; }
}

/* =====================================================================
   BOOT
   ===================================================================== */
const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
document.querySelectorAll('.planhome').forEach(b => b.onclick = async () => {
  try {
    if ($('vPrac').classList.contains('on') && P.q) {
      await saveDraft();
      DB.meta(P.q.ts ? 'openTs' : 'openQ', null); P.q = null;
    }
  } catch (e) { console.error(e); }
  show('vHome'); renderHome();
});
(async () => {
  try { paintHome(ZERO(), ZERO(), 0, 'loading'); } catch (e) { console.error(e); }
  try {
    await withTimeout((async () => {
      await renderHome();                       // hub first: it never waits on anything else
      const f = await DB.meta('filter'); if (f) S.f = Object.assign(S.f, f);
      const m = await DB.meta('minutes'); if (m != null) S.minutes = m;
      await loadAll();
      const open = await DB.meta('openQ');
      const ot = await DB.meta('openTs');
      if (PLAN.fromPlan) await planJump();
      else if (open && await DB.get('questions', open)) openPractice(open);
      else if (ot && ot.key && T.sets.some(s => s.key === ot.key)) await openTsItem(ot.key, ot.itemId, ot.mode);
    })(), 8000);
  } catch (e) {
    console.error(e);
    if ($('homeMain').textContent.includes('กำลังโหลด')) paintHome(ZERO(), ZERO(), 0, 'err');
    else if (!$('homeMain').querySelector('.hnote.err')) { $('homeMain').insertAdjacentHTML('afterbegin', homeErrHTML()); wireHome(); }
    show('vHome');
    toast('เปิดฐานข้อมูลในเครื่องไม่ได้', 4000);
  }
  window.__ready = true;
})();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.__app = { T, renderHome, renderTs, openTsItem, importTabset, P, S, C, loadAll, openPractice, applyQSplit, snapQSplit, splitLimits, cycleSplit, addPage, MAX_PAGES, qink, snapshotNotes, loadNotes, setPenColor, loadPenColor };
})();
