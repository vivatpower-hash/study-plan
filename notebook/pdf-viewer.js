/* Local pdf.js only — worker, cmaps, and standard fonts are bundled. */
(function () {
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
  }
})();

class PdfViewer {
  constructor(stage, canvas, emptyEl, nameEl, pageInput) {
    this.stage = stage;
    this.canvas = canvas;
    this.emptyEl = emptyEl;
    this.nameEl = nameEl;
    this.pageInput = pageInput;
    this.doc = null;
    this.blobUrl = null;
    this.page = 1;
    this.pages = 0;
    this.scale = 0;
    this.fit = true;
    this.name = '';
    this._renderTask = null;
    this._want = 0;
  }

  async load(blob, name) {
    this.clear();
    this.name = name || 'ไฟล์.pdf';
    this.nameEl.textContent = this.name;
    const data = await blob.arrayBuffer();
    this.doc = await pdfjsLib.getDocument({
      data,
      cMapUrl: 'vendor/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: 'vendor/pdfjs/standard_fonts/',
    }).promise;
    this.pages = this.doc.numPages;
    this.page = 1;
    this.fit = true;
    this.emptyEl.hidden = true;
    this.canvas.hidden = false;
    await this.render();
    return this.pages;
  }

  clear() {
    if (this._renderTask) {
      try { this._renderTask.cancel(); } catch (e) {}
      this._renderTask = null;
    }
    this.doc = null;
    this.pages = 0;
    this.page = 1;
    this.canvas.hidden = true;
    this.emptyEl.hidden = false;
    this.nameEl.textContent = 'ยังไม่มีไฟล์ · นำเข้าชีทจากเครื่องตนเอง';
    this.pageInput.value = '— / —';
    const ctx = this.canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  async setPage(n) {
    if (!this.doc) return;
    const p = Math.max(1, Math.min(this.pages, n | 0));
    if (p === this.page && this._want === p) return;
    this.page = p;
    await this.render();
  }

  zoomBy(factor) {
    this.fit = false;
    this.scale = Math.max(0.4, Math.min(3, (this.scale || 1) * factor));
    return this.render();
  }

  zoomFit() {
    this.fit = true;
    return this.render();
  }

  async render() {
    if (!this.doc) return;
    const want = ++this._want;
    const page = await this.doc.getPage(this.page);
    if (want !== this._want) return;
    const unscaled = page.getViewport({ scale: 1 });
    const avail = Math.max(80, this.stage.clientWidth - 24);
    const fitScale = avail / unscaled.width;
    const scale = this.fit ? fitScale : (this.scale || fitScale);
    this.scale = scale;
    const vp = page.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
    const cssW = Math.round(unscaled.width * scale);
    const cssH = Math.round(unscaled.height * scale);
    if (this.canvas.width !== Math.round(vp.width)) this.canvas.width = Math.round(vp.width);
    if (this.canvas.height !== Math.round(vp.height)) this.canvas.height = Math.round(vp.height);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.canvas.style.display = 'block';
    this.canvas.style.margin = '0 auto';
    this.canvas.style.background = '#fff';
    this.canvas.style.boxShadow = '0 2px 10px #0002,0 0 0 1px #0001';
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (this._renderTask) {
      try { this._renderTask.cancel(); } catch (e) {}
    }
    this._renderTask = page.render({ canvasContext: ctx, viewport: vp });
    try {
      await this._renderTask.promise;
    } catch (e) {
      if (e && e.name === 'RenderingCancelledException') return;
      throw e;
    }
    this._renderTask = null;
    this.pageInput.value = toThaiNum(this.page) + ' / ' + toThaiNum(this.pages);
  }
}

window.PdfViewer = PdfViewer;
