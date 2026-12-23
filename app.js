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
const ACT = {}; let HOLD_BOARD = null;
let AUTH = LS.get('auth', null), PID = LS.get('pid', ''), IDENT = LS.get('ident', null), PROFILE = null, PROJECTS = [], PROJ = null;
const ROLE_N = (window.LP_CFG && window.LP_CFG.ROLES) || { admin: 'Administraator', pm: 'Projektijuht', installer: 'Paigaldaja', builder: 'Ehitaja', store_mgr: 'Kauplusejuhataja', store: 'Kaupluse töötaja' };
let PERMS = new Set();
const can = p => !!PROFILE && (PROFILE.role === 'admin' || PERMS.has(p));
// admini eelvaade: vaata rakendust teise kasutaja/rolli silmadega (ainult lugemine, midagi ei salvestata)
let VIEW_AS = null;
const RO_RPC = ['chat_list', 'chat_users', 'objects_overview', 'projects_progress', 'cal_can_edit', 'cal_sees_all', 'cal_access', 'acted_doors', 'is_pm', 'is_admin', 'has_perm', 'my_role', 'project_diary'];
function guardWrite(path, opt) {
  if (!VIEW_AS) return; const m = String((opt && opt.method) || 'GET').toUpperCase(); if (m === 'GET' || m === 'HEAD') return;
  const r = path.match(/^\/rest\/v1\/rpc\/(\w+)/); if (r && RO_RPC.includes(r[1])) return;
  throw new Error('Eelvaade – muudatusi ei salvestata');
}
const isStore = () => !!PROFILE && (PROFILE.role === 'store' || PROFILE.role === 'store_mgr');
const isPM = () => !!PROFILE && (PROFILE.role === 'admin' || PROFILE.role === 'pm');
const SESSION_MS = 12 * 3600 * 1000;
async function authReq(grant, body) {
  const r = await fetch(SB + '/auth/v1/token?grant_type=' + grant, { method: 'POST', headers: { apikey: SBKEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.msg || 'Sisselogimine ebaõnnestus'), { auth: 1 });
  AUTH = { at: j.access_token, rt: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000, email: (j.user || {}).email, uid: (j.user || {}).id, loginAt: grant === 'password' ? Date.now() : ((AUTH && AUTH.loginAt) || Date.now()) };
  LS.set('auth', AUTH); return AUTH;
}
async function token() {
  if (!AUTH) throw Object.assign(new Error('pole sisse logitud'), { auth: 1 });
  if (Date.now() > AUTH.exp) await authReq('refresh_token', { refresh_token: AUTH.rt });
  return AUTH.at;
}
async function sbFetch(path, opt = {}) {
  guardWrite(path, opt);
  const t = await token();
  const r = await fetch(SB + path, { ...opt, headers: { apikey: SBKEY, Authorization: 'Bearer ' + t, ...(opt.headers || {}) } });
  if (r.status === 401) { AUTH.exp = 0; throw Object.assign(new Error('Sessioon aegus'), { auth: 1 }); }
  if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return r;
}
async function rest(path, opt = {}) {
  const r = await sbFetch('/rest/v1/' + path, { ...opt, headers: { 'content-type': 'application/json', ...(opt.prefer ? { Prefer: opt.prefer } : {}), ...(opt.headers || {}) } });
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const rpc = (fn, args) => rest('rpc/' + fn, { method: 'POST', body: JSON.stringify(args) });
async function rpcAnon(fn, args) {
  const r = await fetch(SB + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SBKEY, 'content-type': 'application/json' }, body: JSON.stringify(args) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && (j.message || j.hint)) || ('Viga ' + r.status));
  return j;
}
async function putFile(path, body, type) {
  await sbFetch('/storage/v1/object/projects/' + path, { method: 'POST', headers: { 'content-type': type, 'x-upsert': 'true', 'cache-control': 'no-cache' }, body });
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

async function sha(t) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t + '|lukuexpert')); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return null; }
}
async function checkPin(pin) {
  const h = LS.get('pinh', null);
  if (h) return (await sha(pin)) === h;
  try { await authReq('password', { email: (IDENT || {}).email, password: pin + '-luku' }); LS.set('pinh', await sha(pin)); return true; } catch (e) { return false; }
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
const me = () => (PROFILE && PROFILE.name) || '';
const fmtD = iso => { const [y, m, d] = String(iso).split('-'); return (+d) + '.' + (+m) + '.' + String(y).slice(2); };

function screen(id) { ['login', 'invite', 'reset', 'wh', 'home', 'app'].forEach(x => $(x).style.display = x === id ? '' : 'none'); }
let adminMode = false;
function showLogin(msg) {
  screen('login'); $('lMsg').textContent = msg || ''; $('lTok').value = '';
  $('lAdmin').style.display = adminMode ? '' : 'none';
  if (IDENT && !adminMode) { $('lHello').innerHTML = `Tere, <b>${esc(IDENT.name)}</b>!`; $('lPinBox').style.display = ''; $('lSwitch').textContent = 'Ei ole ' + IDENT.name + '?'; }
  else if (adminMode) { $('lHello').textContent = 'Sisselogimine e-posti ja PIN-iga'; $('lPinBox').style.display = ''; $('lSwitch').textContent = '← tagasi'; }
  else { $('lHello').innerHTML = 'Sisselogimiseks ava oma <b>kutselink</b>.<br><small>Kutse saad projektijuhilt.</small>'; $('lPinBox').style.display = 'none'; $('lSwitch').textContent = 'Administraatori sisselogimine'; }
  setTimeout(() => { if ($('lPinBox').style.display !== 'none') (adminMode ? $('lEmail') : $('lTok')).focus(); }, 60);
}
$('lSwitch').onclick = e => { e.preventDefault(); if (IDENT && !adminMode) { if (confirm('Unusta selles seadmes kasutaja ' + IDENT.name + '?')) { IDENT = null; LS.set('ident', null); LS.set('pinh', null); } } else adminMode = !adminMode; showLogin(); };
$('lForgot').onclick = async e => {
  e.preventDefault();
  const em = adminMode ? $('lEmail').value.trim() : ((IDENT || {}).email || '');
  if (!adminMode && (!em || /@paigaldus\.lukuexpert\.ee$/.test(em))) {
    $('lMsg').innerHTML = '<span style="color:#1d1d1f">Küsi projektijuhilt uus PIN-i link (Menüü → Kasutajad → Uus PIN). Projektijuhile teeb uue lingi administraator.<br>Kui sul on e-postiga konto, vali „Administraatori sisselogimine“ ja vajuta uuesti „Unustasid PIN-i?“.</span>';
    return;
  }
  if (!/^\S+@\S+\.\S+$/.test(em)) { $('lMsg').textContent = 'Sisesta kõigepealt oma e-post ja vajuta siis uuesti „Unustasid PIN-i?“.'; return; }
  $('lMsg').textContent = 'Saadan linki…';
  try {
    const r = await fetch(SB + '/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { method: 'POST', headers: { apikey: SBKEY, 'content-type': 'application/json' }, body: JSON.stringify({ email: em }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.msg || j.error_description || ('kood ' + r.status)); }
    $('lMsg').innerHTML = '<span style="color:#2e7d32">Saatsin aadressile ' + esc(em) + ' lingi uue PIN-i loomiseks. Ava link e-kirjast (vaata ka rämpsposti).</span>';
  } catch (er) { $('lMsg').textContent = 'Linki ei saanud saata: ' + er.message; }
};
function showReset(at) {
  screen('reset'); $('rMsg').textContent = ''; setTimeout(() => $('rPin1').focus(), 60);
  $('rGo').onclick = async () => {
    const a = $('rPin1').value.trim(), b = $('rPin2').value.trim();
    if (!/^[0-9]{4}$/.test(a)) { $('rMsg').textContent = 'PIN peab olema 4 numbrit.'; return; }
    if (a !== b) { $('rMsg').textContent = 'PIN-id ei kattu.'; return; }
    $('rGo').disabled = true; $('rMsg').textContent = 'Salvestan…';
    try {
      const h = { apikey: SBKEY, authorization: 'Bearer ' + at, 'content-type': 'application/json' };
      const r = await fetch(SB + '/auth/v1/user', { method: 'PUT', headers: h, body: JSON.stringify({ password: a + '-luku' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.msg || j.error_description || ('kood ' + r.status));
      history.replaceState(null, '', location.pathname);
      await authReq('password', { email: j.email, password: a + '-luku' }); LS.set('pinh', await sha(a));
      await afterLogin(j.email);
    } catch (er) { $('rMsg').textContent = 'Ei õnnestunud: ' + er.message + '. Küsi uus link.'; }
    $('rGo').disabled = false;
  };
}
$('lTok').addEventListener('keyup', e => { if (e.key === 'Enter' || $('lTok').value.length === 4) $('lGo').click(); });
$('lGo').onclick = async () => {
  const pin = $('lTok').value.trim(), email = adminMode ? $('lEmail').value.trim() : (IDENT || {}).email;
  if (!/^[0-9]{4}$/.test(pin)) { $('lMsg').textContent = 'Sisesta 4-kohaline PIN.'; return; }
  if (!email) { $('lMsg').textContent = 'Sisesta e-post.'; return; }
  if ($('lGo').disabled) return; $('lGo').disabled = true; $('lMsg').textContent = 'Logib sisse…';
  try {
    await authReq('password', { email, password: pin + '-luku' }); LS.set('pinh', await sha(pin)); $('lTok').value = '';
    await afterLogin(email);
  } catch (e) { $('lTok').value = ''; $('lMsg').textContent = e.auth ? 'Vale PIN.' : 'Viga: ' + e.message; }
  $('lGo').disabled = false;
};
async function afterLogin(email) {
  const pr = await rest('profiles?select=*&user_id=eq.' + AUTH.uid);
  PROFILE = pr && pr[0];
  if (!PROFILE || !PROFILE.active) { AUTH = null; LS.set('auth', null); return showLogin('Kasutaja ei ole aktiivne. Küsi projektijuhilt uus kutse.'); }
  IDENT = { email: email || AUTH.email, name: PROFILE.name }; LS.set('ident', IDENT); adminMode = false;
  try { PERMS = new Set((await rest('role_perms?select=perm&role=eq.' + PROFILE.role) || []).map(x => x.perm)); } catch (e) { PERMS = new Set(((window.LP_CFG || {}).PERM_DEFAULTS || {})[PROFILE.role] || []); }
  await showHome(true);
}
// kutse
async function showInvite(token) {
  screen('invite'); $('iMsg').textContent = ''; $('iForm').style.display = 'none'; $('iInfo').textContent = 'Kontrollin kutset…';
  let inv = null; try { inv = await rpcAnon('get_invite', { p_token: token }); } catch (e) { $('iInfo').textContent = 'Kutset ei saanud kontrollida: ' + e.message; return; }
  if (!inv || !inv.valid) { $('iInfo').innerHTML = 'See kutselink on <b>kehtetu või juba kasutatud</b>.<br><small>Küsi projektijuhilt uus kutse.</small>'; return; }
  $('iInfo').innerHTML = `Tere, <b>${esc(inv.name)}</b>!<br><small>Roll: ${esc(ROLE_N[inv.role] || inv.role)}${inv.project ? ' · projekt: ' + esc(inv.project) : ''}</small>${inv.reset ? '<br><small>Loo endale uus PIN.</small>' : ''}`;
  $('iForm').style.display = ''; setTimeout(() => $('iPin1').focus(), 60);
  $('iGo').onclick = async () => {
    const a = $('iPin1').value.trim(), b = $('iPin2').value.trim();
    if (!/^[0-9]{4}$/.test(a)) { $('iMsg').textContent = 'PIN peab olema 4 numbrit.'; return; }
    if (a !== b) { $('iMsg').textContent = 'PIN-id ei kattu.'; $('iPin2').value = ''; return; }
    $('iGo').disabled = true; $('iMsg').textContent = 'Salvestan…';
    try {
      const r = await rpcAnon('accept_invite', { p_token: token, p_pin: a });
      IDENT = { email: r.email, name: r.name }; LS.set('ident', IDENT);
      history.replaceState(null, '', location.pathname);
      await authReq('password', { email: r.email, password: a + '-luku' }); LS.set('pinh', await sha(a));
      await afterLogin(r.email);
    } catch (e) { $('iMsg').textContent = e.message; }
    $('iGo').disabled = false;
  };
}
// ---------- kujundus (uus/klassikaline, hele/tume) ----------
const THEME = { design: LS.get('design', 'new'), dark: !!LS.get('dark', false) };
function applyTheme() {
  document.body.classList.toggle('nd', THEME.design === 'new');
  document.body.classList.toggle('dark', THEME.dark);
  const t = THEME.dark ? 'Hele' : 'Tume';
  if ($('navTheme')) $('navTheme').textContent = t;
  if ($('bTheme')) $('bTheme').textContent = (THEME.dark ? '☀️ ' : '🌙 ') + t + ' kujundus';
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = THEME.dark ? '#0b1220' : (THEME.design === 'new' ? '#0f172a' : '#1d1d1f');
}
function toggleDark() { THEME.dark = !THEME.dark; LS.set('dark', THEME.dark); applyTheme(); }
function designForm() {
  const C = modal(`<h2>🎨 Kujundus</h2><div class="sub">Valik jääb selles seadmes meelde.</div>
    <div class="dsel"><button data-d="new" class="${THEME.design === 'new' ? 'on' : ''}"><b>Uus</b><span>Külgriba, fotod ja edenemisring</span></button><button data-d="classic" class="${THEME.design === 'classic' ? 'on' : ''}"><b>Klassikaline</b><span>Endine lihtne vaade</span></button></div>
    <div class="dsel"><button data-k="0" class="${!THEME.dark ? 'on' : ''}"><b>☀️ Hele</b></button><button data-k="1" class="${THEME.dark ? 'on' : ''}"><b>🌙 Tume</b></button></div>
    <div class="act"><button data-close>Sulge</button></div>`);
  C.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { THEME.design = b.dataset.d; LS.set('design', THEME.design); applyTheme(); designForm(); if ($('home').style.display !== 'none') renderHome(); });
  C.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { THEME.dark = b.dataset.k === '1'; LS.set('dark', THEME.dark); applyTheme(); designForm(); });
}
applyTheme();
const ringSvg = (pct, sz = 58) => { const r = sz / 2 - 4, c = 2 * Math.PI * r, p = pct == null ? 0 : Math.max(0, Math.min(100, pct)); return `<span class="ring${p >= 100 ? ' ok' : ''}" style="width:${sz}px;height:${sz}px"><svg viewBox="0 0 ${sz} ${sz}"><circle class="t" cx="${sz / 2}" cy="${sz / 2}" r="${r}"/>${p > 0 ? `<circle class="v" cx="${sz / 2}" cy="${sz / 2}" r="${r}" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}"/>` : ''}</svg><b>${pct == null ? '–' : Math.round(p) + '%'}</b></span>`; };
const pctOf = (d, t) => t ? Math.floor(d / t * 1000) / 10 : null;
const objImg = o => !o.img ? '' : o.img.startsWith('sb:') ? SB + '/storage/v1/object/public/objects/' + o.img.slice(3) : o.img;
const objLabel = n => n === 1 ? '1 projekt' : n + ' projekti';

// avakuva: objektid → objekti projektid
let OBJS = [], PROG = {}, HOMEV = { v: 'obj', o: '' };
async function showHome(auto) {
  screen('home'); applyTheme();
  $('hUser').textContent = PROFILE.name + ' · ' + (ROLE_N[PROFILE.role] || '');
  $('navUser').innerHTML = `<b>${esc(PROFILE.name)}</b><span>${esc(ROLE_N[PROFILE.role] || '')}</span>`;
  $('navPm').style.display = (isPM() || ['members', 'wh', 'hist'].some(can)) ? '' : 'none'; document.querySelector('#nav [data-nav=users]').style.display = can('members') ? '' : 'none'; document.querySelector('#nav [data-nav=wh]').style.display = can('wh') ? '' : 'none';
  if (!showHome.chat && window.Chat) { showHome.chat = 1; window.Chat.boot(); }
  $('navSched').style.display = can('cal_view') ? '' : 'none'; $('navOffers').style.display = can('offers') ? '' : 'none'; $('navRoles').style.display = $('navViewAs').style.display = $('navDev').style.display = PROFILE.role === 'admin' ? '' : 'none'; $('navHist').style.display = can('hist') ? '' : 'none';
  document.querySelectorAll('#nav .nproj').forEach(a => a.style.display = isStore() ? 'none' : '');
  if (isStore()) { try { PROJECTS = await rest('projects?select=id,name,status&order=name') || []; } catch (e) { } return openSched(); }
  if (PROFILE.role === 'builder') HOMEV = { v: 'all', o: '' };
  $('hList').innerHTML = '<div class="sub">Laadin…</div>';
  try {
    const [pj, ov, pr] = await Promise.all([rest('projects?select=*&order=name'), PROFILE.role === 'builder' ? [] : rpc('objects_overview', {}), rpc('projects_progress', {}).catch(() => ({}))]);
    PROJECTS = pj || []; OBJS = ov || []; PROG = pr || {};
    if (VIEW_AS) { const r = PROFILE.role, va = VIEW_AS; PROJECTS = PROJECTS.filter(p => va.projects.includes(p.id) || (['pm', 'installer'].includes(r) && va.objects.includes(p.object_id)) || (r === 'pm' && p.created_by === PROFILE.user_id)); OBJS = OBJS.map(o => ({ ...o, access: va.objects.includes(o.id) || PROJECTS.some(p => p.object_id === o.id), manage: r === 'pm' && va.objects.includes(o.id), open_requests: 0 })); }
  } catch (e) { if (e.auth) return showLogin('Logi uuesti sisse.'); $('hList').innerHTML = '<div class="warn">Andmeid ei saanud laadida: ' + esc(e.message) + '</div>'; return; }
  const act = PROJECTS.filter(p => p.status === 'active');
  if (auto && PROFILE.role === 'builder' && act.length === 1) return startProject(act[0].id);
  renderHome();
}
// telefon: suur menüü (kõik funktsioonid), alumisel ribal on ainult põhilised
function closeNavMenu() { const s = $('navSheet'); if (s) s.remove(); }
function openNavMenu() {
  closeNavMenu();
  const vis = el => el && el.style.display !== 'none', q = k => document.querySelector(`#nav [data-nav="${k}"]`);
  const grp = (t, ks) => { const its = ks.map(q).filter(a => vis(a)); return its.length ? `<div class="nshl">${t}</div>` + its.map(a => `<a href="#" data-go="${a.dataset.nav}" class="${a.classList.contains('on') ? 'on' : ''}">${(a.querySelector('svg') || {}).outerHTML || ''}<span>${esc((a.querySelector('span:not(.dk)') || a.querySelector('span') || {}).textContent || '')}</span></a>`).join('') : ''; };
  const pm = vis($('navPm'));
  const s = document.createElement('div'); s.id = 'navSheet';
  s.innerHTML = `<div class="nsh"><div class="nshg"></div><div class="nshu"><div><b>${esc(PROFILE ? PROFILE.name || '' : '')}</b><small>${esc(PROFILE ? ROLE_N[PROFILE.role] || '' : '')}</small></div><button class="x" data-x aria-label="Sulge">×</button></div>`
    + grp('Töö', ['obj', 'all', 'tasks', 'sched', 'offers', 'chat']) + (pm ? grp('Haldus', ['users', 'wh', 'hist', 'roles', 'dev', 'viewas']) : '') + grp('Seaded', ['theme', 'design', 'out']) + '</div>';
  document.body.appendChild(s);
  s.onclick = e => { if (e.target === s || e.target.closest('[data-x]')) closeNavMenu(); };
  s.querySelectorAll('[data-go]').forEach(b => b.onclick = e => { e.preventDefault(); const k = b.dataset.go; closeNavMenu(); q(k).click(); });
}
function setNav(v) { document.querySelectorAll('#nav [data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === v)); }
const PHASE = { tulekul: 'Tulekul', toos: 'Töös', valmis: 'Valmis' };
const canPhase = () => can('pset') || PROFILE.role === 'admin';
function phaseSeg(p) { return `<span class="phseg" data-ph="${esc(p.id)}">${Object.entries(PHASE).map(([k, n]) => `<button data-v="${k}" class="${(p.phase || 'toos') === k ? 'on' : ''}">${n}</button>`).join('')}<input type="date" class="phdate" value="${esc(p.start_date || '')}" title="Alguse kuupäev"></span>`; }
function bindPhase(root, after) {
  root.querySelectorAll('.phseg').forEach(sg => { const pid = sg.dataset.ph, p = PROJECTS.find(x => x.id === pid) || PROJ || {};
    sg.onclick = e => e.stopPropagation();
    const save = async (ph, sd) => { try { await rpc('set_project_phase', { p: pid, ph, sd: sd || null }); [p, PROJECTS.find(x => x.id === pid), PROJ && PROJ.id === pid ? PROJ : null].forEach(x => { if (x) { x.phase = ph; x.start_date = sd || null; } }); toast('Olek: ' + PHASE[ph]); if (after) after(); } catch (er) { toast('Ei salvestunud: ' + er.message); } };
    sg.querySelectorAll('button').forEach(b => b.onclick = () => save(b.dataset.v, sg.querySelector('.phdate').value));
    sg.querySelector('.phdate').onchange = ev => save(p.phase || 'toos', ev.target.value); });
}
function projCard(p, full) {
  const g = PROG[p.id] || {}, pc = pctOf(g.comp_done || 0, g.comp || 0);
  const miss = isPM() && p.status === 'active' ? [!p.ladu && 'objektiladu', !p.offer_no && 'pakkumise nr'].filter(Boolean) : [];
  const doors = g.doors ? `${g.doors_done} / ${g.doors} ust valmis` : (p.door_count ? p.door_count + ' ust' : '');
  return `<div class="pcard${p.status === 'archived' ? ' arch' : ''}" data-p="${esc(p.id)}"><div class="pc1"><h3>${esc(p.name)}</h3><div class="r">${esc(p.address || '')}</div><div class="r">${esc(doors)}${p.status === 'archived' ? ' · arhiveeritud' : ''}</div>${p.status === 'active' ? (full && canPhase() ? phaseSeg(p) : `<div class="r pcph">${PHASE[p.phase || 'toos']}${p.phase === 'tulekul' && p.start_date ? ' · algus ' + esc(new Date(p.start_date).toLocaleDateString('et-EE', { day: 'numeric', month: 'numeric' })) : ''}</div>`) : ''}${isPM() ? `<div class="r">${[p.ladu && 'ladu ' + esc(p.ladu), p.offer_no && 'pakkumine ' + esc(p.offer_no)].filter(Boolean).join(' · ')}</div>` : ''}${miss.length ? `<div class="pmiss">Puudu: ${miss.join(', ')}</div>` : ''}<div class="pbar"><i style="width:${pc || 0}%"${pc >= 100 ? ' class="ok"' : ''}></i></div></div>${ringSvg(g.comp ? pc : null, 52)}</div>`;
}
// Tähtpäevade tervitus avalehel (config GREETINGS: from/to 'MM-DD', img, alt)
function greetToday(d = new Date()) {
  const md = x => String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'), t = md(d);
  return (window.GREETINGS || []).find(g => g.from <= g.to ? (t >= g.from && t <= g.to) : (t >= g.from || t <= g.to));
}
function renderGreet() {
  const el = $('hGreet'); if (!el) return; const g = greetToday();
  el.innerHTML = g ? `<a class="greet" href="${esc(g.img)}" target="_blank" rel="noopener"><img src="${esc(g.img)}" alt="${esc(g.alt || '')}"></a>` : '';
}
function renderHome() {
  if ($('hGreet')) $('hGreet').innerHTML = '';
  if ($('hOffers')) $('hOffers').innerHTML = '';
  if ($('hObjTop')) $('hObjTop').innerHTML = '';
  $('home').classList.remove('schedv');
  const arch = isPM() && LS.get('showArch', false);
  const vis = p => arch || p.status === 'active';
  setNav(HOMEV.v === 'all' ? 'all' : 'obj');
  $('hReq').innerHTML = '';
  if (HOMEV.v === 'obj' && !HOMEV.o && PROFILE.role !== 'builder') {
    $('hCrumb').textContent = 'Avaleht'; $('hTitle').textContent = 'Osakonnad'; $('hSub').textContent = '';
    $('hPm').innerHTML = '';
    const nreq = OBJS.reduce((s, o) => s + (+o.open_requests || 0), 0);
    if (nreq) { $('hReq').innerHTML = `<div class="reqbar">🔔 Ligipääsu taotlusi: <b>${nreq}</b> <button class="pmb" id="hReqB">Vaata</button></div>`; $('hReqB').onclick = requestsForm; }
    $('hList').className = 'plist objs';
    $('hList').innerHTML = OBJS.map((o, i) => { const pc = pctOf(+o.comp_done || 0, +o.comp || 0); return `<div class="ocard" data-o="${i}">${o.img ? `<img class="oimg" src="${esc(objImg(o))}" style="object-position:${esc(o.img_pos || '50% 50%')}" alt="">` : `<div class="oimg ofb">${esc(o.name)}</div>`}${can('obj_edit') ? `<button class="oedit" data-e="${i}">📷 Muuda pilti</button>` : ''}<div class="obd"><div class="otx"><div class="onm">${esc(o.name)}</div><div class="r">${esc(o.sub || '')}</div><div class="r">${objLabel(+o.projects || 0)}</div><div class="pbar"><i style="width:${pc || 0}%"${pc >= 100 ? ' class="ok"' : ''}></i></div></div>${ringSvg(+o.comp ? pc : null)}</div></div>`; }).join('') || '<div class="sub">Objekte pole.</div>';
    $('hList').querySelectorAll('.ocard').forEach(c => c.onclick = () => { const o = OBJS[+c.dataset.o]; if (!o.access) return noAccess(o); HOMEV = { v: 'obj', o: o.id }; renderHome(); });
    $('hList').querySelectorAll('[data-e]').forEach(b => b.onclick = e => { e.stopPropagation(); objImageForm(OBJS[+b.dataset.e]); });
    renderGreet();
    return;
  }
  const o = OBJS.find(x => x.id === HOMEV.o), full = o ? HOMEV.full || '' : 'proj';
  if (!o || full) { if (window.Tahvel) Tahvel.stop(); }
  let list = PROJECTS.filter(o && !full ? (p => p.status === 'active') : vis);
  if (o) { list = list.filter(p => p.object_id === o.id); $('hCrumb').innerHTML = '<a href="#" id="hBack">Osakonnad</a> › ' + esc(o.name); $('hTitle').textContent = o.name; $('hSub').textContent = (o.sub ? o.sub + ' · ' : '') + objLabel(list.filter(p => p.status === 'active').length); if (full) $('hCrumb').innerHTML += ' › <a href="#" id="hBackO">Pealeht</a> › ' + (full === 'offers' ? 'Kõik pakkumised' : 'Kõik projektid'); }
  else { $('hCrumb').innerHTML = PROFILE.role === 'builder' ? 'Avaleht' : '<a href="#" id="hBack">Osakonnad</a> › Kõik projektid'; $('hTitle').textContent = PROFILE.role === 'builder' ? 'Projektid' : 'Kõik projektid'; $('hSub').textContent = objLabel(list.filter(p => p.status === 'active').length) + ', millele sul on ligipääs'; }
  if ($('hBack')) $('hBack').onclick = e => { e.preventDefault(); HOMEV = { v: 'obj', o: '' }; renderHome(); };
  if ($('hBackO')) $('hBackO').onclick = e => { e.preventDefault(); HOMEV = { v: 'obj', o: o.id }; renderHome(); };
  $('hPm').innerHTML = (o ? '<button class="tbtn" id="hDocs">Dokumendid</button> ' : '') + ((can('pset') || isPM()) && (!o || o.manage || (can('pset') && o.access)) ? `${o ? '<button class="pmb" id="hAdd">+ Lisa projekt</button> ' : ''}${!o || full === 'proj' ? `<label class="hck"><input type="checkbox" id="hArch"${arch ? ' checked' : ''}> arhiveeritud</label>` : ''}` : (isPM() ? `<label class="hck"><input type="checkbox" id="hArch"${arch ? ' checked' : ''}> arhiveeritud</label>` : ''));
  if ($('hAdd')) $('hAdd').onclick = () => projectForm(null, o.id);
  if ($('hDocs')) $('hDocs').onclick = () => objDocs(o);
  if ($('hArch')) $('hArch').onchange = e => { LS.set('showArch', e.target.checked); renderHome(); };
  $('hList').className = 'plist';
  if (PROFILE.role === 'builder') { $('hList').innerHTML = list.map(p => `<div class="pcard"><h3>${esc(p.name)}</h3><div class="r">${esc(p.address || '')}</div><div class="warn" style="margin-top:8px">Ehitaja vaade (aktiivse frondi märkimine) tuleb järgmises uuenduses.</div></div>`).join('') || '<div class="sub">Sind pole veel ühegi projektiga seotud.</div>'; return; }
  if (o && !full) {
    const rank = p => (p.phase === 'valmis' ? 9 : p.phase === 'tulekul' ? 1 : 0), act = ACT[o.id] || {};
    const top = list.filter(p => p.phase !== 'valmis').sort((a, b) => rank(a) - rank(b) || (rank(a) ? String(a.start_date || '9999').localeCompare(String(b.start_date || '9999')) : String(act[b.id] || b.updated_at || '').localeCompare(String(act[a.id] || a.updated_at || ''))));
    const nAll = PROJECTS.filter(p => p.object_id === o.id && p.status === 'active').length;
    $('hList').innerHTML = top.slice(0, 5).map(p => projCard(p)).join('') || `<div class="sub">${'Selle objekti all pole töös ega tulekul projekte.' + (can('pset') && o.access ? ' Vajuta „+ Lisa projekt“.' : '')}</div>`;
    $('hMore').innerHTML = `<a href="#" class="hmore" id="hAllP">Kõik projektid (${nAll}) ›</a>`;
    $('hAllP').onclick = e => { e.preventDefault(); HOMEV = { v: 'obj', o: o.id, full: 'proj' }; renderHome(); };
    if (!ACT[o.id]) rpc('projects_activity', { o: o.id }).then(r => { ACT[o.id] = Object.fromEntries((r || []).map(x => [x.project_id, x.last_at])); if (HOMEV.o === o.id && !HOMEV.full) { const hb = $('hObjTop').firstChild; HOLD_BOARD = hb; renderHome(); } }).catch(() => { ACT[o.id] = {}; });
  } else {
    $('hMore').innerHTML = '';
    $('hList').innerHTML = full === 'offers' ? '' : list.map(p => projCard(p, !!o)).join('') || `<div class="sub">${o ? 'Selle objekti all pole veel projekte.' + (can('pset') && o.access ? ' Vajuta „+ Lisa projekt“.' : '') : 'Sind pole veel ühegi projektiga seotud. Küsi projektijuhilt.'}</div>`;
    bindPhase($('hList'), () => renderHome());
  }
  $('hList').querySelectorAll('.pcard[data-p]').forEach(c => c.onclick = () => startProject(c.dataset.p));
  if (o && can('offers') && full !== 'proj') homeOffers(o, full !== 'offers');
  if (o && !full && window.Tahvel) { if (HOLD_BOARD) { $('hObjTop').appendChild(HOLD_BOARD); HOLD_BOARD = null; } else Tahvel.render($('hObjTop'), o); }
}
// osakonna dokumendid (päise nupp „Dokumendid“)
async function objDocs(o) {
  let docs = []; try { docs = await rest('object_docs?select=*&object_id=eq.' + encodeURIComponent(o.id) + '&order=at.desc') || []; } catch (e) { return toast('Ei saanud laadida: ' + e.message); }
  if (can('obj_edit')) return objTopForm(o, '', docs);
  const C = modal(`<h2>${esc(o.name)} – dokumendid</h2><div class="offs">${docs.map(d => `<div class="off"><span class="ofx">${esc((d.name.split('.').pop() || '').toUpperCase().slice(0, 4))}</span><a href="#" class="ofn obdoc" data-p="${esc(d.path)}" data-n="${esc(d.name)}">${esc(d.name)}</a><small>${new Date(d.at).toLocaleDateString('et-EE')}</small></div>`).join('') || '<div class="sub">Dokumente pole.</div>'}</div><div class="act"><button data-close>Sulge</button></div>`);
  C.querySelectorAll('.obdoc').forEach(x => x.onclick = e => { e.preventDefault(); openODoc(x.dataset.p, x.dataset.n); });
}
async function openODoc(p, n) { try { const r = await sbFetch('/storage/v1/object/authenticated/odocs/' + p); const u = URL.createObjectURL(await r.blob()); const l = document.createElement('a'); l.href = u; if (/\.(pdf|png|jpe?g)$/i.test(n)) l.target = '_blank'; else l.download = n; l.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (e) { toast('Faili ei saanud: ' + e.message); } }
// (vana) osakonna vaate päis: moto ja osakonna dokumendid (nt aasta roadmap), hoidla 'odocs' <osakond>/<fail>
async function objTop(o) {
  const el = $('hObjTop'); if (!el) return; const ed = can('obj_edit');
  let motto = '', docs = [];
  try { motto = ((await rest('objects?select=motto&id=eq.' + encodeURIComponent(o.id))) || [])[0]?.motto || ''; docs = await rest('object_docs?select=*&object_id=eq.' + encodeURIComponent(o.id) + '&order=at.desc') || []; } catch (e) { return; }
  if (HOMEV.o !== o.id || (!motto && !docs.length && !ed)) return;
  el.innerHTML = `<div class="obtop">${motto ? `<div class="obmotto">${esc(motto)}</div>` : ''}<div class="obdocs">${docs.map(d => `<a href="#" class="obdoc" data-p="${esc(d.path)}" data-n="${esc(d.name)}">${icon('doc')}<span>${esc(d.name.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '))}</span></a>`).join('')}${ed ? '<button class="obed" id="obEdit">Muuda</button>' : ''}</div></div>`;
  el.querySelectorAll('.obdoc').forEach(x => x.onclick = async e => { e.preventDefault(); try { const r = await sbFetch('/storage/v1/object/authenticated/odocs/' + x.dataset.p); const u = URL.createObjectURL(await r.blob()); const l = document.createElement('a'); l.href = u; if (/\.(pdf|png|jpe?g)$/i.test(x.dataset.n)) l.target = '_blank'; else l.download = x.dataset.n; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 120000); } catch (er) { toast('Faili ei saanud avada: ' + er.message); } });
  if ($('obEdit')) $('obEdit').onclick = () => objTopForm(o, motto, docs);
}
function objTopForm(o, motto, docs) {
  const C = modal(`<h2>${esc(o.name)} – dokumendid</h2>
    <div class="sub">Dokumendid (näevad osakonna liikmed)</div>
    <div class="offs">${docs.map(d => `<div class="off"><span class="ofx">${esc((d.name.split('.').pop() || '').toUpperCase().slice(0, 4))}</span><span class="ofn">${esc(d.name)}</span><small>${new Date(d.at).toLocaleDateString('et-EE')}</small><button class="chib" data-del="${d.id}" title="Kustuta">×</button></div>`).join('') || '<div class="ofe">Dokumente pole.</div>'}</div>
    <label class="ofdrop" style="margin-top:8px"><input type="file" id="obF" multiple hidden><b>Lisa dokument</b> – <u>vali</u> (PDF, pildid, Excel…)</label>
    <div class="act"><button data-close>Sulge</button></div>`);
  C.querySelectorAll('.offs .ofn').forEach(x => { const d = docs.find(y => y.name === x.textContent); if (d) { x.style.cursor = 'pointer'; x.onclick = () => openODoc(d.path, d.name); } });
  if (C.querySelector('#obSave')) C.querySelector('#obSave').onclick = async () => { try { await rest('rpc/set_object_motto', { method: 'POST', body: JSON.stringify({ o: o.id, m: C.querySelector('#obM').value }) }); $('dlg2').classList.remove('open'); objTop(o); toast('Salvestatud'); } catch (e) { toast('Ei salvestunud: ' + e.message); } };
  C.querySelector('#obF').onchange = async e => { let ok = 0; for (const f of e.target.files) { try { const path = o.id + '/' + Date.now() + '-' + String(f.name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_').slice(-120);
      await sbFetch('/storage/v1/object/odocs/' + path, { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream', 'x-upsert': 'true' }, body: f });
      await rest('object_docs', { method: 'POST', body: JSON.stringify({ object_id: o.id, path, name: f.name, size: f.size, type: f.type || '', uploaded_by_name: PROFILE.name || '' }) }); ok++; } catch (er) { toast('„' + f.name + '“ ei läinud üles: ' + er.message); } }
    if (ok) { toast(ok + ' dokumenti lisatud'); const d2 = await rest('object_docs?select=*&object_id=eq.' + encodeURIComponent(o.id) + '&order=at.desc') || []; objTopForm(o, '', d2); } };
  C.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const d = docs.find(x => x.id == b.dataset.del); if (!confirm('Kustuta „' + d.name + '“?')) return; try { await sbFetch('/storage/v1/object/odocs/' + d.path, { method: 'DELETE' }); } catch (e) { } await rest('object_docs?id=eq.' + d.id, { method: 'DELETE' }); objDocs(o); });
}
// osakonna vaates projektide all: selle osakonna pakkumised
async function homeOffers(o, short) {
  const el = $('hOffers'); if (!el) return; const ed = can('offers_edit');
  let rs = [], fc = {};
  try { rs = await rest('offers?select=id,title,client,address,project_id,updated_at,deadline,status&archived=is.false&object_id=eq.' + encodeURIComponent(o.id) + '&order=deadline.asc.nullslast,updated_at.desc') || [];
    if (rs.length) (await rest('offer_files?select=offer_id&offer_id=in.(' + rs.map(r => r.id).join(',') + ')') || []).forEach(f => { fc[f.offer_id] = (fc[f.offer_id] || 0) + 1; }); } catch (e) { return; }
  if (HOMEV.o !== o.id) return;
  const nOf = rs.length; if (short) rs = rs.slice(0, 5);
  el.innerHTML = `<div class="hosec"><h2>Pakkumised</h2><span class="sp"></span>${ed ? '<button class="pmb" id="hOfNew">+ Uus päring</button>' : ''}</div><div class="plist">${rs.map(r => `<div class="pcard ofc" data-of="${r.id}"><div class="pc1"><h3>${esc(r.title)}</h3><div class="r">${esc([r.client, r.address].filter(Boolean).join(' · ') || '–')}</div><div class="r">${fc[r.id] ? fc[r.id] + ' faili' : 'faile pole'}${r.project_id ? ' · <span class="ofp">Projekt</span>' : ''}</div>${window.Offers ? `<div class="r"><i class="ofst st-${esc(r.status || 'paring')}">${Offers.STAT[r.status || 'paring']}</i>${r.deadline ? ` <span class="ofdl${Offers.dueCls(r)}">⏱ ${esc(Offers.dueTxt(r))}</span>` : ''}</div>` : ''}</div></div>`).join('') || '<div class="sub">Selle osakonna all pole aktiivseid pakkumisi.</div>'}</div>`;
  if (short && nOf) el.insertAdjacentHTML('beforeend', `<a href="#" class="hmore" id="hAllO">Kõik pakkumised (${nOf}) ›</a>`);
  if ($('hAllO')) $('hAllO').onclick = e => { e.preventDefault(); HOMEV = { v: 'obj', o: o.id, full: 'offers' }; renderHome(); };
  el.querySelectorAll('[data-of]').forEach(c => c.onclick = () => openOffers(c.dataset.of));
  if ($('hOfNew')) $('hOfNew').onclick = () => { openOffers(); if (window.Offers) window.Offers.newOffer(o.id); };
}
function noAccess(o) {
  const C = modal(`<h2>Ligipääs puudub</h2><div class="sub">Objekti <b>${esc(o.name)}</b> projektid ei ole sulle avatud. Küsi ligipääsu projektijuhilt.</div><div id="naMsg" class="lmsg"></div><div class="act"><button data-close>Sulge</button><button class="pmb" id="naGo">Küsi ligipääsu</button></div>`); C.classList.add('sm');
  C.querySelector('#naGo').onclick = async () => {
    const b = C.querySelector('#naGo'); b.disabled = true;
    try { await rpc('request_access', { p_object: o.id }); C.querySelector('#naMsg').innerHTML = '<span style="color:#2e7d32">Päring saadetud. Projektijuht näeb seda avalehel ja saab ligipääsu ühe vajutusega anda.</span>'; b.style.display = 'none'; }
    catch (e) { C.querySelector('#naMsg').textContent = 'Ei õnnestunud: ' + e.message; b.disabled = false; }
  };
}
async function requestsForm() {
  let rq = []; try { rq = await rest('access_requests?select=*&status=eq.open&order=created_at') || []; } catch (e) { toast('Viga: ' + e.message); return; }
  const on = id => (OBJS.find(o => o.id === id) || {}).name || id;
  const C = modal(`<h2>🔔 Ligipääsu taotlused</h2>${rq.length ? rq.map((r, i) => `<div class="row" style="cursor:default"><span class="t">${esc(r.user_name || '')}</span> <span class="r">soovib ligipääsu: <b>${esc(on(r.object_id))}</b> · ${esc(new Date(r.created_at).toLocaleString('et-EE'))}</span><span style="flex:1"></span><button class="pmb" data-y="${i}">Luba</button> <button data-n="${i}">Keela</button></div>`).join('') : '<div class="sub">Ootel taotlusi pole.</div>'}<div class="act"><button data-close>Sulge</button></div>`);
  const go = async (i, g) => { try { await rpc('decide_access', { p_id: rq[i].id, p_grant: g }); toast(g ? 'Ligipääs antud: ' + rq[i].user_name : 'Taotlus keelatud'); $('dlg2').classList.remove('open'); showHome(false); } catch (e) { toast('Viga: ' + e.message); } };
  C.querySelectorAll('[data-y]').forEach(b => b.onclick = () => go(+b.dataset.y, true));
  C.querySelectorAll('[data-n]').forEach(b => b.onclick = () => go(+b.dataset.n, false));
}
// objekti pilt (ainult admin): lõikab 16:9, 1280×720
function cropImage(f, w = 1280, h = 720) { return new Promise((res, rej) => { const u = URL.createObjectURL(f); const im = new Image(); im.onload = () => { const r = w / h; let sw = im.width, sh = im.width / r; if (sh > im.height) { sh = im.height; sw = sh * r; } const c = document.createElement('canvas'); c.width = Math.round(Math.min(w, sw)); c.height = Math.round(c.width / r); c.getContext('2d').drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error('pilti ei saanud töödelda')), 'image/jpeg', 0.82); }; im.onerror = () => rej(new Error('pilti ei saanud avada')); im.src = u; }); }
function objImageForm(o) {
  let blob = null;
  const C = modal(`<h2>📷 Muuda pilti – ${esc(o.name)}</h2><div class="sub">Vali uus foto. Rakendus lõikab selle laiaks (16:9) ja vähendab ise.</div>
    <img id="oiPrev" class="oiprev" src="${esc(objImg(o))}" style="object-position:${esc(o.img_pos || '50% 50%')}" alt="">
    <input type="file" id="oiF" accept="image/*"><div id="oiMsg" class="lmsg"></div>
    <div class="act"><button data-close>Katkesta</button><button class="pmb" id="oiSave" disabled>Salvesta</button></div>`);
  C.querySelector('#oiF').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { blob = await cropImage(f); const p = C.querySelector('#oiPrev'); p.src = URL.createObjectURL(blob); p.style.objectPosition = '50% 50%'; C.querySelector('#oiSave').disabled = false; C.querySelector('#oiMsg').textContent = ''; } catch (er) { C.querySelector('#oiMsg').textContent = er.message; } };
  C.querySelector('#oiSave').onclick = async () => {
    const b = C.querySelector('#oiSave'); b.disabled = true; C.querySelector('#oiMsg').textContent = 'Salvestan…';
    try {
      const path = o.id + '-' + Date.now().toString(36) + '.jpg';
      await sbFetch('/storage/v1/object/objects/' + path, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: blob });
      await rest('objects?id=eq.' + encodeURIComponent(o.id), { method: 'PATCH', body: JSON.stringify({ img: 'sb:' + path, img_pos: '50% 50%', updated_at: new Date().toISOString() }) });
      $('dlg2').classList.remove('open'); toast('Pilt salvestatud'); showHome(false);
    } catch (e) { C.querySelector('#oiMsg').textContent = 'Viga: ' + e.message; b.disabled = false; }
  };
}
document.querySelectorAll('#nav [data-nav]').forEach(a => a.onclick = e => {
  e.preventDefault(); const v = a.dataset.nav;
  if (v === 'menu') return openNavMenu();
  closeNavMenu();
  if (v === 'obj') { HOMEV = { v: 'obj', o: '' }; renderHome(); }
  else if (v === 'all') { HOMEV = { v: 'all', o: '' }; renderHome(); }
  else if (v === 'users') usersForm();
  else if (v === 'wh') warehousesForm();
  else if (v === 'hist') historyForm('');
  else if (v === 'sched') openSched(HOMEV.v === 'obj' ? HOMEV.o : '');
  else if (v === 'roles') rolesForm();
  else if (v === 'offers') openOffers();
  else if (v === 'dev') openDev();
  else if (v === 'chat') openChat();
  else if (v === 'tasks') { if (window.Tahvel) Tahvel.myTasks(); }
  else if (v === 'viewas') viewAsForm();
  else if (v === 'theme') toggleDark();
  else if (v === 'design') designForm();
  else if (v === 'out') logout();
});
$('navLogo').onclick = $('hLogo').onclick = $('mLogo').onclick = () => { HOMEV = { v: 'obj', o: '' }; $('schedChat').innerHTML = ''; renderHome(); };
$('hDesign').onclick = designForm;
$('bTheme').onclick = () => { closeMenu(); toggleDark(); };
$('bDesign').onclick = () => { closeMenu(); designForm(); };
$('hOut').onclick = () => logout();
function logout() { if (Object.keys(PEND || {}).length && !confirm('Saatmata muudatusi on ' + Object.keys(PEND).length + '. Välju ikkagi?')) return; AUTH = null; LS.set('auth', null); location.href = location.pathname; }
// projektist lahkumine: kui projekt avati ajalooga, mine tagasi ajaloos (Androidi tagasi-nupp teeb sama)
function leaveProject() { if (history.state && history.state.lpproj) history.back(); else goHome(); }
function goHome() {
  if (window.Ruum3D) Ruum3D.close();
  if ($('dlg').classList.contains('open') || $('dlg2').classList.contains('open')) { if (!confirm('Mine projektide avalehele? Linnukesed on juba salvestatud.')) return; $('dlg').classList.remove('open'); $('dlg2').classList.remove('open'); }
  clearInterval(syncTimer); P = null; FRONT_MODE = false; showHome(false);
}

// ---------- olek ----------
let SRV = {}; // viimane serveris olev seis (päeviku teavituse võrdluseks)
let P = null, byId = {}, ST = {}, PEND = {}, SEQ = 0, cur = '1', zoom = 1, selId = null, online = true;
const skey = () => 'st_' + PID;
function persist() { if (VIEW_AS) return; LS.set(skey(), { ST, PEND, SEQ, SRV }) || console.warn('kohalik salvestus täis'); }
let syncTimer = null;
async function startProject(pid) {
  PID = pid; LS.set('pid', pid); PROJ = PROJECTS.find(p => p.id === pid) || { id: pid, name: pid };
  try { P = await (await projFetch(pid + '/project.json')).json(); }
  catch (e) { if (e.auth) return showLogin('Logi uuesti sisse.'); toast('Projekti ei saanud laadida: ' + e.message); return showHome(false); }
  Object.keys(imgUrls).forEach(k => delete imgUrls[k]);
  const s = LS.get(skey(), { ST: {}, PEND: {}, SEQ: 0 }); ST = s.ST; PEND = s.PEND; SEQ = s.SEQ; SRV = s.SRV || JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(ST).filter(([k]) => !PEND[k]))));
  byId = Object.fromEntries(P.doors.map(d => [d.id, d]));
  screen('app'); if (!(history.state && (history.state.lpproj || history.state.lpcard))) history.pushState({ lpproj: 1 }, ''); $('title').textContent = PROJ.name || P.name; if ($('phPhase')) { $('phPhase').innerHTML = PROJ.status === 'active' ? (canPhase() ? phaseSeg(PROJ) : `<span class="pcph">${PHASE[PROJ.phase || 'toos']}</span>`) : ''; bindPhase($('phPhase')); } $('uName').textContent = me() + ' · ' + (ROLE_N[PROFILE.role] || '');
  $('floors').innerHTML = ''; P.floors.forEach(f => { const b = document.createElement('button'); b.textContent = shortFloor(f.n); b.title = f.n; b.dataset.k = f.k; b.onclick = () => { cur = f.k; render(); }; $('floors').appendChild(b); });
  $('bFrontSet').style.display = can('front_set') ? '' : 'none'; MOVE_MODE = false; document.body.classList.remove('movemode');
  { const mi = [can('act') && ['mAct', '🧾 Akt (kuuakt)', () => actForm()], can('members') && ['mInv', '✉ Kutsu kasutaja', () => inviteForm(PID)], can('members') && ['mUsers', '👥 Kasutajad', () => usersForm()], can('pset') && ['mPset', '⚙ Projekti seaded', () => projectForm(PROJ)], can('wh') && ['mWh', '🏬 Laod', () => warehousesForm()], can('door_move') && ['mMove', '✥ Liiguta uksemärgiseid', () => toggleMove()]].filter(Boolean);
    $('pmMenu').innerHTML = mi.length ? mi.map(m => `<button id="${m[0]}">${m[1]}</button>`).join('') + '<div class="msep"></div>' : '';
    mi.forEach(m => $(m[0]).onclick = () => { closeMenu(); m[2](); }); }
  setSide(false);
  const miss = [!PROJ.ladu && 'Directo objektiladu', !PROJ.offer_no && 'Directo pakkumise nr', !PROJ.object_id && 'objekt'].filter(Boolean);
  $('missBar').style.display = can('pset') && miss.length ? '' : 'none';
  if (can('pset') && miss.length) { $('missBar').innerHTML = `⚠ Projektil on puudu: <b>${miss.join(', ')}</b> – täida seadetes. <button id="missGo">⚙ Projekti seaded</button>`; $('missGo').onclick = () => projectForm(PROJ); }
  syncDoorComps(); loadPos();
  buildPnav();
  buildHouses();
  render.done = 0; cur = (P.floors.find(f => floorVisible(f.k)) || P.floors[0]).k; render(); clearInterval(syncTimer); sync(); syncTimer = setInterval(sync, 10000);
  loadDiary(true);
}
// ---------- projekti päevik: projekti vestlus + uste märkused, fotod, probleemid ----------
const DIA = { rows: [], more: false, pid: '', busy: false }, DIA_N = 40;
async function chatFile(path) {
  const k = 'chat:' + path; if (blobCache[k]) return blobCache[k];
  try { const r = await sbFetch('/storage/v1/object/authenticated/chat/' + path); blobCache[k] = URL.createObjectURL(await r.blob()); } catch (e) { }
  return blobCache[k] || '';
}
async function loadDiary(reset) {
  const el = $('diary'); if (!el) return;
  if (!can('diary')) { el.innerHTML = ''; return; }
  if (reset) { DIA.rows = []; DIA.more = false; DIA.pid = PID; el.innerHTML = `<div class="dygrid"><div class="dycol"><div class="dyh"><h3>${icon('doc')} Projekti päevik</h3><span class="sp"></span><button id="dyBell" title="Push-teavitus, kui uksele lisatakse kommentaar, probleem või foto" style="display:none">Teavitused</button><button class="pmb" id="dyChat">${icon('chat')} Ava vestlus</button></div><div id="dyList" class="dyl">Laadin…</div></div><aside class="pfcol" id="pfBox"></aside></div>`;
    $('dyChat').onclick = () => openChat({ project: PID }); }
  diaryBell(); projFiles();
  if (DIA.busy) return; DIA.busy = true; const pid = PID;
  const before = DIA.rows.length ? DIA.rows[DIA.rows.length - 1].at : null;
  let rs = [];
  try { rs = await rpc('project_diary', { pid, p_before: before, p_lim: DIA_N }) || []; }
  catch (e) { DIA.busy = false; if (DIA.pid === pid && $('dyList')) $('dyList').textContent = 'Päevikut ei saanud laadida.'; return; }
  DIA.busy = false; if (DIA.pid !== pid) return;
  DIA.rows.push(...rs); DIA.more = rs.length === DIA_N; drawDiary();
}
// projekti failid päeviku kõrval (hoidla 'pfiles', tee <projekt>/<aeg>-<nimi>); pakkumisest loodud projektil ka pakkumise failid
const pfExt = n => (String(n).split('.').pop() || '').toLowerCase();
const pfKB = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB';
async function projFiles() {
  const box = $('pfBox'); if (!box) return; const pid = PID, ed = can('pfiles');
  let fs = [], of = [];
  try { fs = await rest('project_files?select=*&project_id=eq.' + encodeURIComponent(pid) + '&order=at.desc') || []; } catch (e) { box.innerHTML = ''; return; }
  if (can('offers')) { try { const o = await rest('offers?select=id,title&project_id=eq.' + encodeURIComponent(pid)) || []; if (o.length) of = (await rest('offer_files?select=*&offer_id=in.(' + o.map(x => x.id).join(',') + ')&order=at.desc') || []); } catch (e) { } }
  if (pid !== PID) return;
  const row = (f, b) => `<div class="off"><span class="ofx">${(pfExt(f.name).toUpperCase().slice(0, 4)) || 'FAIL'}</span><a href="#" class="ofn" data-b="${b}" data-p="${esc(f.path)}" data-n="${esc(f.name)}">${esc(f.name)}</a><small>${pfKB(f.size || 0)}${f.at ? ' · ' + new Date(f.at).toLocaleDateString('et-EE') : ''}${f.uploaded_by_name ? ' · ' + esc(f.uploaded_by_name) : ''}</small>${b === 'pfiles' && ed ? `<button class="chib" data-del="${f.id}" title="Kustuta">×</button>` : ''}</div>`;
  box.innerHTML = `<div class="dyh"><h3>${icon('doc')} Projekti failid</h3></div>${ed ? '<label class="ofdrop" id="pfDrop"><input type="file" id="pfIn" multiple hidden><b>Lohista failid siia</b> või <u>vali</u><small>aktid, joonised, tellimused, pildid…</small></label>' : ''}<div class="offs">${fs.map(f => row(f, 'pfiles')).join('') || '<div class="ofe">Faile veel pole.</div>'}</div>${of.length ? `<div class="pfsub">Pakkumisest</div><div class="offs">${of.map(f => row(f, 'offers')).join('')}</div>` : ''}`;
  box.querySelectorAll('.ofn').forEach(x => x.onclick = async e => { e.preventDefault(); try { const r = await sbFetch('/storage/v1/object/authenticated/' + x.dataset.b + '/' + x.dataset.p); const u = URL.createObjectURL(await r.blob()); const l = document.createElement('a'); l.href = u; if (/^(pdf|jpg|jpeg|png)$/.test(pfExt(x.dataset.n))) l.target = '_blank'; else l.download = x.dataset.n; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (er) { toast('Faili ei saanud avada: ' + er.message); } });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const f = fs.find(x => x.id == b.dataset.del); if (!confirm('Kustuta „' + f.name + '“?')) return; try { await sbFetch('/storage/v1/object/pfiles/' + f.path, { method: 'DELETE' }); } catch (e) { } await rest('project_files?id=eq.' + f.id, { method: 'DELETE' }); projFiles(); });
  if (ed) {
    const dr = $('pfDrop'), up = async list => { let ok = 0; for (const f of list) { try { const path = pid + '/' + Date.now() + '-' + String(f.name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_').slice(-120);
        await sbFetch('/storage/v1/object/pfiles/' + path, { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream', 'x-upsert': 'true' }, body: f });
        await rest('project_files', { method: 'POST', body: JSON.stringify({ project_id: pid, path, name: f.name, size: f.size, type: f.type || '', uploaded_by_name: PROFILE.name || '' }) }); ok++; } catch (e) { toast('„' + f.name + '“ ei läinud üles: ' + e.message); } }
      if (ok) toast(ok + ' faili lisatud'); projFiles(); };
    $('pfIn').onchange = e => up([...e.target.files]);
    ['dragenter', 'dragover'].forEach(t => dr.addEventListener(t, e => { e.preventDefault(); dr.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(t => dr.addEventListener(t, e => { e.preventDefault(); dr.classList.remove('over'); }));
    dr.addEventListener('drop', e => up([...e.dataTransfer.files]));
  }
}
async function diaryBell() {
  const b = $('dyBell'); if (!b) return; const pid = PID;
  let on = false; try { on = !!((await rest('diary_subs?select=project_id&project_id=eq.' + encodeURIComponent(pid) + '&user_id=eq.' + AUTH.uid)) || []).length; } catch (e) { return; }
  if (pid !== PID) return;
  const paint = () => { b.style.display = ''; b.classList.toggle('on', on); b.textContent = on ? '🔔 Teavitused sees' : '🔕 Teavitused väljas'; };
  paint();
  b.onclick = async () => { try {
    if (on) await rest('diary_subs?project_id=eq.' + encodeURIComponent(pid) + '&user_id=eq.' + AUTH.uid, { method: 'DELETE' });
    else await rest('diary_subs', { method: 'POST', body: JSON.stringify({ project_id: pid }) });
    on = !on; paint(); toast(on ? 'Saad teavituse, kui uksele lisatakse kommentaar, probleem või foto' + ' (seadmes peab vestluse kell sees olema)' : 'Päeviku teavitused väljas');
  } catch (e) { toast('Ei õnnestunud: ' + e.message); } };
}
async function drawDiary() {
  const L0 = $('dyList'); if (!L0) return;
  if (!DIA.rows.length) { L0.innerHTML = '<div class="dye">Siia jõuavad ustele lisatud kommentaarid, probleemid ja fotod ning vestluse sõnumid, mis on märgitud „Päevikusse“.</div>'; return; }
  const dayN = d => d.toLocaleDateString('et-EE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  let h = '', lastDay = '';
  DIA.rows.forEach((r, i) => {
    const d = new Date(r.at), dk = d.toDateString();
    if (dk !== lastDay) { lastDay = dk; h += `<div class="dyday">${esc(dayN(d))}</div>`; }
    const door = r.door_id && byId[r.door_id], src = r.src === 'door' ? `<button class="dysrc door" data-door="${esc(r.door_id)}">${icon('front')} Uks ${esc(door ? door.nr + (door.t ? ' · ' + door.t : '') : r.door_id)}</button>` : `<span class="dysrc">${icon('chat')} ${r.src === 'sys' ? 'Teade' : 'Vestlus'}</span>`;
    const fs = (r.files || []).map((f, j) => { const isImg = typeof f === 'string' || /^image\//.test(f.type || ''); return isImg ? `<a class="dyimg" data-f="${i}:${j}" target="_blank" rel="noopener"><img alt=""></a>` : `<a class="dyfile" data-f="${i}:${j}" target="_blank" rel="noopener">📎 ${esc(f.name || 'fail')}</a>`; }).join('');
    h += `<div class="dyrow${r.prob ? ' prob' : ''}"><div class="dyt">${esc(d.toLocaleTimeString('et-EE', { hour: '2-digit', minute: '2-digit' }))}</div><div class="dyb"><div class="dym"><b>${esc(r.user_name || (r.src === 'sys' ? 'Pastakas' : '–'))}</b>${src}</div>${r.prob ? `<div class="dyp">⚠ ${esc(r.prob)}</div>` : ''}${r.body ? `<div class="dytx">${esc(r.body)}</div>` : ''}${fs ? `<div class="dyfs">${fs}</div>` : ''}</div></div>`;
  });
  if (DIA.more) h += '<button class="pmb dymore" id="dyMore">Näita vanemaid</button>';
  L0.innerHTML = h;
  L0.querySelectorAll('[data-door]').forEach(b => b.onclick = () => { if (byId[b.dataset.door]) openCard(b.dataset.door); else toast('Seda ust plaanil pole'); });
  if ($('dyMore')) $('dyMore').onclick = () => loadDiary(false);
  for (const a of L0.querySelectorAll('[data-f]')) {
    const [i, j] = a.dataset.f.split(':').map(Number), f = DIA.rows[i].files[j];
    const url = typeof f === 'string' ? (await loadPhoto(f), photoSrc(f)) : await chatFile(f.path);
    if (!url || !a.isConnected) continue; a.href = url; const im = a.querySelector('img'); if (im) im.src = url;
    if (typeof f !== 'string' && f.name) a.download = f.name;
  }
}
// ---------- projekti külgmenüü (arvuti) ja alumine riba (telefon) ----------
const icon = n => `<svg class="ico" viewBox="0 0 24 24">${(CFG.ICONS || {})[n] || ''}</svg>`;
const PROJECT_ACTIONS = {
  stock: () => window.Laoseis && window.Laoseis.open(),
  chat: () => openChat({ project: PID }),
  plan: () => { setSide(false); closeCard(); },
  list: () => setSide(!$('side').classList.contains('open')),
  move: () => toggleMove(),
  front: () => { if (can('front_set')) toggleFrontMode(); else { F.has('front') ? F.delete('front') : F.add('front'); applyF(); } },
  cal: () => $('bCal').click(), tab: () => $('bTab').click(), pick: () => $('bPick').click(),
  w3d: () => { if (window.Ruum3D) Ruum3D.upload(); else toast('3D moodul ei laadinud'); },
  hist: () => historyForm(PID), act: () => actForm(), inv: () => inviteForm(PID), wh: () => warehousesForm(), pset: () => projectForm(PROJ),
  sched: async () => { const oid = (PROJ && PROJ.object_id) || ''; if ($('dlg').classList.contains('open')) closeCard(); clearInterval(syncTimer); P = null; FRONT_MODE = false; await showHome(false); openSched(oid); },
  users: () => usersForm(), theme: () => toggleDark(), design: () => designForm(), home: () => goHome(), out: () => logout(),
  filters: () => { const w = $('phSt'); if (w) w.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, more: () => $('menu').classList.toggle('open'),
};
// ---------- muudatuste ajalugu ja taastamine ----------
let PIN_OK = false;
function recDiff(o, n, comps) {
  o = o || {}; n = n || {}; const out = [], oi = o.inst || {}, ni = n.inst || {};
  const nm = k => k;
  new Set([...Object.keys(oi), ...Object.keys(ni)]).forEach(k => { if (!oi[k] && ni[k]) out.push(nm(k) + ' paigaldatud'); else if (oi[k] && !ni[k]) out.push(nm(k) + ' märge eemaldatud'); });
  const oa = o.act || {}, na = n.act || {}; new Set([...Object.keys(oa), ...Object.keys(na)]).forEach(k => { if ((oa[k] || '') !== (na[k] || '')) out.push(`${k}: tegelik toode „${na[k] || '–'}“`); });
  if (!!o.front !== !!n.front) out.push(n.front ? 'lisatud aktiivsesse fronti' : 'eemaldatud frondist');
  if ((o.prob || '') !== (n.prob || '')) out.push(n.prob ? 'probleem: „' + n.prob + '“' : 'probleem eemaldatud');
  if ((o.note || '') !== (n.note || '')) out.push('märkus muudetud');
  if ((o.photos || []).length !== (n.photos || []).length) out.push('pilte: ' + (o.photos || []).length + ' → ' + (n.photos || []).length);
  if (!!o.done !== !!n.done) out.push(n.done ? 'märgitud valmis' : 'valmis märge eemaldatud');
  if ((o.who || '') !== (n.who || '') && n.who) out.push('paigaldaja ' + n.who);
  return out.length ? out : ['muudatus'];
}
function auditText(a, doorNr) {
  if (a.tbl === 'door_state') return `<b>Uks ${esc(doorNr(a.row_key))}</b> · ` + esc(recDiff(a.old && a.old.rec, a.new && a.new.rec).join('; '));
  if (a.tbl === 'projects') { if (!a.old) return '<b>Projekt loodud</b>'; const ch = Object.keys(a.new || {}).filter(k => JSON.stringify((a.old || {})[k]) !== JSON.stringify((a.new || {})[k])); return '<b>Projekti seaded</b> · ' + esc(ch.map(k => `${k}: ${(a.old || {})[k] ?? '–'} → ${(a.new || {})[k] ?? '–'}`).join('; ')); }
  if (a.tbl === 'door_pos') return `<b>Uks ${esc(doorNr(a.row_key))}</b> · ` + (a.new ? 'märgis liigutatud' : 'märgis tagasi algsesse kohta');
  if (a.tbl === 'project_members') return '<b>Liikmed</b> · ' + (a.action === 'insert' ? 'lisatud' : 'eemaldatud') + ' kasutaja';
  return esc(a.tbl);
}
async function historyForm(pid) {
  const C = modal(`<h2>🕓 Muudatuste ajalugu</h2><div class="sub">${pid ? 'Projekt: <b>' + esc((PROJECTS.find(p => p.id === pid) || {}).name || pid) + '</b>' : 'Kõik projektid'} · viimased 300 muudatust</div>
    <div class="hfil"><select id="hfP"><option value="">Kõik projektid</option>${PROJECTS.map(p => `<option value="${esc(p.id)}"${p.id === pid ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
    <select id="hfU"><option value="">Kõik kasutajad</option></select><select id="hfT"><option value="">Kõik muudatused</option><option value="door_state">Uksed</option><option value="door_pos">Uksemärgised</option><option value="projects">Projekti seaded</option><option value="project_members">Liikmed</option></select>
    <input type="date" id="hfD" title="Alates"></div><div id="hList2" class="hlist">Laadin…</div><div class="act"><button data-close>Sulge</button></div>`);
  let rows = [], acted = new Set(); const hasActed = can('hist_acted');
  const load = async () => {
    const p = $('hfP').value, t = $('hfT').value, d = $('hfD').value;
    let q = 'audit_log?select=*&order=at.desc&limit=300' + (p ? '&project_id=eq.' + encodeURIComponent(p) : '') + (t ? '&tbl=eq.' + t : '') + (d ? '&at=gte.' + d : '');
    try { rows = await rest(q) || []; acted = new Set(p ? await rpc('acted_doors', { p_project: p }).catch(() => []) : []); } catch (e) { $('hList2').textContent = 'Viga: ' + e.message; return; }
    const us = [...new Set(rows.map(r => r.user_name).filter(Boolean))].sort(), cu = $('hfU').value;
    $('hfU').innerHTML = '<option value="">Kõik kasutajad</option>' + us.map(u => `<option${u === cu ? ' selected' : ''}>${esc(u)}</option>`).join('');
    draw();
  };
  const doorNr = id => (P && PID === $('hfP').value && byId[id]) ? byId[id].nr : id;
  const draw = () => {
    const u = $('hfU').value, rs = rows.filter(r => !u || r.user_name === u);
    $('hList2').innerHTML = rs.map((a, i) => { const ac = a.tbl === 'door_state' && acted.has(a.row_key), can = PROFILE.role === 'admin' || hasActed || !ac;
      return `<div class="hrow"><div class="hmeta">${esc(new Date(a.at).toLocaleString('et-EE'))} · <b>${esc(a.user_name || '–')}</b>${!$('hfP').value ? ' · ' + esc((PROJECTS.find(p => p.id === a.project_id) || {}).name || a.project_id || '') : ''}</div><div class="htx">${auditText(a, doorNr)}${ac ? ' <span class="hac">⚠ akteeritud</span>' : ''}</div>${a.restored_at ? `<div class="hres">↩ taastatud ${esc(new Date(a.restored_at).toLocaleString('et-EE'))} · ${esc(a.restored_by || '')}</div>` : (a.tbl === 'projects' && !a.old ? '' : `<button class="hbtn" data-r="${a.id}"${can ? '' : ' disabled title="Akteeritud ust taastab ainult administraator"'}>Taasta eelmine seis</button>`)}</div>`; }).join('') || '<div class="sub">Muudatusi pole.</div>';
    $('hList2').querySelectorAll('[data-r]').forEach(b => b.onclick = async () => {
      const a = rows.find(r => r.id === +b.dataset.r);
      if (a.tbl === 'door_state' && acted.has(a.row_key) && !confirm('Uks on juba akteeritud. Kas taastad ikkagi?')) return;
      if (!PIN_OK) { if (!await askPin('Muudatuse taastamine')) return; PIN_OK = true; }
      b.disabled = true;
      try { await rpc('restore_audit', { p_id: a.id }); toast('Taastatud'); if (P && a.project_id === PID) { try { await sync(); } catch (e) {} render(); } load(); }
      catch (e) { toast('Ei õnnestunud: ' + e.message); b.disabled = false; }
    });
  };
  ['hfP', 'hfT', 'hfD'].forEach(i => C.querySelector('#' + i).onchange = load); C.querySelector('#hfU').onchange = draw;
  load();
}
const menuItems = () => (CFG.MENU || []).filter(m => (!m.roles || m.roles.includes(PROFILE.role)) && (!m.perm || [].concat(m.perm).some(can)));
function openChat(o = {}) { screen('home'); applyTheme(); $('home').classList.add('schedv'); setNav('chat'); $('schedChat').innerHTML = ''; if (window.Chat) window.Chat.open($('sched'), o); else $('sched').innerHTML = '<div class="warn">Vestluse moodul ei laadinud.</div>'; }
function openOffers(id) { if (!can('offers')) return; $('schedChat').innerHTML = ''; screen('home'); applyTheme(); $('home').classList.add('schedv'); setNav('offers'); if (window.Offers) window.Offers.open($('sched'), id); else $('sched').innerHTML = '<div class="warn">Pakkumiste moodul ei laadinud.</div>'; }
function openDev() { if (PROFILE.role !== 'admin') return; $('schedChat').innerHTML = ''; screen('home'); applyTheme(); $('home').classList.add('schedv'); setNav('dev'); if (window.Arendus) window.Arendus.open($('sched')); else $('sched').innerHTML = '<div class="warn">Arenduse moodul ei laadinud.</div>'; }
function openSched(oid) { screen('home'); applyTheme(); $('home').classList.add('schedv'); setNav('sched'); if (oid) HOMEV = { v: 'obj', o: oid }; if (window.Graafik) window.Graafik.open($('sched'), oid || ''); else $('sched').innerHTML = '<div class="warn">Graafiku moodul ei laadinud.</div>'; }
function navCount(k) { if (k === 'chat') return window.Chat && window.Chat.unread || ''; if (!P) return ''; if (k === 'doors') return P.doors.filter(inHouse).length; if (k === 'front') { const n = P.doors.filter(d => inHouse(d) && isFront(d)).length; return n || ''; } return ''; }
function buildPnav() {
  const o = OBJS.find(x => x.id === PROJ.object_id);
  $('pCrumb').innerHTML = `<a href="#" class="pcback" data-cr="back" title="Tagasi projektidesse">${icon('back')}</a><a href="#" data-cr="obj">Osakonnad</a>${o ? `<i>/</i><a href="#" data-cr="o">${esc(o.name)}</a>` : ''}<i>/</i><b>${esc(PROJ.name || '')}</b>`;
  $('pCrumb').querySelectorAll('[data-cr]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.cr === 'obj') HOMEV = { v: 'obj', o: '' }; else HOMEV = { v: 'obj', o: o ? o.id : '' }; leaveProject(); });
  const its = menuItems(); let h = `<img src="logo-pastakas-light.svg" alt="Pastakas" class="navlogo" data-a="home"><a href="#" class="nback" data-a="home">${icon('back')}<span>Osakonnad${o ? ' · ' + esc(o.name) : ''}</span></a>`;
  its.forEach((m, i) => { if (m.sec) { if (its.slice(i + 1).some(x => !x.sec)) h += `<div class="nlab">${esc(m.sec)}</div>`; return; } h += `<a href="#" data-a="${esc(m.act)}" data-id="${esc(m.id)}"${m.id === 'plan' ? ' class="on"' : ''}>${icon(m.icon)}<span>${esc(m.id === 'front' && can('front_set') ? 'Määra aktiivne front' : m.label)}</span>${m.count ? `<i class="cnt" data-cnt="${esc(m.count)}"></i>` : ''}</a>`; });
  h += `<div class="nsp"></div><a href="#" data-a="theme">${icon('moon')}<span class="thl">${THEME.dark ? 'Hele' : 'Tume'}</span></a><a href="#" data-a="design">${icon('gear')}<span>Kujundus</span></a><div class="nuser"><b>${esc(PROFILE.name)}</b><span>${esc(ROLE_N[PROFILE.role] || '')}</span></div><a href="#" data-a="out">${icon('out')}<span>Logi välja</span></a>`;
  $('pnav').innerHTML = h;
  $('pnav').querySelectorAll('[data-a]').forEach(a => a.onclick = e => { e.preventDefault(); const f = PROJECT_ACTIONS[a.dataset.a]; if (f) f(); if (a.dataset.a === 'theme') a.querySelector('.thl').textContent = THEME.dark ? 'Hele' : 'Tume'; });
  if (document.body.classList.contains('nd')) {
    const mm = its.filter(m => !m.sec && !['plan', 'list', 'cal', 'tab'].includes(m.id));
    $('pmMenu').innerHTML = mm.map(m => `<button data-a="${esc(m.act)}">${icon(m.icon)} ${esc(m.id === 'front' && can('front_set') ? 'Määra aktiivne front' : m.label)}</button>`).join('') + (mm.length ? '<div class="msep"></div>' : '');
    $('pmMenu').querySelectorAll('[data-a]').forEach(b => b.onclick = () => { closeMenu(); PROJECT_ACTIONS[b.dataset.a](); });
  }
  $('ptab').innerHTML = [['plan', 'map', 'Plaan'], ['list', 'list', 'Uksed'], ['filters', 'filter', 'Filtrid'], ['cal', 'cal', 'Kalender'], ['more', 'more', 'Rohkem']].map(([a, i, l]) => `<a href="#" data-a="${a}"${a === 'filters' ? ' id="tFilt"' : ''}${a === 'plan' ? ' class="on"' : ''}>${icon(i)}<span>${l}</span></a>`).join('');
  $('ptab').querySelectorAll('[data-a]').forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); PROJECT_ACTIONS[a.dataset.a](); });
  navCounts();
}
function navCounts() { document.querySelectorAll('#pnav [data-cnt]').forEach(c => { c.textContent = navCount(c.dataset.cnt); }); const l = document.querySelector('#pnav [data-id=list]'); if (l) l.classList.toggle('on', $('side').classList.contains('open')); }
function projRing() {
  if (!P) return; let a = 0, t = 0, v = 0; const ds = P.doors.filter(inHouse);
  ds.forEach(d => { const r = ST[d.id]; const ks = compKeys(d); t += ks.length; if (r) a += ks.filter(k => (r.inst || {})[k]).length; if (state(d) === 2) v++; });
  const p = t ? Math.floor(a / t * 100) : 0;
  $('pRing').innerHTML = ringSvg(t ? p : null, 50); $('pRing').title = `${v} / ${ds.length} ust valmis · komponendid ${a} / ${t}`;
  let o = 0; ds.forEach(d => { if (state(d) === 1) o++; }); const n = ds.length || 1;
  $('phProg').innerHTML = `<span><b>${v}</b> / ${ds.length} valmis</span><i class="pbr"><i class="d" style="width:${v / n * 100}%"></i><i class="o" style="width:${o / n * 100}%"></i></i><b>${Math.round(v / n * 100)}%</b>`;
  $('phProg').title = `Osaliselt ${o} · komponendid paigaldatud ${a} / ${t}`;
  $('phSub').textContent = t ? `Komponendid ${a} / ${t}` : '';
}
// uste komponendid serverisse edenemise arvutuseks (ainult kui muutunud)
function syncDoorComps() {
  if (!P || !['admin', 'pm', 'installer'].includes(PROFILE.role)) return;
  const m = {}; P.doors.forEach(d => { m[d.id] = compKeys(d); });
  const old = PROJ.door_comps || {}, ok = Object.keys(m).length === Object.keys(old).length && Object.keys(m).every(k => Array.isArray(old[k]) && old[k].join('\u0001') === m[k].join('\u0001'));
  if (!ok) rpc('set_door_comps', { p_project: PID, p_comps: m }).then(() => { PROJ.door_comps = m; }).catch(e => console.warn('door_comps', e));
}
$('logoBtn').onclick = goHome;
$('bFrontSet').onclick = () => toggleFrontMode();
const shortFloor = n => { const m = String(n).match(/^(-?\d+)\.?\s*korrus/i); return m ? m[1] + '. korrus' : String(n).split(' (')[0]; };
const floorVisible = k => !HOUSES.size || P.doors.some(d => d.f === k && HOUSES.has(d.house));
function buildHouses() {
  let el = $('houses'); if (!el) { el = document.createElement('div'); el.id = 'houses'; el.className = 'seg hs'; $('floors').before(el); }
  const hs = [...new Set(P.doors.map(d => d.house).filter(Boolean))];
  HOUSES.clear();
  if (hs.length < 2) { el.style.display = 'none'; el.innerHTML = ''; [...$('floors').children].forEach(b => b.style.display = ''); return; }
  let saved = LS.get('house_' + PID, []); if (!Array.isArray(saved)) saved = saved ? [saved] : [];
  saved.filter(h => hs.includes(h)).forEach(h => HOUSES.add(h));
  el.style.display = ''; el.innerHTML = '';
  const pick = h => { if (!h) HOUSES.clear(); else HOUSES.has(h) ? HOUSES.delete(h) : HOUSES.add(h); if (HOUSES.size === hs.length) HOUSES.clear(); LS.set('house_' + PID, [...HOUSES]); buildHouses(); if (!floorVisible(cur)) cur = (P.floors.find(f => floorVisible(f.k)) || P.floors[0]).k; render(); };
  ['', ...hs].forEach(h => { const b = document.createElement('button'); b.textContent = h || 'Kõik majad'; b.classList.toggle('on', h ? HOUSES.has(h) : !HOUSES.size); b.onclick = () => pick(h); el.appendChild(b); });
  [...$('floors').children].forEach(b => b.style.display = floorVisible(b.dataset.k) ? '' : 'none');
}
function closeMenu() { $('menu').classList.remove('open'); }
$('bMenu').onclick = e => { e.stopPropagation(); $('menu').classList.toggle('open'); };
document.addEventListener('click', e => { if (!e.target.closest('.mwrap')) closeMenu(); });
$('bOut').onclick = () => { closeMenu(); logout(); };
$('bHome').onclick = () => { closeMenu(); goHome(); };
function setSide(on) { $('side').classList.toggle('open', on); $('bList').classList.toggle('act', on); if (on) list(); navCounts(); document.querySelectorAll('#ptab [data-a=list]').forEach(a => a.classList.toggle('on', on)); }
$('bList').onclick = () => setSide(!$('side').classList.contains('open'));
$('sX').onclick = () => setSide(false);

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
// päeviku push: kui uksele lisati kommentaar, probleem või foto, teavita projekti päevikut jälgijaid (server saadab)
function diaryPush(id, prev, rec) {
  try {
    const np = (rec.photos || []).filter(x => typeof x === 'string' && x.startsWith('sb:') && !(prev.photos || []).includes(x)).length;
    const parts = []; if (rec.prob && rec.prob !== prev.prob) parts.push('⚠ ' + rec.prob); if (rec.note && rec.note !== prev.note) parts.push(rec.note); if (np) parts.push(np === 1 ? 'lisas foto' : 'lisas ' + np + ' fotot');
    if (!parts.length) return; const d = byId[id];
    sbFetch('/functions/v1/push-send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ diary: { pid: PID, nr: d ? d.nr : id, text: parts.join(' · ') } }) }).catch(() => { });
  } catch (e) { }
}
async function sync() {
  if (syncing || !P) return; syncing = true;
  if (Date.now() - (sync.pt || 0) > 30000) { sync.pt = Date.now(); loadPos(); }
  try {
    for (const id of Object.keys(PEND)) {
      const sent = PEND[id], prev = SRV[id] || {}; const rec = await uploadPhotos(JSON.parse(JSON.stringify(sent)));
      const r = await (await sbFetch('/rest/v1/rpc/save_door', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_project: PID, p_door: id, p_rec: rec }) })).json();
      diaryPush(id, prev, rec);
      SRV[id] = JSON.parse(JSON.stringify(r.rec)); if (PEND[id] === sent) { delete PEND[id]; ST[id] = r.rec; } else { PEND[id].photos = (PEND[id].photos || []).map(x => sent.photos.indexOf(x) >= 0 ? rec.photos[sent.photos.indexOf(x)] : x); }
      SEQ = Math.max(SEQ, 0); persist();
    }
    const rows = await (await sbFetch('/rest/v1/door_state?select=door_id,rec,seq&project_id=eq.' + encodeURIComponent(PID) + '&seq=gt.' + SEQ + '&order=seq.asc&limit=1000')).json();
    let changed = false;
    rows.forEach(row => { SEQ = Math.max(SEQ, row.seq); SRV[row.door_id] = JSON.parse(JSON.stringify(row.rec)); if (!PEND[row.door_id]) { ST[row.door_id] = row.rec; changed = true; } });
    online = true; persist();
    if (changed && !$('dlg').classList.contains('open')) { renderFilters(); layout(); list(); }
    stat();
  } catch (e) { online = false; if (e.auth && !AUTH) showLogin('Logi uuesti sisse.'); console.warn(e); stat(); }
  syncing = false;
}
window.addEventListener('online', sync);
const rec = id => ST[id] || (ST[id] = { inst: {}, instTs: {}, act: {}, actTs: {}, who: '', prob: '', note: '', photos: [], deletedPhotos: [], ts: 0 });
function touch(id) {
  if (VIEW_AS) { stat(); render(); toast('Eelvaade – seda ei salvestata'); return; }
  if (!can('door_save')) { toast('Sul pole õigust uksi märkida'); return; }
  const r = rec(id); r.ts = Date.now(); if (!r.who && me()) r.who = me();
  PEND[id] = JSON.parse(JSON.stringify(r)); persist(); stat(); clearTimeout(touch.t); touch.t = setTimeout(sync, 800);
}

const compKeys = d => d.comps.map(c => c[0]);
function state(d) { const r = ST[d.id]; const ks = compKeys(d); if (!ks.length) return r && r.done ? 2 : 0; const n = r ? ks.filter(k => (r.inst || {})[k]).length : 0; return n === 0 ? 0 : (n === ks.length ? 2 : 1); }
function diff(d) { const r = ST[d.id]; if (!r) return false; return !!(r.prob && r.prob.trim()) || Object.values(r.act || {}).some(v => v && String(v).trim()); }
// aktiivne front = frondiks märgitud JA veel lõpetamata (või puudusega); valmis uks kukub välja, märge jääb ajalukku
const inFrontRaw = d => !!(ST[d.id] && ST[d.id].front);
const hasProb = d => !!(ST[d.id] && ST[d.id].prob && String(ST[d.id].prob).trim());
const isFront = d => inFrontRaw(d) && (state(d) < 2 || hasProb(d));
const norm = s => String(s || '').toLowerCase().replace(/[\s\-_.\/]/g, '');
const CFG = window.LP_CFG || {};
const F = new Set(); // sisselülitatud filtrite id-d (CFG.FILTERS)
const qv = () => norm($('q').value);
const anyFilter = () => F.size > 0 || !!qv();
const isMine = d => { const r = ST[d.id] || {}; const m = me(); return !!m && (r.who === m || Object.values(r.instWho || {}).includes(m) || r.probWho === m || r.noteWho === m); };
// lingi toon: komponendid CFG.TONE_FROM (kood + nimi), siis uksetüüp
const toneCache = new WeakMap();
function toneOf(d) {
  if (toneCache.has(d)) return toneCache.get(d);
  const src = (CFG.TONE_FROM || []).map(k => d.comps.filter(c => c[0] === k).map(c => (c[1] || '') + ' ' + (c[2] || '')).join(' ')).find(t => t.trim()) || (d.info || []).filter(([k]) => /tüüp/i.test(k)).map(x => x[1]).join(' ');
  const t = ((CFG.TONES || []).find(t => t.re.test(src)) || {}).id || '';
  toneCache.set(d, t); return t;
}
const FX = { state: d => state(d), isFront, diff: d => diff(d), mine: isMine, tone: toneOf,
  note: d => { const r = ST[d.id]; return !!(r && ((r.note || '').trim() || (r.prob || '').trim())); },
  photo: d => { const r = ST[d.id]; return !!(r && r.photos && r.photos.length); } };
const fdefs = () => (CFG.FILTERS || []).filter(f => f.id);
// ruuminimed (plaani PDF-ist) ja üürnikud projekti failis project.json: P.rooms {kood: {n, a}}, P.tenants {rendipind: nimi}
const roomName = c => { if (!c || !P || !P.rooms || !window.Ruumid) return ''; const r = P.rooms[window.Ruumid.key(c)]; return r ? r.n + (r.a ? ' ' + String(r.a).replace('.', ',') + ' m²' : '') : ''; };
function roomsTxt(d) { if (!window.Ruumid || !P || !P.rooms) return 'Ruumid ' + esc(d.rooms); const cs = window.Ruumid.roomCodes(d.rooms); return cs.map(c => c ? `<b>${esc(c)}</b> ${esc(roomName(c) || '')}`.trim() : 'õues / koridor').join(' ↔ '); }
const tenantOf = d => (P && P.tenants && d.rp != null && P.tenants[String(d.rp)]) || '';
const rpTxt = d => d.rp ? ' · ' + (String(d.rp).toLowerCase() === 'üld' ? 'üldpind' : 'rendipind ' + esc(d.rp)) + (tenantOf(d) ? ' <b>' + esc(tenantOf(d)) + '</b>' : '') : '';
function hayOf(d) { const r = ST[d.id] || {}; return norm([d.tag, d.rooms, ...(window.Ruumid ? window.Ruumid.roomCodes(d.rooms).map(roomName) : []), tenantOf(d), ...d.comps.map(c => c[1] + ' ' + (c[2] || '')), ...Object.values(r.act || {})].join(' ')); }
// otsing: ainult number = ukse number täpselt, muu tekst = tähis, ruum, ruumi nimi, üürnik, tooted
function qHit(d, q) {
  if (/^\d+$/.test(q)) return String(d.nr) === q;
  return hayOf(d).includes(q);
}
let QI = 0, QT = 0;
function qJump(step) {
  const q = qv(); if (!q) return;
  const all = P.doors.filter(d => inHouse(d) && d.f != null && matches(d)).sort((a, b) => (a.f === cur ? 0 : 1) - (b.f === cur ? 0 : 1));
  if (!all.length) { toast('Ei leitud: ' + $('q').value); return; }
  QI = step ? (QI + 1) % all.length : 0; const d = all[QI];
  const go = () => { setZoom(Math.max(zoom, 3)); focusMk(d.id); const m = mks.querySelector(`.mk[data-id="${CSS.escape(d.id)}"]`); if (m) { m.classList.remove('hit'); void m.offsetWidth; m.classList.add('hit'); } };
  if (d.f !== cur) { cur = d.f; render(); setTimeout(go, 500); } else go();
  if (all.length > 1) toast(`${QI + 1} / ${all.length}: uks ${d.nr} · Enter = järgmine`);
}
function matches(d) {
  const q = qv(); if (q && !qHit(d, q)) return false;
  if (!F.size) return true;
  return fdefs().some(f => F.has(f.id) && f.test(d, FX));
}
const ST_IC = { all: '', s0: '<i class="sic s0"></i>', s1: '<i class="sic s1"></i>', s2: '<i class="sic s2"></i>', prob: '<i class="sic pr"></i>' };
function phCount() { const el = $('phCnt'); if (!el || !P) return; const ds = floorDoors(), n = ds.filter(matches).length;
  const oth = qv() ? P.doors.filter(d => inHouse(d) && d.f != null && d.f !== cur && matches(d)) : [];
  el.innerHTML = (anyFilter() ? `Kuvatud ${n} / ${ds.length} ust` : `${ds.length} ust`) + (oth.length ? ` · <a href="#" id="qOth">veel ${oth.length} teisel korrusel</a>` : '');
  const a = $('qOth'); if (a) a.onclick = e => { e.preventDefault(); QI = -1; cur = oth[0].f; render(); setTimeout(() => qJump(1), 50); }; }
function renderFilters() {
  const pool = P.doors.filter(d => inHouse(d)), defs = (CFG.FILTERS || []).filter(f => !f.group);
  const cnt = f => pool.filter(d => f.test(d, FX)).length;
  const st = defs.filter(f => f.g === 'st');
  $('phSt').innerHTML = `<button class="stb${anyFilter() ? '' : ' on'}" data-st="" title="Eemalda filtrid">Kõik <b>${pool.length}</b></button>` + st.map(f => `<button class="stb${F.has(f.id) ? ' on' : ''}" data-st="${esc(f.id)}">${ST_IC[f.id] || ''}${esc(f.label)} <b>${cnt(f)}</b></button>`).join('');
  $('phSt').querySelectorAll('[data-st]').forEach(b => b.onclick = () => { const k = b.dataset.st; if (!k) { F.clear(); $('q').value = ''; } else F.has(k) ? F.delete(k) : F.add(k); applyF(); });
  const qk = defs.filter(f => f.quick);
  $('qBtns').innerHTML = qk.map(f => { const n = cnt(f); return `<button class="qb${F.has(f.id) ? ' on' : ''}" data-qf="${esc(f.id)}" title="${esc(f.label)} (${n})"><svg class="ico" viewBox="0 0 24 24">${f.icon}</svg>${n ? `<i>${n}</i>` : ''}</button>`; }).join('');
  $('qBtns').querySelectorAll('[data-qf]').forEach(b => b.onclick = () => { const k = b.dataset.qf; F.has(k) ? F.delete(k) : F.add(k); applyF(); });
  const ex = defs.filter(f => f.g !== 'st' && !f.quick), on = ex.filter(f => F.has(f.id)), off = ex.filter(f => !F.has(f.id) && !(f.hideEmpty && !cnt(f)));
  const kv = f => f.kv ? `${esc(f.kv[0])}: <b>${esc(f.kv[1])}</b>` : `<b>${esc(f.label)}</b>`;
  $('fbar').innerHTML = on.map(f => `<span class="fkc">${kv(f)}<button class="fkx" data-x="${esc(f.id)}" title="Eemalda">✕</button></span>`).join('') +
    (off.length ? `<span class="fadd"><button class="fab" id="fAdd">+ Filter</button><div class="fdd" id="fDd">${off.map(f => `<button data-f="${esc(f.id)}"><span>${esc(f.kv ? f.kv[0] + ': ' + f.kv[1] : f.label)}</span><b>${cnt(f)}</b></button>`).join('')}</div></span>` : '');
  $('fbar').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { F.delete(b.dataset.x); applyF(); });
  $('fbar').querySelectorAll('.fdd [data-f]').forEach(b => b.onclick = () => { const k = b.dataset.f; if (k === 'front' && !P.doors.some(isFront)) { toast('Aktiivset fronti pole veel määratud.'); return; } F.add(k); applyF(); });
  const fa = $('fAdd'); if (fa) fa.onclick = e => { e.stopPropagation(); const d = $('fDd'), r = fa.getBoundingClientRect(); d.style.top = (r.bottom + 4) + 'px'; d.style.left = Math.max(8, Math.min(r.left, innerWidth - 236)) + 'px'; d.classList.toggle('open'); };
  const tb = $('tFilt'); if (tb) tb.dataset.n = F.size || '';
  phCount();
}
document.addEventListener('click', e => { const d = document.getElementById('fDd'); if (d && !e.target.closest('.fadd')) d.classList.remove('open'); });
function applyF() { renderFilters(); layout(); list(); }

// ---------- plaan ----------
const img = $('img'), plan = $('plan'), pb = $('pb'), mks = $('mks'), svg = $('svg');
const fitW = () => pb.clientWidth - 2;
// pikk vajutus märgib ukse valmis; katkeb, kui suumitakse, keritakse, liigutatakse või tuleb teine sõrm
let HOLDX = null; const holdStop = () => { if (HOLDX) { HOLDX(); HOLDX = null; } };
// väikseim suum: kogu plaan mahub kasti (nii laiuses kui kõrguses)
const minZ = () => img.naturalWidth ? Math.min(1, (pb.clientHeight - 2) / (fitW() * img.naturalHeight / img.naturalWidth)) : 1;
function setZoom(z, cx, cy) {
  holdStop(); const old = zoom; zoom = Math.max(minZ(), Math.min(8, z));
  const sx = pb.scrollLeft, sy = pb.scrollTop; plan.style.width = (fitW() * zoom) + 'px';
  if (cx != null) { const k = zoom / old; pb.scrollLeft = (sx + cx) * k - cx; pb.scrollTop = (sy + cy) * k - cy; }
  layout();
}
$('zIn').onclick = () => setZoom(zoom * 1.4, pb.clientWidth / 2, pb.clientHeight / 2);
$('zOut').onclick = () => setZoom(zoom / 1.4, pb.clientWidth / 2, pb.clientHeight / 2);
$('zFit').onclick = () => { setZoom(minZ()); pb.scrollLeft = 0; pb.scrollTop = 0; };
$('z3d').onclick = () => window.Ruum3D && Ruum3D.open();
pb.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); const r = pb.getBoundingClientRect(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
// kahe sõrmega suumimine telefonis
let pinch = null;
pb.addEventListener('scroll', holdStop, { passive: true });
pb.addEventListener('touchstart', e => { if (e.touches.length > 1) holdStop(); if (e.touches.length === 2) { const [a, b] = e.touches; const r = pb.getBoundingClientRect(); pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: zoom, cx: (a.clientX + b.clientX) / 2 - r.left, cy: (a.clientY + b.clientY) / 2 - r.top }; } }, { passive: true });
pb.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { e.preventDefault(); const [a, b] = e.touches; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); const nz = pinch.z * d / pinch.d; if (Math.abs(nz - zoom) / zoom > 0.04) setZoom(nz, pinch.cx, pinch.cy); } }, { passive: false });
pb.addEventListener('touchend', () => { pinch = null; });
// hiirega lohistamine (pan): rulliku vajutus või vasak nupp plaani tühjal kohal
let pan = null;
pb.addEventListener('mousedown', e => {
  const mid = e.button === 1, left = e.button === 0 && !e.target.closest('.mk,.zoom,button,a,input') && !(MOVE_MODE && e.target.closest('.anc'));
  if (!mid && !left) return;
  if (mid) e.preventDefault();
  pan = { x: e.clientX, y: e.clientY, sl: pb.scrollLeft, st: pb.scrollTop, moved: false, mid };
  if (mid) pb.classList.add('panning');
});
window.addEventListener('mousemove', e => {
  if (!pan) return;
  const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
  if (!pan.moved && Math.hypot(dx, dy) < 4) return;
  pan.moved = true; pb.classList.add('panning');
  pb.scrollLeft = pan.sl - dx; pb.scrollTop = pan.st - dy; e.preventDefault();
});
window.addEventListener('mouseup', () => { if (pan) { pb.classList.remove('panning'); pan = null; } });
pb.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
window.addEventListener('resize', () => setZoom(zoom));

const HOUSES = new Set();
const inHouse = d => !HOUSES.size || HOUSES.has(d.house);
const floorDoors = () => P.doors.filter(d => d.f === cur && inHouse(d));
function render() {
  [...$('floors').children].forEach(b => b.classList.toggle('on', b.dataset.k === cur));
  const f = P.floors.find(x => x.k === cur);
  img.onload = () => { if (!render.done && img.naturalWidth) { render.done = 1; zoom = minZ(); } setZoom(zoom); }; fileUrlAsync(f.img).then(u => { img.src = u; }).catch(e => { $('stat').textContent = 'Plaani ei saanud laadida: ' + e.message; });
  renderFilters(); list(); stat();
}
function stat() {
  if (!P) return;
  const ds = floorDoors(); let v = 0, o = 0, a = 0, t = 0;
  ds.forEach(d => { const s = state(d); if (s === 2) v++; else if (s === 1) o++; const r = ST[d.id]; const ks = compKeys(d); t += ks.length; if (r) a += ks.filter(k => (r.inst || {})[k]).length; });
  projRing(); navCounts();
  const np = Object.keys(PEND).length;
  $('stat').textContent = '';
  const sy = $('phSync'); sy.className = 'phsync ' + (!online ? 'off' : np ? 'pend' : 'ok'); sy.innerHTML = `<i></i><span>${!online ? 'Võrguühenduseta' + (np ? ' · saatmata ' + np : '') : np ? 'Saatmata ' + np : 'Sünkroonis'}</span>`; sy.title = `Sellel korrusel ${v}/${ds.length} valmis · osaliselt ${o} · komponendid ${a}/${t}`;
  phCount();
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
    hm += `<div class="anc${dim ? ' dim' : ''}${d.x0 != null ? ' moved' : ''}" data-id="${esc(d.id)}" style="left:${p.ax}px;top:${p.ay}px"></div><div class="mk s${s}${diff(d) ? ' diff' : ''}${d.how === 'approx' ? ' approx' : ''}${selId === d.id ? ' sel' : ''}${dim ? ' dim' : ''}" data-id="${esc(d.id)}" title="${esc(d.tag + ' · ' + d.rooms)}" style="left:${p.x}px;top:${p.y}px;height:${h}px;min-width:${h}px;font-size:${fs}px${sh ? ';box-shadow:' + sh : ''}">${esc(d.nr)}${toneOf(d) ? `<span class="tn tn-${toneOf(d)}"></span>` : ''}</div>`;
  });
  svg.innerHTML = sv; mks.innerHTML = hm;
  if (window.Ruum3D) { Ruum3D.sync(); Ruum3D.repaint(); }
  if (MOVE_MODE) { mks.querySelectorAll('.mk,.anc').forEach(m => { m.onpointerdown = startDrag; }); return; }
  mks.querySelectorAll('.mk').forEach(m => { if (FRONT_MODE) { m.classList.toggle('fsel', FSEL.has(m.dataset.id)); m.onclick = () => { const i = m.dataset.id; FSEL.has(i) ? FSEL.delete(i) : FSEL.add(i); m.classList.toggle('fsel', FSEL.has(i)); frontBar(); }; } else holdify(m, m.dataset.id, () => openCard(m.dataset.id)); });
}

// ---------- nimekiri ----------
$('q').oninput = () => { applyF(); clearTimeout(QT); QT = setTimeout(() => { const q = qv(); if (q && P.doors.filter(d => inHouse(d) && d.f != null && matches(d)).length === 1) qJump(0); }, 450); };
$('q').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); qJump(1); } };
function list() {
  if (!P) return;
  const col = ['#d32f2f', '#f9a825', '#2e7d32'], af = anyFilter();
  const onFloor = d => inHouse(d) && (d.f === cur || (d.f == null && cur === P.floors[0].k));
  const ds = P.doors.filter(d => onFloor(d) && (!af || matches(d)));
  const fname = (P.floors.find(f => f.k === cur) || {}).n || '';
  $('sTitle').textContent = shortFloor(fname) + ' · ' + ds.length + ' ust';
  let other = '';
  if (af) { const o = {}; P.doors.forEach(d => { if (inHouse(d) && !onFloor(d) && d.f && matches(d)) o[d.f] = (o[d.f] || 0) + 1; }); const ks = Object.keys(o); if (ks.length) other = `<div class="lhead">Teistel korrustel: ${ks.map(k => `<a href="#" data-fl="${esc(k)}">${esc(shortFloor((P.floors.find(f => f.k === k) || {}).n || k))} (${o[k]})</a>`).join(' · ')}</div>`; }
  $('list').innerHTML = (af ? `<div class="lhead">Filtriga leitud ${ds.length}</div>` : '') + ds.map(d => `<div class="row${selId === d.id ? ' sel' : ''}${isFront(d) ? ' fr' : ''}" data-id="${esc(d.id)}"><span class="n" style="background:${col[state(d)]}">${esc(d.nr)}</span><span><span class="t">${esc(d.tag)}</span> <span class="r">${esc(d.rooms)}</span>${d.f == null ? ' <span class="nomk">plaanil märkimata</span>' : ''}${ST[d.id] && ST[d.id].who ? ' <span class="r">· ' + esc(ST[d.id].who) + '</span>' : ''}</span></div>`).join('') + other;
  $('list').querySelectorAll('.row').forEach(r => holdify(r, r.dataset.id, () => { const d = byId[r.dataset.id]; if (innerWidth < 900) setSide(false); focusMk(d.id); openCard(d.id); }));
  $('list').querySelectorAll('[data-fl]').forEach(a => a.onclick = e => { e.preventDefault(); cur = a.dataset.fl; render(); });
}
// pikk vajutus (1,5 s) = uks valmis
function holdify(el, id, tap) {
  let t = null, fired = false, moved = false, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(t); t = null; el.classList.remove('hold'); };
  el.addEventListener('pointerdown', e => {
    if (e.button > 0 || pinch || (e.pointerType === 'touch' && !e.isPrimary)) return; fired = moved = false; sx = e.clientX; sy = e.clientY;
    HOLDX = () => { moved = true; cancel(); };
    const hc = setTimeout(() => { if (t) el.classList.add('hold'); }, 180);
    t = setTimeout(() => { const ok = el.isConnected && !pinch && !moved; clearTimeout(hc); cancel(); HOLDX = null; if (ok) { fired = true; quickDone(id); } }, 1500);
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
// telefoni „tagasi“ sulgeb ukse kaardi (ja akna), mitte ei lahku projektist
let POPC = false;
window.addEventListener('popstate', ev => {
  if (!$('dlg').classList.contains('open') && !($('dlg2') && $('dlg2').classList.contains('open')) && $('app').style.display !== 'none' && !(ev.state && ev.state.lpproj)) { const o = PROJ && OBJS.find(x => x.id === PROJ.object_id); HOMEV = { v: 'obj', o: o && PROFILE.role !== 'builder' ? o.id : '' }; goHome(); return; }
  if ($('dlg2') && $('dlg2').classList.contains('open')) { $('dlg2').classList.remove('open'); if ($('dlg').classList.contains('open')) history.pushState({ lpcard: 1 }, ''); return; } if ($('dlg').classList.contains('open')) { POPC = true; closeCard(); POPC = false; } });
function closeCard() { if (!POPC && history.state && history.state.lpcard) history.back(); $('dlg').classList.remove('open', 'side'); document.body.classList.remove('cardopen'); selId = null; renderFilters(); layout(); list(); stat(); }
const blobCache = {};
const photoSrc = p => p.startsWith('data:') ? p : (blobCache[p] || '');
async function loadPhoto(p) {
  if (p.startsWith('data:') || blobCache[p]) return;
  try { const r = await sbFetch('/storage/v1/object/authenticated/photos/' + p.replace(/^sb:/, '')); blobCache[p] = URL.createObjectURL(await r.blob()); } catch (e) { }
}
const unlocked = {};
// kui lehte on telefonis sõrmedega suurendatud, too vaade tagasi tavasuurusesse, et kaart mahuks ekraanile
function resetPageZoom() {
  const vv = window.visualViewport; if (!vv || vv.scale <= 1.01) return;
  const m = document.querySelector('meta[name=viewport]'), old = m.content;
  m.content = 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover'; setTimeout(() => { m.content = old; }, 500);
}
function openCard(id) {
  resetPageZoom();
  if (!(history.state && history.state.lpcard)) history.pushState({ lpcard: 1 }, '');
  selId = id; const d = byId[id]; const r = ST[id] || { inst: {}, act: {}, photos: [] };
  const locked = state(d) === 2 && !unlocked[id], dis = locked ? ' disabled' : '';
  const q = qv(), hit = v => q && norm(v).includes(q);
  const opts = sel => '<option value="">–</option>' + (P.installers || []).map(n => `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('') + (sel && !(P.installers || []).includes(sel) ? `<option selected>${esc(sel)}</option>` : '');
  const ND = document.body.classList.contains('nd'), st = state(d), SC = (CFG.STATUS || [])[st] || {};
  const ic = n => `<svg class="ico" viewBox="0 0 24 24">${(CFG.ICONS || {})[n] || ''}</svg>`;
  let h;
  if (ND) {
    const tn = (CFG.TONES || []).find(t => t.id === toneOf(d)), ni = d.comps.filter(([k]) => (r.inst || {})[k]).length;
    h = `<div class="dhd"><div class="dh1"><b>${esc(d.tag)} · nr ${esc(d.nr)}</b><span class="stp s${st}">${esc(SC.label || '')}</span><button class="xcl" id="xcl" title="Sulge">${ic('close')}</button></div>
      <div class="sub">${roomsTxt(d)}${d.kor ? ' · ' + esc(d.kor) : ''}${d.house ? ' · ' + esc(d.house) : ''}${rpTxt(d)}${d.f == null ? ' · <b>plaanil märkimata</b>' : ''}${d.how === 'approx' ? ' · <b>asukoht ligikaudne</b>' : ''}</div>
      <div class="dtags">${tn ? `<span class="dtag"><span class="d tn-${tn.id}"></span>${esc(tn.label)}</span>` : ''}${isFront(d) ? '<span class="dtag fr">● Aktiivne front</span>' : ''}${d.pass ? `<span class="dtag">Läbipääs ${d.pass}p</span>` : ''}${d.comps.length ? `<span class="dtag">${ni} / ${d.comps.length} toodet</span>` : ''}</div></div><div class="dbd">`;
  } else h = `<button class="xcl" id="xcl">✕</button><h2>${esc(d.tag)} · nr ${esc(d.nr)}${isFront(d) ? ' <span class="frtag">aktiivne front</span>' : ''}</h2><div class="sub">${roomsTxt(d)} · ${esc(d.kor)}${rpTxt(d)}${d.f == null ? ' · <b>plaanil märkimata</b>' : ''}${d.how === 'approx' ? ' · <b>asukoht ligikaudne</b>' : ''}</div>`;
  if (locked) h += `<div class="lockb">🔒 Uks on valmis – muutmiseks <button id="unl">sisesta PIN</button></div>`;
  if (d.comps.length && ND) {
    h += `<div class="dsec">Tooted<span class="sp"></span>${locked ? '' : '<button class="lnkb" id="allBtn">Märgi kõik paigaldatuks</button>'}</div>`;
    d.comps.forEach(([k, v, nm], i) => { const dt = (r.inst || {})[k] || '', av = (r.act || {})[k] || ''; h += `<div class="prod${av ? ' open' : ''}"><div class="ptx"><div class="pk">${esc(k)}</div><div class="pc"><span${hit(v) ? ' class="hit"' : ''}>${esc(v)}</span><button class="cp" data-cp="${esc(v)}" title="Kopeeri kood">${ic('copy')}</button><button class="cp" data-ed="${i}" title="Tegelik toode erineb">${ic('edit')}</button></div>${nm ? `<div class="pn">${esc(nm)}</div>` : ''}<input type="text" class="real" data-act="${i}" value="${esc(av)}" placeholder="Tegelik toode (tühi = sama)"${dis}></div><label class="ck"><span class="dt">${dt ? esc(fmtD(dt)) : ''}</span><input type="checkbox" data-inst="${i}" ${dt ? 'checked' : ''}${dis}><span class="bx">${ic('ok')}</span></label></div>`; });
  } else if (d.comps.length) {
    h += `<table class="ct"><tr><th>Komponent</th><th>Planeeritud</th><th>Tegelik (tühi = sama)</th><th>Paig.</th></tr>`;
    d.comps.forEach(([k, v, nm], i) => { const dt = (r.inst || {})[k] || ''; h += `<tr><td>${esc(k)}</td><td><b${hit(v) ? ' class="hit"' : ''}>${esc(v)}</b>${nm ? `<div class="r">${esc(nm)}</div>` : ''}</td><td><input type="text" data-act="${i}" value="${esc((r.act || {})[k] || '')}"${dis}></td><td><label class="ck"><input type="checkbox" data-inst="${i}" ${dt ? 'checked' : ''}${dis}><span class="dt">${dt ? esc(fmtD(dt)) : ''}</span></label></td></tr>`; });
    h += `</table>${locked ? '' : '<div class="act" style="justify-content:flex-start"><button id="allBtn">Märgi kõik paigaldatuks (täna)</button></div>'}`;
  } else h += `<div class="warn">Lukustuse komponente spetsis pole (nt tõstuks / lükanduks). <label><input type="checkbox" id="doneC" ${r.done ? 'checked' : ''}${dis}> Uks valmis</label></div>`;
  if (ND) h += '<div class="dsec">Pildid</div>';
  h += `<div class="phb"><label class="cam">📷 Tee pilt<input type="file" id="fCam" accept="image/*" capture="environment" hidden></label><label class="gal">Lisa galeriist<input type="file" id="fPh" accept="image/*" multiple hidden></label></div><div class="ph" id="phs"></div>`;
  h += `<div class="f"><label>Paigaldaja</label><div><b>${esc(r.who || me())}</b>${r.who && r.who !== me() ? ' <span class="r">(sina: ' + esc(me()) + ')</span>' : ''}</div><label>Probleem / vajab tähelepanu</label><textarea id="fProb" rows="2">${esc(r.prob || '')}</textarea><label>Märkus</label><textarea id="fNote" rows="2">${esc(r.note || '')}</textarea></div>`;
  const chkH = d.chk && d.chk !== 'OK' ? `<details class="chkn"><summary>Projekti märkus (kontrollida)</summary><div>${esc(d.chk)}</div></details>` : '';
  if (ND) h += `<div class="dsec">Ukse info</div><table class="dinfo">${d.info.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>${chkH}</div><div class="dft"><button id="cls2">Sulge</button><button id="cls" class="okb">Kinnita</button></div>`;
  else {
  h += `<table style="margin-top:10px">${d.info.map(([a, b]) => `<tr><th style="width:150px">${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</table>`;
  h += chkH + `<div class="act"><button id="cls" class="okb">Kinnita</button></div>`; }
  $('card').innerHTML = h; $('card').classList.toggle('dcard', ND); $('dlg').classList.add('open'); $('dlg').classList.toggle('side', ND); document.body.classList.toggle('cardopen', ND);
  const C = $('card');
  if (!can('door_actual')) C.querySelectorAll('[data-ed]').forEach(b => b.remove());
  if (!can('photo_add')) C.querySelectorAll('.phb label').forEach(l => l.remove());
  if (d.x0 != null && can('door_move')) { const t = C.querySelector('.dft,.act'); if (t) { t.insertAdjacentHTML('afterbegin', '<button id="rpos" title="Märgis on plaanil liigutatud">↺ Algne asukoht</button>'); C.querySelector('#rpos').onclick = () => { closeCard(); resetPos(id); }; } }
  if (!can('door_save') || VIEW_AS) { C.querySelectorAll('input,textarea,select').forEach(x => x.disabled = true); C.insertAdjacentHTML('afterbegin', `<div class="rob">${VIEW_AS ? 'Eelvaade – muudatusi ei salvestata' : 'Sul on ainult vaatamise õigus'}</div>`); }
  C.querySelectorAll('[data-cp]').forEach(b => b.onclick = e => { e.preventDefault(); const v = b.dataset.cp; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast('Kopeeritud: ' + v)).catch(() => toast(v)); });
  C.querySelectorAll('[data-ed]').forEach(b => b.onclick = e => { e.preventDefault(); const p = b.closest('.prod'); p.classList.toggle('open'); const i = p.querySelector('.real'); if (p.classList.contains('open')) i.focus(); });
  const c2 = C.querySelector('#cls2'); if (c2) c2.onclick = () => closeCard();
  const un = C.querySelector('#unl'); if (un) un.onclick = async () => { if (await askPin('Valmis ukse muutmine')) { unlocked[id] = true; openCard(id); } };
  C.querySelectorAll('[data-inst]').forEach(c => c.onchange = () => { const k = d.comps[+c.dataset.inst][0]; const rr = rec(id); rr.inst = rr.inst || {}; rr.instTs = rr.instTs || {}; rr.instWho = rr.instWho || {}; if (c.checked) { rr.inst[k] = today(); rr.instWho[k] = me(); } else { delete rr.inst[k]; delete rr.instWho[k]; } rr.instTs[k] = Date.now(); c.parentNode.querySelector('.dt').textContent = rr.inst[k] ? fmtD(rr.inst[k]) : ''; touch(id); });
  C.querySelectorAll('[data-act]').forEach(c => c.onchange = () => { const k = d.comps[+c.dataset.act][0]; const rr = rec(id); rr.act = rr.act || {}; rr.actTs = rr.actTs || {}; if (c.value.trim()) rr.act[k] = c.value.trim(); else delete rr.act[k]; rr.actTs[k] = Date.now(); rr.actDate = today(); rr.actWho = me(); touch(id); });
  const ab = C.querySelector('#allBtn'); if (ab) ab.onclick = () => { const rr = rec(id); rr.inst = rr.inst || {}; rr.instTs = rr.instTs || {}; rr.instWho = rr.instWho || {}; d.comps.forEach(([k]) => { if (!rr.inst[k]) { rr.inst[k] = today(); rr.instTs[k] = Date.now(); rr.instWho[k] = me(); } }); touch(id); unlocked[id] = true; openCard(id); };
  const dc = C.querySelector('#doneC'); if (dc) dc.onchange = () => { const rr = rec(id); rr.done = dc.checked ? today() : ''; rr.doneWho = me(); touch(id); };
  C.querySelector('#fProb').onchange = e => { const rr = rec(id); rr.prob = e.target.value; rr.probDate = today(); rr.probWho = me(); touch(id); };
  C.querySelector('#fNote').onchange = e => { const rr = rec(id); rr.note = e.target.value; rr.noteDate = today(); rr.noteWho = me(); touch(id); };
  const addPh = async e => { const rr = rec(id); rr.photos = rr.photos || []; rr.photoDates = rr.photoDates || {}; for (const f of e.target.files) { try { rr.photos.push(await shrink(f)); rr.photoDate = today(); rr.photoWho = me(); } catch (er) { } } e.target.value = ''; touch(id); phs(); };
  C.querySelectorAll('#fCam,#fPh').forEach(x => x.onchange = addPh);
  const close = () => { delete unlocked[id]; closeCard(); };
  C.querySelector('#xcl').onclick = close;
  C.querySelector('#cls').onclick = () => { const b = C.querySelector('#cls'); b.classList.add('saved'); b.textContent = 'Salvestatud ✓'; setTimeout(close, 450); };
  async function phs() {
    const rr = ST[id], el = C.querySelector('#phs'), lk = state(d) === 2 && !unlocked[id];
    await Promise.all((rr && rr.photos || []).map(loadPhoto));
    el.innerHTML = (rr && rr.photos || []).map((p, i) => `<div><a href="${esc(photoSrc(p))}" target="_blank"><img src="${esc(photoSrc(p))}"></a>${lk || !can('photo_del') ? '' : `<b data-i="${i}">×</b>`}</div>`).join('');
    el.querySelectorAll('b').forEach(b => b.onclick = () => { if (!confirm('Kustuta pilt?')) return; const rr = ST[id]; const [x] = rr.photos.splice(+b.dataset.i, 1); if (!x.startsWith('data:')) (rr.deletedPhotos = rr.deletedPhotos || []).push(x); touch(id); phs(); });
  }
  phs(); layout(); list();
}
function shrink(f) { return new Promise((res, rej) => { const u = URL.createObjectURL(f); const im = new Image(); im.onload = () => { const s = Math.min(1, 1280 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', 0.72)); }; im.onerror = rej; im.src = u; }); }

// ---------- paigalduste tabel ----------
$('dlg2').onclick = e => { if (e.target === $('dlg2')) $('dlg2').classList.remove('open'); };
$('bExp').onclick = () => $('bTab').click();
$('bTab').onclick = () => { closeMenu();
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
  $('card2').innerHTML = `<h2>Päevaraport ${esc(fmtD(iso))}</h2><div class="calh"><button id="bk_">‹ kalender</button><select id="rw">${['', ...new Set(Object.values(ST).flatMap(r => [r.who, ...Object.values(r.instWho || {})]).filter(Boolean))].map(n => `<option value="${esc(n)}"${n === who ? ' selected' : ''}>${n ? esc(n) : 'Kõik paigaldajad'}</option>`).join('')}</select></div><pre class="rep" id="rep">${esc(txt)}</pre><div class="act"><button id="shr">Jaga</button><button id="cpr">Kopeeri</button><button id="c2">Sulge</button></div>`;
  $('bk_').onclick = showCal; $('rw').onchange = e => showDay(iso, e.target.value);
  $('cpr').onclick = async () => { try { await navigator.clipboard.writeText(txt); } catch (e) { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } $('cpr').textContent = 'Kopeeritud ✓'; };
  $('shr').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: P.name + ' ' + fmtD(iso), text: P.name + '\n' + txt }); } catch (e) { } } else $('cpr').click(); };
  $('c2').onclick = () => $('dlg2').classList.remove('open');
}

// ---------- projektijuhi tööriistad ----------
let FRONT_MODE = false; const FSEL = new Set();
// ---------- uksemärgise liigutamine (õigus door_move; asukoht tabelis door_pos, algne jääb d.x0/d.y0) ----------
let MOVE_MODE = false, DRAG = null;
function toggleMove() { if (!can('door_move') || !P) return; if (FRONT_MODE) toggleFrontMode(); MOVE_MODE = !MOVE_MODE; document.body.classList.toggle('movemode', MOVE_MODE); if ($('dlg').classList.contains('open')) closeCard(); moveBar(); layout(); }
function moveBar() {
  const b = $('frontBar'); if (!MOVE_MODE) { if (!FRONT_MODE) b.style.display = 'none'; return; }
  b.style.display = 'flex';
  b.innerHTML = `✥ <span>Märgiste liigutamine: lohista ukse punkti või numbrit õigesse kohta. Salvestub kohe, algne asukoht jääb alles.</span><span style="flex:1"></span><button class="pmb" id="mvDone">Valmis</button>`;
  $('mvDone').onclick = toggleMove;
}
async function loadPos() {
  if (!P) return; let rows; try { rows = await rest('door_pos?select=door_id,x,y&project_id=eq.' + encodeURIComponent(PID)) || []; } catch (e) { return; }
  if (DRAG) return; const m = Object.fromEntries(rows.map(r => [r.door_id, r])); let ch = false;
  P.doors.forEach(d => { const r = m[d.id];
    if (r) { if (d.x0 == null) { d.x0 = d.x; d.y0 = d.y; } if (d.x !== +r.x || d.y !== +r.y) { d.x = +r.x; d.y = +r.y; ch = true; } }
    else if (d.x0 != null) { d.x = d.x0; d.y = d.y0; delete d.x0; delete d.y0; ch = true; } });
  if (ch) layout();
}
function startDrag(e) {
  if (!MOVE_MODE) return; e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget, id = el.dataset.id; if (!byId[id]) return;
  const sel = c => mks.querySelector(`${c}[data-id="${CSS.escape(id)}"]`);
  DRAG = { id, sx: e.clientX, sy: e.clientY, moved: false, anc: sel('.anc'), mk: sel('.mk') };
  try { el.setPointerCapture(e.pointerId); } catch (er) { }
  el.onpointermove = moveDrag; el.onpointerup = el.onpointercancel = endDrag;
}
function moveDrag(e) {
  const g = DRAG; if (!g) return;
  if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 4) return; g.moved = true;
  const r = img.getBoundingClientRect(), x = Math.max(0, Math.min(r.width, e.clientX - r.left)), y = Math.max(0, Math.min(r.height, e.clientY - r.top));
  g.x = x / r.width * 100; g.y = y / r.height * 100;
  const sx = img.clientWidth / r.width, px = x * sx, py = y * sx;
  if (g.anc) { g.anc.style.left = px + 'px'; g.anc.style.top = py + 'px'; g.anc.classList.add('drag'); }
  if (g.mk) { g.mk.style.left = px + 'px'; g.mk.style.top = (py - (g.mk.offsetHeight || 24) - 6) + 'px'; }
  svg.innerHTML = '';
}
async function endDrag(e) {
  const el = e.currentTarget; el.onpointermove = el.onpointerup = el.onpointercancel = null;
  const g = DRAG; DRAG = null; if (!g || !g.moved) { layout(); return; }
  const d = byId[g.id]; if (d.x0 == null) { d.x0 = d.x; d.y0 = d.y; }
  d.x = Math.round(g.x * 1000) / 1000; d.y = Math.round(g.y * 1000) / 1000; layout();
  try { await rest('door_pos?on_conflict=project_id,door_id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: JSON.stringify({ project_id: PID, door_id: d.id, x: d.x, y: d.y, updated_by: me(), updated_at: new Date().toISOString() }) }); toast('Uks ' + d.nr + ': asukoht salvestatud'); }
  catch (er) { toast('Ei salvestunud: ' + er.message); loadPos(); }
}
async function resetPos(id) {
  const d = byId[id]; if (!d || d.x0 == null) return; if (!confirm('Tõsta uks ' + d.nr + ' tagasi plaani algsesse kohta?')) return;
  try { await rest('door_pos?project_id=eq.' + encodeURIComponent(PID) + '&door_id=eq.' + encodeURIComponent(id), { method: 'DELETE' }); d.x = d.x0; d.y = d.y0; delete d.x0; delete d.y0; layout(); toast('Algne asukoht taastatud'); } catch (er) { toast('Viga: ' + er.message); }
}
const KM = 0.24;
const eur = v => (Math.round((+v || 0) * 100) / 100).toLocaleString('et-EE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isCode = v => { const t = String(v || '').trim(); return !!t && !/\s/.test(t) && /\d/.test(t) && t.length <= 30; };
const splitQty = v => { const m = String(v || '').trim().match(/^(.+?)\s*[*x×]\s*(\d+)$/i); return m ? { code: m[1].trim(), qty: +m[2] } : { code: String(v || '').trim(), qty: 1 }; };
const codesOf = raw => { const w = splitQty(raw); if (isCode(w.code)) return [w]; return codesOf2(raw); };
const codesOf2 = raw => String(raw || '').split(/\s*[\/+,;]\s*/).map(x => x.trim()).filter(Boolean).map(x => { let q = splitQty(x); if (!isCode(q.code)) { const t = q.code.split(/\s+/)[0]; if (isCode(t)) q = { code: t, qty: q.qty }; } return q; });
const codeKey = v => String(v || '').trim().toUpperCase().replace(/[\s\-_.]/g, '');
function modal(html) { $('card2').classList.remove('sm'); $('card2').innerHTML = html; $('dlg2').classList.add('open'); const c = $('card2').querySelector('[data-close]'); if (c) c.onclick = () => $('dlg2').classList.remove('open'); return $('card2'); }
function loadXLSX() { return window.XLSX ? Promise.resolve(window.XLSX) : new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('Exceli tööriista ei saanud laadida')); document.head.appendChild(s); }); }
async function saveXlsx(name, sheets) { const X = await loadXLSX(); const wb = X.utils.book_new(); sheets.forEach(([n, rows]) => X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), n.slice(0, 31))); X.writeFile(wb, name); }
function printDoc(title, body) {
  const w = window.open('', '_blank'); if (!w) { toast('Brauser blokeeris uue akna. Luba hüpikaknad.'); return; }
  const logo = LOGO_DATA || new URL('logo.png', location.href).href;
  w.document.write(`<!DOCTYPE html><html lang="et"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:12px/1.4 system-ui,Segoe UI,Arial,sans-serif;margin:24px;color:#1d1d1f}img{height:44px}h1{font-size:18px;margin:14px 0 4px}table{border-collapse:collapse;width:100%;margin-top:10px}td,th{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f1f4f9}.n{text-align:right;white-space:nowrap}.tot td{font-weight:700;background:#fafafa}.small{color:#666;font-size:11px}@media print{button{display:none}}</style></head><body><img src="${logo}"><button onclick="print()" style="float:right">Prindi / salvesta PDF</button>${body}<script>setTimeout(()=>print(),600)<\/script></body></html>`);
  w.document.close();
}

// --- aktiivse frondi määramine (projektijuht) ---
function toggleFrontMode() { if (MOVE_MODE) { MOVE_MODE = false; document.body.classList.remove('movemode'); } FRONT_MODE = !FRONT_MODE; $('bFrontSet').classList.toggle('on', FRONT_MODE); FSEL.clear(); if (FRONT_MODE) P.doors.filter(isFront).forEach(d => FSEL.add(d.id)); frontBar(); layout(); }
function frontBar() {
  const b = $('frontBar'); if (!FRONT_MODE) { b.style.display = 'none'; return; }
  b.style.display = 'flex';
  b.innerHTML = `Frondi määramine: puuduta uksi plaanil · valitud <b>${FSEL.size}</b> <span style="flex:1"></span><button id="fsAll">Vali korrus</button><button id="fsNone">Tühjenda</button><button class="pmb" id="fsSave">Salvesta front</button><button id="fsX">Katkesta</button>`;
  $('fsAll').onclick = () => { floorDoors().forEach(d => FSEL.add(d.id)); frontBar(); layout(); };
  $('fsNone').onclick = () => { FSEL.clear(); frontBar(); layout(); };
  $('fsX').onclick = toggleFrontMode;
  $('fsSave').onclick = async () => {
    const on = [...FSEL].filter(i => !isFront(byId[i])), off = P.doors.filter(d => isFront(d) && !FSEL.has(d.id)).map(d => d.id);
    try {
      if (on.length) await rpc('set_front', { p_project: PID, p_doors: on, p_on: true });
      if (off.length) await rpc('set_front', { p_project: PID, p_doors: off, p_on: false });
      on.forEach(i => { rec(i).front = true; }); off.forEach(i => { rec(i).front = false; }); persist();
      toast(`Front salvestatud: ${FSEL.size} ust (+${on.length} / −${off.length})`); FRONT_MODE = false; $('bFrontSet').classList.remove('on'); frontBar(); renderFilters(); layout(); list(); sync();
    } catch (e) { toast('Fronti ei saanud salvestada: ' + e.message); }
  };
}

// --- komplekteerimise nimekiri ---
function pickLines(ids) {
  const agg = {}, other = [];
  ids.forEach(id => { const d = byId[id], r = ST[id] || {}; d.comps.forEach(([k, v]) => { if ((r.inst || {})[k]) return; const raw = ((r.act || {})[k] || v).trim(), cs = codesOf(raw).filter(c => isCode(c.code)); if (!cs.length) { other.push({ nr: d.nr, k, v: raw }); return; } cs.forEach(({ code, qty }) => { const ck = codeKey(code); (agg[ck] = agg[ck] || { code: code.toUpperCase(), qty: 0, doors: [] }); agg[ck].qty += qty; agg[ck].doors.push(d.nr); }); }); });
  return { items: Object.values(agg).sort((a, b) => a.code.localeCompare(b.code)), other };
}
$('bPick').onclick = async () => {
  if (!P) return;
  const front = P.doors.filter(d => isFront(d) && state(d) < 2 && inHouse(d));
  let old = []; try { old = await rest('picklists?select=*&project_id=eq.' + encodeURIComponent(PID) + '&order=created_at.desc&limit=20') || []; } catch (e) { }
  const { items, other } = pickLines(front.map(d => d.id));
  const C = modal(`<h2>📦 Komplekteerimine</h2><div class="sub">${esc(PROJ.name)} · objektiladu <b>${esc(PROJ.ladu || '–')}</b> · aktiivse frondi uksi, mis pole valmis: <b>${front.length}</b>${HOUSES.size ? ' · majad: <b>' + esc([...HOUSES].join(', ')) + '</b>' : ''}</div>
    ${can('pick') || can('pick_send') ? (items.length ? `<div class="tbl"><table><tr><th>Kood</th><th>Kogus</th><th>Uksed (pos)</th></tr>${items.map(i => `<tr><td><b>${esc(i.code)}</b></td><td class="n">${i.qty}</td><td>${esc(i.doors.join(', '))}</td></tr>`).join('')}</table></div>${other.length ? `<div class="sub">Ilma koodita read: ${other.map(o => esc('pos ' + o.nr + ' ' + o.k + ': ' + o.v)).join('; ')}</div>` : ''}<div class="act" style="justify-content:flex-start"><button class="pmb" id="plSave">Salvesta nimekiri paigaldajale / laole</button></div>` : '<div class="warn">Aktiivses frondis pole paigaldamata tooteid. Määra front nupuga „🔵 Määra front“.</div>') : ''}
    <h3>Salvestatud nimekirjad</h3>${old.length ? old.map((o, i) => `<div class="row" data-i="${i}"><span class="t">${esc(new Date(o.created_at).toLocaleString('et-EE'))}</span> <span class="r">objektiladu ${esc(o.ladu || '–')} · ${o.doors.length} ust · ${(o.lines.items || []).length} koodi · ${esc(o.created_by_name || '')}</span> ${pickBadge(o)}</div>`).join('') : '<div class="sub">Nimekirju pole veel.</div>'}
    <div class="act"><button data-close>Sulge</button></div>`);
  const sv = C.querySelector('#plSave'); if (sv) sv.onclick = async () => { try { await rest('picklists', { method: 'POST', body: JSON.stringify({ project_id: PID, ladu: PROJ.ladu || null, warehouse_id: PROJ.warehouse_id || null, doors: front.map(d => d.id), lines: { items, other }, created_by_name: me() }) }); toast('Komplekteerimise nimekiri salvestatud'); const nl = await rest('picklists?select=*&project_id=eq.' + encodeURIComponent(PID) + '&order=created_at.desc&limit=1'); if (nl && nl[0]) showPick(nl[0]); else $('bPick').onclick(); } catch (e) { toast('Ei saanud salvestada: ' + e.message); } };
  C.querySelectorAll('.row[data-i]').forEach(r => r.onclick = () => showPick(old[+r.dataset.i]));
};
let LOGO_DATA = ''; fetch('logo.png').then(r => r.blob()).then(b => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); })).then(d => { LOGO_DATA = d; }).catch(() => { });
const itemTags = i => (i.doors || []).map(String);
function printPick(m, items) {
  const w = window.open('', '_blank'); if (!w) { toast('Brauser blokeeris uue akna. Luba hüpikaknad.'); return; }
  const logo = LOGO_DATA || new URL('logo.png', location.href).href;
  const rows = items.map((i, k) => `<tr><td class="ck"><span></span></td><td class="code">${esc(String(i.code).toUpperCase())}</td><td class="q">${i.qty}<small> tk</small></td><td class="tags">${esc(i.tagsTxt)}</td></tr>`).join('');
  const total = items.reduce((a, i) => a + (+i.qty || 0), 0);
  w.document.write(`<!DOCTYPE html><html lang="et"><head><meta charset="utf-8"><title>Komplekteerimine – ${esc(m.project)}</title><style>
    @page{size:A4;margin:14mm 12mm}
    body{font:13px/1.45 'Segoe UI',Arial,sans-serif;color:#1d1d1f;margin:0 auto;max-width:190mm;padding:10px}
    .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1d1d1f;padding-bottom:10px}
    .top img{height:46px}.top .r{text-align:right;font-size:12px;color:#444}
    h1{font-size:20px;margin:14px 0 2px}.sub{color:#555;margin-bottom:10px}
    .box{border:2px solid #1d1d1f;border-radius:6px;padding:10px 14px;font-size:16px;margin:10px 0 14px}
    .box b{font-size:20px;letter-spacing:.5px}
    table{border-collapse:collapse;width:100%}
    th{font-size:11px;text-transform:uppercase;letter-spacing:.6px;color:#555;text-align:left;border-bottom:2px solid #1d1d1f;padding:6px 10px}
    td{padding:9px 10px;border-bottom:1px solid #cfcfcf;vertical-align:top}
    tbody tr:nth-child(even) td{background:#f6f6f4}
    .ck{width:26px}.ck span{display:inline-block;width:15px;height:15px;border:1.5px solid #1d1d1f;border-radius:3px}
    .code{font-weight:700;font-family:Consolas,'Courier New',monospace;font-size:14px;width:34%;padding-right:24px}
    .q{width:14%;text-align:right;font-weight:700;font-size:15px;padding-right:34px;white-space:nowrap}.q small{font-weight:400;color:#666;font-size:11px}
    .tags{color:#333;word-spacing:3px;line-height:1.6}
    tfoot td{border-bottom:0;font-weight:700;padding-top:10px}
    .sign{display:flex;gap:30px;margin-top:34px;font-size:12px;color:#444}.sign div{flex:1;border-top:1px solid #1d1d1f;padding-top:4px}
    .note{margin-top:14px;font-size:11px;color:#666}
    .pb{margin:14px 0}.pb button{font:inherit;font-size:15px;padding:8px 18px;border:1px solid #1d1d1f;border-radius:6px;background:#1d1d1f;color:#fff;cursor:pointer}
    @media print{.pb{display:none}body{padding:0}}
  </style></head><body>
    <div class="pb"><button onclick="print()">🖨 Prindi</button></div>
    <div class="top"><img src="${logo}" alt="LukuExpert"><div class="r">${esc(m.date)}<br>Koostas: ${esc(m.by || '')}${m.wh ? '<br>Komplekteerib: ' + esc(m.wh) : ''}</div></div>
    <h1>Komplekteerimise nimekiri</h1><div class="sub"><b>${esc(m.project)}</b>${m.address ? ' · ' + esc(m.address) : ''}</div>
    <div class="box">Kaup võtta objektilaost: <b>${esc(m.ladu || '–')}</b></div>
    <table><thead><tr><th></th><th>Tootekood</th><th style="text-align:right;padding-right:34px">Kogus</th><th>Uksed</th></tr></thead><tbody>${rows}</tbody>
    <tfoot><tr><td></td><td>${items.length} koodi</td><td class="q">${total}<small> tk</small></td><td></td></tr></tfoot></table>
    <div class="sign"><div>Komplekteeris (nimi)</div><div>Kuupäev</div><div>Allkiri</div></div>
    ${m.done ? `<div class="note">✓ Komplekteeritud ${esc(m.done)}</div>` : ''}
    <script>window.onload=()=>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}
const fdt = t => t ? new Date(t).toLocaleString('et-EE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
function pickBadge(o) { return o.done_at ? `<span class="frtag" style="background:#2e7d32">✓ Komplekteeritud ${esc(fdt(o.done_at))}</span>` : o.sent_at ? `<span class="frtag" style="background:#f9a825;color:#222">Saadetud lattu ${esc(fdt(o.sent_at))}</span>` : '<span class="frtag" style="background:#888">Saatmata</span>'; }
const pickUrl = o => location.origin + location.pathname + '?ladu=' + o.token;
async function showPick(o) {
  const items = o.lines.items || [], dt = new Date(o.created_at).toLocaleString('et-EE');
  let whs = []; if (can('pick_send')) { try { whs = (await rest('warehouses?select=*&active=is.true&order=name')) || []; } catch (e) { } }
  const wid = o.warehouse_id || PROJ.warehouse_id, wh = whs.find(w => w.id === wid);
  const C = modal(`<h2>Komplekteerimise nimekiri</h2><div class="sub">${esc(PROJ.name)} · ${esc(dt)} · koostas ${esc(o.created_by_name || '')}</div>
    <div class="lockb" style="background:#f4f7fb;border-color:#cfd8e3;font-weight:400">Kaup võtta <b>objektilaost ${esc(o.ladu || '–')}</b>${wh ? ` · komplekteerib <b>${esc(wh.name)}</b>` : ''}<div style="margin-top:4px">${pickBadge(o)}${o.done_by ? ' <span class="r">' + esc(o.done_by) + '</span>' : ''}</div></div>
    <div class="tbl"><table><tr><th>Kood</th><th>Kogus</th><th>Uksed</th></tr>${items.map(i => `<tr><td><b>${esc(String(i.code).toUpperCase())}</b></td><td class="n">${i.qty}</td><td>${esc(itemTags(i).join(', '))}</td></tr>`).join('')}</table></div>
    ${can('pick_send') && !o.done_at ? `<div class="frm" style="margin-top:10px"><label>Saada lattu</label><select id="plWh"><option value="">– vali ladu –</option>${whs.map(w => `<option value="${w.id}"${w.id === wid ? ' selected' : ''}>${esc(w.name)} · ${esc(w.email)}</option>`).join('')}</select></div>${whs.length ? '' : '<div class="sub">Ladusid pole veel lisatud: Rohkem → 🏬 Laod.</div>'}` : ''}
    <div class="act">${can('pick_send') && !o.done_at ? `<button class="pmb" id="plSend">✉ Saada lattu komplekteerimisele</button>` : ''}${can('pick_send') && !o.done_at ? '<button id="plDone">Märgi komplekteerituks</button>' : ''}<button id="plX">Excel</button><button id="plP">Prindi</button><button data-close>Sulge</button></div>`);
  C.querySelector('#plX').onclick = () => saveXlsx(`${PID}_komplekteerimine_${o.created_at.slice(0, 10)}.xlsx`, [['Komplekteerimine', [['Projekt', PROJ.name], ['Objektiladu', o.ladu || ''], ['Kuupäev', dt], [], ['Kood', 'Kogus', 'Uksed'], ...items.map(i => [String(i.code).toUpperCase(), i.qty, itemTags(i).join(', ')])]]]);
  C.querySelector('#plP').onclick = () => printPick({ project: PROJ.name, address: PROJ.address, ladu: o.ladu, date: dt, by: o.created_by_name, wh: wh ? wh.name : '', done: o.done_at ? new Date(o.done_at).toLocaleString('et-EE') + (o.done_by ? ' · ' + o.done_by : '') : '' }, items.map(i => ({ ...i, tagsTxt: itemTags(i).join(', ') })));
  const snd = C.querySelector('#plSend'); if (snd) snd.onclick = async () => {
    const w = whs.find(x => x.id === +$('plWh').value); if (!w) { toast('Vali ladu, kuhu saata.'); return; }
    // 1) otse serverist (Resend)
    snd.disabled = true; snd.textContent = 'Saadan…';
    try {
      guardWrite('/functions/v1/send-picklist', { method: 'POST' });
      const r = await fetch(SB + '/functions/v1/send-picklist', { method: 'POST', headers: { apikey: SBKEY, authorization: 'Bearer ' + await token(), 'content-type': 'application/json' }, body: JSON.stringify({ picklist_id: o.id, warehouse_id: w.id }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { o.sent_at = j.sent_at; o.sent_to = j.to; o.warehouse_id = w.id; toast('Saadetud lattu: ' + j.to); showPick(o); return; }
      toast('Otse saatmine ei õnnestunud (' + (j.error || r.status) + '). Vali, millega kiri avada.', null, null, 8000);
    } catch (e) { toast('Otse saatmine ei õnnestunud. Vali, millega kiri avada.', null, null, 8000); }
    // 2) varuvariant: kiri e-posti programmis
    const lines = items.map(i => `${String(i.code).toUpperCase()}\t${i.qty} tk\t(uksed ${i.doors.join(', ')})`).join('\n');
    const subj = `Komplekteerimine: ${PROJ.name} – objektiladu ${o.ladu || '–'}`;
    const body = `Tere!\n\nPalun komplekteerida objektile ${PROJ.name}${PROJ.address ? ' (' + PROJ.address + ')' : ''}.\nKaup võtta objektilaost: ${o.ladu || '–'}\n\n${lines}\n\nKui komplekteeritud, vajuta palun see link ja nupp „Komplekteeritud“:\n${pickUrl(o)}\n\nKui midagi on puudu, võta ühendust projektijuhiga.\n\n${me()}`;
    const enc = encodeURIComponent, to = w.email;
    const links = {
      outlook: `https://outlook.office.com/mail/deeplink/compose?to=${enc(to)}&subject=${enc(subj)}&body=${enc(body)}`,
      gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(to)}&su=${enc(subj)}&body=${enc(body)}`,
      mail: `mailto:${enc(to)}?subject=${enc(subj)}&body=${enc(body.length > 1500 ? '(Kleebi nimekiri siia: Ctrl+V)' : body)}`
    };
    const how = await new Promise(res => {
      const D = modal(`<h2>✉ Saada lattu: ${esc(w.name)}</h2><div class="sub">${esc(to)} · vali, millega kiri avada. Kiri on valmis, vajuta seal ainult „Saada“.</div>
        <div class="act" style="justify-content:flex-start;flex-direction:column;align-items:stretch">
          <button class="okb" data-h="outlook">Outlook (töö e-post)</button>
          <button class="okb" style="background:#fff;color:#1d1d1f" data-h="gmail">Gmail</button>
          <button data-h="mail">Telefoni / arvuti e-posti rakendus</button>
          <button data-h="copy">Kopeeri kirja tekst</button>
          <button data-h="">Katkesta</button></div>`);
      D.querySelectorAll('[data-h]').forEach(x => x.onclick = () => res(x.dataset.h));
    });
    if (!how) { showPick(o); return; }
    if (how === 'copy') { try { await navigator.clipboard.writeText(`Saaja: ${to}\nTeema: ${subj}\n\n${body}`); toast('Kirja tekst kopeeritud'); } catch (e) { toast('Ei saanud kopeerida'); } }
    else if (how === 'mail') { if (body.length > 1500) { try { await navigator.clipboard.writeText(body); } catch (e) { } toast('Nimekiri kopeeritud – kleebi kirja (Ctrl+V)', null, null, 8000); } location.href = links.mail; }
    else window.open(links[how], '_blank');
    try { await rest('picklists?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ sent_at: new Date().toISOString(), sent_to: w.email, warehouse_id: w.id }) }); o.sent_at = new Date().toISOString(); o.warehouse_id = w.id; } catch (e) { toast('Saatmise märget ei saanud salvestada: ' + e.message); }
    showPick(o);
  };
  const dn = C.querySelector('#plDone'); if (dn) dn.onclick = async () => { if (!confirm('Märgi nimekiri komplekteerituks (ladu kinnitas muul viisil)?')) return; try { await rest('picklists?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ done_at: new Date().toISOString(), done_by: me() }) }); o.done_at = new Date().toISOString(); o.done_by = me(); showPick(o); } catch (e) { toast('Viga: ' + e.message); } };
}
async function warehousesForm() {
  let ws = []; try { ws = await rest('warehouses?select=*&order=name') || []; } catch (e) { toast('Viga: ' + e.message); return; }
  const C = modal(`<h2>🏬 Laod</h2><div class="sub">Laod, kuhu komplekteerimise nimekirju saata. Projekti juures valid seadetes „Komplekteeriv ladu“.</div>
    <div class="tbl"><table><tr><th>Nimi</th><th>E-post</th><th></th></tr>${ws.map((w, i) => `<tr${w.active ? '' : ' style="opacity:.5"'}><td>${esc(w.name)}</td><td>${esc(w.email)}</td><td><button data-e="${i}">Muuda</button> <button data-a="${i}">${w.active ? 'Peida' : 'Taasta'}</button></td></tr>`).join('') || '<tr><td colspan="3" class="sub">Ladusid pole veel.</td></tr>'}</table></div>
    <div class="frm"><label>Lao nimi</label><input id="whN" placeholder="nt Keskladu"><label>E-post</label><input id="whE" type="email" placeholder="ladu@lukuexpert.ee"></div>
    <div class="act"><button class="pmb" id="whSave">+ Lisa ladu</button><button data-close>Sulge</button></div>`);
  let edit = null;
  C.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { edit = ws[+b.dataset.e]; $('whN').value = edit.name; $('whE').value = edit.email; $('whSave').textContent = 'Salvesta muudatus'; });
  C.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { const w = ws[+b.dataset.a]; try { await rest('warehouses?id=eq.' + w.id, { method: 'PATCH', body: JSON.stringify({ active: !w.active }) }); warehousesForm(); } catch (e) { toast('Viga: ' + e.message); } });
  $('whSave').onclick = async () => {
    const name = $('whN').value.trim(), email = $('whE').value.trim();
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) { toast('Sisesta lao nimi ja korrektne e-post.'); return; }
    try { if (edit) await rest('warehouses?id=eq.' + edit.id, { method: 'PATCH', body: JSON.stringify({ name, email }) }); else await rest('warehouses', { method: 'POST', body: JSON.stringify({ name, email }) }); warehousesForm(); } catch (e) { toast('Viga: ' + e.message); }
  };
}
// lao kinnitusleht (ilma sisselogimiseta)
async function showWarehouse(tok) {
  screen('wh');
  const box = $('whBox');
  let o; try { o = await rpcAnon('get_picklist', { p_token: tok }); } catch (e) { box.innerHTML = '<div class="warn">Nimekirja ei saanud laadida: ' + esc(e.message) + '</div>'; return; }
  if (!o) { box.innerHTML = '<div class="warn">Link ei kehti.</div>'; return; }
  const items = (o.lines && o.lines.items) || [];
  const draw = () => {
    box.innerHTML = `<h2 style="margin:0 0 4px">Komplekteerimine</h2><div class="hello"><b>${esc(o.project)}</b></div><div class="sub">${esc(o.address || '')}</div>
      <div class="lockb" style="background:#f4f7fb;border-color:#cfd8e3">Kaup võtta objektilaost: <b>${esc(o.ladu || '–')}</b></div>
      <div class="sub">Koostas ${esc(o.created_by || '')} · ${esc(new Date(o.created_at).toLocaleString('et-EE'))}</div>
      <div class="act" style="justify-content:flex-start;margin:6px 0"><button id="whPrint">🖨 Prindi nimekiri</button></div>
      <div class="tbl" style="max-height:none"><table><tr><th>Kood</th><th style="text-align:right;padding-right:18px">Kogus</th><th>Uksed</th></tr>${items.map(i => `<tr><td style="padding:7px 18px 7px 6px"><b>${esc(String(i.code).toUpperCase())}</b></td><td style="text-align:right;padding-right:18px">${i.qty}</td><td style="color:#555">${esc((i.doors || []).join(', '))}</td></tr>`).join('')}</table></div>
      ${o.done_at ? `<div class="lockb" style="font-size:16px">✓ Komplekteeritud ${esc(new Date(o.done_at).toLocaleString('et-EE'))}${o.done_by ? ' · ' + esc(o.done_by) : ''}</div>` :
        `<label style="display:block;margin-top:10px;font-weight:600">Sinu nimi</label><input id="whWho" style="width:100%;font-size:16px;padding:8px;border:1px solid #bbb;border-radius:6px" value="${esc(LS.get('whwho', ''))}">
         <button id="whOk" class="okb" style="margin-top:10px">✓ Komplekteeritud</button>
         <div class="sub" style="margin-top:8px">Kui midagi on puudu, võta ühendust projektijuhiga.</div>`}<div id="whMsg" class="lmsg"></div>`;
    $('whPrint').onclick = () => printPick({ project: o.project, address: o.address, ladu: o.ladu, date: new Date(o.created_at).toLocaleString('et-EE'), by: o.created_by, done: o.done_at ? new Date(o.done_at).toLocaleString('et-EE') + (o.done_by ? ' · ' + o.done_by : '') : '' }, items.map(i => ({ ...i, tagsTxt: (i.doors || []).join(', ') })));
    const ok = $('whOk'); if (ok) ok.onclick = async () => {
      const who = $('whWho').value.trim(); if (!who) { $('whMsg').textContent = 'Kirjuta oma nimi.'; return; }
      ok.disabled = true; LS.set('whwho', who);
      try { const r = await rpcAnon('confirm_picklist', { p_token: tok, p_name: who }); o.done_at = r.done_at; o.done_by = who; draw(); } catch (e) { ok.disabled = false; $('whMsg').textContent = 'Ei õnnestunud: ' + e.message; }
    };
  };
  draw();
}
// --- akt ---
async function getPrices() { const r = await rest('project_prices?select=*&project_id=eq.' + encodeURIComponent(PID)); return (r && r[0]) || { products: {}, install: {} }; }
const doneDate = d => { const r = ST[d.id] || {}; const ds = Object.values(r.inst || {}); if (r.done) ds.push(r.done); return ds.sort().pop() || ''; };
function installPrice(d, pr) {
  const ins = pr.install || {}; if (ins.byDoor && ins.byDoor[d.id] != null) return +ins.byDoor[d.id];
  const rate = +ins.rate || 0; if (!rate) return 0;
  const vals = d.comps.map(c => String(c[1]).toUpperCase());
  const storage = /panipai|pani­paik/i.test(d.rooms + ' ' + (d.info || []).map(x => x[1]).join(' ')) || vals.some(v => v.startsWith('AM725'));
  const el = d.comps.some(([k]) => k === 'Kaabel') || vals.some(v => /^(AB)?EL\d/.test(v)) || d.pass;
  const closer = d.comps.some(([k]) => k === 'Uksesulgur');
  const min = storage ? (+ins.storage || 10) : el ? (+ins.el || 30) : (+ins.mech || 20);
  return rate / 60 * (min + (closer ? (+ins.closer || 0) : 0));
}
async function actForm() {
  let acts = [], pr; try { acts = await rest('acts?select=*&project_id=eq.' + encodeURIComponent(PID) + '&order=no.desc') || []; pr = await getPrices(); } catch (e) { toast('Viga: ' + e.message); return; }
  const acted = new Set(acts.flatMap(a => a.doors));
  const t = new Date(), from = new Date(t.getFullYear(), t.getMonth(), 1), iso = x => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  const C = modal(`<h2>🧾 Akt</h2><div class="sub">${esc(PROJ.name)} · pakkumine ${esc(PROJ.offer_no || '–')} · ladu ${esc(PROJ.ladu || '–')}</div>
    <div class="frm"><label>Periood</label><div><input type="date" id="aFrom" value="${iso(from)}" style="width:auto"> – <input type="date" id="aTo" value="${iso(t)}" style="width:auto"></div></div>
    <div id="aBody"></div>
    <h3>Varasemad aktid</h3>${acts.length ? acts.map((a, i) => `<div class="row" data-i="${i}"><span class="t">Akt nr ${a.no}</span> <span class="r">${esc(fmtD(a.period_from))}–${esc(fmtD(a.period_to))} · ${a.doors.length} ust · ${eur(a.total)} € km-ta · ${esc(a.created_by_name || '')}</span></div>`).join('') : '<div class="sub">Akte pole veel.</div>'}
    <div class="act"><button data-close>Sulge</button></div>`);
  C.querySelectorAll('.row[data-i]').forEach(r => r.onclick = () => outputAct(acts[+r.dataset.i]));
  const calc = () => {
    const f = $('aFrom').value, to = $('aTo').value;
    const doors = P.doors.filter(d => state(d) === 2 && !acted.has(d.id)).filter(d => { const dd = doneDate(d); return dd && dd >= f && dd <= to; }).sort((a, b) => (a.nr || 0) - (b.nr || 0));
    const pmap = {}; Object.entries(pr.products || {}).forEach(([k, v]) => pmap[codeKey(k)] = +v);
    const missing = new Set();
    const lines = doors.map(d => {
      const r = ST[d.id] || {}; const items = [];
      d.comps.forEach(([k, v]) => { if (!(r.inst || {})[k]) return; codesOf(((r.act || {})[k] || v).trim()).forEach(({ code, qty }) => { if (!isCode(code)) return; const up = pmap[codeKey(code)]; if (up == null) missing.add(code); items.push({ k, code, qty, unit: up == null ? null : up, price: up == null ? null : Math.round(up * qty * 100) / 100, changed: !!(r.act || {})[k] }); }); });
      const install = Math.round(installPrice(d, pr) * 100) / 100;
      const sum = install + items.reduce((s, i) => s + (i.price || 0), 0);
      return { id: d.id, nr: d.nr, tag: d.tag, rooms: d.rooms, done: doneDate(d), who: r.who || '', install, items, sum: Math.round(sum * 100) / 100 };
    });
    const total = Math.round(lines.reduce((s, l) => s + l.sum, 0) * 100) / 100;
    const noPrices = !Object.keys(pr.products || {}).length;
    $('aBody').innerHTML = (noPrices ? '<div class="warn">Projektil pole hinnakirja. Lisa hinnad: ⚙ Projekt → Hinnad.</div>' : '') + (!(pr.install || {}).rate && !Object.keys((pr.install || {}).byDoor || {}).length ? '<div class="warn">Paigalduse tunnihind puudub (⚙ Projekt → Hinnad).</div>' : '') +
      (lines.length ? `<div class="tbl"><table><tr><th>Pos</th><th>Tähis</th><th>Valmis</th><th>Paigaldus</th><th>Tooted</th><th>Summa</th></tr>${lines.map(l => `<tr><td>${l.nr}</td><td>${esc(l.tag)}</td><td>${esc(fmtD(l.done))}</td><td class="n">${eur(l.install)}</td><td>${l.items.map(i => `${esc(i.code)}${(i.qty || 1) > 1 ? ' ×' + i.qty : ''}${i.changed ? ' (muudetud)' : ''} ${i.price == null ? '<span class="miss">hind puudub</span>' : eur(i.price)}`).join('<br>')}</td><td class="n"><b>${eur(l.sum)}</b></td></tr>`).join('')}</table></div>
      <div style="text-align:right;margin-top:6px">Kokku km-ta <b>${eur(total)} €</b> · KM 24% ${eur(total * KM)} € · <b>Kokku ${eur(total * (1 + KM))} €</b></div>
      ${missing.size ? `<div class="warn">Hind puudub (lisatöö või pakkumises puuduv kood): <b>${esc([...missing].join(', '))}</b>. Lisa need hinnakirja enne akti salvestamist.</div>` : ''}
      <div class="sub">(muudetud) = tegelik toode erineb planeeritust</div>
      <div class="act" style="justify-content:flex-start"><button class="pmb" id="aSave"${missing.size ? ' disabled' : ''}>Salvesta akt nr ${(acts[0] ? acts[0].no : 0) + 1}</button></div>` : '<div class="sub">Sel perioodil pole akteerimata valmis uksi.</div>');
    const sv = $('aSave'); if (sv) sv.onclick = async () => {
      const no = (acts[0] ? acts[0].no : 0) + 1;
      try {
        const res = await rest('acts', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ project_id: PID, no, period_from: f, period_to: to, doors: lines.map(l => l.id), lines, total, created_by_name: me() }) });
        toast('Akt nr ' + no + ' salvestatud'); outputAct(res[0]);
      } catch (e) { toast('Akti ei saanud salvestada: ' + e.message); }
    };
  };
  $('aFrom').onchange = calc; $('aTo').onchange = calc; calc();
}
function outputAct(a) {
  const lines = a.lines, total = +a.total, per = `${fmtD(a.period_from)}–${fmtD(a.period_to)}`;
  const agg = {}; lines.forEach(l => l.items.forEach(i => { const k = codeKey(i.code); (agg[k] = agg[k] || { code: i.code, qty: 0 }).qty += (i.qty || 1); }));
  const C = modal(`<h2>Akt nr ${a.no}</h2><div class="sub">${esc(PROJ.name)} · ${esc(per)} · ${lines.length} ust · ${eur(total)} € km-ta</div><div class="act" style="justify-content:flex-start"><button class="pmb" id="oP">PDF (Bauhubi)</button><button id="oX">Excel</button><button data-close>Sulge</button></div><div class="sub">Excelis on teine leht „Lähetus“ laost ${esc(PROJ.ladu || '–')} lähetatavate koodide ja kogustega Directo jaoks.</div>`);
  C.querySelector('#oX').onclick = () => saveXlsx(`${PID}_akt_${a.no}.xlsx`, [
    ['Akt ' + a.no, [['Akt nr', a.no], ['Objekt', PROJ.name], ['Aadress', PROJ.address || ''], ['Periood', per], ['Pakkumine', PROJ.offer_no || ''], [], ['Pos', 'Tähis', 'Ruumid', 'Valmis', 'Paigaldaja', 'Paigaldus €', 'Tooted', 'Toodete summa €', 'Summa €'],
      ...lines.map(l => [l.nr, l.tag, l.rooms, l.done, l.who, l.install, l.items.map(i => i.code + ((i.qty || 1) > 1 ? ' x' + i.qty : '')).join(', '), Math.round(l.items.reduce((s, i) => s + (i.price || 0), 0) * 100) / 100, l.sum]), [], ['', '', '', '', '', '', '', 'Kokku km-ta', total], ['', '', '', '', '', '', '', 'KM 24%', Math.round(total * KM * 100) / 100], ['', '', '', '', '', '', '', 'Kokku', Math.round(total * (1 + KM) * 100) / 100]]],
    ['Lähetus', [['Ladu', PROJ.ladu || ''], ['Akt nr', a.no], [], ['Kood', 'Kogus'], ...Object.values(agg).sort((x, y) => x.code.localeCompare(y.code)).map(x => [x.code, x.qty])]]
  ]);
  C.querySelector('#oP').onclick = () => printDoc(`Akt ${a.no} ${PROJ.name}`, `<h1>Tööde üleandmise akt nr ${a.no}</h1><div>Objekt: <b>${esc(PROJ.name)}</b>${PROJ.address ? ', ' + esc(PROJ.address) : ''}<br>Periood: ${esc(per)} · Pakkumine: ${esc(PROJ.offer_no || '–')}<br>Töövõtja: Head Solutions Group OÜ / LukuExpert</div>
    <table><tr><th>Pos</th><th>Tähis</th><th>Ruumid</th><th>Valmis</th><th class="n">Paigaldus €</th><th>Tooted</th><th class="n">Summa €</th></tr>${lines.map(l => `<tr><td>${l.nr}</td><td>${esc(l.tag)}</td><td>${esc(l.rooms)}</td><td>${esc(fmtD(l.done))}</td><td class="n">${eur(l.install)}</td><td>${l.items.map(i => esc(i.code) + ((i.qty || 1) > 1 ? ' ×' + i.qty : '') + ' ' + eur(i.price)).join('<br>')}</td><td class="n">${eur(l.sum)}</td></tr>`).join('')}
    <tr class="tot"><td colspan="6">Kokku km-ta</td><td class="n">${eur(total)}</td></tr><tr class="tot"><td colspan="6">Käibemaks 24%</td><td class="n">${eur(total * KM)}</td></tr><tr class="tot"><td colspan="6">Kokku</td><td class="n">${eur(total * (1 + KM))}</td></tr></table>
    <p class="small">Koostas ${esc(a.created_by_name || '')}, ${esc(new Date(a.created_at).toLocaleDateString('et-EE'))}. Kinnitamine Bauhubis.</p>`);
}

// --- projekti lisamine ja seaded ---
// uuem plaanivorming: const VIEWS=[{id,label,img}] ja const DOORS=[{id,n,tag,room,v,x,y,comps:[{k,c,nm}],info:{}}]
function sliceJsonArray(text, name) {
  const re = new RegExp('const\\s+' + name + '\\s*=\\s*\\['); const m = re.exec(text); if (!m) return null;
  let i = m.index + m[0].length - 1, depth = 0, inStr = false, esc = false;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '[' || c === '{') depth++; else if (c === ']' || c === '}') { depth--; if (depth === 0) return JSON.parse(text.slice(i, j + 1)); }
  }
  return null;
}
function parsePlanV2(text) {
  let V, DS; try { V = sliceJsonArray(text, 'VIEWS'); DS = sliceJsonArray(text, 'DOORS'); } catch (e) { return null; }
  if (!Array.isArray(V) || !Array.isArray(DS) || !V.length) return null;
  const imgs = {}; const floors = V.map(v => { if (v.img && /^data:image\//.test(v.img)) imgs[v.id] = v.img; return { k: String(v.id), n: v.label || String(v.id) }; });
  const doors = DS.map(d => {
    const info = Object.entries(d.info || {}).filter(([, x]) => x != null && String(x) !== '').map(([k, x]) => [k, String(x)]);
    if (d.g) info.unshift(['Maja', String(d.g)]); if (d.k) info.unshift(['Korter / ruum', String(d.k)]); if (d.type) info.unshift(['Tüüp', String(d.type)]);
    const ea = String((d.info || {})['Elektriline avamine'] || '');
    return { id: String(d.id), nr: d.n, house: d.g ? String(d.g) : '', tag: d.tag || '', rooms: d.room || '', f: d.v != null && d.x != null ? String(d.v) : null, x: d.x, y: d.y, dx: d.dx, dy: d.dy,
      comps: (d.comps || []).filter(c => c && c.c && String(c.c).trim()).map(c => c.nm ? [c.k, String(c.c).trim(), String(c.nm).trim()] : [c.k, String(c.c).trim()]), info, pass: /2\s*p/i.test(ea) ? 2 : /1\s*p/i.test(ea) ? 1 : 0 };
  });
  return { D: { floors, doors }, imgs };
}
function parsePlanHtml(text) {
  const m = text.match(/const D\s*=\s*(\{[\s\S]*?\});\s*\n\s*const IMG\s*=\s*\{([\s\S]*?)\};/);
  if (!m) { const v2 = parsePlanV2(text); if (v2) return v2; }
  if (!m) throw new Error('Failist ei leitud interaktiivse plaani andmeid. Kasuta oskusega „lukuprojekti-interaktiivne-plaan“ tehtud HTML-faili.');
  const D = JSON.parse(m[1]); const imgs = {};
  for (const x of m[2].matchAll(/['"]([^'"]+)['"]\s*:\s*['"](data:image\/[a-z]+;base64,[^'"]+)['"]/g)) imgs[x[1]] = x[2];
  if (!D.doors || !D.floors) throw new Error('Plaanifailis puuduvad uksed või korrused.');
  return { D, imgs };
}
const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || ('projekt-' + Date.now().toString(36));
let OFFER_CB = null;
async function newProjectFromOffer(o, cb) { await projectForm(null, o.object_id || '', true); OFFER_CB = cb; const C = $('card2'); const n = C.querySelector('#pfName'), ad = C.querySelector('#pfAddr'); if (n && !n.value) n.value = o.title || ''; if (ad && !ad.value) ad.value = o.address || ''; }
async function projectForm(pj, objId, fromOffer) {
  if (!fromOffer) OFFER_CB = null;
  let profiles = [], members = [], whs = [], pr = { products: {}, install: { rate: 0, mech: 20, el: 30, storage: 10, closer: 15 } };
  try {
    whs = await rest('warehouses?select=*&order=name') || [];
    profiles = (await rest('profiles?select=*&active=is.true&order=name') || []).filter(p => p.role === 'installer' || p.role === 'builder');
    if (pj) { members = (await rest('project_members?select=user_id&project_id=eq.' + encodeURIComponent(pj.id)) || []).map(m => m.user_id); const pp = await rest('project_prices?select=*&project_id=eq.' + encodeURIComponent(pj.id)); if (pp && pp[0]) pr = pp[0]; }
  } catch (e) { toast('Viga: ' + e.message); return; }
  const ins = Object.assign({ rate: 0, mech: 20, el: 30, storage: 10, closer: 15 }, pr.install || {});
  let parsed = null, newPrices = null, pjOld = null, newRooms = null;
  const C = modal(`<h2>${pj ? '⚙ ' + esc(pj.name) : '+ Lisa projekt'}</h2>
    <div class="frm">
      <label>Plaani HTML-fail${pj ? ' (uuendamiseks)' : ''}</label><input type="file" id="pfHtml" accept=".html,text/html">
      <label>Projekti nimi *</label><input id="pfName" value="${esc(pj ? pj.name : '')}">
      <label>Objekt *</label><select id="pfObj"><option value="">– vali –</option>${OBJS.filter(o => o.manage || (can('pset') && o.access) || (pj && pj.object_id === o.id)).map(o => `<option value="${esc(o.id)}"${(pj ? pj.object_id : objId) === o.id ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
      <label>Directo objekt (arve)</label><select id="pfDObj"></select>
      <label>Aadress</label><input id="pfAddr" value="${esc(pj ? pj.address || '' : '')}">
      <label>Komplekteeriv ladu</label><select id="pfWh"><option value="">– vali –</option>${whs.filter(w => w.active || (pj && pj.warehouse_id === w.id)).map(w => `<option value="${w.id}"${pj && pj.warehouse_id === w.id ? ' selected' : ''}>${esc(w.name)} · ${esc(w.email)}</option>`).join('')}</select>
      <label>Directo objektiladu *</label><input id="pfLadu" value="${esc(pj ? pj.ladu || '' : '')}" placeholder="laokood Directost" autocapitalize="characters">
      <label>Directo pakkumise nr *</label><input id="pfOffer" value="${esc(pj ? pj.offer_no || '' : '')}" inputmode="numeric" placeholder="nt 2601859">
      <span></span><div class="sub" style="margin:0">* kohustuslik</div>
    </div>
    <div id="pfPrev"></div>
    ${pj ? `<div class="frm"><label>Ruuminimed plaanidest</label><div><input type="file" id="pfRooms" accept=".eml,.pdf,message/rfc822,application/pdf" multiple><div class="sub" id="pfRoomsMsg">Vali esialgne e-kiri (.eml) või korruseplaanide PDF-id – rakendus loeb ruumide numbrid ja nimed.</div></div>
      <label>Üürnikud</label><div id="pfTen" class="sub">Laadin…</div></div>` : ''}
    <h3>Paigaldajad ja ehitajad</h3><div id="pfMem">${profiles.length ? profiles.map(p => `<label style="display:inline-flex;gap:4px;margin:3px 10px 3px 0"><input type="checkbox" value="${p.user_id}"${members.includes(p.user_id) ? ' checked' : ''}> ${esc(p.name)} <span class="r">(${esc(ROLE_N[p.role])})</span></label>`).join('') : '<div class="sub">Kasutajaid pole veel. Kutsu neid nupuga „✉ Kutsu“ või avalehel „👥 Kasutajad“.</div>'}</div>
    <h3>Hinnad (näeb ainult projektijuht)</h3>
    <div class="frm">
      <label>Toodete hinnakiri</label><div><input type="file" id="pfPrice" accept=".xlsx,.xls,.csv"><div class="sub" id="pfPriceInfo">Praegu ${Object.keys(pr.products || {}).length} koodi${pr.source ? ' · ' + esc(pr.source) : ''}. Excelis peavad olema veerud „Kood“ ja „Hind“ (nt Directo pakkumise eksport).</div></div>
      <label>Paigalduse tunnihind €</label><input id="piRate" type="number" step="0.01" value="${ins.rate || ''}">
      <label>Mehaaniline komplekt, min</label><input id="piMech" type="number" value="${ins.mech}">
      <label>Elektriline komplekt, min</label><input id="piEl" type="number" value="${ins.el}">
      <label>Panipaiga uks, min</label><input id="piSt" type="number" value="${ins.storage}">
      <label>Uksesulgur lisaks, min</label><input id="piCl" type="number" value="${ins.closer}">
    </div>
    <div id="pfMsg" class="lmsg"></div>
    <div class="act">${pj ? `<button id="pfArch">${pj.status === 'archived' ? 'Taasta projekt' : 'Arhiveeri projekt'}</button>` : ''}<button data-close>Katkesta</button><button class="pmb" id="pfSave">${pj ? 'Salvesta' : 'Avalda projekt'}</button></div>`);
  const fillD = () => { const o = OBJS.find(x => x.id === $('pfObj').value); const cs = o ? o.codes || [] : []; const cur = pj ? pj.directo_obj : ''; $('pfDObj').innerHTML = (cs.length > 1 ? '<option value="">– vali –</option>' : '') + cs.map(c => `<option${c === cur ? ' selected' : ''}>${esc(c)}</option>`).join(''); };
  fillD(); C.querySelector('#pfObj').onchange = fillD;
  if (pj) (async () => {
    try { pjOld = (PID === pj.id && P) ? P : await (await projFetch(pj.id + '/project.json')).json(); } catch (e) { pjOld = null; }
    const el = C.querySelector('#pfTen'); if (!el) return;
    const rps = [...new Set(((pjOld && pjOld.doors) || []).map(d => d.rp).filter(x => x != null && x !== '').map(String).filter(x => /^\d+[a-z]?$/i.test(x) || x.toLowerCase() === 'üld'))].sort((a, b) => (isNaN(a) - isNaN(b)) || (+a - +b) || a.localeCompare(b));
    const tn = (pjOld && pjOld.tenants) || {};
    el.className = 'pften'; el.innerHTML = rps.length ? rps.map(r => `<label>${String(r).toLowerCase() === 'üld' ? 'üldpind' : 'rendipind ' + esc(r)}</label><input data-rp="${esc(r)}" value="${esc(tn[r] || '')}" placeholder="${String(r).toLowerCase() === 'üld' ? 'nt Üldkasutatav' : 'nt Apollo'}">`).join('') : '<div class="sub">Ustel pole rendipindu.</div>';
    const n = pjOld && pjOld.rooms ? Object.keys(pjOld.rooms).length : 0; if (n) C.querySelector('#pfRoomsMsg').textContent = 'Praegu teada ' + n + ' ruumi nime. Uus fail asendab need.';
  })();
  if (C.querySelector('#pfRooms')) C.querySelector('#pfRooms').onchange = async ev => {
    const m = C.querySelector('#pfRoomsMsg'); m.textContent = 'Loen…';
    try { const r = await window.Ruumid.roomsFromFiles([...ev.target.files], n => { m.textContent = 'Loen: ' + n; }); const k = Object.keys(r.rooms);
      if (!k.length) { m.textContent = 'Ruumide nimesid ei leitud' + (r.files.length ? ' (' + r.files.join(', ') + ')' : ' – failis polnud PDF-plaane') + '.'; return; }
      newRooms = r.rooms; const doors = (pjOld && pjOld.doors) || [], hit = doors.filter(d => window.Ruumid.roomCodes(d.rooms).some(c => c && r.rooms[window.Ruumid.key(c)])).length;
      m.innerHTML = `Leitud <b>${k.length}</b> ruumi (${esc(r.files.join(', '))}). Uksi, millel on ruuminimi: <b>${hit}/${doors.length}</b>. Näiteks: ${k.slice(0, 4).map(x => esc(r.rooms[x].n)).join(', ')}… Salvesta projekt.`; }
    catch (e) { m.textContent = 'Ei õnnestunud: ' + e.message; }
  };
  C.querySelector('#pfHtml').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      parsed = parsePlanHtml(await f.text());
      const fl = parsed.D.floors, placed = parsed.D.doors.filter(d => d.f).length;
      if (!$('pfName').value) { const t = (await f.text()).match(/<title>([^<]+)<\/title>/); $('pfName').value = t ? t[1].replace(/\s*[–-].*$/, '').trim() : f.name.replace(/\.html?$/i, '').replace(/_/g, ' '); }
      $('pfPrev').innerHTML = `<div class="warn" style="background:#e8f5e9;border-color:#a5d6a7">Loetud: <b>${parsed.D.doors.length} ust</b> (plaanil ${placed}), korrused: ${fl.map(x => esc(x.n)).join(', ')}</div><div class="thumbs">${fl.map(x => parsed.imgs[x.k] ? `<img src="${parsed.imgs[x.k]}" title="${esc(x.n)}">` : '').join('')}</div>`;
    } catch (er) { parsed = null; $('pfPrev').innerHTML = `<div class="warn">${esc(er.message)}</div>`; }
  };
  C.querySelector('#pfPrice').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const X = await loadXLSX(); const wb = X.read(await f.arrayBuffer()); const out = {};
      wb.SheetNames.forEach(sn => {
        const rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true }); let ci = -1, pi = -1;
        rows.forEach(r => {
          if (ci < 0) { r.forEach((c, i) => { const t = String(c || '').toLowerCase(); if (ci < 0 && /(^|\s)(kood|artikkel|artikli kood|code|tootekood)/.test(t)) ci = i; if (pi < 0 && /(müügihind|ühikuhind|hind|price)/.test(t) && !/kokku|summa|ostu/.test(t)) pi = i; }); return; }
          const code = String(r[ci] || '').trim(), price = parseFloat(String(r[pi]).replace(',', '.'));
          if (isCode(code) && !isNaN(price)) out[code] = price;
        });
      });
      if (!Object.keys(out).length) throw new Error('Ei leidnud veerge „Kood“ ja „Hind“.');
      newPrices = { products: out, source: f.name + ' · ' + new Date().toLocaleDateString('et-EE') };
      $('pfPriceInfo').innerHTML = `<b>Loetud ${Object.keys(out).length} koodi</b> failist ${esc(f.name)} (salvestub nupuga ${pj ? '„Salvesta“' : '„Avalda projekt“'}).`;
    } catch (er) { $('pfPriceInfo').innerHTML = `<span class="miss">${esc(er.message)}</span>`; }
  };
  const arch = C.querySelector('#pfArch'); if (arch) arch.onclick = async () => { const st = pj.status === 'archived' ? 'active' : 'archived'; if (st === 'archived' && !confirm('Arhiveeri projekt ' + pj.name + '? Paigaldajad ei näe seda enam.')) return; await rest('projects?id=eq.' + encodeURIComponent(pj.id), { method: 'PATCH', body: JSON.stringify({ status: st }) }); $('dlg2').classList.remove('open'); toast(st === 'archived' ? 'Projekt arhiveeritud' : 'Projekt taastatud'); goHome(); };
  C.querySelector('#pfSave').onclick = async () => {
    const name = $('pfName').value.trim(), objectId = $('pfObj').value, ladu = $('pfLadu').value.trim().toUpperCase(), offer = $('pfOffer').value.replace(/\s/g, '');
    $('pfLadu').value = ladu; $('pfOffer').value = offer;
    const bad = []; C.querySelectorAll('.frm .bad').forEach(x => x.classList.remove('bad'));
    if (!name) bad.push(['pfName', 'projekti nimi']);
    if (!objectId) bad.push(['pfObj', 'objekt']);
    if (!ladu) bad.push(['pfLadu', 'Directo objektiladu']); else if (!/^[A-Z0-9ÄÖÜÕŠŽ][A-Z0-9ÄÖÜÕŠŽ._-]*$/.test(ladu)) bad.push(['pfLadu', 'objektilao kood (ilma tühikuteta; tähed, numbrid, - _ .)']);
    if (!offer) bad.push(['pfOffer', 'Directo pakkumise nr']); else if (!/^[0-9]{6,8}$/.test(offer)) bad.push(['pfOffer', 'pakkumise nr (ainult numbrid, nt 2601859)']);
    if (bad.length) { bad.forEach(([id]) => $(id).classList.add('bad')); $('pfMsg').textContent = 'Täida: ' + bad.map(x => x[1]).join(', ') + '.'; $(bad[0][0]).focus(); return; }
    if (!pj && !parsed) { $('pfMsg').textContent = 'Vali plaani HTML-fail.'; return; }
    const id = pj ? pj.id : slug(name);
    if (!pj && PROJECTS.some(p => p.id === id)) { $('pfMsg').textContent = 'Sellise nimega projekt on juba olemas.'; return; }
    const b = $('pfSave'); b.disabled = true; $('pfMsg').textContent = 'Salvestan…';
    try {
      const row = { name, object_id: objectId, directo_obj: $('pfDObj').value || null, address: $('pfAddr').value.trim() || null, ladu, warehouse_id: $('pfWh').value ? +$('pfWh').value : null, offer_no: offer, updated_at: new Date().toISOString() };
      if (parsed) {
        const floors = parsed.D.floors.map(f => ({ k: f.k, n: f.n, img: 'plan' + f.k + '.jpg' }));
        for (const f of parsed.D.floors) { if (!parsed.imgs[f.k]) continue; $('pfMsg').textContent = 'Laen üles plaani: ' + f.n; await putFile(id + '/plan' + f.k + '.jpg', await (await fetch(parsed.imgs[f.k])).blob(), 'image/jpeg'); }
        const pjson = { id, name, floors, doors: parsed.D.doors, rooms: newRooms || (pjOld && pjOld.rooms) || undefined, tenants: (() => { const tn = { ...((pjOld && pjOld.tenants) || {}) }; C.querySelectorAll('#pfTen [data-rp]').forEach(i => { if (i.value.trim()) tn[i.dataset.rp] = i.value.trim(); else delete tn[i.dataset.rp]; }); return tn; })(), updated: new Date().toISOString() };
        await putFile(id + '/project.json', new Blob([JSON.stringify(pjson)], { type: 'application/json' }), 'application/json');
        row.door_count = parsed.D.doors.length;
      }
      if (pj && !parsed && pjOld && C.querySelector('#pfTen input,#pfRooms')) {
        const tn = {}; C.querySelectorAll('#pfTen [data-rp]').forEach(i => { if (i.value.trim()) tn[i.dataset.rp] = i.value.trim(); });
        if (newRooms || JSON.stringify(tn) !== JSON.stringify(pjOld.tenants || {})) {
          $('pfMsg').textContent = 'Salvestan ruuminimed…'; const pjson = { ...pjOld, rooms: newRooms || pjOld.rooms, tenants: tn, updated: new Date().toISOString() };
          await putFile(id + '/project.json', new Blob([JSON.stringify(pjson)], { type: 'application/json' }), 'application/json');
          try { const c = await cacheOpen(); if (c) for (const k of await c.keys()) if (k.url.includes('/' + id + '/project.json')) await c.delete(k); } catch (e) { }
          if (PID === id && P) { P.rooms = pjson.rooms; P.tenants = tn; }
        }
      }
      if (pj) await rest('projects?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(row) });
      else await rest('projects', { method: 'POST', body: JSON.stringify({ id, ...row }) });
      if (!pj && OFFER_CB) { try { await OFFER_CB(id); } catch (e) { console.warn(e); } OFFER_CB = null; }
      if (parsed) { const m = {}; parsed.D.doors.forEach(d => { m[d.id] = compKeys(d); }); try { await rpc('set_door_comps', { p_project: id, p_comps: m }); } catch (e) { console.warn(e); } }
      const sel = [...C.querySelectorAll('#pfMem input:checked')].map(i => i.value);
      await rest('project_members?project_id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
      if (sel.length) await rest('project_members', { method: 'POST', body: JSON.stringify(sel.map(u => ({ project_id: id, user_id: u }))) });
      const install = { ...(pr.install || {}), rate: +$('piRate').value || 0, mech: +$('piMech').value || 20, el: +$('piEl').value || 30, storage: +$('piSt').value || 10, closer: +$('piCl').value || 0 };
      const prow = { project_id: id, install, products: newPrices ? newPrices.products : (pr.products || {}), source: newPrices ? newPrices.source : (pr.source || null), updated_at: new Date().toISOString() };
      await rest('project_prices?on_conflict=project_id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: JSON.stringify(prow) });
      $('dlg2').classList.remove('open'); toast(pj ? 'Projekt salvestatud' : 'Projekt avaldatud: ' + name);
      if (pj && parsed) { Object.keys(imgUrls).forEach(k => delete imgUrls[k]); try { const c = await cacheOpen(); if (c) for (const k of await c.keys()) if (k.url.includes('/' + id + '/')) await c.delete(k); } catch (e) { } }
      PROJECTS = await rest('projects?select=*&order=name') || PROJECTS;
      if (pj && P) { PROJ = PROJECTS.find(p => p.id === id) || PROJ; startProject(id); } else showHome(false);
    } catch (e) { $('pfMsg').textContent = 'Viga: ' + e.message; }
    b.disabled = false;
  };
}

// --- kutsed ja kasutajad ---
const inviteLink = t => location.origin + location.pathname + '?kutse=' + t;
async function inviteForm(pid, user) {
  const C = modal(`<h2>✉ ${user ? 'Uus PIN: ' + esc(user.name) : 'Kutsu kasutaja'}</h2>
    <div class="frm">
      <label>Nimi</label><input id="ivName" value="${esc(user ? user.name : '')}"${user ? ' disabled' : ''}>
      <label>Roll</label><select id="ivRole"${user ? ' disabled' : ''}>${(user && user.role === 'admin' ? ['pm'] : ['installer', 'builder', 'pm', 'store_mgr', 'store']).map(r => `<option value="${r}"${user && (user.role === r || user.role === 'admin') ? ' selected' : ''}>${user && user.role === 'admin' ? 'Administraator' : ROLE_N[r]}</option>`).join('')}</select>
      <label>Projekt</label><select id="ivProj"><option value="">–</option>${PROJECTS.filter(p => p.status === 'active').map(p => `<option value="${esc(p.id)}"${p.id === pid ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
    </div><div class="sub">Ehitaja näeb ainult valitud projekti. Paigaldaja saab hiljem lisada ka teistesse projektidesse (⚙ Projekt).</div>
    <div id="ivOut"></div><div id="ivMsg" class="lmsg"></div>
    <div class="act"><button data-close>Sulge</button><button class="pmb" id="ivGo">Loo kutselink</button></div>`);
  C.querySelector('#ivGo').onclick = async () => {
    const name = $('ivName').value.trim(), role = $('ivRole').value, project_id = $('ivProj').value || null;
    if (!name) { $('ivMsg').textContent = 'Sisesta nimi.'; return; }
    if (role === 'builder' && !project_id) { $('ivMsg').textContent = 'Ehitajal peab olema projekt.'; return; }
    try {
      const r = await rest('invites', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ name, role, project_id, user_id: user ? user.user_id : null }) });
      const link = inviteLink(r[0].token), msg = `Tere, ${name}! LukuExperti paigaldusrakenduse kutse (kehtib 7 päeva): ${link}`;
      $('ivOut').innerHTML = `<div class="lnk">${esc(link)}</div><div class="act" style="justify-content:flex-start"><button id="ivCp">Kopeeri link</button><button id="ivSh">Jaga (WhatsApp, SMS…)</button></div>`;
      $('ivCp').onclick = async () => { try { await navigator.clipboard.writeText(link); $('ivCp').textContent = 'Kopeeritud ✓'; } catch (e) { prompt('Kopeeri link:', link); } };
      $('ivSh').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'LukuExpert paigaldus', text: msg }); } catch (e) { } } else $('ivCp').click(); };
      $('ivGo').style.display = 'none'; $('ivMsg').textContent = '';
    } catch (e) { $('ivMsg').textContent = 'Viga: ' + e.message; }
  };
}
async function usersForm() {
  let us = [], inv = [], uo = []; try { us = await rest('profiles?select=*&order=role,name') || []; inv = await rest('invites?select=*&used_at=is.null&order=created_at.desc') || []; uo = await rest('user_objects?select=*') || []; if (!OBJS.length) OBJS = await rpc('objects_overview', {}) || []; } catch (e) { toast('Viga: ' + e.message); return; }
  const mo = OBJS.filter(o => o.manage), has = (u, o) => uo.some(x => x.user_id === u && x.object_id === o);
  const objCell = (u, i) => ['installer', 'pm', 'store_mgr', 'store'].includes(u.role) ? OBJS.map(o => `<label class="ock${o.manage ? '' : ' ro'}"><input type="checkbox" data-uo="${i}" value="${esc(o.id)}"${has(u.user_id, o.id) ? ' checked' : ''}${o.manage ? '' : ' disabled'}> ${esc(o.name)}</label>`).join('') : (u.role === 'admin' ? '<span class="r">kõik</span>' : '<span class="r">ainult projekti kaudu</span>');
  const C = modal(`<h2>👥 Kasutajad</h2><div class="sub">Objekti linnuke = inimene näeb kõiki selle objekti projekte. Projekti kaupa saab lisada ka ⚙ Projekti seadetes.</div><div class="act" style="justify-content:flex-start"><button class="pmb" id="uNew">+ Kutsu uus</button></div>
    <div class="tbl"><table><tr><th>Nimi</th><th>Roll</th><th>Osakonnad</th><th>E-post (vastuskirjadele)</th><th>Olek</th><th></th></tr>${us.map((u, i) => `<tr><td>${esc(u.name)}</td><td>${PROFILE.role === 'admin' && u.role !== 'admin' ? `<select data-role="${i}">${['pm', 'store_mgr', 'store', 'installer', 'builder'].map(r => `<option value="${r}"${r === u.role ? ' selected' : ''}>${esc(ROLE_N[r])}</option>`).join('')}</select>` : esc(ROLE_N[u.role])}</td><td class="ocell">${objCell(u, i)}</td><td>${u.role === 'pm' || u.role === 'admin' ? `<a href="#" data-em="${i}">${esc(u.contact_email || '+ lisa')}</a>` : ''}</td><td>${u.active ? 'aktiivne' : '<span class="miss">eemaldatud</span>'}</td><td>${u.role === 'admin' ? (PROFILE.role === 'admin' && u.user_id === AUTH.uid ? `<button data-pin="${i}">Uus PIN</button>` : '') : `<button data-pin="${i}">Uus PIN</button> <button data-act="${i}">${u.active ? 'Eemalda' : 'Taasta'}</button>`}</td></tr>`).join('')}</table></div>
    ${inv.length ? `<h3>Ootel kutsed</h3>${inv.map(v => `<div class="row"><span class="t">${esc(v.name)}</span> <span class="r">${esc(ROLE_N[v.role])} · aegub ${esc(new Date(v.expires_at).toLocaleDateString('et-EE'))}</span></div>`).join('')}` : ''}
    <div class="act"><button data-close>Sulge</button></div>`);
  C.querySelector('#uNew').onclick = () => inviteForm(PID && P ? PID : '');
  C.querySelectorAll('[data-uo]').forEach(cb => cb.onchange = async () => { const u = us[+cb.dataset.uo]; try { if (cb.checked) await rest('user_objects', { method: 'POST', body: JSON.stringify({ user_id: u.user_id, object_id: cb.value }) }); else await rest('user_objects?user_id=eq.' + u.user_id + '&object_id=eq.' + encodeURIComponent(cb.value), { method: 'DELETE' }); toast((cb.checked ? 'Lisatud: ' : 'Eemaldatud: ') + u.name + ' · ' + ((OBJS.find(o => o.id === cb.value) || {}).name || cb.value)); } catch (e) { cb.checked = !cb.checked; toast('Viga: ' + e.message); } });
  C.querySelectorAll('[data-em]').forEach(a => a.onclick = async e => { e.preventDefault(); const u = us[+a.dataset.em]; const v = prompt('E-post, kuhu ladu ja teised saavad vastata (' + u.name + '):', u.contact_email || ''); if (v === null) return; const em = v.trim(); if (em && !/^\S+@\S+\.\S+$/.test(em)) { toast('Vigane e-post'); return; } try { await rpc('set_contact_email', { p_user: u.user_id, p_email: em || null }); usersForm(); } catch (er) { toast('Viga: ' + er.message); } });
  C.querySelectorAll('[data-pin]').forEach(b => b.onclick = () => inviteForm('', us[+b.dataset.pin]));
  C.querySelectorAll('[data-role]').forEach(sel => sel.onchange = async () => { const u = us[+sel.dataset.role]; if (!confirm(`Muuda ${u.name} roll: ${ROLE_N[sel.value]}?`)) { sel.value = u.role; return; } try { await rpc('set_user_role', { p_user: u.user_id, p_role: sel.value }); toast('Roll muudetud'); usersForm(); } catch (e) { sel.value = u.role; toast('Viga: ' + e.message); } });
  C.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => { const u = us[+b.dataset.act]; if (u.active && !confirm('Eemalda ' + u.name + '? Ta ei saa enam sisse logida.')) return; try { await rest('profiles?user_id=eq.' + u.user_id, { method: 'PATCH', body: JSON.stringify({ active: !u.active }) }); usersForm(); } catch (e) { toast('Viga: ' + e.message); } });
}

// ---------- rollid ja õigused (ainult admin) ----------
async function rolesForm() {
  const PD = (CFG.PERMS || []), RO = ['pm', 'store_mgr', 'store', 'installer', 'builder'];
  let rp = []; try { rp = await rest('role_perms?select=*') || []; } catch (e) { toast('Viga: ' + e.message + ' (kas v8 SQL on käivitatud?)'); return; }
  const has = (r, p) => rp.some(x => x.role === r && x.perm === p);
  const C = modal(`<h2>🔐 Rollid ja õigused</h2><div class="sub">Linnuke annab õiguse kohe. Administraatoril on alati kõik õigused. Projektide ligipääs käib endiselt objekti/projekti sidumise kaudu (👥 Kasutajad).</div>
    <div class="tbl"><table class="rptab"><tr><th>Õigus</th>${RO.map(r => `<th>${esc(ROLE_N[r])}</th>`).join('')}</tr>${PD.map(p => p.sec ? `<tr><td colspan="${RO.length + 1}" class="rpsec">${esc(p.sec)}</td></tr>` : `<tr><td>${esc(p.label)}${p.hint ? `<div class="r">${esc(p.hint)}</div>` : ''}</td>${RO.map(r => `<td><input type="checkbox" data-r="${r}" data-p="${esc(p.id)}"${has(r, p.id) ? ' checked' : ''}></td>`).join('')}</tr>`).join('')}</table></div>
    <div class="act"><button data-close>Sulge</button></div>`);
  C.querySelectorAll('[data-r]').forEach(cb => cb.onchange = async () => {
    const r = cb.dataset.r, p = cb.dataset.p;
    try { if (cb.checked) await rest('role_perms', { method: 'POST', body: JSON.stringify({ role: r, perm: p }) }); else await rest('role_perms?role=eq.' + r + '&perm=eq.' + p, { method: 'DELETE' }); toast((cb.checked ? 'Lisatud: ' : 'Eemaldatud: ') + ROLE_N[r] + ' · ' + ((PD.find(x => x.id === p) || {}).label || p)); }
    catch (e) { cb.checked = !cb.checked; toast('Viga: ' + e.message); }
  });
}
async function viewAsForm() {
  let us = []; try { us = (await rest('profiles?select=*&active=is.true&order=role,name') || []).filter(u => u.role !== 'admin'); } catch (e) { toast('Viga: ' + e.message); return; }
  const roles = ['pm', 'store_mgr', 'store', 'installer', 'builder'];
  const C = modal(`<h2>👁 Vaata teise kasutajana</h2><div class="sub">Näed rakendust täpselt selle kasutaja õiguste ja seostega (osakonnad, projektid, graafik). Eelvaates <b>midagi ei salvestata</b>. Lõpetamiseks vajuta ülal „Lõpeta eelvaade“.</div>
    <h3>Kasutajad</h3>${us.map((u, i) => `<button class="pvu" data-u="${i}"><b>${esc(u.name)}</b><span>${esc(ROLE_N[u.role] || u.role)}</span></button>`).join('') || '<div class="sub">Teisi kasutajaid pole.</div>'}
    <h3>Ainult roll (ilma seosteta)</h3>${roles.map(r => `<button class="pvu" data-r="${r}"><b>${esc(ROLE_N[r])}</b><span>näidiskasutaja</span></button>`).join('')}
    <div class="act"><button data-close>Katkesta</button></div>`);
  C.querySelectorAll('[data-u]').forEach(b => b.onclick = () => startViewAs(us[+b.dataset.u]));
  C.querySelectorAll('[data-r]').forEach(b => b.onclick = () => startViewAs({ user_id: '00000000-0000-0000-0000-000000000000', name: 'Näidis-' + ROLE_N[b.dataset.r].toLowerCase(), role: b.dataset.r, fake: true }));
}
async function startViewAs(u) {
  $('dlg2').classList.remove('open');
  try {
    const q = 'eq.' + u.user_id;
    const [rp, uo, pm, cp] = await Promise.all([rest('role_perms?select=perm&role=eq.' + u.role), u.fake ? [] : rest('user_objects?select=object_id&user_id=' + q), u.fake ? [] : rest('project_members?select=project_id&user_id=' + q), u.fake ? [] : rest('cal_people?select=cal_id&active=is.true&user_id=' + q).catch(() => [])]);
    VIEW_AS = { user_id: u.user_id, objects: (uo || []).map(x => x.object_id), projects: (pm || []).map(x => x.project_id), cals: (cp || []).map(x => x.cal_id) };
    PROFILE = { ...u, active: true }; PERMS = new Set((rp || []).map(x => x.perm));
  } catch (e) { toast('Viga: ' + e.message); return; }
  document.body.classList.add('preview');
  let bar = $('pvBar'); if (!bar) { bar = document.createElement('div'); bar.id = 'pvBar'; document.body.appendChild(bar); }
  bar.innerHTML = `👁 Vaatad kui <b>${esc(u.name)}</b> (${esc(ROLE_N[u.role] || u.role)}) · midagi ei salvestata <button id="pvEnd">Lõpeta eelvaade</button>`;
  $('pvEnd').onclick = () => location.reload();
  clearInterval(syncTimer); P = null; HOMEV = { v: 'obj', o: '' }; showHome(true);
}
window.LP = { loadDiary, startProject, openOffers, newProjectFromOffer, openCard, get PID() { return PID; }, get cur() { return cur; }, state, diff, matches, anyFilter, isFront, projFetch, putFile, fileUrlAsync, openChat, saveXlsx, get P() { return P; }, get ST() { return ST; }, get PROJ() { return PROJ; }, get viewAs() { return VIEW_AS; }, rest, sbFetch, rpc, esc, modal, toast, today, LS, SB, SBKEY, token, can, ROLE_N, get PROFILE() { return PROFILE; }, get PROJECTS() { return PROJECTS; }, get OBJS() { return OBJS; } };

// ---------- käivitus ----------
(async () => {
  if (new URLSearchParams(location.search).has('admin')) { adminMode = true; history.replaceState(null, '', location.pathname); }
  const ladu = new URLSearchParams(location.search).get('ladu');
  if (ladu) return showWarehouse(ladu);
  const kutse = new URLSearchParams(location.search).get('kutse');
  if (kutse) return showInvite(kutse);
  const hp = new URLSearchParams(location.hash.slice(1));
  if (hp.get('type') === 'recovery' && hp.get('access_token')) return showReset(hp.get('access_token'));
  if (hp.get('error_description')) { history.replaceState(null, '', location.pathname); return showLogin('Link ei kehti: ' + hp.get('error_description')); }
  if (AUTH && IDENT && AUTH.loginAt && Date.now() - AUTH.loginAt < SESSION_MS) {
    try { await token(); await afterLogin(IDENT.email); } catch (e) { showLogin(e.auth ? 'Logi uuesti sisse.' : ''); }
  } else showLogin();
})();
if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname !== 'localhost') navigator.serviceWorker.register('sw.js').catch(() => { });
}
