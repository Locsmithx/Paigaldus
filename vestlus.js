// Pastakas – vestlus: otse-, grupi-, projekti- ja graafiku tiimi vestlus + push-teavitused.
// Andmed: chat_rooms, chat_members, chat_msgs (v12 SQL), failid bucketis 'chat', teavitused funktsiooniga push-send.
(() => {
const L = () => window.LP, esc = s => L().esc(s);
const SVG = p => `<svg class="ico" viewBox="0 0 24 24">${p}</svg>`;
const I = {
  task: SVG('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>'),
  reply: SVG('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v4"/>'),
  arch: SVG('<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>'),
  book: SVG('<path d="M4 4h10a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 4v16"/>'),
  plus: SVG('<path d="M12 5v14M5 12h14"/>'), send: SVG('<path d="M4 12l16-8-6 16-2-7z"/>'), clip: SVG('<path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>'),
  bell: SVG('<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>'), belloff: SVG('<path d="M6 16v-5a6 6 0 0 1 9-5.2M18 11v5l2 2H6M10 21h4M3 3l18 18"/>'),
  back: SVG('<path d="M15 18l-6-6 6-6"/>'), user: SVG('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'), users: SVG('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>'),
  proj: SVG('<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/>'), cal: SVG('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  file: SVG('<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>'), mute: SVG('<path d="M11 5L6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6"/>'), addu: SVG('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>'),
};
const KI = { dm: I.user, group: I.users, project: I.proj, cal: I.cal };
const S = { reads: [], el: null, rooms: [], users: null, cur: null, msgs: [], last: 0, t: 0, lt: 0, q: '', embed: null, unread: 0, files: {} };
const me = () => (L().PROFILE || {}).user_id;
const now = () => new Date().toISOString();
const hm = d => new Date(d).toLocaleTimeString('et-EE', { hour: '2-digit', minute: '2-digit' });
const dlabel = d => { const x = new Date(d), t = new Date(); const y = new Date(t); y.setDate(t.getDate() - 1); return x.toDateString() === t.toDateString() ? 'Täna' : x.toDateString() === y.toDateString() ? 'Eile' : x.toLocaleDateString('et-EE', { weekday: 'short', day: 'numeric', month: 'long' }); };
const ago = d => { const x = new Date(d), t = new Date(); return x.toDateString() === t.toDateString() ? hm(d) : x.toLocaleDateString('et-EE', { day: 'numeric', month: 'numeric' }); };
// profiilipilt või initsiaalid
const ini = n => (n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
function av(uid, sz = 32) { const u = (S.users || []).find(x => x.user_id === uid) || {}; return u.avatar ? `<img class="chav" src="${u.avatar}" alt="" style="width:${sz}px;height:${sz}px">` : `<span class="chav" style="width:${sz}px;height:${sz}px;font-size:${Math.round(sz * .38)}px">${esc(ini(u.name))}</span>`; }
// iga inimese nimi oma värviga (grupivestluses lihtsam jälgida)
const NC = ['#1565c0', '#2e7d32', '#ad1457', '#ef6c00', '#6a1b9a', '#00838f', '#5d4037', '#c62828'];
const nameColor = uid => { let h = 0; for (const c of String(uid || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return NC[h % NC.length]; };
const EDIT_MS = 10 * 60000; // oma sõnumit saab muuta 10 minutit (sama piir on andmebaasis)
const dmOther = r => r.kind === 'dm' && r.ref ? r.ref.split(':').find(x => x !== me()) : null;
const linkify = s => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g, '<br>');

// ---------- andmed ----------
async function rooms() { S.rooms = await L().rpc('chat_list', {}) || [];
  // eelvaates (Vaata kui …) näita ainult vestlusi, kus eelvaadatav kasutaja on liige – andmed tulevad admini sessioonist, seega ainult ühised vestlused
  const va = L().viewAs; if (va) { let ids = []; try { ids = (await L().rest('chat_members?select=room_id&user_id=eq.' + va.user_id) || []).map(x => x.room_id); } catch (e) { } S.rooms = S.rooms.filter(r => ids.includes(r.room_id)); } S.unread = S.rooms.reduce((n, r) => n + (r.muted || r.archived ? 0 : r.unread), 0); badge(); return S.rooms; }
async function users() { if (!S.users) S.users = await L().rpc('chat_users', {}) || []; return S.users; }
async function ensure(o) { if (o.room) return o.room; if (o.project) return L().rpc('chat_project', { pid: o.project }); if (o.cal) return L().rpc('chat_cal', { cid: o.cal }); if (o.dm) return L().rpc('chat_dm', { other: o.dm }); return null; }
// liikmete lugemisaeg (chat_members.last_read) – „nähtud“ silma jaoks
async function loadReads(rid) { try { S.reads = (await L().rest(`chat_members?select=user_id,last_read&room_id=eq.${rid}`)) || []; } catch (e) { S.reads = []; } }
async function loadMsgs(rid, before) {
  const q = `chat_msgs?select=id,user_id,kind,body,files,created_at,edited_at,deleted,diary,reply_to&room_id=eq.${rid}${before ? '&id=lt.' + before : ''}&order=id.desc&limit=60`;
  return ((await L().rest(q)) || []).reverse();
}
async function markRead(rid) { if (L().viewAs) return; try { await L().rest(`chat_members?room_id=eq.${rid}&user_id=eq.${me()}`, { method: 'PATCH', body: JSON.stringify({ last_read: now() }) }); } catch (e) { } const r = S.rooms.find(x => x.room_id === rid); if (r) { r.unread = 0; S.unread = S.rooms.reduce((n, x) => n + (x.muted ? 0 : x.unread), 0); badge(); } }
function push(id) { L().sbFetch('/functions/v1/push-send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ msg_id: id }) }).catch(() => { }); }
async function fileUrl(path) { if (S.files[path]) return S.files[path]; const r = await L().sbFetch('/storage/v1/object/authenticated/chat/' + path); if (!r.ok) throw new Error('Faili ei saanud'); return (S.files[path] = URL.createObjectURL(await r.blob())); }
function shrink(f) {
  return new Promise(res => { if (!/^image\/(jpeg|png|webp)/.test(f.type) || f.size < 400000) return res(f); const im = new Image(); im.onload = () => { const k = Math.min(1, 1600 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); c.toBlob(b => res(b ? new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f), 'image/jpeg', .8); URL.revokeObjectURL(im.src); }; im.onerror = () => res(f); im.src = URL.createObjectURL(f); });
}
async function send(rid, body, fl, reply) {
  const files = [];
  for (const f0 of fl || []) { const f = await shrink(f0); const path = `${rid}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, '_').slice(-60)}`; const r = await L().sbFetch('/storage/v1/object/chat/' + path, { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f }); if (!r.ok) throw new Error('Faili üleslaadimine ebaõnnestus'); files.push({ path, name: f0.name, type: f.type, size: f.size }); }
  const m = (await L().rest('chat_msgs', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ room_id: rid, user_id: me(), body: body || null, files, ...(reply ? { reply_to: reply } : {}) }) }))[0];
  push(m.id); return m;
}
// süsteemiteade (nt graafiku soov) – vigu ei näidata, vestlus on lisainfo
async function sys(o, text) { try { const rid = await ensure(o); const id = await L().rpc('chat_sys', { r: rid, b: text }); if (id) push(id); } catch (e) { } }

// ---------- teavitused ----------
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
async function pushState() { if (!pushOk()) return isIos() && !standalone() ? 'ios' : 'no'; if (Notification.permission === 'denied') return 'denied'; try { const r = await navigator.serviceWorker.ready; return (await r.pushManager.getSubscription()) ? 'on' : 'off'; } catch (e) { return 'no'; } }
const u8 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function pushOn() {
  if (await Notification.requestPermission() !== 'granted') { L().toast('Teavitused on brauseris keelatud'); return; }
  const r = await navigator.serviceWorker.ready, k = await (await L().sbFetch('/functions/v1/push-send')).json();
  if (!k.key) throw new Error(k.error || 'Võtit ei saanud');
  const sub = (await r.pushManager.getSubscription()) || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(k.key) });
  const j = sub.toJSON();
  await L().rest('push_subs', { method: 'POST', prefer: 'resolution=merge-duplicates', body: JSON.stringify({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_id: me(), ua: navigator.userAgent.slice(0, 200) }) });
  L().toast('Teavitused sees selles seadmes');
}
async function pushOff() { const r = await navigator.serviceWorker.ready, s = await r.pushManager.getSubscription(); if (s) { try { await L().rest('push_subs?endpoint=eq.' + encodeURIComponent(s.endpoint), { method: 'DELETE' }); } catch (e) { } await s.unsubscribe(); } L().toast('Teavitused väljas selles seadmes'); }
async function pushBtn(b) {
  const st = await pushState(); b.innerHTML = st === 'on' ? I.bell : I.belloff; b.classList.toggle('on', st === 'on');
  b.title = { on: 'Teavitused sees – vajuta, et välja lülitada', off: 'Lülita teavitused sisse', denied: 'Teavitused on brauseri seadetes keelatud', ios: 'iPhone: lisa Pastakas avaekraanile, siis saad teavitusi', no: 'See brauser ei toeta teavitusi' }[st];
  b.onclick = async () => { const s = await pushState(); try { if (s === 'on') await pushOff(); else if (s === 'off') await pushOn(); else if (s === 'ios') L().modal(`<h2>Teavitused iPhone'is</h2><p>iPhone saadab teavitusi ainult avaekraanile lisatud rakendusele:</p><ol><li>Ava Pastakas Safaris</li><li>Vajuta <b>Jaga</b> → <b>Lisa avaekraanile</b></li><li>Ava Pastakas avaekraanilt ja lülita siin teavitused sisse</li></ol><div class="act"><button data-close>Selge</button></div>`); else L().toast(b.title); } catch (e) { L().toast('Viga: ' + e.message); } pushBtn(b); };
}

// ---------- vaated ----------
function badge() { document.querySelectorAll('[data-chatbadge]').forEach(e => { e.textContent = S.unread || ''; }); try { if (navigator.setAppBadge) { S.unread ? navigator.setAppBadge(S.unread) : navigator.clearAppBadge(); } } catch (e) { } }
function listH() {
  const q = S.q.toLowerCase(), na = S.rooms.filter(r => r.archived).length, rs = S.rooms.filter(r => (q ? true : !!r.archived === !!S.arch) && (!q || (r.title || '').toLowerCase().includes(q)));
  const foot = q ? '' : S.arch ? `<button class="charch" data-arch="0">‹ Tagasi vestlustesse</button>` : na ? `<button class="charch" data-arch="1">${I.arch} Arhiiv (${na})</button>` : '';
  return (S.arch && !q ? '<div class="charh">Arhiveeritud vestlused – kogu sisu on alles</div>' : '') + rs.map(r => `<button class="chri${S.cur === r.room_id ? ' on' : ''}${r.unread && !r.muted ? ' un' : ''}" data-r="${r.room_id}">${dmOther(r) ? av(dmOther(r), 32) : `<span class="chk">${KI[r.kind] || ''}</span>`}<span class="chm"><span class="cht"><b>${esc(r.title)}</b><small>${r.last_txt ? esc(ago(r.last_at)) : ''}</small></span><span class="chs">${esc(r.last_txt || 'Sõnumeid pole')}</span></span>${r.unread && !r.muted ? `<i class="chu">${r.unread}</i>` : ''}</button>`).join('') + foot || '<div class="chempty">Vestlusi pole. Alusta nupust „Uus“.</div>';
}
function msgsH() {
  const rm = (S.rooms || []).find(x => x.room_id === S.cur), dyOk = !!rm && rm.kind === 'project' && L().can && L().can('diary');
  const U = Object.fromEntries((S.users || []).map(u => [u.user_id, u.name])); let h = '', pd = '', pu = '', pt = 0;
  for (const m of S.msgs) {
    const d = new Date(m.created_at).toDateString(); if (d !== pd) { h += `<div class="chday"><span>${esc(dlabel(m.created_at))}</span></div>`; pd = d; pu = ''; }
    if (m.kind === 'sys') { h += `<div class="chsys">${linkify(m.body || '')} <small>${hm(m.created_at)}</small></div>`; pu = ''; continue; }
    const t = new Date(m.created_at).getTime(), cont = pu === m.user_id && t - pt < 5 * 60000; pu = m.user_id; pt = t;
    const fl = (m.files || []).map(f => /^image\//.test(f.type) ? `<img class="chimg" data-f="${esc(f.path)}" alt="${esc(f.name)}">` : `<a class="chfile" href="#" data-f="${esc(f.path)}" data-n="${esc(f.name)}">${I.file}<span>${esc(f.name)}</span></a>`).join('');
    h += `<div class="chmsg${cont ? ' cont' : ''}${m.user_id === me() ? ' mine' : ''}">${cont ? '' : av(m.user_id, 32)}<div class="chmb">${cont ? '' : `<div class="chh"><b style="color:${nameColor(m.user_id)}">${esc(U[m.user_id] || 'Endine kasutaja')}</b><small>${hm(m.created_at)}</small></div>`}${m.deleted ? '<div class="chb del">Sõnum kustutatud</div>' : `${m.reply_to ? quoteH(m.reply_to, U) : ''}${m.body ? `<div class="chb" data-m="${m.id}" title="${hm(m.created_at)}">${linkify(m.body)}${m.edited_at ? ' <small class="ched">(muudetud)</small>' : ''}</div>` : ''}${fl ? `<div class="chfl">${fl}</div>` : ''}<div class="chacts">${S.tmsg && S.tmsg[m.id] ? `<button class="chedb chrpb chtk" data-otask="${S.tmsg[m.id]}" title="Ava ülesanne">${I.task}Ülesanne</button>` : (m.kind !== 'sys' && !L().viewAs && L().can('task_team') && window.Tahvel ? `<button class="chedb chrpb" data-ctask="${m.id}" title="Koosta sellest ülesanne">${I.task}Koosta ülesanne</button>` : '')}${m.kind !== 'sys' && !L().viewAs ? `<button class="chedb chrpb" data-crep="${m.id}" title="Vasta tsitaadiga">${I.reply}Vasta</button>` : ''}${m.user_id === me() && m.body && Date.now() - new Date(m.created_at).getTime() < EDIT_MS ? `<button class="chedb" data-cedit="${m.id}" title="Muuda (10 min jooksul)">✎ Muuda</button>` : ''}${dyOk ? `<button class="chdyb${m.diary ? ' on' : ''}" data-cdy="${m.id}" title="${m.diary ? 'Eemalda projekti päevikust' : 'Lisa projekti päevikusse'}">${I.book}${m.diary ? 'Päevikus' : 'Päevikusse'}</button>` : ''}</div>`}</div></div>`;
  }
  return (h ? h + seenH() : '') || '<div class="chempty">Siin pole veel sõnumeid. Kirjuta esimene.</div>';
}
// tsitaat: lühike eelvaade viidatud sõnumist (nimi + tekst või fail)
function quoteTxt(m) { if (!m) return 'Varasem sõnum'; if (m.deleted) return 'Sõnum kustutatud'; const t = (m.body || '').replace(/\s+/g, ' ').trim(); return t ? (t.length > 140 ? t.slice(0, 140) + '…' : t) : ((m.files || []).length ? '📎 ' + (m.files[0].name || 'Fail') : ''); }
function quoteH(id, U) { const q = S.msgs.find(x => x.id === id); return `<button class="chqt" data-q="${id}"><b style="color:${q ? nameColor(q.user_id) : 'inherit'}">${esc(q ? (U[q.user_id] || 'Endine kasutaja') : '')}</b><span>${esc(quoteTxt(q))}</span></button>`; }
const EYE = '<svg class="ico" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
// minu viimane sõnum: kes on seda näinud (DM-is silm, grupis silm + arv; klikk näitab nimesid)
function seenInfo() {
  const mine = [...S.msgs].reverse().find(m => m.user_id === me() && !m.deleted); if (!mine) return null;
  const t = new Date(mine.created_at).getTime(), others = S.reads.filter(r => r.user_id !== me());
  const seen = others.filter(r => new Date(r.last_read).getTime() >= t), not = others.filter(r => new Date(r.last_read).getTime() < t);
  return { mine, seen, not, last: S.msgs[S.msgs.length - 1] === mine };
}
function seenH() {
  const i = seenInfo(); if (!i || !i.last || !i.seen.length) return '';
  return `<div class="chseen"><button id="chSeen" title="Kes on näinud">${EYE}${i.not.length || i.seen.length > 1 ? `<span>${i.seen.length}</span>` : ''}</button></div>`;
}
function seenPop(btn) {
  const i = seenInfo(); if (!i) return; const U = Object.fromEntries((S.users || []).map(u => [u.user_id, u.name]));
  const when = r => { const d = new Date(r.last_read); return d.toDateString() === new Date().toDateString() ? hm(d) : d.toLocaleDateString('et-EE', { day: 'numeric', month: 'numeric' }) + ' ' + hm(d); };
  L().modal(`<h2>Sõnumit on näinud</h2><div class="sub">${esc((i.mine.body || 'Fail').slice(0, 80))}</div><div class="pkl">${i.seen.map(r => `<div class="pki">${av(r.user_id, 26)}<span>${esc(U[r.user_id] || '')}</span><small>${when(r)}</small></div>`).join('')}${i.not.map(r => `<div class="pki nseen">${av(r.user_id, 26)}<span>${esc(U[r.user_id] || '')}</span><small>pole veel näinud</small></div>`).join('')}</div><div class="act"><button data-close>Sulge</button></div>`);
}
function bindEdit(box) {
  box.querySelectorAll('[data-cdy]').forEach(b => b.onclick = async () => {
    const id = +b.dataset.cdy, m = S.msgs.find(x => x.id === id); if (!m) return;
    try { m.diary = await L().rpc('chat_diary', { mid: id, on_: !m.diary }); } catch (e) { return L().toast('Ei õnnestunud: ' + e.message); }
    box.innerHTML = msgsH(); bindFiles(box); L().toast(m.diary ? 'Lisatud projekti päevikusse' : 'Eemaldatud päevikust');
  });
  const sb = box.querySelector('#chSeen'); if (sb) sb.onclick = () => seenPop(sb);
  box.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const t = box.querySelector(`.chb[data-m="${b.dataset.q}"]`); if (!t) return L().toast('Tsiteeritud sõnum on vestluses kaugemal'); t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('chflash'); setTimeout(() => t.classList.remove('chflash'), 1600); });
  box.querySelectorAll('[data-crep]').forEach(b => b.onclick = () => { if (S.setReply) S.setReply(+b.dataset.crep); });
  box.querySelectorAll('[data-otask]').forEach(b => b.onclick = () => window.Tahvel && window.Tahvel.openTask(+b.dataset.otask));
  box.querySelectorAll('[data-ctask]').forEach(b => b.onclick = () => {
    const m = S.msgs.find(x => x.id === +b.dataset.ctask); if (!m || !window.Tahvel) return;
    const r = (S.rooms || []).find(x => x.room_id === S.cur) || {}, pj = r.kind === 'project' ? ((L().PROJECTS || []).find(p => p.id === r.ref) || null) : null;
    const U = Object.fromEntries((S.users || []).map(u => [u.user_id, u.name])), t = (m.body || (m.files || []).map(f => f.name).join(', ') || '').replace(/\s+/g, ' ').trim();
    window.Tahvel.newTask({ title: t.slice(0, 120), body: (m.body || '') + '\n— ' + (U[m.user_id] || '') + ', vestlus „' + (r.title || '') + '“', object_id: pj ? pj.object_id : undefined, project_id: pj ? pj.id : undefined, chat_room: S.cur, chat_msg: m.id,
      onDone: id => { S.tmsg = S.tmsg || {}; S.tmsg[m.id] = id; box.innerHTML = msgsH(); bindFiles(box); } });
  });
  box.querySelectorAll('[data-cedit]').forEach(b => b.onclick = () => {
    const id = +b.dataset.cedit, m = S.msgs.find(x => x.id === id), bub = box.querySelector(`.chb[data-m="${id}"]`); if (!m || !bub) return;
    bub.outerHTML = `<div class="chedit" data-ed="${id}"><textarea rows="2">${esc(m.body || '')}</textarea><div><button data-c>Katkesta</button><button class="okb" data-s>Salvesta</button></div></div>`; b.remove();
    const w = box.querySelector(`[data-ed="${id}"]`), ta = w.querySelector('textarea'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    w.querySelector('[data-c]').onclick = () => { box.innerHTML = msgsH(); bindFiles(box); };
    w.querySelector('[data-s]').onclick = async () => { const t = ta.value.trim(); if (!t) return; try { const r = await L().rest(`chat_msgs?id=eq.${id}`, { method: 'PATCH', prefer: 'return=representation', body: JSON.stringify({ body: t, edited_at: now() }) }); if (!r || !r.length) throw new Error('Muuta saab ainult 10 minutit pärast saatmist'); Object.assign(m, r[0]); } catch (e) { L().toast(e.message); } box.innerHTML = msgsH(); bindFiles(box); };
  });
}
function bindFiles(box) {
  bindEdit(box);
  box.querySelectorAll('img.chimg[data-f]').forEach(im => fileUrl(im.dataset.f).then(u => { im.src = u; im.onclick = () => window.open(u, '_blank'); }).catch(() => { im.alt = 'Pilti ei saanud'; }));
  box.querySelectorAll('a.chfile').forEach(a => a.onclick = async e => { e.preventDefault(); try { const u = await fileUrl(a.dataset.f); const x = document.createElement('a'); x.href = u; x.download = a.dataset.n; x.click(); } catch (er) { L().toast(er.message); } });
}
function roomH(r, compact) {
  return `<div class="chrh">${compact ? '' : `<button class="chbk" id="chBk" title="Tagasi">${I.back}</button>`}${dmOther(r) ? av(dmOther(r), 32) : `<span class="chk">${KI[r.kind] || ''}</span>`}<div class="chrt"><b>${esc(r.title)}</b><small>${r.members} liiget</small></div><span class="sp"></span>
    ${r.kind === 'group' ? `<button class="chib" id="chAdd" title="Lisa inimesi">${I.addu}</button>` : ''}<button class="chib${r.archived ? ' on' : ''}" id="chArch" title="${r.archived ? 'Arhiivis – vajuta, et tuua tagasi vestluste nimekirja' : 'Pane arhiivi (kogu vestlus jääb alles; uus sõnum toob tagasi)'}">${I.arch}</button><button class="chib${r.muted ? ' on' : ''}" id="chMute" title="${r.muted ? 'Vaigistatud – vajuta, et teavitused tagasi lülitada' : 'Vaigista selle vestluse teavitused'}">${r.muted ? I.mute : I.bell}</button></div>
    <div class="chbox" id="chBox">${S.msgs.length >= 60 ? '<button class="chmore" id="chMore">Laadi vanemad</button>' : ''}${msgsH()}</div>
    <div class="chin"><label class="chib" title="Lisa pilt või fail">${I.clip}<input type="file" id="chF" multiple hidden></label><div class="chta"><div class="chrep" id="chRep" hidden></div><div class="chpend" id="chPend"></div><textarea id="chT" rows="1" placeholder="Kirjuta sõnum… (pildi saad ka kleepida Ctrl+V)"></textarea></div><button class="chsend" id="chS" title="Saada">${I.send}</button></div>`;
}
async function openRoom(rid, host, compact) {
  S.cur = rid; S.tmsg = {}; [S.msgs] = await Promise.all([loadMsgs(rid), loadReads(rid), L().rest(`tasks?select=id,chat_msg&chat_room=eq.${rid}&chat_msg=not.is.null`).then(r => (r || []).forEach(x => { S.tmsg[x.chat_msg] = x.id; })).catch(() => { })]); S.last = S.msgs.length ? S.msgs[S.msgs.length - 1].id : 0;
  let r = S.rooms.find(x => x.room_id === rid); if (!r) { await rooms(); r = S.rooms.find(x => x.room_id === rid); } if (!r) { host.innerHTML = '<div class="chempty">Vestlust ei leitud.</div>'; return; }
  await users(); host.innerHTML = roomH(r, compact); host.classList.add('chopen');
  const box = host.querySelector('#chBox'), ta = host.querySelector('#chT'), fi = host.querySelector('#chF'); let pend = [];
  const scroll = () => { box.scrollTop = box.scrollHeight; }; scroll(); bindFiles(box); setTimeout(scroll, 300);
  const showPend = () => { host.querySelector('#chPend').innerHTML = pend.map((f, i) => `<span class="chpf">${/^image\//.test(f.type) ? `<img src="${URL.createObjectURL(f)}" alt="">` : ''}${esc(f.name)}<button data-x="${i}">✕</button></span>`).join(''); host.querySelectorAll('#chPend [data-x]').forEach(b => b.onclick = () => { pend.splice(+b.dataset.x, 1); showPend(); }); };
  fi.onchange = () => { pend = pend.concat([...fi.files]); fi.value = ''; showPend(); };
  let reply = null; const rb = host.querySelector('#chRep');
  S.setReply = id => { reply = id; if (!id) { rb.hidden = true; rb.innerHTML = ''; return; } const U = Object.fromEntries((S.users || []).map(u => [u.user_id, u.name])), q = S.msgs.find(x => x.id === id);
    rb.hidden = false; rb.innerHTML = `${I.reply}<div><b>Vastad: ${esc(q ? (U[q.user_id] || '') : '')}</b><span>${esc(quoteTxt(q))}</span></div><button title="Tühista">✕</button>`; rb.querySelector('button').onclick = () => S.setReply(null); ta.focus(); };
  // kuvatõmmise kleepimine (Ctrl+V) ja failide lohistamine vestlusesse
  const named = f => f.name && f.name !== 'image.png' ? f : new File([f], 'kuvatõmmis ' + new Date().toLocaleTimeString('et-EE', { hour: '2-digit', minute: '2-digit' }).replace(':', '.') + '.png', { type: f.type || 'image/png' });
  ta.addEventListener('paste', e => { const fs = [...(e.clipboardData || {}).items || []].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean); if (!fs.length) return; e.preventDefault(); pend = pend.concat(fs.map(named)); showPend(); });
  host.addEventListener('dragover', e => { e.preventDefault(); host.classList.add('chdrop'); });
  host.addEventListener('dragleave', e => { if (!host.contains(e.relatedTarget)) host.classList.remove('chdrop'); });
  host.addEventListener('drop', e => { e.preventDefault(); host.classList.remove('chdrop'); const fs = [...(e.dataTransfer || {}).files || []]; if (fs.length) { pend = pend.concat(fs); showPend(); ta.focus(); } });
  ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; };
  const go = async () => { const t = ta.value.trim(); if (!t && !pend.length) return; const b = host.querySelector('#chS'); b.disabled = true; try { await send(rid, t, pend, reply); ta.value = ''; ta.style.height = ''; pend = []; showPend(); S.setReply(null); await poll(); if (!compact && S.el) rooms().then(() => { const li = S.el.querySelector('#chList'); if (li) { li.innerHTML = listH(); bindList(); } }).catch(() => { }); } catch (e) { L().toast('Viga: ' + e.message); } b.disabled = false; ta.focus(); };
  host.querySelector('#chS').onclick = go; ta.onkeydown = e => { if (e.key === 'Escape' && reply) { S.setReply(null); return; } if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); go(); } };
  const bk = host.querySelector('#chBk'); if (bk) bk.onclick = () => { S.cur = null; S.el && S.el.querySelector('.chw').classList.remove('inroom'); };
  const ar = host.querySelector('#chArch'); if (ar) ar.onclick = async () => { const back = r.archived; try {
      await L().rest(`chat_members?room_id=eq.${rid}&user_id=eq.${me()}`, { method: 'PATCH', body: JSON.stringify({ archived_at: back ? (r.proj_archived ? 'infinity' : null) : now() }) });
      r.archived = !back; L().toast(back ? 'Vestlus on tagasi nimekirjas' : 'Vestlus arhiivis – leiad selle nimekirja lõpust „Arhiiv“'); await rooms(); const li = S.el && S.el.querySelector('#chList'); if (li) { li.innerHTML = listH(); bindList(); } ar.classList.toggle('on', r.archived);
    } catch (e) { L().toast('Ei õnnestunud: ' + e.message); } };
  const mu = host.querySelector('#chMute'); mu.onclick = async () => { try { await L().rest(`chat_members?room_id=eq.${rid}&user_id=eq.${me()}`, { method: 'PATCH', body: JSON.stringify({ muted: !r.muted }) }); r.muted = !r.muted; openRoom(rid, host, compact); } catch (e) { L().toast('Viga: ' + e.message); } };
  const ad = host.querySelector('#chAdd'); if (ad) ad.onclick = () => pick('Lisa inimesi', false, async ids => { await L().rpc('chat_invite', { r: rid, users: ids }); await rooms(); openRoom(rid, host, compact); });
  const mo = host.querySelector('#chMore'); if (mo) mo.onclick = async () => { const old = await loadMsgs(rid, S.msgs[0].id); S.msgs = old.concat(S.msgs); const h0 = box.scrollHeight; box.innerHTML = (old.length >= 60 ? '<button class="chmore" id="chMore">Laadi vanemad</button>' : '') + msgsH(); bindFiles(box); box.scrollTop = box.scrollHeight - h0; };
  markRead(rid); if (S.el && !compact) S.el.querySelector('.chw').classList.add('inroom');
  const li = S.el && S.el.querySelector('#chList'); if (li && !compact) li.innerHTML = listH(), bindList();
}
async function poll() {
  const host = S.embed && S.embed.isConnected && S.embedRoom === S.cur ? S.embed : S.el && S.el.isConnected ? S.el.querySelector('#chRoom') : null;
  if (!S.cur || !host) return;
  const prevSeen = JSON.stringify(S.reads); await loadReads(S.cur);
  if (JSON.stringify(S.reads) !== prevSeen) { const bx = host.querySelector('#chBox'); const old = bx.querySelector('.chseen'); const nh = seenH(); if (!host.querySelector('.chedit')) { if (old) old.outerHTML = nh || ''; else if (nh) { bx.insertAdjacentHTML('beforeend', nh); } bindEdit(bx); } }
  const since = S.since || now(); S.since = new Date(Date.now() - 5000).toISOString();
  const [nw, ed] = await Promise.all([L().rest(`chat_msgs?select=id,user_id,kind,body,files,created_at,edited_at,deleted,diary,reply_to&room_id=eq.${S.cur}&id=gt.${S.last}&order=id`).then(x => x || []),
    L().rest(`chat_msgs?select=id,body,edited_at,deleted&room_id=eq.${S.cur}&edited_at=gt.${encodeURIComponent(since)}&id=lte.${S.last}`).then(x => x || []).catch(() => [])]);
  // teiste muudetud sõnumid
  let ch = false; ed.forEach(e => { const m = S.msgs.find(x => x.id === e.id); if (m && (m.body !== e.body || m.deleted !== e.deleted)) { Object.assign(m, e); ch = true; } });
  if (ch && !nw.length && !host.querySelector('.chedit')) { const bx = host.querySelector('#chBox'); const st = bx.scrollTop; bx.innerHTML = msgsH(); bindFiles(bx); bx.scrollTop = st; }
  if (!nw.length) return; const box = host.querySelector('#chBox'); const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  S.msgs = S.msgs.concat(nw); S.last = nw[nw.length - 1].id; box.innerHTML = msgsH(); bindFiles(box); if (atEnd || nw.some(m => m.user_id === me())) box.scrollTop = box.scrollHeight; markRead(S.cur);
}
function bindList() { S.el.querySelectorAll('#chList [data-r]').forEach(b => b.onclick = () => openRoom(b.dataset.r, S.el.querySelector('#chRoom'))); S.el.querySelectorAll('#chList [data-arch]').forEach(b => b.onclick = () => { S.arch = b.dataset.arch === '1'; S.el.querySelector('#chList').innerHTML = listH(); bindList(); }); }
function pick(title, newChat, done) {
  users().then(us => {
    const mine = me(), list = us.filter(u => u.user_id !== mine), RN = L().ROLE_N || {};
    const C = L().modal(`<i class="gf"></i><h2>${esc(title)}</h2><input id="pkQ" placeholder="Otsi nime…" autocomplete="off"><div class="pkl" id="pkL">${list.map(u => `<label class="pki"><input type="checkbox" value="${u.user_id}"><span>${esc(u.name)}</span><small>${esc(RN[u.role] || u.role)}</small></label>`).join('')}</div>
      ${newChat ? '<div id="pkG" style="display:none"><label>Grupi nimi</label><input id="pkN" placeholder="nt Mustamäe paigaldajad"></div>' : ''}<div class="act"><button data-close>Katkesta</button><button class="okb" id="pkOk">${newChat ? 'Alusta' : 'Lisa'}</button></div>`);
    const sel = () => [...C.querySelectorAll('#pkL input:checked')].map(x => x.value);
    C.querySelector('#pkQ').oninput = e => { const q = e.target.value.toLowerCase(); C.querySelectorAll('.pki').forEach(l => { l.style.display = l.textContent.toLowerCase().includes(q) ? '' : 'none'; }); };
    if (newChat) C.querySelectorAll('#pkL input').forEach(i => i.onchange = () => { C.querySelector('#pkG').style.display = sel().length > 1 ? '' : 'none'; });
    C.querySelector('#pkOk').onclick = async () => { const ids = sel(); if (!ids.length) { L().toast('Vali vähemalt üks inimene'); return; } try { document.getElementById('dlg2').classList.remove('open'); await done(ids, newChat ? (C.querySelector('#pkN') || {}).value : ''); } catch (e) { L().toast('Viga: ' + e.message); } };
  });
}
async function open(el, o = {}) {
  S.el = el; S.embed = null; el.innerHTML = '<div class="sub">Laadin vestlusi…</div>';
  let target = null; try { target = await ensure(o); } catch (e) { L().toast(e.message); }
  try { await Promise.all([rooms(), users()]); } catch (e) { el.innerHTML = `<div class="warn">Vestlust ei saanud laadida: ${esc(e.message)}<br><small>Kas v12 SQL on Supabase'is käivitatud?</small></div>`; return; }
  el.innerHTML = `<div class="chw"><div class="chl"><div class="chlh"><h2>Vestlus</h2><span class="sp"></span><button class="chib chme" id="chMe" title="Minu profiilipilt">${av(me(), 28)}</button><button class="chib" id="chPush"></button><button class="chnew" id="chNew">${I.plus}<span>Uus</span></button></div>
    <input class="chq" id="chQ" placeholder="Otsi vestlust…" value="${esc(S.q)}"><div class="chlist" id="chList">${listH()}</div></div><div class="chr" id="chRoom"><div class="chempty">Vali vestlus vasakult või alusta uut.</div></div></div>`;
  bindList(); pushBtn(el.querySelector('#chPush')); el.querySelector('#chMe').onclick = () => profile();
  el.querySelector('#chQ').oninput = e => { S.q = e.target.value; el.querySelector('#chList').innerHTML = listH(); bindList(); };
  el.querySelector('#chNew').onclick = () => pick('Uus vestlus', true, async (ids, t) => { const rid = ids.length === 1 ? await L().rpc('chat_dm', { other: ids[0] }) : await L().rpc('chat_group', { t: t || '', users: ids }); await rooms(); el.querySelector('#chList').innerHTML = listH(); bindList(); openRoom(rid, el.querySelector('#chRoom')); });
  const first = target || (S.cur && S.rooms.some(r => r.room_id === S.cur) ? S.cur : innerWidth > 760 && S.rooms[0] ? S.rooms[0].room_id : null);
  if (first) openRoom(first, el.querySelector('#chRoom'));
}
// profiilipilt: ruuduks lõigatud 160 px JPEG, salvestub profiili
function square(f) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const s0 = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = 160; c.getContext('2d').drawImage(im, (im.width - s0) / 2, (im.height - s0) / 2, s0, s0, 0, 0, 160, 160); URL.revokeObjectURL(im.src); res(c.toDataURL('image/jpeg', .82)); }; im.onerror = () => rej(new Error('Pilti ei saanud avada')); im.src = URL.createObjectURL(f); }); }
async function profile() {
  await users(); let cur = ((S.users || []).find(u => u.user_id === me()) || {}).avatar || null;
  const C = L().modal(`<h2>Minu profiilipilt</h2><div class="sub">Pilt on näha vestluses sinu nime juures.</div><div class="prf"><span id="prfV"></span><div class="prfb"><label class="chnew">Vali pilt<input type="file" id="prfF" accept="image/*" hidden></label><button class="chnew" id="prfX">Eemalda</button></div></div><div class="act"><button data-close>Katkesta</button><button class="okb" id="prfOk">Salvesta</button></div>`);
  const show = () => { C.querySelector('#prfV').innerHTML = cur ? `<img class="chav" src="${cur}" style="width:96px;height:96px">` : `<span class="chav" style="width:96px;height:96px;font-size:34px">${esc(ini((L().PROFILE || {}).name))}</span>`; }; show();
  C.querySelector('#prfF').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { cur = await square(f); show(); } catch (er) { L().toast(er.message); } };
  C.querySelector('#prfX').onclick = () => { cur = null; show(); };
  C.querySelector('#prfOk').onclick = async () => { try { await L().rpc('set_my_avatar', { a: cur }); const u = (S.users || []).find(x => x.user_id === me()); if (u) u.avatar = cur; document.getElementById('dlg2').classList.remove('open'); L().toast('Profiilipilt salvestatud'); if (S.el && S.el.isConnected && S.el.querySelector('.chw')) open(S.el, S.cur ? { room: S.cur } : {}); } catch (e) { L().toast('Viga: ' + e.message); } };
}
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.nuser') && !e.target.closest('a,button')) profile(); });
// graafiku all: ühe vestluse kompaktne paneel
async function embed(el, o) {
  if (!el) return; S.embed = el; el.innerHTML = '';
  try { const rid = await ensure(o); S.embedRoom = rid; await rooms(); el.innerHTML = '<div class="chemb"></div>'; const host = el.firstChild; await openRoom(rid, host, true); S.embed = host; S.embedRoom = rid; }
  catch (e) { el.innerHTML = ''; }
}
function tick() {
  clearInterval(S.t); clearInterval(S.lt);
  S.t = setInterval(() => { if (!document.hidden && L() && L().PROFILE) poll().catch(() => { }); }, 4000);
  S.lt = setInterval(() => { if (!document.hidden && L() && L().PROFILE) rooms().then(() => { const li = S.el && S.el.isConnected && S.el.querySelector('#chList'); if (li) { li.innerHTML = listH(); bindList(); } }).catch(() => { }); }, 20000);
}
function boot() { rooms().catch(() => { }); tick(); const sp = new URLSearchParams(location.search), pj = sp.get('project'), of = sp.get('offer'); if (pj && L().startProject) { history.replaceState(null, '', location.pathname); L().startProject(pj); return; } if (of && L().openOffers) { history.replaceState(null, '', location.pathname); L().openOffers(of); return; } const p = new URLSearchParams(location.search).get('chat'); if (p && L().openChat) { history.replaceState(null, '', location.pathname); L().openChat({ room: p }); } }
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { const u = e.data && e.data.chat; if (!u || !L() || !L().openChat) return; const r = new URL(u, location.href).searchParams.get('chat'); if (r) L().openChat({ room: r }); });
window.Chat = { open, embed, sys, boot, rooms: async () => { await rooms(); return S.rooms; }, list: () => S.rooms || [], send: (rid, body, fl) => send(rid, body, fl), profile, get unread() { return S.unread; } };
})();
