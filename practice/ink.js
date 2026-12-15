/* Low-latency ink: live stroke on its own canvas, rAF, coalesced + predicted
   events, desynchronized context. Committed strokes redraw only on
   undo/redo/load/resize — never per pointer point. */
const LINE = 36;
const LINE_PAD = 8;
const A4_RATIO = 297 / 210; // 297mm / 210mm
const PAGE_END_H = 88;      // footer below the A4 edge

const InkMetrics = {
  frameTimes: [],
  rafGaps: [],
  lastRaf: 0,
  pointerMoves: 0,
  start() {
    this.frameTimes = [];
    this.rafGaps = [];
    this.lastRaf = 0;
    this.pointerMoves = 0;
  },
  record(dt) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 240) this.frameTimes.shift();
  },
  summary() {
    const a = this.frameTimes.slice();
    if (!a.length) return { count: 0, avg: 0, max: 0, p95: 0, rafAvg: 0 };
    a.sort((x, y) => x - y);
    const avg = a.reduce((s, v) => s + v, 0) / a.length;
    const p95 = a[Math.min(a.length - 1, Math.floor(a.length * 0.95))];
    const gaps = this.rafGaps.slice();
    const rafAvg = gaps.length ? gaps.reduce((s, v) => s + v, 0) / gaps.length : 0;
    return { count: a.length, avg, max: a[a.length - 1], p95, rafAvg, moves: this.pointerMoves };
  },
};

function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

function cssWidth(base, pressure) {
  const p = (pressure == null || pressure <= 0) ? 0.5 : Math.max(0.05, Math.min(1, pressure));
  return base * (0.4 + 0.9 * p);
}

const PEN_BLACK = '#1b2433';
const PEN_BLUE = '#1238B0'; // exam-style ballpoint, chosen from the toolbar swatch
const PEN_RED = '#C8102E'; // ballpoint red for conclusions / emphasis
const PEN_COLOR = PEN_BLUE;
const NOTES_COLOR = PEN_BLUE;
const NOTES_WIDTH = 2.3;

class InkSurface {
  constructor(paperEl, committed, live, opts) {
    opts = opts || {};
    this.paper = paperEl;
    this.mode = opts.mode || 'paper'; // 'paper' | 'notes'
    this.stack = opts.stack || paperEl.querySelector('.paper-stack') || paperEl;
    this.contentEl = opts.contentEl || null;
    this.hitEl = opts.hitEl || live;
    this.committedEl = committed;
    this.liveEl = live;
    this.strokes = [];
    this.redoStack = [];
    this.current = null;
    this.predicted = [];
    this.drawing = false;
    this.raf = 0;
    this.rect = null;
    this.paperW = 1;
    this.pageH = 1;
    this.contentH = 1;
    this.dpr = 1;
    this.tool = 'pen';
    this.noteColor = opts.color || null;
    this.noteWidth = opts.width || null;
    this.color = opts.color || PEN_BLACK;
    this.width = (opts.width === 0.7 || opts.width === 2.5) ? 2.5 : (opts.width || 1.7);
    this.onChange = null;
    this.onSwipe = null;
    this._touch = null;
    this._ctxOptsTried = false;
    this._cctx = null;
    this._lctx = null;

    this._onDown = this._onDown.bind(this);
    this._onMove = this._onMove.bind(this);
    this._onUp = this._onUp.bind(this);
    this._onCancel = this._onCancel.bind(this);
    const t = { capture: true };
    const hit = this.hitEl;
    hit.addEventListener('pointerdown', this._onDown, t);
    hit.addEventListener('pointermove', this._onMove, t);
    hit.addEventListener('pointerup', this._onUp, t);
    hit.addEventListener('pointercancel', this._onCancel, t);
    hit.addEventListener('lostpointercapture', this._onCancel, t);
    // iOS + touch-action:none: keep the finger-scroll from being cancelled
    hit.addEventListener('touchmove', (e) => {
      if (this.drawing || this._touch) e.preventDefault();
    }, { capture: true, passive: false });
  }

  setTool({ tool, color, width }) {
    if (tool) this.tool = tool;
    if (color) this.color = color;
    if (width === 0.7 || width === 2.5) this.width = 2.5;
    else if (width === 0.5 || width === 1.7) this.width = 1.7;
    else if (width) this.width = width;
  }

  setStrokes(strokes, paperW) {
    this.strokes = Array.isArray(strokes) ? strokes.slice() : [];
    this.redoStack = [];
    if (paperW) this.paperW = paperW;
    this.redrawCommitted();
  }

  getStrokes() { return this.strokes; }

  canUndo() { return this.strokes.length > 0; }
  canRedo() { return this.redoStack.length > 0; }

  undo() {
    if (!this.strokes.length) return;
    this.redoStack.push(this.strokes.pop());
    this.redrawCommitted();
    this._emit();
  }
  redo() {
    if (!this.redoStack.length) return;
    this.strokes.push(this.redoStack.pop());
    this.redrawCommitted();
    this._emit();
  }

  resize() {
    // Collapsed split hides #qBody (display:none) — a 0-width measure must not rescale notes.
    if (this.mode === 'notes' && (this.paper.clientWidth < 8 || this.stack.clientWidth < 8)) return;
    this._measure();
    this._sizeCanvas(this.committedEl);
    this._sizeCanvas(this.liveEl);
    this._cctx = this._makeCtx(this.committedEl);
    this._lctx = this._makeCtx(this.liveEl);
    this.redrawCommitted();
    this._clearLive();
  }

  _measure() {
    const rawW = Math.max(1, this.paper.clientWidth);
    this.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    // Ignore 1px scrollbar/rounding jitter so a height-only split change never rescales ink.
    const w = (this.paperW > 1 && Math.abs(rawW - this.paperW) <= 1) ? this.paperW : rawW;
    const scaleX = w / (this.paperW || w);
    let inkBottom = 0;
    for (const s of this.strokes) {
      for (const p of s.points) {
        const y = p.y * (s.paperW ? (w / s.paperW) : scaleX);
        if (y > inkBottom) inkBottom = y;
      }
    }
    this.paperW = w;
    if (this.mode === 'notes') {
      const textH = this.contentEl ? this.contentEl.offsetHeight : 0;
      const visH = Math.max(1, this.stack.clientHeight || 0);
      this.pageH = Math.max(textH, visH, Math.ceil(inkBottom + 8));
      this.contentH = this.pageH;
      return;
    }
    this.pageH = Math.round(w * A4_RATIO);
    // Fixed A4 sheet + footer. Taller legacy drafts stay fully scrollable (ink is never cropped).
    this.contentH = Math.max(this.pageH + PAGE_END_H, Math.ceil(inkBottom + 24));
    const bg = this.paper.querySelector('.paper-bg');
    if (bg) bg.style.height = this.contentH + 'px';
    this._syncEnd();
  }

  _syncEnd() {
    const end = this.paper.querySelector('.paper-end') || document.getElementById('paperEnd');
    if (!end) return;
    end.style.top = this.pageH + 'px';
  }

  _sizeCanvas(el) {
    const w = this.paperW;
    const h = Math.max(this.contentH, this.paper.clientHeight);
    const bw = Math.round(w * this.dpr);
    const bh = Math.round(h * this.dpr);
    if (el.width !== bw) el.width = bw;
    if (el.height !== bh) el.height = bh;
    el.style.width = w + 'px';
    el.style.height = h + 'px';
  }

  _makeCtx(el) {
    const opts = { alpha: true, desynchronized: true };
    let ctx = null;
    try { ctx = el.getContext('2d', opts); } catch (e) { ctx = null; }
    if (!ctx) ctx = el.getContext('2d', { alpha: true });
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return ctx;
  }

  _pt(e) {
    // Use the visible paper-stack viewport, then add scrollTop.
    // Do NOT use the canvas rect: it already moves with scroll, which would double-count.
    const r = this.stack.getBoundingClientRect();
    return {
      x: e.clientX - r.left,
      y: e.clientY - r.top + (this.stack.scrollTop || 0),
      p: (e.pressure == null ? 0.5 : e.pressure),
    };
  }

  // Clip new ink at the A4 edge. Stop the polyline there — do not smear along the edge.
  _pushPt(pt) {
    if (!this.current) return;
    const maxY = this.pageH;
    const pts = this.current.points;
    let y = pt.y;
    if (y > maxY) {
      if (pts.length && pts[pts.length - 1].y >= maxY) return;
      y = maxY;
    } else if (y < 0) {
      if (pts.length && pts[pts.length - 1].y <= 0) return;
      y = 0;
    }
    pts.push({ x: pt.x, y, p: pt.p });
  }

  _onDown(e) {
    if (e.pointerType !== 'pen') {
      // Notes sit over the question: finger/mouse keep native scroll, buttons, and selection.
      if (this.mode === 'notes') return;
      if (e.pointerType === 'touch' || e.pointerType === 'mouse') {
        e.preventDefault();
        try { this.hitEl.setPointerCapture(e.pointerId); } catch (err) {}
        this._touch = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: this.stack.scrollTop, t: e.timeStamp };
      }
      return;
    }
    if (this.mode === 'notes' && e.target && e.target.closest && e.target.closest('button, a, input, textarea')) return;
    e.preventDefault();
    try { this.hitEl.setPointerCapture(e.pointerId); } catch (err) {}
    const start = this._pt(e);
    if (start.y > this.pageH) return; // started past the A4 edge (footer) — no ink
    this.drawing = true;
    this.predicted = [];
    this.redoStack = [];
    this.current = {
      tool: this.tool,
      color: this.color,
      width: this.width,
      paperW: this.paperW,
      points: [],
    };
    this._pushPt(start);
    InkMetrics.start();
    this._schedule();
  }

  _onMove(e) {
    if (!this.drawing) {
      if (this._touch && this._touch.id === e.pointerId && e.pointerType !== 'pen') {
        e.preventDefault();
        const dy = this._touch.y - e.clientY;
        this.stack.scrollTop = this._touch.sx + dy;
      }
      return;
    }
    if (e.pointerType !== 'pen') return;
    e.preventDefault();
    InkMetrics.pointerMoves++;
    const evs = (typeof e.getCoalescedEvents === 'function' && e.getCoalescedEvents().length)
      ? e.getCoalescedEvents() : [e];
    for (const ev of evs) this._pushPt(this._pt(ev));
    if (typeof e.getPredictedEvents === 'function') {
      this.predicted = e.getPredictedEvents().map(ev => {
        const pt = this._pt(ev);
        if (pt.y > this.pageH) pt.y = this.pageH;
        if (pt.y < 0) pt.y = 0;
        return pt;
      });
    } else {
      this.predicted = [];
    }
    this._schedule();
  }

  _onUp(e) {
    if (!this.drawing) {
      this._endTouch(e);
      return;
    }
    if (e.pointerType !== 'pen' && e.type !== 'pointercancel') return;
    e.preventDefault();
    this._finish();
  }

  _onCancel(e) {
    if (this.drawing) this._finish();
    this._touch = null;
  }

  _endTouch(e) {
    const t = this._touch;
    this._touch = null;
    if (!t || !this.onSwipe) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      this.onSwipe(dx < 0 ? 1 : -1);
    }
  }

  _finish() {
    this.drawing = false;
    this.predicted = [];
    const s = this.current;
    this.current = null;
    this._clearLive();
    if (!s || !s.points.length) return;
    this.strokes.push(s);
    this._stamp(s);
    this._emit();
  }

  _schedule() {
    if (this.raf) return;
    this.raf = requestAnimationFrame((t) => {
      this.raf = 0;
      if (InkMetrics.lastRaf) InkMetrics.rafGaps.push(t - InkMetrics.lastRaf);
      InkMetrics.lastRaf = t;
      const t0 = performance.now();
      this._drawLive();
      InkMetrics.record(performance.now() - t0);
    });
  }

  _drawLive() {
    const ctx = this._lctx;
    if (!ctx || !this.current) return;
    const w = this.paperW;
    const h = this.liveEl.height / this.dpr;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pts = this.predicted.length
      ? this.current.points.concat(this.predicted)
      : this.current.points;
    this._stroke(ctx, this.current, pts, this.predicted.length);
  }

  _clearLive() {
    const ctx = this._lctx;
    if (!ctx) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.paperW, this.liveEl.height / this.dpr);
  }

  _stamp(s) {
    if (!this._cctx) return;
    this._cctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._stroke(this._cctx, s, s.points, 0);
  }

  redrawCommitted() {
    this._measure();
    this._sizeCanvas(this.committedEl);
    this._sizeCanvas(this.liveEl);
    this._cctx = this._makeCtx(this.committedEl);
    this._lctx = this._makeCtx(this.liveEl);
    const ctx = this._cctx;
    const w = this.paperW;
    const h = this.committedEl.height / this.dpr;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const scaleTo = w;
    for (const s of this.strokes) {
      const sx = s.paperW ? (scaleTo / s.paperW) : 1;
      if (sx === 1) this._stroke(ctx, s, s.points, 0);
      else {
        const pts = s.points.map(p => ({ x: p.x * sx, y: p.y * sx, p: p.p }));
        this._stroke(ctx, Object.assign({}, s, { width: s.width * sx }), pts, 0);
      }
    }
  }

  _stroke(ctx, s, points, predictedCount) {
    if (!points.length) return;
    const tool = s.tool || 'pen';
    ctx.save();
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = s === this.current || predictedCount ? 'source-over' : 'destination-out';
      ctx.strokeStyle = (s === this.current || predictedCount) ? '#fffdf8' : 'rgba(0,0,0,1)';
      ctx.globalAlpha = 1;
      ctx.lineWidth = (s.width || 1.7) * 8;
      this._path(ctx, points, false);
    } else if (tool === 'highlighter') {
      ctx.globalCompositeOperation = 'multiply';
      ctx.strokeStyle = '#ffe050';
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = (s.width || 1.7) * 6;
      this._path(ctx, points, false);
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = s.color || '#1b2433';
      ctx.globalAlpha = 1;
      this._path(ctx, points, true, s.width || 1.7);
    }
    ctx.restore();
  }

  _path(ctx, points, variable, baseW) {
    if (points.length === 1) {
      const w = variable ? cssWidth(baseW, points[0].p) : ctx.lineWidth;
      ctx.beginPath();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.arc(points[0].x, points[0].y, w / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (!variable) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length - 1; i++) {
        const m = mid(points[i], points[i + 1]);
        ctx.quadraticCurveTo(points[i].x, points[i].y, m.x, m.y);
      }
      const last = points[points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      return;
    }
    // Variable-width segments with round caps so joints stay connected.
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      ctx.beginPath();
      ctx.lineWidth = cssWidth(baseW, (a.p + b.p) / 2);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  _emit() { if (this.onChange) this.onChange(); }

  snapshot(headerH, title, date, titleLbl) {
    /* Full cream lined page including header + ink, for export. */
    this._measure();
    const w = Math.round(this.paperW);
    const hPaper = Math.max(this.contentH, this.paper.clientHeight);
    const hHead = headerH || 52;
    const h = hPaper + hHead;
    const dpr = 2;
    const c = document.createElement('canvas');
    c.width = w * dpr;
    c.height = h * dpr;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, w, h);
    // header
    ctx.fillStyle = '#fffaf2';
    ctx.fillRect(0, 0, w, hHead);
    ctx.strokeStyle = '#e4d8c8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, hHead);
    ctx.lineTo(w, hHead);
    ctx.stroke();
    ctx.fillStyle = '#8a7a60';
    ctx.font = '700 12px Sarabun, sans-serif';
    ctx.fillText(titleLbl || 'มาตรา', 20, 16);
    ctx.fillText('วันที่', w - 170, 16);
    ctx.fillStyle = '#2a3344';
    ctx.font = '600 18px Sarabun, sans-serif';
    ctx.fillText(title || '', 20, 40);
    ctx.fillText(date || '', w - 170, 40);
    ctx.strokeStyle = '#c8b8a0';
    ctx.beginPath();
    ctx.moveTo(20, 44);
    ctx.lineTo(w - 190, 44);
    ctx.moveTo(w - 170, 44);
    ctx.lineTo(w - 20, 44);
    ctx.stroke();
    // lines + margin
    ctx.save();
    ctx.translate(0, hHead);
    ctx.strokeStyle = '#cfdcea';
    ctx.lineWidth = 1;
    for (let y = LINE_PAD + LINE; y < hPaper; y += LINE) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#d26565';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(44, 0);
    ctx.lineTo(44, hPaper);
    ctx.stroke();
    // ink
    const scaleTo = w;
    for (const s of this.strokes) {
      const sx = s.paperW ? (scaleTo / s.paperW) : 1;
      const pts = sx === 1 ? s.points : s.points.map(p => ({ x: p.x * sx, y: p.y * sx, p: p.p }));
      this._stroke(ctx, sx === 1 ? s : Object.assign({}, s, { width: s.width * sx }), pts, 0);
    }
    ctx.restore();
    return c;
  }
}

window.InkSurface = InkSurface;
window.InkMetrics = InkMetrics;
window.LINE = LINE;
window.A4_RATIO = A4_RATIO;
window.PEN_BLACK = PEN_BLACK;
window.PEN_BLUE = PEN_BLUE;
window.PEN_RED = PEN_RED;
window.PEN_COLOR = PEN_COLOR;
window.NOTES_COLOR = NOTES_COLOR;
window.NOTES_WIDTH = NOTES_WIDTH;
