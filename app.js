// LukuExpert paigaldusplaan – klient (veeb + Android-rakendus)
{
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const $ = id => document.getElementById(id);
const LS = {
  get(k, d) { try { const v = localStorage.getItem('lp_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('lp_' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};

// ---------- ühendus (Supabase) ----------
const SB = 'https://ccdtziknrsrrfvtrhyet.supabase.co';
const SBKEY = 'sb_publishable_J6iscT3gH_VxO5rEpyyl9A_MsQbVrpU';
const LOGIN_EMAIL = 'poodviljandi@gmail.com';
let AUTH = LS.get('auth', null), PID = LS.get('pid', '');
async function authReq(grant, body) {
  const r = await fetch(SB + '/auth/v1/token?grant_type=' + grant, { method: 'POST', headers: { apikey: SBKEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.msg || 'Sisselogimine ebaõnnestus'), { auth: 1 });
  AUTH = { at: j.access_token, rt: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000, email: (j.user || {}).email };
  LS.set('auth', AUTH); return AUTH;
}
async function token() {
  if (!AUTH) throw Object.assign(new Error('pole sisse logitud'), { auth: 1 });
  if (Date.now() > AUTH.exp) await authReq('refresh_token', { refresh_token: AUTH.rt });
  return AUTH.at;
}
async function sbFetch(path, opt = {}) {
  const t = await token();
  const r = await fetch(SB + path, { ...opt, headers: { apikey: SBKEY, Authorization: 'Bearer ' + t, ...(opt.headers || {}) } });
  if (r.status === 401) { AUTH.exp = 0; throw Object.assign(new Error('Sessioon aegus'), { auth: 1 }); }
  if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return r;
}
// projekti failid (uksed, plaanid) on Supabase'i privaatses hoidlas 'projects'
async function cacheOpen() { try { return await caches.open('lp-projects-v1'); } catch (e) { return null; } }
async function projFetch(path) {
  const key = 'https://cache.local/' + path, c = await cacheOpen();
  try {
    const r = await sbFetch('/storage/v1/object/authenticated/projects/' + path);
    if (c) await c.put(key, r.clone());
    return r;
  } catch (e) {
    const hit = c && await c.match(key);
    if (hit) return hit;
    throw e;
  }
}
const imgUrls = {};
async function fileUrlAsync(f) {
  const path = PID + '/' + f;
  if (!imgUrls[path]) imgUrls[path] = URL.createObjectURL(await (await projFetch(path)).blob());
  return imgUrls[path];
}
const listProjects = async () => (await projFetch('projects.json')).json();

async function sha(t) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t + '|lukuexpert')); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return null; }
}
async function checkPin(pin) {
  const h = LS.get('pinh', null);
  if (h) return (await sha(pin)) === h;
  try { await authReq('password', { email: LOGIN_EMAIL, password: pin + '-luku' }); LS.set('pinh', await sha(pin)); return true; } catch (e) { return false; }
}
function askPin(title) {
  return new Promise(res => {
    $('pinTitle').textContent = title; $('pinIn').value = ''; $('pinMsg').textContent = ''; $('dlgPin').classList.add('open'); setTimeout(() => $('pinIn').focus(), 50);
    const done = v => { $('dlgPin').classList.remove('open'); $('pinOk').onclick = $('pinNo').onclick = null; $('pinIn').onkeyup = null; res(v); };
    const go = async () => { if (await checkPin($('pinIn').value.trim())) done(true); else { $('pinMsg').textContent = 'Vale PIN'; $('pinIn').value = ''; } };
    $('pinOk').onclick = go; $('pinNo').onclick = () => done(false);
    $('pinIn').onkeyup = e => { if (e.key === 'Enter' || $('pinIn').value.length === 4) go(); };
  });
}
function toast(msg, btn, fn, ms = 5000) {
  const t = $('toast'); clearTimeout(toast.t);
  t.innerHTML = esc(msg) + (btn ? ` <button id="toastB">${esc(btn)}</button>` : ''); t.classList.add('on');
  if (btn) $('toastB').onclick = () => { t.classList.remove('on'); fn(); };
  toast.t = setTimeout(() => t.classList.remove('on'), ms);
}
const me = () => $('who').value;
const fmtD = iso => { const [y, m, d] = String(iso).split('-'); return (+d) + '.' + (+m) + '.' + String(y).slice(2); };

function showLogin(msg) {
  $('app').style.display = 'none'; $('login').style.display = 'flex';
  $('lMsg').textContent = msg || ''; setTimeout(() => $('lTok').focus(), 50);
}
$('lTok').addEventListener('keyup', e => { if (e.key === 'Enter' || $('lTok').value.length === 4) $('lGo').click(); });
$('lGo').onclick = async () => {
  const email = LOGIN_EMAIL, pin = $('lTok').value.trim(), pw = pin + '-luku';
  if (!/^[0-9]{4}$/.test(pin)) { $('lMsg').textContent = 'Sisesta 4-kohaline PIN.'; return; }
  if ($('lGo').disabled) return; $('lGo').disabled = true;
  $('lMsg').textContent = 'Logib sisse…';
  try { await authReq('password', { email, password: pw }); LS.set('pinh', await sha(pin)); $('lTok').value = ''; pickProject(await listProjects()); }
  catch (e) { $('lTok').value = ''; $('lMsg').textContent = e.auth ? 'Vale PIN.' : 'Ühendus puudub: ' + e.message; }
  $('lGo').disabled = false;
};
function pickProject(list) {
  if (list.length === 1) return startProject(list[0].id);
  showLogin();
  $('lMsg').innerHTML = 'Vali projekt: ' + list.map(p => `<button data-p="${esc(p.id)}">${esc(p.name)}</button>`).join(' ');
  $('lMsg').querySelectorAll('button').forEach(b => b.onclick = () => startProject(b.dataset.p));
}

// ---------- olek ----------
let P = null, byId = {}, ST = {}, PEND = {}, SEQ = 0, cur = '1', zoom = 1, selId = null, online = true;
const skey = () => 'st_' + PID;
function persist() { LS.set(skey(), { ST, PEND, SEQ }) || console.warn('kohalik salvestus täis'); }
async function startProject(pid) {
  PID = pid; LS.set('pid', pid);
  try { P = await (await projFetch(pid + '/project.json')).json(); }
  catch (e) { return showLogin(e.auth ? 'Logi uuesti sisse.' : 'Projekti ei saanud laadida: ' + e.message); }
  const s = LS.get(skey(), { ST: {}, PEND: {}, SEQ: 0 }); ST = s.ST; PEND = s.PEND; SEQ = s.SEQ;
  byId = Object.fromEntries(P.doors.map(d => [d.id, d]));
  $('login').style.display = 'none'; $('app').style.display = '';
  $('title').textContent = P.name;
  const sel = $('who'); sel.innerHTML = '<option value="">– vali paigaldaja –</option>' + (P.installers || []).map(n => `<option>${esc(n)}</option>`).join('');
  sel.value = LS.get('who', '');
  $('floors').innerHTML = ''; P.floors.forEach(f => { const b = document.createElement('button'); b.textContent = f.n; b.dataset.k = f.k; b.onclick = () => { cur = f.k; render(); }; $('floors').appendChild(b); });
  cur = P.floors[0].k; render(); sync(); setInterval(sync, 10000);
  if (!sel.value) askWho();
}
$('who').onchange = () => LS.set('who', $('who').value);
function askWho() {
  $('whoBtns').innerHTML = (P.installers || []).map(n => `<button style="font-size:17px;padding:10px">${esc(n)}</button>`).join('');
  $('whoBtns').querySelectorAll('button').forEach(b => b.onclick = () => { $('who').value = b.textContent; LS.set('who', b.textContent); $('dlgWho').classList.remove('open'); });
  $('dlgWho').classList.add('open');
}
$('bOut').onclick = () => { if (Object.keys(PEND).length && !confirm('Saatmata muudatusi on ' + Object.keys(PEND).length + '. Välju ikkagi?')) return; LS.set('auth', null); AUTH = null; location.reload(); };

// ---------- sünkroon ----------
let syncing = false;
async function uploadPhotos(rec) {
  const out = [];
  for (const ph of rec.photos || []) {
    if (!ph.startsWith('data:')) { out.push(ph); continue; }
    const blob = await (await fetch(ph)).blob();
    const path = PID + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + '.jpg';
    await sbFetch('/storage/v1/object/photos/' + path, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
    out.push('sb:' + path);
  }
  rec.photos = out; return rec;
}
async function sync() {
  if (syncing || !P) return; syncing = true;
  try {
    for (const id of Object.keys(PEND)) {
      const sent = PEND[id]; const rec = await uploadPhotos(JSON.parse(JSON.stringify(sent)));
      const r = await (await sbFetch('/rest/v1/rpc/save_door', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_project: PID, p_door: id, p_rec: rec }) })).json();
      if (PEND[id] === sent) { delete PEND[id]; ST[id] = r.rec; } else { PEND[id].photos = (PEND[id].photos || []).map(x => sent.photos.indexOf(x) >= 0 ? rec.photos[sent.photos.indexOf(x)] : x); }
      SEQ = Math.max(SEQ, 0); persist();
    }
    const rows = await (await sbFetch('/rest/v1/door_state?select=door_id,rec,seq&project_id=eq.' + encodeURIComponent(PID) + '&seq=gt.' + SEQ + '&order=seq.asc&limit=1000')).json();
    let changed = false;
    rows.forEach(row => { SEQ = Math.max(SEQ, row.seq); if (!PEND[row.door_id]) { ST[row.door_id] = row.rec; changed = true; } });
    online = true; persist();
    if (changed && !$('dlg').classList.contains('open')) { renderFilters(); layout(); list(); }
    stat();
  } catch (e) { online = false; if (e.auth && !AUTH) showLogin('Logi uuesti sisse.'); console.warn(e); stat(); }
  syncing = false;
}
window.addEventListener('online', sync);
const rec = id => ST[id] || (ST[id] = { inst: {}, instTs: {}, act: {}, actTs: {}, who: '', prob: '', note: '', photos: [], deletedPhotos: [], ts: 0 });
function touch(id) {
  if (!$('who').value) askWho();
  const r = rec(id); r.ts = Date.now(); if (!r.who && $('who').value) r.who = $('who').value;
  PEND[id] = JSON.parse(JSON.stringify(r)); persist(); stat(); clearTimeout(touch.t); touch.t = setTimeout(sync, 800);
}

const compKeys = d => d.comps.map(c => c[0]);
function state(d) { const r = ST[d.id]; const ks = compKeys(d); if (!ks.length) return r && r.done ? 2 : 0; const n = r ? ks.filter(k => (r.inst || {})[k]).length : 0; return n === 0 ? 0 : (n === ks.length ? 2 : 1); }
function diff(d) { const r = ST[d.id]; if (!r) return false; return !!(r.prob && r.prob.trim()) || Object.values(r.act || {}).some(v => v && String(v).trim()); }
const isFront = d => !!(ST[d.id] && ST[d.id].front);
const norm = s => String(s || '').toLowerCase().replace(/[\s\-_.\/]/g, '');
const F = { front: false, seis: new Set(), pass: new Set(), prob: false, mine: false };
const qv = () => norm($('q').value);
const anyFilter = () => F.front || F.seis.size || F.pass.size || F.prob || F.mine || !!qv();
function hayOf(d) { const r = ST[d.id] || {}; return norm([d.tag, d.rooms, ...d.comps.map(c => c[1]), ...Object.values(r.act || {})].join(' ')); }
function matches(d) {
  if (F.front && !isFront(d)) return false;
  if (F.seis.size && !F.seis.has(state(d))) return false;
  if (F.pass.size && !F.pass.has(d.pass || 0)) return false;
  if (F.prob && !diff(d)) return false;
  if (F.mine) { const r = ST[d.id] || {}; const m = me(); if (!m || !(r.who === m || Object.values(r.instWho || {}).includes(m) || r.probWho === m || r.noteWho === m)) return false; }
  const q = qv(); if (q && !hayOf(d).includes(q)) return false;
  return true;
}
function renderFilters() {
  const nf = P.doors.filter(isFront).length;
  const chip = (key, val, lab) => { const on = val === undefined ? F[key] : F[key].has(val); return `<button class="chip${on ? ' on' : ''}" data-k="${key}" data-v="${val === undefined ? '' : val}">${lab}</button>`; };
  $('fbar').innerHTML = `<button id="bFront" class="front${F.front ? ' on' : ''}">Aktiivne front (${nf})</button>` +
    chip('seis', 0, 'Paigaldamata') + chip('seis', 1, 'Osaliselt') + chip('seis', 2, 'Valmis') + chip('pass', 1, 'Läbipääs 1p') + chip('pass', 2, 'Läbipääs 2p') + chip('prob', undefined, 'Probleem / erineb') + chip('mine', undefined, 'Minu uksed') +
    (anyFilter() ? '<button class="chip clr" id="fClr">✕ tühista</button>' : '');
  $('bFront').onclick = () => { if (!nf && !F.front) { toast('Ehitaja pole veel aktiivset fronti määranud.'); return; } F.front = !F.front; applyF(); };
  $('fbar').querySelectorAll('.chip[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; if (F[k] instanceof Set) { const v = +b.dataset.v; F[k].has(v) ? F[k].delete(v) : F[k].add(v); } else F[k] = !F[k]; applyF(); });
  const c = $('fClr'); if (c) c.onclick = () => { F.front = F.prob = F.mine = false; F.seis.clear(); F.pass.clear(); $('q').value = ''; applyF(); };
}
function applyF() { renderFilters(); layout(); list(); }

// ---------- plaan ----------
const img = $('img'), plan = $('plan'), pb = $('pb'), mks = $('mks'), svg = $('svg');
const fitW = () => pb.clientWidth - 2;
function setZoom(z, cx, cy) {
  const old = zoom; zoom = Math.max(1, Math.min(8, z));
  const sx = pb.scrollLeft, sy = pb.scrollTop; plan.style.width = (fitW() * zoom) + 'px';
  if (cx != null) { const k = zoom / old; pb.scrollLeft = (sx + cx) * k - cx; pb.scrollTop = (sy + cy) * k - cy; }
  layout();
}
$('zIn').onclick = () => setZoom(zoom * 1.4, pb.clientWidth / 2, pb.clientHeight / 2);
$('zOut').onclick = () => setZoom(zoom / 1.4, pb.clientWidth / 2, pb.clientHeight / 2);
$('zFit').onclick = () => { setZoom(1); pb.scrollLeft = 0; pb.scrollTop = 0; };
pb.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); const r = pb.getBoundingClientRect(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
// kahe sõrmega suumimine telefonis
let pinch = null;
pb.addEventListener('touchstart', e => { if (e.touches.length === 2) { const [a, b] = e.touches; const r = pb.getBoundingClientRect(); pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: zoom, cx: (a.clientX + b.clientX) / 2 - r.left, cy: (a.clientY + b.clientY) / 2 - r.top }; } }, { passive: true });
pb.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { e.preventDefault(); const [a, b] = e.touches; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); const nz = pinch.z * d / pinch.d; if (Math.abs(nz - zoom) / zoom > 0.04) setZoom(nz, pinch.cx, pinch.cy); } }, { passive: false });
pb.addEventListener('touchend', () => { pinch = null; });
window.addEventListener('resize', () => setZoom(zoom));

const floorDoors = () => P.doors.filter(d => d.f === cur);
function render() {
  [...$('floors').children].forEach(b => b.classList.toggle('on', b.dataset.k === cur));
  const f = P.floors.find(x => x.k === cur);
  img.onload = () => { if (!render.done && pb.clientWidth < 900 && img.naturalWidth) { render.done = 1; zoom = Math.max(1, Math.min(8, pb.clientHeight / (fitW() * img.naturalHeight / img.naturalWidth))); } setZoom(zoom); }; fileUrlAsync(f.img).then(u => { img.src = u; }).catch(e => { $('stat').textContent = 'Plaani ei saanud laadida: ' + e.message; });
  renderFilters(); list(); stat();
}
function stat() {
  if (!P) return;
  const ds = floorDoors(); let v = 0, o = 0, a = 0, t = 0;
  ds.forEach(d => { const s = state(d); if (s === 2) v++; else if (s === 1) o++; const r = ST[d.id]; const ks = compKeys(d); t += ks.length; if (r) a += ks.filter(k => (r.inst || {})[k]).length; });
  const np = Object.keys(PEND).length;
  $('stat').innerHTML = `Uksi ${ds.length} · valmis ${v} · osaliselt ${o} · komp. ${a}/${t} · ` + (online ? (np ? `<b style="color:#e65100">saatmata ${np}</b>` : '<span style="color:#2e7d32">● sünkroonis</span>') : `<b style="color:#c62828">● võrguühenduseta${np ? ', saatmata ' + np : ''}</b>`);
}
function layout() {
  const W = img.clientWidth, H = img.clientHeight; if (!W || !P) return;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const ds = floorDoors().map(d => ({ d, ax: d.x / 100 * W, ay: d.y / 100 * H }));
  const nn = ds.map(p => { let m = 1e9; ds.forEach(q => { if (q !== p) { const dd = Math.hypot(p.ax - q.ax, p.ay - q.ay); if (dd < m) m = dd; } }); return m; }).filter(v => v < 1e9).sort((a, b) => a - b);
  const med = nn.length ? nn[Math.floor(nn.length / 2)] : 40;
  const h = Math.max(20, Math.min(30, med * 0.8)), fs = Math.round(h * 0.58);
  ds.forEach(p => { p.w = Math.max(h, String(p.d.nr).length * fs * 0.62 + 8); p.nb = ds.filter(q => q !== p && Math.hypot(p.ax - q.ax, p.ay - q.ay) < 70).length; });
  const placed = [], lines = [];
  const hitR = (x, y, w, hh) => placed.some(r => Math.abs(r.x - x) < (r.w + w) / 2 + 2 && Math.abs(r.y - y) < (r.h + hh) / 2 + 2);
  const hitA = (x, y, w, hh, self) => ds.some(q => q !== self && Math.abs(q.ax - x) < w / 2 + 3 && Math.abs(q.ay - y) < hh / 2 + 3);
  const segHitsRect = (x1, y1, x2, y2, r) => { for (let t = 0.15; t <= 0.85; t += 0.1) { const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; if (Math.abs(r.x - x) < r.w / 2 + 1 && Math.abs(r.y - y) < r.h / 2 + 1) return true; } return false; };
  const segX = (a, b) => { const c = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return c(a[0], a[1], b[0]) * c(a[0], a[1], b[1]) < 0 && c(b[0], b[1], a[0]) * c(b[0], b[1], a[1]) < 0; };
  [...ds].sort((a, b) => b.nb - a.nb).forEach(p => {
    let dx = p.d.dx, dy = p.d.dy; if (dx == null) { dx = 0; dy = -1; }
    if (p.nb >= 2) { let cx = 0, cy = 0, n = 0; ds.forEach(q => { if (Math.hypot(p.ax - q.ax, p.ay - q.ay) < 70) { cx += q.ax; cy += q.ay; n++; } }); cx /= n; cy /= n; const vx = p.ax - cx, vy = p.ay - cy, l = Math.hypot(vx, vy); if (l > 3) { dx = (dx + 2 * vx / l) / 3; dy = (dy + 2 * vy / l) / 3; const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m; } }
    const base = Math.atan2(dy, dx); let best = null;
    outer: for (const R of [0.6, 0.85, 1.1, 1.5, 2, 2.7, 3.6, 4.8, 6.2].map(f => f * h)) {
      for (let k = 0; k < 16; k++) {
        const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8;
        const x = p.ax + Math.cos(a) * (R + p.w / 2 * Math.abs(Math.cos(a)) * 0.4), y = p.ay + Math.sin(a) * (R + h / 2 * Math.abs(Math.sin(a)) * 0.4);
        if (x < p.w / 2 || y < h / 2 || x > W - p.w / 2 || y > H - h / 2) continue;
        if (hitR(x, y, p.w, h) || hitA(x, y, p.w, h, p)) continue;
        if (R > 1.15 * h) { const L = [{ x, y }, { x: p.ax, y: p.ay }]; if (placed.some(r => segHitsRect(x, y, p.ax, p.ay, r)) || lines.some(l => segX(L, l))) continue; }
        best = { x, y, R }; break outer;
      }
    }
    if (!best) best = { x: p.ax, y: p.ay - h, R: h };
    p.x = best.x; p.y = best.y; p.line = best.R > 1.15 * h;
    placed.push({ x: p.x, y: p.y, w: p.w, h }); if (p.line) lines.push([{ x: p.x, y: p.y }, { x: p.ax, y: p.ay }]);
  });
  let sv = '', hm = ''; const af = anyFilter();
  ds.forEach(p => {
    const d = p.d, s = state(d);
    if (p.line) sv += `<line x1="${p.x}" y1="${p.y}" x2="${p.ax}" y2="${p.ay}" stroke="#333" stroke-width="1.2"${af && !matches(d) ? ' opacity="0.2"' : ''}/>`;
    const rings = []; if (d.pass === 1) rings.push('#FFE600'); if (d.pass === 2) rings.push('#FF6D00'); if (isFront(d)) rings.push('#1565c0');
    const sh = rings.map((c, i) => `0 0 0 ${4 * (i + 1)}px ${c}`).join(',');
    const dim = af && !matches(d);
    hm += `<div class="anc${dim ? ' dim' : ''}" style="left:${p.ax}px;top:${p.ay}px"></div><div class="mk s${s}${diff(d) ? ' diff' : ''}${d.how === 'approx' ? ' approx' : ''}${selId === d.id ? ' sel' : ''}${dim ? ' dim' : ''}" data-id="${esc(d.id)}" title="${esc(d.tag + ' · ' + d.rooms)}" style="left:${p.x}px;top:${p.y}px;height:${h}px;min-width:${h}px;font-size:${fs}px${sh ? ';box-shadow:' + sh : ''}">${esc(d.nr)}</div>`;
  });
  svg.innerHTML = sv; mks.innerHTML = hm;
  mks.querySelectorAll('.mk').forEach(m => holdify(m, m.dataset.id, () => openCard(m.dataset.id)));
}

// ---------- nimekiri ----------
$('q').oninput = () => applyF();
function list() {
  const col = ['#d32f2f', '#f9a825', '#2e7d32'], af = anyFilter();
  const ds = P.doors.filter(d => af ? matches(d) : (d.f === cur || (d.f == null && cur === P.floors[0].k)));
  const fl = k => (P.floors.find(f => f.k === k) || {}).n || 'plaanil märkimata';
  $('list').innerHTML = (af ? `<div class="lhead">Leitud ${ds.length} ust${F.front ? ' · aktiivne front' : ''}</div>` : '') + ds.map(d => `<div class="row${selId === d.id ? ' sel' : ''}${isFront(d) ? ' fr' : ''}" data-id="${esc(d.id)}"><span class="n" style="background:${col[state(d)]}">${esc(d.nr)}</span><span><span class="t">${esc(d.tag)}</span> <span class="r">${esc(d.rooms)}</span>${af && d.f !== cur ? ' <span class="r">· ' + esc(fl(d.f).split(' (')[0]) + '</span>' : ''}${d.f == null && !af ? ' <span class="nomk">plaanil märkimata</span>' : ''}${ST[d.id] && ST[d.id].who ? ' <span class="r">· ' + esc(ST[d.id].who) + '</span>' : ''}</span></div>`).join('');
  $('list').querySelectorAll('.row').forEach(r => holdify(r, r.dataset.id, () => { const d = byId[r.dataset.id]; if (d.f && d.f !== cur) { cur = d.f; render(); setTimeout(() => focusMk(d.id), 400); } else focusMk(d.id); openCard(d.id); }));
}
// pikk vajutus (1,5 s) = uks valmis
function holdify(el, id, tap) {
  let t = null, fired = false, moved = false, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(t); t = null; el.classList.remove('hold'); };
  el.addEventListener('pointerdown', e => {
    if (e.button > 0) return; fired = moved = false; sx = e.clientX; sy = e.clientY;
    const hc = setTimeout(() => { if (t) el.classList.add('hold'); }, 180); t = setTimeout(() => { fired = true; clearTimeout(hc); cancel(); quickDone(id); }, 1500);
  });
  el.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) { moved = true; cancel(); } });
  el.addEventListener('pointerup', () => { const was = !!t; cancel(); if (!fired && !moved && was) tap(); });
  el.addEventListener('pointerleave', cancel); el.addEventListener('pointercancel', () => { moved = true; cancel(); });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
function quickDone(id) {
  const d = byId[id]; const ks = compKeys(d);
  if (state(d) === 2) { toast(`Uks ${d.nr} (${d.tag}) on juba valmis.`); return; }
  const r = rec(id); r.inst = r.inst || {}; r.instTs = r.instTs || {}; r.instWho = r.instWho || {};
  const added = [], now = Date.now();
  if (!ks.length) { r.done = today(); r.doneWho = me(); added.push('__done'); }
  ks.forEach(k => { if (!r.inst[k]) { r.inst[k] = today(); r.instTs[k] = now; r.instWho[k] = me(); added.push(k); } });
  touch(id); layout(); list(); stat(); try { navigator.vibrate && navigator.vibrate(80); } catch (e) { }
  toast(`Uks ${d.nr} (${d.tag}) märgitud valmis`, 'Võta tagasi', () => {
    const rr = rec(id), t2 = Date.now();
    added.forEach(k => { if (k === '__done') rr.done = ''; else { delete rr.inst[k]; rr.instTs[k] = t2; delete rr.instWho[k]; } });
    touch(id); layout(); list(); stat();
  });
}
function focusMk(id) { const d = byId[id]; if (!d || d.f !== cur) return; pb.scrollLeft = d.x / 100 * img.clientWidth - pb.clientWidth / 2; pb.scrollTop = d.y / 100 * img.clientHeight - pb.clientHeight / 2; }

// ---------- ukse kaart ----------
$('dlg').onclick = e => { if (e.target === $('dlg')) closeCard(); };
function closeCard() { $('dlg').classList.remove('open'); selId = null; renderFilters(); layout(); list(); stat(); }
const blobCache = {};
const photoSrc = p => p.startsWith('data:') ? p : (blobCache[p] || '');
async function loadPhoto(p) {
  if (p.startsWith('data:') || blobCache[p]) return;
  try { const r = await sbFetch('/storage/v1/object/authenticated/photos/' + p.replace(/^sb:/, '')); blobCache[p] = URL.createObjectURL(await r.blob()); } catch (e) { }
}
const unlocked = {};
function openCard(id) {
  selId = id; const d = byId[id]; const r = ST[id] || { inst: {}, act: {}, photos: [] };
  const locked = state(d) === 2 && !unlocked[id], dis = locked ? ' disabled' : '';
  const q = qv(), hit = v => q && norm(v).includes(q);
  const opts = sel => '<option value="">–</option>' + (P.installers || []).map(n => `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('') + (sel && !(P.installers || []).includes(sel) ? `<option selected>${esc(sel)}</option>` : '');
  let h = `<button class="xcl" id="xcl">✕</button><h2>${esc(d.tag)} · nr ${esc(d.nr)}${isFront(d) ? ' <span class="frtag">aktiivne front</span>' : ''}</h2><div class="sub">Ruumid ${esc(d.rooms)} · ${esc(d.kor)}${d.rp ? ' · rendipind ' + esc(d.rp) : ''}${d.f == null ? ' · <b>plaanil märkimata</b>' : ''}${d.how === 'approx' ? ' · <b>asukoht ligikaudne</b>' : ''}</div>`;
  if (locked) h += `<div class="lockb">🔒 Uks on valmis – muutmiseks <button id="unl">sisesta PIN</button></div>`;
  if (d.chk && d.chk !== 'OK') h += `<div class="warn"><b>Kontrollida:</b> ${esc(d.chk)}</div>`;
  if (d.comps.length) {
    h += `<table class="ct"><tr><th>Komponent</th><th>Planeeritud</th><th>Tegelik (tühi = sama)</th><th>Paig.</th></tr>`;
    d.comps.forEach(([k, v], i) => { const dt = (r.inst || {})[k] || ''; h += `<tr><td>${esc(k)}</td><td><b${hit(v) ? ' class="hit"' : ''}>${esc(v)}</b></td><td><input type="text" data-act="${i}" value="${esc((r.act || {})[k] || '')}"${dis}></td><td><label class="ck"><input type="checkbox" data-inst="${i}" ${dt ? 'checked' : ''}${dis}><span class="dt">${dt ? esc(fmtD(dt)) : ''}</span></label></td></tr>`; });
    h += `</table>${locked ? '' : '<div class="act" style="justify-content:flex-start"><button id="allBtn">Märgi kõik paigaldatuks (täna)</button></div>'}`;
  } else h += `<div class="warn">Lukustuse komponente spetsis pole (nt tõstuks / lükanduks). <label><input type="checkbox" id="doneC" ${r.done ? 'checked' : ''}${dis}> Uks valmis</label></div>`;
  h += `<div class="phb"><label class="cam">📷 Tee pilt<input type="file" id="fCam" accept="image/*" capture="environment" hidden></label><label class="gal">Lisa galeriist<input type="file" id="fPh" accept="image/*" multiple hidden></label></div><div class="ph" id="phs"></div>`;
  h += `<div class="f"><label>Paigaldaja</label><select id="fWho"${dis}>${opts(r.who || me())}</select><label>Probleem / vajab tähelepanu</label><textarea id="fProb" rows="2">${esc(r.prob || '')}</textarea><label>Märkus</label><textarea id="fNote" rows="2">${esc(r.note || '')}</textarea></div>`;
  h += `<table style="margin-top:10px">${d.info.map(([a, b]) => `<tr><th style="width:150px">${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</table>`;
  h += `<div class="act"><button id="cls" class="okb">Kinnita</button></div>`;
  $('card').innerHTML = h; $('dlg').classList.add('open');
  const C = $('card');
  const un = C.querySelector('#unl'); if (un) un.onclick = async () => { if (await askPin('Valmis ukse muutmine')) { unlocked[id] = true; openCard(id); } };
  C.querySelectorAll('[data-inst]').forEach(c => c.onchange = () => { const k = d.comps[+c.dataset.inst][0]; const rr = rec(id); rr.inst = rr.inst || {}; rr.instTs = rr.instTs || {}; rr.instWho = rr.instWho || {}; if (c.checked) { rr.inst[k] = today(); rr.instWho[k] = me(); } else { delete rr.inst[k]; delete rr.instWho[k]; } rr.instTs[k] = Date.now(); c.parentNode.querySelector('.dt').textContent = rr.inst[k] ? fmtD(rr.inst[k]) : ''; touch(id); });
  C.querySelectorAll('[data-act]').forEach(c => c.onchange = () => { const k = d.comps[+c.dataset.act][0]; const rr = rec(id); rr.act = rr.act || {}; rr.actTs = rr.actTs || {}; if (c.value.trim()) rr.act[k] = c.value.trim(); else delete rr.act[k]; rr.actTs[k] = Date.now(); rr.actDate = today(); rr.actWho = me(); touch(id); });
  const ab = C.querySelector('#allBtn'); if (ab) ab.onclick = () => { const rr = rec(id); rr.inst = rr.inst || {}; rr.instTs = rr.instTs || {}; rr.instWho = rr.instWho || {}; d.comps.forEach(([k]) => { if (!rr.inst[k]) { rr.inst[k] = today(); rr.instTs[k] = Date.now(); rr.instWho[k] = me(); } }); touch(id); unlocked[id] = true; openCard(id); };
  const dc = C.querySelector('#doneC'); if (dc) dc.onchange = () => { const rr = rec(id); rr.done = dc.checked ? today() : ''; rr.doneWho = me(); touch(id); };
  C.querySelector('#fWho').onchange = e => { rec(id).who = e.target.value; touch(id); };
  C.querySelector('#fProb').onchange = e => { const rr = rec(id); rr.prob = e.target.value; rr.probDate = today(); rr.probWho = me(); touch(id); };
  C.querySelector('#fNote').onchange = e => { const rr = rec(id); rr.note = e.target.value; rr.noteDate = today(); rr.noteWho = me(); touch(id); };
  const addPh = async e => { const rr = rec(id); rr.photos = rr.photos || []; rr.photoDates = rr.photoDates || {}; for (const f of e.target.files) { try { rr.photos.push(await shrink(f)); rr.photoDate = today(); rr.photoWho = me(); } catch (er) { } } e.target.value = ''; touch(id); phs(); };
  C.querySelector('#fCam').onchange = addPh; C.querySelector('#fPh').onchange = addPh;
  const close = () => { delete unlocked[id]; closeCard(); };
  C.querySelector('#xcl').onclick = close;
  C.querySelector('#cls').onclick = () => { const b = C.querySelector('#cls'); b.classList.add('saved'); b.textContent = 'Salvestatud ✓'; setTimeout(close, 450); };
  async function phs() {
    const rr = ST[id], el = C.querySelector('#phs'), lk = state(d) === 2 && !unlocked[id];
    await Promise.all((rr && rr.photos || []).map(loadPhoto));
    el.innerHTML = (rr && rr.photos || []).map((p, i) => `<div><a href="${esc(photoSrc(p))}" target="_blank"><img src="${esc(photoSrc(p))}"></a>${lk ? '' : `<b data-i="${i}">×</b>`}</div>`).join('');
    el.querySelectorAll('b').forEach(b => b.onclick = () => { if (!confirm('Kustuta pilt?')) return; const rr = ST[id]; const [x] = rr.photos.splice(+b.dataset.i, 1); if (!x.startsWith('data:')) (rr.deletedPhotos = rr.deletedPhotos || []).push(x); touch(id); phs(); });
  }
  phs(); layout(); list();
}
function shrink(f) { return new Promise((res, rej) => { const u = URL.createObjectURL(f); const im = new Image(); im.onload = () => { const s = Math.min(1, 1280 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', 0.72)); }; im.onerror = rej; im.src = u; }); }

// ---------- paigalduste tabel ----------
$('dlg2').onclick = e => { if (e.target === $('dlg2')) $('dlg2').classList.remove('open'); };
$('bTab').onclick = () => {
  const rows = [];
  P.doors.forEach(d => { const r = ST[d.id]; if (!r) return; d.comps.forEach(([k, v]) => { if (r.inst && r.inst[k]) rows.push([r.inst[k], d.nr, d.tag, d.rooms, k, v, (r.act || {})[k] || '', r.who || '', r.prob || '', r.note || '']); }); if (r.done) rows.push([r.done, d.nr, d.tag, d.rooms, '(uks valmis)', '', '', r.who || '', r.prob || '', r.note || '']); });
  rows.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1] - b[1]));
  const hd = ['Kuupäev', 'Nr', 'Tähis', 'Ruumid', 'Komponent', 'Planeeritud', 'Tegelik', 'Paigaldaja', 'Probleem', 'Märkus'];
  const tsv = [hd, ...rows].map(r => r.map(c => String(c).replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
  $('card2').innerHTML = `<h2>Paigaldused (${rows.length} rida)</h2><div style="max-height:55vh;overflow:auto"><table><tr>${hd.map(x => `<th>${esc(x)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div><textarea class="tsv" id="tsv">${esc(tsv)}</textarea><div class="act"><button id="dl">Lae alla JSON</button><button id="cp">Kopeeri Excelisse</button><button id="c2">Sulge</button></div>`;
  $('dlg2').classList.add('open');
  $('cp').onclick = async () => { const t = $('tsv'); try { await navigator.clipboard.writeText(t.value); } catch (e) { t.select(); document.execCommand('copy'); } $('cp').textContent = 'Kopeeritud ✓'; };
  $('dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ project: P.name, exported: new Date().toISOString(), data: ST })], { type: 'application/json' })); a.download = PID + '_' + today() + '_tehniku_andmed.json'; document.body.appendChild(a); a.click(); a.remove(); };
  $('c2').onclick = () => $('dlg2').classList.remove('open');
};

// ---------- kalender ja päevaraport ----------
function dayEvents() {
  const ev = {}; const add = (dt, id) => { if (!dt) return; (ev[dt] = ev[dt] || new Set()).add(id); };
  const dOf = ts => { if (!ts) return ''; const x = new Date(+ts); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  Object.entries(ST).forEach(([id, r]) => {
    if (!byId[id]) return;
    Object.values(r.inst || {}).forEach(dt => add(dt, id));
    Object.values(r.actTs || {}).forEach(ts => add(dOf(ts), id));
    add(r.probDate, id); add(r.noteDate, id); add(r.done, id); add(r.photoDate, id);
  });
  return ev;
}
let calM = null;
$('bCal').onclick = () => { const t = new Date(); calM = calM || [t.getFullYear(), t.getMonth()]; showCal(); };
function showCal() {
  const ev = dayEvents(), [y, m] = calM, first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(), off = (first.getDay() + 6) % 7;
  const mn = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'][m];
  let g = ['E', 'T', 'K', 'N', 'R', 'L', 'P'].map(x => `<div class="cw">${x}</div>`).join('') + '<div></div>'.repeat(off);
  const td = today();
  for (let i = 1; i <= days; i++) { const iso = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(i).padStart(2, '0'); const n = ev[iso] ? ev[iso].size : 0; g += `<button class="cd${n ? ' has' : ''}${iso === td ? ' td' : ''}" data-d="${iso}"${n ? '' : ' disabled'}>${i}${n ? `<small>${n}</small>` : ''}</button>`; }
  $('card2').innerHTML = `<h2>Kalender</h2><div class="calh"><button id="cp_">‹</button><b>${mn} ${y}</b><button id="cn_">›</button></div><div class="calg">${g}</div><div class="sub">Number päeva all = mitme ukse kohta sisestati infot. Vajuta päeval, et näha raportit.</div><div class="act"><button id="c2">Sulge</button></div>`;
  $('dlg2').classList.add('open');
  $('cp_').onclick = () => { calM = m ? [y, m - 1] : [y - 1, 11]; showCal(); };
  $('cn_').onclick = () => { calM = m < 11 ? [y, m + 1] : [y + 1, 0]; showCal(); };
  $('card2').querySelectorAll('.cd.has').forEach(b => b.onclick = () => showDay(b.dataset.d));
  $('c2').onclick = () => $('dlg2').classList.remove('open');
}
function dayReport(iso, who) {
  const ids = [...(dayEvents()[iso] || [])].map(id => byId[id]).sort((a, b) => (a.nr || 0) - (b.nr || 0));
  const groups = {};
  ids.forEach(d => {
    const r = ST[d.id] || {};
    const people = new Set();
    Object.entries(r.inst || {}).forEach(([k, dt]) => { if (dt === iso) people.add((r.instWho || {})[k] || r.who || '–'); });
    if (r.probDate === iso) people.add(r.probWho || r.who || '–'); if (r.noteDate === iso) people.add(r.noteWho || r.who || '–');
    if (r.done === iso) people.add(r.doneWho || r.who || '–'); if (r.actDate === iso) people.add(r.actWho || r.who || '–'); if (r.photoDate === iso) people.add(r.photoWho || r.who || '–');
    if (!people.size) people.add(r.who || '–');
    people.forEach(p => { if (!who || who === p) (groups[p] = groups[p] || []).push(d); });
  });
  let out = '';
  Object.entries(groups).forEach(([p, ds]) => {
    const ok = [], open = [];
    ds.forEach(d => {
      const r = ST[d.id] || {}, st = state(d);
      const missing = d.comps.filter(([k]) => !(r.inst || {})[k]);
      const diffs = d.comps.filter(([k]) => (r.act || {})[k]).map(([k, v]) => `${k} ${v} → ${r.act[k]}`);
      const com = [r.prob && (r.probDate === iso || st < 2) ? r.prob : '', r.note && r.noteDate === iso ? r.note : ''].filter(Boolean);
      if (st === 2 && !diffs.length && !com.length) ok.push(d.nr);
      else {
        let l = `pos ${d.nr}  ${d.tag}`;
        const pad = ' '.repeat(Math.min(l.length, 14)) + ' ';
        const rows = [];
        if (missing.length) rows.push('paigaldamata: ' + missing.map(([k, v]) => `${k} ${v}`).join(', '));
        if (diffs.length) rows.push('toode erineb: ' + diffs.join(', '));
        com.forEach(c => rows.push('kommentaar: ' + c.replace(/\s+/g, ' ')));
        if (!rows.length) rows.push(st === 2 ? 'valmis' : 'osaliselt');
        open.push(l + '  ' + rows[0] + rows.slice(1).map(x => '\n' + pad + x).join(''));
      }
    });
    out += `${fmtD(iso)} · ${p}\n`;
    if (ok.length) out += `Valmis (${ok.length} ust): pos ${ok.join(', ')}\n`;
    if (open.length) out += `\nLahtised:\n${open.join('\n')}\n`;
    out += '\n';
  });
  return out.trim() || 'Sel päeval sisestusi pole.';
}
function showDay(iso, who = '') {
  const txt = dayReport(iso, who);
  $('card2').innerHTML = `<h2>Päevaraport ${esc(fmtD(iso))}</h2><div class="calh"><button id="bk_">‹ kalender</button><select id="rw">${['', ...(P.installers || [])].map(n => `<option value="${esc(n)}"${n === who ? ' selected' : ''}>${n ? esc(n) : 'Kõik paigaldajad'}</option>`).join('')}</select></div><pre class="rep" id="rep">${esc(txt)}</pre><div class="act"><button id="shr">Jaga</button><button id="cpr">Kopeeri</button><button id="c2">Sulge</button></div>`;
  $('bk_').onclick = showCal; $('rw').onchange = e => showDay(iso, e.target.value);
  $('cpr').onclick = async () => { try { await navigator.clipboard.writeText(txt); } catch (e) { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } $('cpr').textContent = 'Kopeeritud ✓'; };
  $('shr').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: P.name + ' ' + fmtD(iso), text: P.name + '\n' + txt }); } catch (e) { } } else $('cpr').click(); };
  $('c2').onclick = () => $('dlg2').classList.remove('open');
}

// ---------- käivitus ----------
if (AUTH) { if (PID) startProject(PID); else listProjects().then(pickProject).catch(e => showLogin(e.message)); }
else showLogin();
if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname !== 'localhost') navigator.serviceWorker.register('sw.js').catch(() => { });
}
