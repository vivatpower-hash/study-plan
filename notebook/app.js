/* Statute notebook app — iPad Safari + standalone PWA. */
(function () {
  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const viewList = $('view-list');
  const viewWrite = $('view-write');

  const state = {
    books: [],
    newType: 'statute',
    book: null,
    pages: [],
    pageIndex: 0,
    ink: null,
    pdf: null,
    saving: false,
    saveAgain: false,
    dirty: false,
    dlg: null,
  };

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 1800);
  }

  /* ---- Viewport lock: no rubber-band, no pinch, fixed shell ---- */
  function lockViewport() {
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0;
    const left = vv ? vv.offsetLeft : 0;
    const w = vv ? vv.width : window.innerWidth;
    const h = vv ? vv.height : window.innerHeight;
    app.style.top = top + 'px';
    app.style.left = left + 'px';
    app.style.width = w + 'px';
    app.style.height = h + 'px';
    app.style.right = 'auto';
    app.style.bottom = 'auto';
    document.body.classList.toggle('ls', w > h);
    if (viewWrite && !viewWrite.hidden) afterLayout();
  }

  function preventZoom(e) { e.preventDefault(); }
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => {
    document.addEventListener(ev, preventZoom, { passive: false });
  });
  document.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length > 1) { e.preventDefault(); return; }
    const t = e.target;
    if (t.closest && (t.closest('input') || t.closest('textarea') || t.closest('[contenteditable]'))) return;
    if (t.closest && t.closest('.scrollable')) return;
    e.preventDefault();
  }, { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });

  window.addEventListener('resize', lockViewport);
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', lockViewport);
    visualViewport.addEventListener('scroll', lockViewport);
  }

  /* ---- Autosave: never block the ink path ---- */
  function scheduleSave() {
    state.dirty = true;
    if (state.saving) { state.saveAgain = true; return; }
    state.saving = true;
    const run = () => {
      persistCurrent()
        .catch(err => console.warn('save failed', err))
        .finally(() => {
          state.saving = false;
          if (state.saveAgain) {
            state.saveAgain = false;
            state.saving = true;
            queueMicrotask(run);
          } else {
            state.dirty = false;
          }
        });
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 400 });
    else setTimeout(run, 0);
  }

  async function persistCurrent() {
    if (!state.book || !state.pages[state.pageIndex] || !state.ink) return;
    const page = state.pages[state.pageIndex];
    page.title = $('pageTitle').value;
    page.date = $('pageDate').value;
    page.strokes = state.ink.getStrokes();
    page.paperW = state.ink.paperW;
    state.book.pageCount = state.pages.length;
    state.book.lastPage = state.pageIndex;
    state.book.hideSheet = $('btnHideSheet').classList.contains('on');
    state.book.hideWriting = $('btnHideInk').classList.contains('on');
    await DB.putPage(page);
    await DB.putNotebook(state.book);
  }

  async function flushSave() {
    if (!state.dirty && !state.saving) return;
    state.saveAgain = false;
    await persistCurrent();
    state.dirty = false;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
  window.addEventListener('pagehide', flushSave);
  window.addEventListener('beforeunload', flushSave);

  /* ---- List ---- */
  async function renderList() {
    state.books = await DB.allNotebooks();
    const box = $('nbooks');
    box.replaceChildren();
    for (const b of state.books) {
      const el = document.createElement('div');
      el.className = 'nbk ' + (b.color || (b.type === 'exam' ? 'ex' : 'p'));
      el.dataset.id = b.id;
      const last = lastLabel(b);
      el.innerHTML =
        '<div class="spine"></div>' +
        '<div class="body">' +
          '<div class="nt"></div>' +
          '<div class="ns"></div>' +
          '<div class="foot">' +
            '<span class="tag ' + (b.type === 'exam' ? 'gold' : 'navy') + '">' +
              (b.type === 'exam' ? 'ข้อสอบเก่า' : 'ตัวบท') + '</span>' +
            '<span class="muted"></span>' +
          '</div>' +
        '</div>' +
        '<button class="more" type="button" aria-label="เมนู">⋯</button>';
      el.querySelector('.nt').textContent = b.name;
      el.querySelector('.ns').textContent = last;
      el.querySelector('.foot .muted').textContent = toThaiNum(b.pageCount || 0) + ' หน้า';
      el.addEventListener('click', (e) => {
        if (e.target.closest('.more')) { e.stopPropagation(); openBookMenu(b, e.target.closest('.more')); return; }
        openBook(b.id);
      });
      box.appendChild(el);
    }
  }

  function lastLabel(b) {
    if (b.type === 'exam') return 'สมุดเปล่า พิมพ์ปี วิชา เลขข้อเอง';
    return 'สมุดตัวบท';
  }

  $('typeStatute').addEventListener('click', () => setNewType('statute'));
  $('typeExam').addEventListener('click', () => setNewType('exam'));
  function setNewType(t) {
    state.newType = t;
    $('typeStatute').classList.toggle('on', t === 'statute');
    $('typeExam').classList.toggle('on', t === 'exam');
  }
  $('btnCreate').addEventListener('click', async () => {
    const name = $('newName').value.trim();
    if (!name) { $('newName').focus(); toast('ใส่ชื่อสมุดก่อน'); return; }
    await DB.createNotebook(name, state.newType);
    $('newName').value = '';
    await renderList();
  });
  $('newName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('btnCreate').click();
  });

  let menuBook = null;
  function openBookMenu(book, btn) {
    menuBook = book;
    const m = $('exportMenu');
    /* reuse popover? no — build a tiny one near the button via overlay dialog options */
    const choice = document.createElement('div');
    choice.className = 'menu-pop';
    choice.innerHTML = '<button type="button" data-a="rename">เปลี่ยนชื่อ</button>' +
      '<button type="button" class="danger" data-a="delete">ลบสมุด</button>';
    const r = btn.getBoundingClientRect();
    const ar = app.getBoundingClientRect();
    choice.style.top = (r.bottom - ar.top + 4) + 'px';
    choice.style.right = (ar.right - r.right) + 'px';
    choice.style.left = 'auto';
    app.appendChild(choice);
    const close = () => { choice.remove(); document.removeEventListener('pointerdown', onOut, true); };
    const onOut = (e) => { if (!choice.contains(e.target) && e.target !== btn) close(); };
    document.addEventListener('pointerdown', onOut, true);
    choice.addEventListener('click', async (e) => {
      const a = e.target.closest('button') && e.target.closest('button').dataset.a;
      close();
      if (a === 'rename') openRename(book);
      if (a === 'delete') openDelete(book);
    });
  }

  function openRename(book) {
    const ov = $('overlay');
    $('dlgTitle').textContent = 'เปลี่ยนชื่อสมุด';
    $('dlgInput').hidden = false;
    $('dlgInput').value = book.name;
    $('dlgMsg').style.display = 'none';
    ov.hidden = false;
    state.dlg = { mode: 'rename', book };
    setTimeout(() => $('dlgInput').focus(), 50);
  }
  function openDelete(book) {
    const ov = $('overlay');
    $('dlgTitle').textContent = 'ลบสมุดนี้?';
    $('dlgInput').hidden = true;
    $('dlgMsg').style.display = 'block';
    $('dlgMsg').textContent = 'จะลบทุกหน้า ลายมือ และไฟล์ PDF ในสมุด «' + book.name + '» จากเครื่องนี้ ยกเลิกไม่ได้';
    ov.hidden = false;
    state.dlg = { mode: 'delete', book };
  }
  $('dlgCancel').addEventListener('click', () => { $('overlay').hidden = true; state.dlg = null; });
  $('dlgOk').addEventListener('click', async () => {
    const d = state.dlg;
    if (!d) { $('overlay').hidden = true; return; }
    if (d.mode === 'rename') {
      const name = $('dlgInput').value.trim();
      if (!name) return;
      d.book.name = name;
      await DB.putNotebook(d.book);
    } else if (d.mode === 'delete') {
      await DB.deleteNotebook(d.book.id);
    }
    $('overlay').hidden = true;
    state.dlg = null;
    await renderList();
  });

  /* ---- Write view ---- */
  function initInk() {
    if (state.ink) return;
    state.ink = new InkSurface($('paper'), $('inkCommitted'), $('inkLive'));
    state.ink.onChange = scheduleSave;
    state.ink.onSwipe = (dir) => goPage(state.pageIndex + dir);
  }

  async function openBook(id) {
    await flushSave();
    const book = await DB.getNotebook(id);
    if (!book) return;
    state.book = book;
    state.pages = await DB.pagesOf(id);
    state.pageIndex = Math.min(book.lastPage || 0, Math.max(0, state.pages.length - 1));
    $('writeTitle').textContent = book.name;
    $('writeSub').textContent = (book.type === 'exam'
      ? 'สมุดเปล่า · พิมพ์ปี วิชา เลขข้อเอง · แอปไม่มีข้อหรือธง'
      : 'สมุดตัวบท · ปากกาเขียน นิ้วเลื่อนหน้า');
    $('titleLbl').textContent = book.type === 'exam' ? 'ปี วิชา เลขข้อ (พิมพ์เอง)' : 'มาตรา';
    $('pageTitle').placeholder = book.type === 'exam' ? 'เช่น แพ่ง ผช. ๒๕๖๑ ข้อ ๓' : 'เช่น ป.พ.พ. ม.๔๒๐';
    $('hintbar').textContent = book.type === 'exam'
      ? 'สมุดเปล่าไว้เขียนข้อสอบเก่า · หัวกระดาษพิมพ์เอง · เปิดไฟล์ข้อของตนเองคู่กันได้'
      : 'ลากกั้นกลางเพื่อปรับขนาดชีท · ปัดนิ้วซ้ายขวาเพื่อเปลี่ยนหน้า · ปากกาเท่านั้นที่เขียนได้';
    viewList.hidden = true;
    viewWrite.hidden = false;
    setHideSheet(!!book.hideSheet, false);
    setHideInk(!!book.hideWriting, false);
    applyDivider(book.divider || 0.38);
    initInk();
    initPdf();
    await showPage(state.pageIndex);
    await loadPdfIfAny();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    lockViewport();
    afterLayout();
  }

  async function showPage(i) {
    if (i < 0 || i >= state.pages.length) return;
    state.pageIndex = i;
    const page = state.pages[i];
    $('pageTitle').value = page.title || '';
    $('pageDate').value = page.date || thaiDate(new Date());
    state.ink.setStrokes(page.strokes || [], page.paperW || 0);
    renderPager();
    updateUndo();
    afterLayout();
  }

  function renderPager() {
    const el = $('pages');
    const n = state.pages.length;
    const i = state.pageIndex;
    el.replaceChildren();
    const mk = (cls, text, fn) => {
      const s = document.createElement('span');
      s.className = cls;
      s.textContent = text;
      s.addEventListener('click', fn);
      return s;
    };
    el.appendChild(mk('pg', '‹', () => goPage(i - 1)));
    const start = Math.max(0, i - 1);
    const end = Math.min(n, start + 3);
    for (let k = (end - start < 3 ? Math.max(0, end - 3) : start); k < end; k++) {
      el.appendChild(mk('pg' + (k === i ? ' on' : ''), toThaiNum(k + 1), () => goPage(k)));
    }
    el.appendChild(mk('pg', '›', () => goPage(i + 1)));
    el.appendChild(mk('add', '+', addPage));
  }

  async function goPage(i) {
    if (i < 0 || i >= state.pages.length) return;
    await flushSave();
    await showPage(i);
    state.book.lastPage = i;
    scheduleSave();
  }

  async function addPage() {
    await flushSave();
    const page = await DB.addPage(state.book.id, state.pageIndex);
    state.pages = await DB.pagesOf(state.book.id);
    state.book = await DB.getNotebook(state.book.id);
    await showPage(page.index);
  }

  function updateUndo() {
    $('btnUndo').classList.toggle('on-soft', false);
    $('btnUndo').style.opacity = state.ink && state.ink.canUndo() ? '1' : '.4';
    $('btnRedo').style.opacity = state.ink && state.ink.canRedo() ? '1' : '.4';
  }

  $('pageTitle').addEventListener('change', scheduleSave);
  $('pageTitle').addEventListener('blur', scheduleSave);
  $('pageDate').addEventListener('change', scheduleSave);
  $('pageDate').addEventListener('blur', scheduleSave);

  $('btnBack').addEventListener('click', async () => {
    await flushSave();
    viewWrite.hidden = true;
    viewList.hidden = false;
    state.book = null;
    await renderList();
    lockViewport();
  });

  /* tools */
  $('colorGroup').addEventListener('click', (e) => {
    const tb = e.target.closest('.tb');
    if (!tb) return;
    for (const x of $('colorGroup').querySelectorAll('.tb')) x.classList.remove('on');
    tb.classList.add('on');
    state.ink.setTool({ color: tb.dataset.color, tool: currentTool() === 'eraser' || currentTool() === 'highlighter' ? 'pen' : currentTool() });
    if (currentTool() !== 'pen') selectTool('pen');
  });
  $('widthGroup').addEventListener('click', (e) => {
    const tb = e.target.closest('.tb');
    if (!tb) return;
    for (const x of $('widthGroup').querySelectorAll('.tb')) x.classList.remove('on');
    tb.classList.add('on');
    state.ink.setTool({ width: parseFloat(tb.dataset.width) });
  });
  function currentTool() {
    const on = $('toolGroup').querySelector('.tb.on[data-tool]');
    return on ? on.dataset.tool : 'pen';
  }
  function selectTool(tool) {
    for (const x of $('toolGroup').querySelectorAll('.tb[data-tool]')) x.classList.toggle('on', x.dataset.tool === tool);
    state.ink.setTool({ tool });
  }
  $('toolGroup').addEventListener('click', (e) => {
    const tb = e.target.closest('.tb');
    if (!tb) return;
    if (tb.id === 'btnUndo') { state.ink.undo(); updateUndo(); return; }
    if (tb.id === 'btnRedo') { state.ink.redo(); updateUndo(); return; }
    if (tb.dataset.tool) selectTool(tb.dataset.tool);
  });
  /* hook ink change to refresh undo opacity */
  const _origInit = initInk;
  initInk = function () {
    _origInit();
    const prev = state.ink.onChange;
    state.ink.onChange = () => { if (prev) prev(); updateUndo(); };
  };

  function setHideSheet(on, save) {
    $('btnHideSheet').classList.toggle('on', on);
    $('pdfCover').hidden = !on;
    if (state.book) state.book.hideSheet = on;
    if (save) scheduleSave();
  }
  function setHideInk(on, save) {
    $('btnHideInk').classList.toggle('on', on);
    $('inkCover').hidden = !on;
    if (state.book) state.book.hideWriting = on;
    if (save) scheduleSave();
  }
  $('btnHideSheet').addEventListener('click', () => setHideSheet(!$('btnHideSheet').classList.contains('on'), true));
  $('btnShowSheet').addEventListener('click', () => setHideSheet(false, true));
  $('btnHideInk').addEventListener('click', () => setHideInk(!$('btnHideInk').classList.contains('on'), true));

  /* PDF import */
  function initPdf() {
    if (state.pdf) return;
    state.pdf = new PdfViewer($('pdfStage'), $('pdfCanvas'), $('pdfEmpty'), $('pdfName'), $('pdfPage'));
  }
  function pickPdf() { $('filePdf').value = ''; $('filePdf').click(); }
  $('btnImport').addEventListener('click', pickPdf);
  $('btnImport2').addEventListener('click', pickPdf);
  $('filePdf').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!state.book) return;
    toast('กำลังเปิดไฟล์…');
    try {
      const rec = await DB.saveFile(state.book.id, f.name, f, 0);
      state.book.pdfId = rec.id;
      const pages = await state.pdf.load(f, f.name);
      rec.pageCount = pages;
      await DB.saveFile(state.book.id, f.name, f, pages);
      toast('นำเข้าแล้ว');
    } catch (err) {
      console.warn(err);
      toast('เปิดไฟล์ไม่ได้');
    }
  });
  async function loadPdfIfAny() {
    initPdf();
    if (!state.book || !state.book.pdfId) { state.pdf.clear(); return; }
    const rec = await DB.getFile(state.book.pdfId);
    if (!rec || !rec.blob) { state.pdf.clear(); return; }
    try { await state.pdf.load(rec.blob, rec.name); } catch (err) { console.warn(err); state.pdf.clear(); }
  }
  $('pdfPrev').addEventListener('click', () => state.pdf && state.pdf.setPage(state.pdf.page - 1));
  $('pdfNext').addEventListener('click', () => state.pdf && state.pdf.setPage(state.pdf.page + 1));
  $('pdfMinus').addEventListener('click', () => state.pdf && state.pdf.zoomBy(1 / 1.2));
  $('pdfPlus').addEventListener('click', () => state.pdf && state.pdf.zoomBy(1.2));
  $('pdfFit').addEventListener('click', () => state.pdf && state.pdf.zoomFit());
  $('pdfPage').addEventListener('change', () => {
    const n = parseInt(String($('pdfPage').value).replace(/[๐-๙]/g, d => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d)).replace(/[^\d]/g, ''), 10);
    if (n) state.pdf.setPage(n);
  });

  /* Divider — does not reflow toolbar/header */
  const divider = $('divider');
  const pdfPane = $('pdfPane');
  let drag = null;
  function applyDivider(ratio) {
    const r = Math.max(0.22, Math.min(0.58, ratio));
    pdfPane.style.width = (r * 100) + '%';
    pdfPane.style.flex = 'none';
    if (state.book) state.book.divider = r;
  }
  divider.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    divider.setPointerCapture(e.pointerId);
    const split = divider.parentElement.getBoundingClientRect();
    drag = { x0: e.clientX, split };
  });
  divider.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = (e.clientX - drag.split.left) / drag.split.width;
    applyDivider(r);
  });
  divider.addEventListener('pointerup', () => { drag = null; scheduleSave(); afterLayout(); });
  divider.addEventListener('pointercancel', () => { drag = null; });

  function afterLayout() {
    if (state.ink && !viewWrite.hidden) state.ink.resize();
    if (state.pdf && state.pdf.doc && !viewWrite.hidden) state.pdf.render();
  }

  /* Export */
  const exportMenu = $('exportMenu');
  $('btnExport').addEventListener('click', (e) => {
    e.stopPropagation();
    const r = $('btnExport').getBoundingClientRect();
    const ar = app.getBoundingClientRect();
    exportMenu.hidden = false;
    exportMenu.style.top = (r.bottom - ar.top + 4) + 'px';
    exportMenu.style.right = (ar.right - r.right) + 'px';
    exportMenu.style.left = 'auto';
  });
  document.addEventListener('pointerdown', (e) => {
    if (!exportMenu.hidden && !exportMenu.contains(e.target) && e.target !== $('btnExport')) {
      exportMenu.hidden = true;
    }
  }, true);
  exportMenu.addEventListener('click', async (e) => {
    const kind = e.target.closest('button') && e.target.closest('button').dataset.ex;
    if (!kind) return;
    exportMenu.hidden = true;
    await flushSave();
    const book = state.book;
    const safe = (book.name || 'สมุด').replace(/[\\/:*?"<>|]/g, '_');
    try {
      if (kind === 'page-png') {
        const c = pageCanvas(state.pages[state.pageIndex]);
        const blob = await new Promise(res => c.toBlob(res, 'image/png'));
        downloadBlob(blob, safe + '-หน้า' + (state.pageIndex + 1) + '.png');
      } else if (kind === 'page-pdf') {
        const c = pageCanvas(state.pages[state.pageIndex]);
        const blob = await canvasesToPdf([c]);
        downloadBlob(blob, safe + '-หน้า' + (state.pageIndex + 1) + '.pdf');
      } else if (kind === 'book-pdf') {
        toast('กำลังรวมหน้า…');
        const cs = state.pages.map(p => pageCanvas(p));
        const blob = await canvasesToPdf(cs);
        downloadBlob(blob, safe + '.pdf');
        toast('ส่งออกแล้ว');
      }
    } catch (err) {
      console.warn(err);
      toast('ส่งออกไม่ได้');
    }
  });

  function pageCanvas(page) {
    /* Temporarily set strokes if not current, then snapshot. */
    const ink = state.ink;
    const cur = ink.getStrokes();
    const curW = ink.paperW;
    if (page !== state.pages[state.pageIndex]) ink.setStrokes(page.strokes || [], page.paperW || 0);
    const titleLbl = state.book.type === 'exam' ? 'ปี วิชา เลขข้อ (พิมพ์เอง)' : 'มาตรา';
    const c = ink.snapshot(52, page.title || '', page.date || '', titleLbl);
    if (page !== state.pages[state.pageIndex]) ink.setStrokes(cur, curW);
    return c;
  }

  /* ---- Boot ---- */
  async function boot() {
    lockViewport();
    await DB.seedIfEmpty();
    await renderList();
    if ('serviceWorker' in navigator) {
      try { await navigator.serviceWorker.register('sw.js'); } catch (e) { console.warn('sw', e); }
    }
  }

  window.__notebook = state;
  window.__lockViewport = lockViewport;
  boot().catch(err => {
    console.error(err);
    toast('เปิดแอปไม่สำเร็จ');
  });
})();
