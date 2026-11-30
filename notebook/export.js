/* Build a simple JPEG-in-PDF without a CDN library. */
function canvasToJpeg(canvas, quality) {
  return new Promise((resolve) => {
    canvas.toBlob(b => resolve(b), 'image/jpeg', quality || 0.92);
  });
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
}

async function canvasesToPdf(canvases) {
  const images = [];
  for (const c of canvases) {
    const blob = await canvasToJpeg(c, 0.92);
    const buf = new Uint8Array(await blob.arrayBuffer());
    /* PDF points ≈ CSS px * 72/96 */
    images.push({
      data: buf,
      w: c.width,
      h: c.height,
      pw: Math.round(c.width * 72 / 96),
      ph: Math.round(c.height * 72 / 96),
    });
  }
  return buildPdf(images);
}

function buildPdf(images) {
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let pos = 0;
  function add(s, isRaw) {
    const bytes = isRaw ? s : encoder.encode(s);
    parts.push(bytes);
    pos += bytes.length;
  }
  add('%PDF-1.4\n%\x80\x80\x80\x80\n', false);
  /* objects: 1 catalog, 2 pages, then per page: page, image, content */
  const n = images.length;
  const pageObjs = [];
  let obj = 3;
  for (let i = 0; i < n; i++) {
    pageObjs.push({ page: obj, image: obj + 1, content: obj + 2 });
    obj += 3;
  }
  const totalObjs = obj - 1;

  function mark() { offsets.push(pos); }

  mark();
  add(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  mark();
  const kids = pageObjs.map(p => p.page + ' 0 R').join(' ');
  add(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${n} >>\nendobj\n`);

  for (let i = 0; i < n; i++) {
    const im = images[i];
    const po = pageObjs[i];
    mark();
    add(`${po.page} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${im.pw} ${im.ph}] /Resources << /XObject << /Im${i} ${po.image} 0 R >> >> /Contents ${po.content} 0 R >>\nendobj\n`);
    mark();
    add(`${po.image} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n`);
    add(im.data, true);
    add(`\nendstream\nendobj\n`);
    const content = `q ${im.pw} 0 0 ${im.ph} 0 0 cm /Im${i} Do Q`;
    mark();
    add(`${po.content} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
  }

  const xref = pos;
  let xrefStr = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= totalObjs; i++) {
    xrefStr += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  add(xrefStr);
  add(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);

  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return new Blob([out], { type: 'application/pdf' });
}

window.canvasToJpeg = canvasToJpeg;
window.downloadBlob = downloadBlob;
window.canvasesToPdf = canvasesToPdf;
