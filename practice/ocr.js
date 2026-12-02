/* On-device OCR (tesseract.js, Thai). Images never leave the device:
   worker, wasm core and tha model are served from this site and cached. */
const OCR_MODE = { v: 'soft', w: 1600 };  // tuned on real book photos: plain percentile stretch keeps shaded headings
const OCR = (() => {
  const base = new URL('./vendor/tesseract/', document.baseURI).href;
  let workerP = null;
  let progressCb = null;

  function getWorker() {
    if (workerP) return workerP;
    workerP = (async () => {
      const w = await Tesseract.createWorker('tha', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'core',
        langPath: base + 'lang',
        workerBlobURL: false,
        gzip: true,
        cacheMethod: 'write',
        logger: m => { if (progressCb) progressCb(m); },
      });
      return w;
    })();
    workerP.catch(() => { workerP = null; });
    return workerP;
  }

  /* ---------- image helpers ---------- */
  function loadImg(blob) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => res({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('อ่านรูปไม่ได้')); };
      img.src = url; // browsers apply EXIF orientation when decoding <img>
    });
  }
  function canvasFor(img, maxSide) {
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    const s = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  function toBlob(c, type, q) { return new Promise(r => c.toBlob(r, type, q)); }

  /* Stored copy: EXIF-upright, max 2000px, JPEG. */
  async function storedCopy(file) {
    const { img, url } = await loadImg(file);
    try {
      const c = canvasFor(img, 2000);
      return { blob: await toBlob(c, 'image/jpeg', 0.85), w: c.width, h: c.height };
    } finally { URL.revokeObjectURL(url); }
  }

  /* OCR copy: grayscale + percentile contrast stretch, width ~1600. */
  async function ocrCanvas(blob) {
    const { img, url } = await loadImg(blob);
    try {
      const c = canvasFor(img, OCR_MODE.w || 1600);
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height);
      const a = d.data, n = a.length / 4;
      const g = new Uint8ClampedArray(n);
      const hist = new Uint32Array(256);
      for (let i = 0; i < n; i++) {
        const v = (a[i * 4] * 299 + a[i * 4 + 1] * 587 + a[i * 4 + 2] * 114) / 1000 | 0;
        g[i] = v; hist[v]++;
      }
      let lo = 0, hi = 255, acc = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01) { lo = v; break; } }
      acc = 0;
      for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.02) { hi = v; break; } }
      const mode = OCR_MODE.v;
      if (mode === 'color') return c;
      const span = mode === 'gray' ? 255 : Math.max(1, hi - lo);
      if (mode === 'gray') lo = 0;
      const k = mode === 'gray' ? 1 : (mode === 'soft' ? 1 : 1.2);
      for (let i = 0; i < n; i++) {
        let v = (g[i] - lo) * 255 / span;
        v = (v - 128) * k + 128;
        v = v < 0 ? 0 : v > 255 ? 255 : v;
        a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = v;
      }
      ctx.putImageData(d, 0, 0);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }

  /* ---------- text helpers ---------- */
  const TH_DIG = '๐๑๒๓๔๕๖๗๘๙';
  function arabic(s) { return String(s).replace(/[๐-๙]/g, ch => String(TH_DIG.indexOf(ch))); }
  function fixThai(s) {
    return String(s || '')
      .replace(/\u0e4d\s?\u0e32/g, '\u0e33')        // ํ + า  -> ำ
      .replace(/\u0e4d\u0e48\u0e32/g, '\u0e48\u0e33')
      .replace(/[ \t]+$/gm, '');
  }
  function squash(s) { return arabic(fixThai(s)).replace(/[\s.·:'"“”|!()\-–]/g, ''); }
  function lev(a, b) {
    const m = a.length, n = b.length, dp = new Array(n + 1);
    for (let j = 0; j <= n; j++) dp[j] = j;
    for (let i = 1; i <= m; i++) {
      let prev = dp[0]; dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const t = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = t;
      }
    }
    return dp[n];
  }
  /* Is this line the "ธงคำตอบ" heading (fuzzy)? */
  function isFlagHeading(text) {
    let s = squash(text);
    if (!s || s.length > 22) return false;          // heading is a short line
    if (/ข้อสอบ|พร้อม|รวม|สนาม/.test(s)) return false; // book/page header, not the heading
    s = s.replace(/^[^ก-๙]{0,3}/, '');               // stray marks before it
    if (/^(ธง.{0,2}ค.{0,2}ตอบ|ธงคําตอบ|แนวคำตอบ|แนวตอบ)/.test(s)) return true;
    const head = s.slice(0, 7);
    if (head.length >= 6 && lev(head, 'ธงคำตอบ') <= 2) return true;
    return /^ธง/.test(s) && s.length <= 10;
  }
  const RE_NO = /ข้อ\s*([0-9๐-๙]{1,2})(?![0-9๐-๙])/;

  function guessMeta(pageLines) {
    // header lines only: near the top AND look like a running header (not body text)
    const HDR = /ข้อสอบ|สนาม|สอบคัดเลือก|เนติบัณฑิต|ผู้ช่วยผู้พิพากษา|อัยการผู้ช่วย|ภาค\s*[12๑๒]|สมัยที่/;
    const top = pageLines.flatMap(ls => ls.filter(l => l.y0 < 0.15)).map(l => fixThai(l.text)).filter(s => HDR.test(s));
    const head = arabic(top.join('\n'));
    const all = arabic(fixThai(pageLines.flat().map(l => l.text).join('\n')));
    const g = {};
    if (/อัยการ/.test(head)) g.exam = 'อัยการผู้ช่วย';
    else if (/เนติ/.test(head)) g.exam = 'เนติ';
    else if (/ผู้พิพากษา|ผู้ช่วยผู้พ|ผช\./.test(head)) g.exam = 'ผู้ช่วยผู้พิพากษา';
    const sm = head.match(/สนาม\s*([^\s\d]{1,5})/);
    if (sm) {
      const w = sm[1];
      if (/ใหญ่|ใหญ|หญ่/.test(w)) g.sanam = 'สนามใหญ่';
      else if (/เล็ก|ล็ก|เล/.test(w)) g.sanam = 'สนามเล็ก';
      else if (/จิ|ขึ้ว|จ๋ว|ว/.test(w)) g.sanam = 'สนามจิ๋ว';
    }
    const ph = head.match(/ภาค\s*([12])/); const sy = head.match(/สมัยที่\s*(\d{2})/);
    if (!g.sanam && (ph || sy)) g.sanam = [sy ? 'สมัยที่ ' + sy[1] : '', ph ? 'ภาค ' + ph[1] : ''].join(' ').trim();
    // year: prefer "ปี 25xx", ignore ranges like 2557-2563 (book title)
    const hy = head.replace(/25\d\d\s*[-–]\s*25\d\d/g, ' ');
    let ym = hy.match(/สนาม\S{0,6}\s*(?:ปี)?\s*(25[3-7]\d)/) || hy.match(/ปี\D{0,3}(25[3-7]\d)/) || hy.match(/(?:^|\D)(25[3-7]\d)(?!\d)/);
    if (ym) g.year = ym[1];
    const nm = all.match(RE_NO);
    if (nm) g.no = arabic(nm[1]);
    if (/วิธีพิจารณาความแพ่ง|วิ\.?\s?แพ่ง/.test(head)) g.subject = 'วิ.แพ่ง';
    else if (/วิธีพิจารณาความอาญา|วิ\.?\s?อาญา/.test(head)) g.subject = 'วิ.อาญา';
    else if (/พยาน/.test(head)) g.subject = 'พยาน';
    else if (/แพ่ง/.test(head)) g.subject = 'แพ่ง';
    else if (/อาญา/.test(head)) g.subject = 'อาญา';
    return g;
  }

  /* lines: [[{text, y0, y1}], ...] per page. y as fraction of page height. */
  function split(pageLines, firstNo) {
    let at = null;
    for (let p = 0; p < pageLines.length && !at; p++) {
      for (let i = 0; i < pageLines[p].length; i++) {
        if (isFlagHeading(pageLines[p][i].text)) { at = { p, i }; break; }
      }
    }
    return at;
  }

  function textsFromSplit(pageLines, at, qNo) {
    const q = [], f = [];
    let stop = null, start = null;
    const nextNo = qNo ? Number(qNo) + 1 : null;
    const isBefore = (p, i) => !at || p < at.p || (p === at.p && i < at.i);
    // question starts at the first "ข้อ N" line before the split (drops tail of the previous question)
    outer: for (let p = 0; p < pageLines.length; p++) for (let i = 0; i < pageLines[p].length; i++) {
      if (!isBefore(p, i)) break outer;
      const m = arabic(fixThai(pageLines[p][i].text)).trim().match(/^ข้อ\s*(\d{1,2})/);
      if (m && (!qNo || Number(m[1]) === Number(qNo))) { start = { p, i }; break outer; }
    }
    pageLines.forEach((lines, p) => lines.forEach((l, i) => {
      if (stop) return;
      if (start && (p < start.p || (p === start.p && i < start.i))) return;
      if (isBefore(p, i)) { q.push(l.text); return; }
      if (p === at.p && i === at.i) {
        const rest = fixThai(l.text).replace(/^.*?(ธง\s*ค?.?.?ตอบ|แนวคำตอบ)\s*:?/, '').trim();
        if (rest && rest.length > 3) f.push(rest);
        return;
      }
      const m = arabic(fixThai(l.text)).trim().match(/^ข้อ\s*(\d{1,2})(?!\d)/);
      if (m && nextNo && Number(m[1]) === nextNo) { stop = { p, i, y: l.y0 }; return; }
      f.push(l.text);
    }));
    const clean = arr => fixThai(arr.join('\n')).replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return { q: clean(q), f: clean(f),
      start: start ? { p: start.p, y: pageLines[start.p][start.i].y0 } : null, stop };
  }

  /* Rebuild lines from words. Drops a left strip (neighbouring page edge /
     margin notes) when most text lines start at a common column edge. */
  function linesFromData(data, W, H) {
    const raw = [];
    (data.blocks || []).forEach(b => (b.paragraphs || []).forEach(par => (par.lines || []).forEach(l => {
      const ws = (l.words || []).filter(w => (w.text || '').trim()).map(w => ({ x0: w.bbox.x0 / W, x1: w.bbox.x1 / W, t: w.text.trim() }));
      if (ws.length) raw.push({ ws, all: ws, text: (l.text || '').replace(/\n$/, ''), y0: l.bbox.y0 / H, y1: l.bbox.y1 / H, conf: l.confidence });
    })));
    const GAP = 0.015;
    // candidate column starts: first word, and words after a big gap in the left 45%
    const bins = new Map();
    raw.forEach(l => {
      if (l.ws.length < 12) return;
      l.ws.forEach((w, i) => {
        const after = i === 0 || w.x0 - l.ws[i - 1].x1 > GAP;
        if (after && w.x0 < 0.45) { const k = Math.round(w.x0 * 50); bins.set(k, (bins.get(k) || 0) + 1); }
      });
    });
    let L = 0, best = 0;
    bins.forEach((n, k) => { if (n > best || (n === best && k / 50 > L)) { best = n; L = k / 50; } });
    const long = raw.filter(l => l.ws.length >= 12).length;
    const useStrip = L > 0.06 && best >= Math.max(4, long * 0.3);
    const out = [];
    raw.forEach(l => {
      let ws = l.ws;
      if (useStrip) {
        // drop words left of a gap whose right side is at the column edge
        for (let i = ws.length - 1; i > 0; i--) {
          if (ws[i].x0 - ws[i - 1].x1 > GAP * 0.6 && Math.abs(ws[i].x0 - L) < 0.045 && ws[i - 1].x1 < L) { ws = ws.slice(i); break; }
        }
        ws = ws.filter(w => w.x1 > L - 0.03);
      }
      if (!ws.length) return;
      // keep tesseract's own spacing; cut off the dropped words from the start / end
      let text = l.text;
      const firstKept = l.all.indexOf(ws[0]), lastKept = l.all.indexOf(ws[ws.length - 1]);
      for (let k = 0; k < firstKept; k++) {
        const s = text.replace(/^\s+/, ''), w = l.all[k].t;
        text = s.startsWith(w) ? s.slice(w.length) : s;
      }
      for (let k = l.all.length - 1; k > lastKept; k--) {
        const s = text.replace(/\s+$/, ''), w = l.all[k].t;
        text = s.endsWith(w) ? s.slice(0, s.length - w.length) : s;
      }
      text = text.replace(/[ \t]{2,}/g, ' ').trim();
      // drop speckle / pen-mark noise (real text lines score ~85-95)
      const letters = (text.match(/[ก-ฮa-zA-Z0-9๐-๙]/g) || []).length;
      const keepHeading = isFlagHeading(text) || /^ข้อ\s*[0-9๐-๙]/.test(text);
      if (!keepHeading && (l.conf < 45 || (l.conf < 70 && letters < 14))) return;
      if (text) out.push({ text, y0: l.y0, y1: l.y1, x0: ws[0].x0, conf: l.conf });
    });
    out.sort((a, b) => a.y0 - b.y0);
    out.colX = useStrip ? L : 0;
    return out;
  }

  async function recognizePages(blobs, onProgress) {
    const w = await getWorker();
    const pages = [];
    let confSum = 0, confN = 0;
    for (let k = 0; k < blobs.length; k++) {
      progressCb = m => {
        if (m.status === 'recognizing text' && onProgress) onProgress((k + (m.progress || 0)) / blobs.length, k);
        else if (onProgress && /loading|initializ/.test(m.status || '')) onProgress(-1, k, m.status);
      };
      const c = await ocrCanvas(blobs[k]);
      const { data } = await w.recognize(c, {}, { text: true, blocks: true });
      pages.push(linesFromData(data, c.width, c.height));
      if (data.confidence != null) { confSum += data.confidence; confN++; }
    }
    progressCb = null;
    return { pages, confidence: confN ? Math.round(confSum / confN) : null };
  }

  return { recognizePages, split, textsFromSplit, guessMeta, fixThai, arabic, storedCopy, isFlagHeading, warm: getWorker };
})();
window.OCR = OCR;
