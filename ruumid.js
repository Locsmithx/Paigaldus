// Pastakas – ruuminimed korruseplaanide PDF-idest (ka e-kirja .eml manustest). Ruumi kood (nt 4-20, 2-1, 7) → nimi, pind.
(() => {
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
const CODE = /^\d{1,2}(-?\d{1,3}[a-z]?)?$/, key = c => String(c).replace(/[-\u00ad\s]/g, '').toLowerCase(), AREA = /^\d{1,4}[.,]\d$/;
const SKIP = /^(KLS|SKL|SU|VU|EI|E\d|S\d|NP|tv|wc|WP|H=|±|\d|AK|PK|KL)/i;
// sõnad: {x0,y0,x1,y1,t} (y kasvab alla)
function roomsFromWords(W) {
  const rooms = {};
  W.forEach(c => {
    if (!CODE.test(c.t)) return; const h = c.y1 - c.y0; if (h < 6 || h > 18) return;
    const cx = (c.x0 + c.x1) / 2, ok = w => !SKIP.test(w.t) && !CODE.test(w.t) && !AREA.test(w.t) && w.t.length > 1;
    // nimi samal real paremal (nt "6 Veemõõdusõlm") või järgmisel real all
    let name = W.filter(w => ok(w) && Math.abs(w.y0 - c.y0) < h * 0.4 && w.x0 > c.x1 - 1 && w.x0 - c.x1 < h * 1.2);
    let below = false;
    if (!name.length) { name = W.filter(w => ok(w) && w.y0 - c.y0 > 0.6 * h && w.y0 - c.y0 < 1.6 * h && w.x0 < cx + 60 && w.x1 > cx - 60); below = true; }
    if (!name.length) return;
    const nb = below ? name.reduce((a, w) => Math.abs((w.x0 + w.x1) / 2 - cx) < Math.abs((a.x0 + a.x1) / 2 - cx) ? w : a) : name.reduce((a, w) => w.x0 < a.x0 ? w : a);
    const line = [nb]; let changed = true;
    while (changed) { changed = false; name.forEach(w => { if (line.includes(w) || Math.abs(w.y0 - nb.y0) > 3) return; if (line.some(l => Math.abs(w.x0 - l.x1) < h * 0.8 || Math.abs(l.x0 - w.x1) < h * 0.8)) { line.push(w); changed = true; } }); }
    const nm = [...new Set(line.sort((a, b) => a.x0 - b.x0).map(w => w.t))].join(' ');
    const ncx = (nb.x0 + nb.x1) / 2, ar = W.find(w => AREA.test(w.t) && w.y0 - nb.y0 > 0 && w.y0 - nb.y0 < 1.6 * h && Math.abs((w.x0 + w.x1) / 2 - ncx) < 60);
    const k = key(c.t), v = { n: nm, a: ar ? ar.t.replace(',', '.') : '' }; if (!rooms[k] || (!rooms[k].a && v.a)) rooms[k] = v;
  });
  return rooms;
}
// pdf.js tekstiüksused → sõnad
function wordsFromItems(items, vpH) {
  const W = [];
  items.forEach(it => {
    const s = (it.str || '').replace(/\u00ad/g, '-'); if (!s.trim()) return;
    const tr = it.transform, h = Math.hypot(tr[2], tr[3]) || it.height || 10; if (Math.abs(tr[1]) > 0.2 * Math.abs(tr[0])) return; // pööratud tekst vahele
    const x = tr[4], yTop = vpH - tr[5] - h, cw = (it.width || s.length * h * 0.5) / s.length;
    let i = 0; s.split(/(\s+)/).forEach(p => { if (p.trim()) W.push({ x0: x + i * cw, x1: x + (i + p.length) * cw, y0: yTop, y1: yTop + h, t: p }); i += p.length; });
  });
  return W;
}
let pdfP = null;
const pdfjs = () => pdfP || (pdfP = new Promise((ok, no) => { if (window.pdfjsLib) return ok(window.pdfjsLib); const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js'; s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); }; s.onerror = () => { pdfP = null; no(new Error('PDF-lugejat ei saanud laadida')); }; document.head.appendChild(s); }));
async function roomsFromPdf(buf) {
  const lib = await pdfjs(), doc = await lib.getDocument({ data: buf }).promise, out = {};
  for (let p = 1; p <= doc.numPages; p++) { const pg = await doc.getPage(p), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent({ disableNormalization: true }); Object.assign(out, roomsFromWords(wordsFromItems(tc.items, vp.height))); }
  return out;
}
// .eml → manused [{name, type, bytes}]
function emlAttachments(text) {
  const out = [], bnd = (text.match(/boundary="?([^";\r\n]+)"?/gi) || []).map(b => b.replace(/boundary="?/i, '').replace(/"$/, ''));
  const parts = bnd.length ? text.split(new RegExp('--(?:' + bnd.map(b => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')')) : [];
  parts.forEach(pt => {
    const i = pt.search(/\r?\n\r?\n/); if (i < 0) return; const head = pt.slice(0, i), body = pt.slice(i).trim();
    const unf = head.replace(/\r?\n[ \t]+/g, ' ');
    let fn = (unf.match(/filename\*?=(?:"([^"]+)"|([^;\s]+))/i) || unf.match(/name="([^"]+)"/i) || [])[1] || (unf.match(/filename\*?=(?:"([^"]+)"|([^;\s]+))/i) || [])[2];
    if (!fn || !/base64/i.test(unf)) return;
    fn = fn.replace(/^utf-8''/i, ''); try { fn = decodeURIComponent(fn); } catch (e) { }
    fn = fn.replace(/=\?utf-8\?b\?([^?]+)\?=/gi, (m, b) => new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0)))).replace(/=\?utf-8\?q\?([^?]+)\?=/gi, (m, q) => decodeURIComponent(q.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, '%$1')));
    const bin = atob(body.replace(/[^A-Za-z0-9+/=]/g, '')), bytes = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    out.push({ name: fn, type: ((unf.match(/content-type:\s*([^;\s]+)/i) || [])[1] || '').toLowerCase(), bytes });
  });
  return out;
}
// failid (pdf / eml) → { rooms, files }
async function roomsFromFiles(files, onStep) {
  const rooms = {}, used = [];
  for (const f of files) {
    if (/\.eml$/i.test(f.name) || f.type === 'message/rfc822') {
      const att = emlAttachments(await f.text()).filter(a => /\.pdf$/i.test(a.name));
      for (const a of att) { onStep && onStep(a.name); Object.assign(rooms, await roomsFromPdf(a.bytes)); used.push(a.name); }
    } else if (/\.pdf$/i.test(f.name)) { onStep && onStep(f.name); Object.assign(rooms, await roomsFromPdf(new Uint8Array(await f.arrayBuffer()))); used.push(f.name); }
  }
  return { rooms, files: used };
}
// ukse "Ruumid" väli ("2 / 7", "4-113/4-113a", "1-2 / -") → koodid
const roomCodes = s => String(s || '').split('/').map(x => x.trim().replace(/\u00ad/g, '-')).map(x => x === '-' || !x ? null : x);
window.Ruumid = { key, roomsFromWords, wordsFromItems, roomsFromPdf, roomsFromFiles, emlAttachments, roomCodes };
})();
