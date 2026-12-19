// Pastakas – Tööaeg ja graafik: nädal/kuu, vahetused, paigaldused, koosolekud, soovid, ületunnid (kvartali summeeritud tööaeg), Exceli import/eksport.
// Kasutab app.js-i abifunktsioone (window.LP). Tekstid ja koodid: GCFG allpool.
(() => {
const GCFG = {
  CODES: { V: 'Vaba', TV: 'Tellitud vaba', P: 'Puhkus', H: 'Haigus', K: 'Koolitus' },
  ABSENT: ['P', 'H', 'K'],             // vähendavad normi (tööpäeval)
  QUICK: ['9', '8', '6', 'V', 'TV', 'P', 'H', 'K'],
  NOTE: 'Ületunnid, mis ei ole juhiga eelnevalt kooskõlastatud, tasumisele ei kuulu.',
  XLSX: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
};
const MON = ['Jaanuar', 'Veebruar', 'Märts', 'Aprill', 'Mai', 'Juuni', 'Juuli', 'August', 'September', 'Oktoober', 'November', 'Detsember'];
const WD = ['P', 'E', 'T', 'K', 'N', 'R', 'L'];
const L = () => window.LP, esc = s => L().esc(s);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => addD(d, -((d.getDay() + 6) % 7));
const fmt = s => { const d = D(s); return WD[d.getDay()] + ' ' + pad(d.getDate()) + '.' + pad(d.getMonth() + 1); };
const num = v => /^[0-9]/.test(v || '') ? parseFloat(v) : 0;
const VALRE = /^([0-9]{1,2}(\.[05])?|V|TV|P|H|K)$/;

// ---------- riigipühad ja lühendatud päevad (Eesti) ----------
const HOLC = {};
function hol(y) {
  if (HOLC[y]) return HOLC[y];
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const em = Math.floor((h + l - 7 * m + 114) / 31), ed = ((h + l - 7 * m + 114) % 31) + 1, E = new Date(y, em - 1, ed);
  const H = { [y + '-01-01']: 'Uusaasta', [y + '-02-24']: 'Iseseisvuspäev', [iso(addD(E, -2))]: 'Suur reede', [iso(E)]: 'Ülestõusmispühade 1. püha', [y + '-05-01']: 'Kevadpüha', [iso(addD(E, 49))]: 'Nelipühade 1. püha', [y + '-06-23']: 'Võidupüha', [y + '-06-24']: 'Jaanipäev', [y + '-08-20']: 'Taasiseseisvumispäev', [y + '-12-24']: 'Jõululaupäev', [y + '-12-25']: '1. jõulupüha', [y + '-12-26']: '2. jõulupüha' };
  const S = {};
  [y + '-02-24', y + '-06-23', y + '-12-24', (y + 1) + '-01-01'].forEach(t => { let x = addD(D(t), -1); while (x.getDay() === 0 || x.getDay() === 6 || H[iso(x)]) x = addD(x, -1); if (x.getFullYear() === y) S[iso(x)] = 1; });
  return (HOLC[y] = { H, S });
}
const holName = s => hol(+s.slice(0, 4)).H[s] || '';
const isWE = s => { const w = D(s).getDay(); return w === 0 || w === 6; };
const isWork = s => !isWE(s) && !holName(s);
const isShort = s => !!hol(+s.slice(0, 4)).S[s];
const dayNorm = s => isWork(s) ? (isShort(s) ? 5 : 8) : 0;
const days = (a, b) => { const r = []; for (let d = D(a); iso(d) <= b; d = addD(d, 1)) r.push(iso(d)); return r; };
const qOf = s => Math.floor((+s.slice(5, 7) - 1) / 3);
const qRange = (y, q) => [y + '-' + pad(q * 3 + 1) + '-01', iso(new Date(y, q * 3 + 3, 0))];
const mRange = (y, m) => [y + '-' + pad(m + 1) + '-01', iso(new Date(y, m + 1, 0))];

// ---------- olek ----------
const S = { obj: '', cals: [], cal: '', view: 'week', ref: new Date(), people: [], sh: {}, ot: [], ev: [], req: [], edit: false, all: false, me: null, el: null, loaded: [] };
const can = p => L().can(p);
const uid = () => (L().PROFILE || {}).user_id;
const myName = () => (L().PROFILE || {}).name || '';
async function restAll(path) { let out = []; for (let o = 0; o < 20000; o += 1000) { const r = await L().rest(path + '&limit=1000&offset=' + o) || []; out = out.concat(r); if (r.length < 1000) break; } return out; }
const vRange = () => { if (S.view === 'week') { const m = monday(S.ref); return [iso(m), iso(addD(m, 6))]; } return mRange(S.ref.getFullYear(), S.ref.getMonth()); };
const vis = () => S.people.filter(p => p.active && (S.all || p.user_id === uid()));
const shift = (pid, d) => (S.sh[pid] || {})[d] || '';
const hasShifts = (a, b, pv) => (pv || vis()).some(p => Object.keys(S.sh[p.id] || {}).some(d => d >= a && d <= b));
const pName = id => (S.people.find(p => p.id === id) || {}).name || '–';

function stats(p, a, b) {
  let w = 0, n = 0, oa = 0, ou = 0;
  days(a, b).forEach(d => { const v = shift(p.id, d), dn = dayNorm(d) * (+p.load || 1); w += num(v); n += GCFG.ABSENT.includes(v) ? 0 : dn; });
  S.ot.filter(o => o.person_id === p.id && o.day >= a && o.day <= b).forEach(o => { w += +o.hours; if (o.approved) oa += +o.hours; else ou += +o.hours; });
  return { w, n, v: w - n, oa, ou };
}
const sgn = v => (v > 0 ? '+' : '') + (Math.round(v * 10) / 10);

// ---------- laadimine ----------
async function load() {
  S.el.innerHTML = '<div class="sub">Laadin graafikut…</div>';
  try { S.cals = await L().rest('calendars?select=*&active=is.true&order=sort') || []; }
  catch (e) { S.el.innerHTML = '<div class="warn">Graafikut ei saanud laadida: ' + esc(e.message) + '<br><small>Kas v8 SQL on Supabase\'is käivitatud?</small></div>'; return; }
  const va = L().viewAs; if (va) S.cals = S.cals.filter(c => va.cals.includes(c.id) || va.objects.includes(c.object_id));
  const isAdm = (L().PROFILE || {}).role === 'admin';
  if (S.obj) S.cals = S.cals.filter(c => c.object_id === S.obj);
  if (!S.cals.length) {
    const o = objOf(S.obj);
    S.el.innerHTML = `<div class="gtop"><div><h2>Tööaeg ja graafik</h2><div class="hsub">${o ? esc(o.name) : ''}</div></div></div><div class="warn">${o ? `Objektil <b>${esc(o.name)}</b> pole veel graafikut.` : 'Sul pole veel ühtegi graafikut. Küsi juhilt, et ta lisaks sind objekti või graafiku inimeste hulka.'}</div>${o && isAdm && !va ? '<div class="act" style="justify-content:flex-start"><button class="pmb" data-g="newcal">＋ Loo graafik</button></div>' : ''}`;
    const b = S.el.querySelector('[data-g=newcal]'); if (b) b.onclick = () => newCal();
    return;
  }
  if (!S.cals.some(c => c.id === S.cal)) S.cal = L().LS.get('gcal', '') && S.cals.some(c => c.id === L().LS.get('gcal', '')) ? L().LS.get('gcal', '') : S.cals[0].id;
  S.view = L().LS.get('gview', 'week');
  await loadCal(); icsSync();
}
async function loadCal() {
  const c = S.cal;
  const [pp, ed, al, rq] = await Promise.all([L().rest('cal_people?select=*&cal_id=eq.' + c + '&order=sort,id'), L().rpc('cal_can_edit', { c }), L().rpc('cal_sees_all', { c }), L().rest('cal_requests?select=*&cal_id=eq.' + c + '&order=created_at.desc&limit=60')]);
  S.people = pp || []; S.edit = ed === true; S.all = al === true; S.req = rq || [];
  if (L().viewAs) { S.edit = can('cal_edit'); S.all = S.edit || can('cal_all'); if (!S.edit) S.req = S.req.filter(r => r.user_id === uid()); } S.me = S.people.find(p => p.user_id === uid() && p.active) || null;
  await loadRange(); render();
}
async function loadRange() {
  const [a, b] = vRange(), qa = qRange(+a.slice(0, 4), qOf(a))[0], qb = qRange(+b.slice(0, 4), qOf(b))[1];
  const ids = S.people.map(p => p.id); S.sh = {}; S.ot = []; S.ev = [];
  if (ids.length) {
    const [sh, ot] = await Promise.all([restAll(`cal_shifts?select=person_id,day,val&person_id=in.(${ids})&day=gte.${qa}&day=lte.${qb}&order=day`), L().rest(`cal_ot?select=*&person_id=in.(${ids})&day=gte.${qa}&day=lte.${qb}&order=day`)]);
    sh.forEach(r => { (S.sh[r.person_id] = S.sh[r.person_id] || {})[r.day] = r.val; }); S.ot = ot || [];
  }
  S.ev = await L().rest(`cal_events?select=*&cal_id=eq.${S.cal}&day=lte.${b}&or=(day.gte.${a},day_to.gte.${a})&order=day,t_from`) || [];
  S.loaded = [qa, qb]; S.next = '';
  if (ids.length && !hasShifts(a, b)) { try { const n = await L().rest(`cal_shifts?select=day&person_id=in.(${ids})&day=gt.${b}&order=day&limit=1`) || []; S.next = n.length ? n[0].day : ''; } catch (e) { } }
}
async function icsSync() {
  if (L().viewAs) return; const k = 'ics_' + S.cal, last = L().LS.get(k, 0); if (Date.now() - last < 15 * 60000) return; L().LS.set(k, Date.now());
  try { const r = await fn('ics-sync', { cal_id: S.cal }); if (r && r.events) { await loadRange(); render(); } } catch (e) { }
}
async function fn(name, body) { const r = await fetch(L().SB + '/functions/v1/' + name, { method: 'POST', headers: { apikey: L().SBKEY, authorization: 'Bearer ' + await L().token(), 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Viga ' + r.status); return j; }
async function reload() { try { await loadRange(); S.req = await L().rest('cal_requests?select=*&cal_id=eq.' + S.cal + '&order=created_at.desc&limit=60') || []; if (L().viewAs && !S.edit) S.req = S.req.filter(r => r.user_id === uid()); } catch (e) { L().toast('Viga: ' + e.message); } render(); }

// ---------- vaade ----------
const chip = v => v ? `<span class="gs g${/^[0-9]/.test(v) ? (num(v) >= 9 ? '9' : num(v) >= 7 ? '8' : 'x') : v}">${esc(/^[0-9]/.test(v) ? v + ' h' : v)}</span>` : '';
const evChip = e => `<span class="ge g${e.kind}" data-ev="${e.id}" title="${esc(e.title)}">${e.t_from ? esc(e.t_from.slice(0, 5)) + ' ' : ''}${esc(e.title)}${e.floor ? ' · ' + esc(e.floor) : ''}</span>`;
const evOn = (d, pid) => S.ev.filter(e => d >= e.day && d <= (e.day_to || e.day) && (pid == null ? !e.people.length : e.people.includes(pid)));
function title() { const [a, b] = vRange(); if (S.view === 'month') return MON[S.ref.getMonth()] + ' ' + S.ref.getFullYear(); const m = D(a); return `Nädal ${weekNo(m)} · ${pad(m.getDate())}.${pad(m.getMonth() + 1)}–${b.slice(8)}.${b.slice(5, 7)}.${b.slice(0, 4)}`; }
function weekNo(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); }
function dayHead(d, short) { const h = holName(d); return `<th class="${h ? 'hol' : isWE(d) ? 'we' : ''}${d === L().today() ? ' tdy' : ''}" title="${esc(h + (isShort(d) ? ' (lühendatud päev −3 h)' : ''))}">${short ? `${+d.slice(8)}<small>${WD[D(d).getDay()]}</small>` : `${fmt(d)}${h ? `<small>${esc(h)}</small>` : isShort(d) ? '<small>−3 h</small>' : ''}`}</th>`; }
function weekGrid() {
  const [a, b] = vRange(), ds = days(a, b), pv = vis();
  let h = `<table class="gw"><tr><th class="gn"></th>${ds.map(d => dayHead(d)).join('')}<th class="gtot">Kokku</th></tr>`;
  if (ds.some(d => evOn(d, null).length)) h += `<tr class="gall"><th class="gn">Kõik</th>${ds.map(d => `<td>${evOn(d, null).map(evChip).join('')}</td>`).join('')}<td></td></tr>`;
  pv.forEach(p => { const st = stats(p, a, b); h += `<tr><th class="gn">${esc(p.name)}</th>${ds.map(d => `<td class="gc${S.edit || p.id === (S.me || {}).id ? ' gk' : ''}${holName(d) ? ' hol' : isWE(d) ? ' we' : ''}" data-p="${p.id}" data-d="${d}">${chip(shift(p.id, d))}${S.ot.filter(o => o.person_id === p.id && o.day === d).map(o => `<span class="gs got${o.approved ? '' : ' un'}">+${o.hours} h ül</span>`).join('')}${evOn(d, p.id).map(evChip).join('')}</td>`).join('')}<td class="gtot">${sgn(st.w).replace('+', '')} h</td></tr>`; });
  if (!pv.length) h += `<tr><td colspan="9" class="sub">${S.edit ? 'Graafikus pole veel inimesi – lisa need nupust „Inimesed“.' : 'Sind pole selle graafiku inimeste hulgas.'}</td></tr>`;
  if (S.all && pv.length > 1 && hasShifts(a, b, pv)) h += `<tr class="gcov"><th class="gn">9 h kaetud</th>${ds.map(d => { if (!isWork(d) || !pv.some(p => shift(p.id, d))) return '<td></td>'; const w = pv.filter(p => num(shift(p.id, d)) >= 9); return `<td class="${w.length ? 'ok' : 'bad'}">${w.length ? '✓ ' + esc(w.map(p => p.name).join(', ')) : '⚠ keegi pole 9 h'}</td>`; }).join('')}<td></td></tr>`;
  return h + '</table>';
}
function monthGrid() {
  const [a, b] = vRange(), ds = days(a, b), pv = vis();
  let h = `<table class="gm"><tr><th class="gn"></th>${ds.map(d => dayHead(d, 1)).join('')}<th>Kokku</th><th>Norm</th><th>Vahe</th></tr>`;
  pv.forEach(p => { const st = stats(p, a, b); h += `<tr><th class="gn">${esc(p.name)}</th>${ds.map(d => { const v = shift(p.id, d), ot = S.ot.filter(o => o.person_id === p.id && o.day === d), ins = evOn(d, p.id).some(e => e.kind === 'install'); return `<td class="gc${S.edit || p.id === (S.me || {}).id ? ' gk' : ''}${holName(d) ? ' hol' : isWE(d) ? ' we' : ''} v${esc(/^[0-9]/.test(v) ? (num(v) >= 9 ? '9' : num(v) >= 7 ? '8' : 'x') : v)}" data-p="${p.id}" data-d="${d}">${esc(v)}${ot.length ? `<sup class="${ot.every(o => o.approved) ? '' : 'un'}">+${ot.reduce((s, o) => s + +o.hours, 0)}</sup>` : ''}${ins ? '<i class="gdot"></i>' : ''}</td>`; }).join('')}<td><b>${st.w}</b></td><td>${st.n}</td><td class="${st.v > 0 ? 'pos' : st.v < 0 ? 'neg' : ''}">${sgn(st.v)}</td></tr>`; });
  h += `<tr class="gnorm"><th class="gn">Norm (1,0)</th>${ds.map(d => `<td>${dayNorm(d) || ''}</td>`).join('')}<td></td><td><b>${ds.reduce((s, d) => s + dayNorm(d), 0)}</b></td><td></td></tr>`;
  if (S.all && pv.length > 1 && hasShifts(a, b, pv)) h += `<tr class="gcov"><th class="gn">9 h kaetud</th>${ds.map(d => !isWork(d) || !pv.some(p => shift(p.id, d)) ? '<td></td>' : pv.some(p => num(shift(p.id, d)) >= 9) ? '<td class="ok">✓</td>' : '<td class="bad">⚠</td>').join('')}<td colspan="3"></td></tr>`;
  return h + '</table>';
}
function side() {
  const v0 = vRange()[0], y = +v0.slice(0, 4), q = qOf(v0), [qa, qb] = qRange(y, q), pv = vis();
  const open = S.req.filter(r => r.status === 'open'), mine = S.req.filter(r => r.user_id === uid());
  const otU = S.ot.filter(o => !o.approved && pv.some(p => p.id === o.person_id));
  let h = '';
  if (S.edit) h += `<div class="gbox"><h4>Soovid ${open.length ? `<i class="gcnt">${open.length}</i>` : ''}</h4>${open.map(r => `<div class="greq"><b>${esc(r.user_name || pName(r.person_id))}</b>${r.day ? ' · ' + esc(fmt(r.day)) : ''}<div>${esc(r.text)}</div><div class="gact">${r.day && r.person_id ? `<button data-rq="tv" data-id="${r.id}">→ TV</button>` : ''}<button data-rq="done" data-id="${r.id}">✓ Tehtud</button><button data-rq="deny" data-id="${r.id}">✕ Keeldu</button></div></div>`).join('') || '<div class="sub">Avatud soove pole.</div>'}</div>`;
  else if (can('cal_req')) h += `<div class="gbox"><h4>Minu soovid</h4>${mine.slice(0, 8).map(r => `<div class="greq"><span class="gst ${r.status}">${{ open: 'ootel', done: 'tehtud', denied: 'tagasi lükatud' }[r.status]}</span>${r.day ? ' ' + esc(fmt(r.day)) : ''}<div>${esc(r.text)}</div>${r.answer ? `<div class="sub">↳ ${esc(r.answer)}</div>` : ''}</div>`).join('') || '<div class="sub">Soove pole.</div>'}<button class="pmb" data-g="req">Saada soov</button></div>`;
  if (otU.length) h += `<div class="gbox"><h4>Kooskõlastamata ületunnid</h4>${otU.map(o => `<div class="greq"><b>${esc(pName(o.person_id))}</b> · ${esc(fmt(o.day))} · +${o.hours} h${o.note ? `<div>${esc(o.note)}</div>` : ''}${S.edit ? `<div class="gact"><button data-oa="${o.id}">✓ Kooskõlasta</button></div>` : ''}</div>`).join('')}</div>`;
  h += `<div class="gbox"><h4>${q + 1}. kvartal ${y}</h4><div class="sub">${esc(fmt(qa))} – ${esc(fmt(qb))} · summeeritud tööaeg</div>${pv.map(p => { const st = stats(p, qa, qb); if (!hasShifts(qa, qb, [p]) && !st.oa && !st.ou) return `<div class="gq"><b>${esc(p.name)}</b><span class="sub">graafik tegemata</span><span></span></div>`; return `<div class="gq"><b>${esc(p.name)}</b><span>${st.w} / ${st.n} h</span><span class="${st.v > 0 ? 'pos' : st.v < 0 ? 'neg' : ''}">${sgn(st.v)} h</span>${st.oa || st.ou ? `<small>ületunnid: ${st.oa} h kooskõlastatud${st.ou ? `, <b class="neg">${st.ou} h kooskõlastamata</b>` : ''}</small>` : ''}</div>`; }).join('') || '<div class="sub">–</div>'}<div class="gwarn">${esc(GCFG.NOTE)}</div></div>`;
  h += `<div class="gbox gleg"><h4>Tähised</h4><span class="gs g9">9 h</span><span class="gs g8">8 h</span><span class="gs gx">6 h</span>${Object.entries(GCFG.CODES).map(([k, v]) => `<span class="gs g${k}">${k}</span> ${esc(v)}`).join(' ')}<br><span class="ge ginstall">Paigaldus</span> <span class="ge gmeeting">Koosolek</span> <span class="gs got un">+2 h ül</span> kooskõlastamata</div>`;
  return h;
}
const objOf = id => (L().OBJS || []).find(o => o.id === id);
async function newCal() {
  const o = objOf(S.obj) || {}; const nm = prompt('Graafiku nimi (nt linn või kauplus):', o.sub || o.name || ''); if (!nm || !nm.trim()) return;
  const base = (S.obj || 'CAL') + '_' + nm.trim().toUpperCase().normalize('NFD').replace(/[^A-Z0-9]+/g, '').slice(0, 10);
  try { await L().rest('calendars', { method: 'POST', body: JSON.stringify({ id: base + '_' + Date.now().toString(36).slice(-4), object_id: S.obj, name: nm.trim(), sort: 9, active: true }) }); L().toast('Graafik loodud – lisa „Inimesed“'); load(); } catch (e) { L().toast('Viga: ' + e.message); }
}
function render() {
  const el = S.el; if (!el) return;
  const isAdm = (L().PROFILE || {}).role === 'admin';
  el.innerHTML = `<div class="gtop"><div><h2>Tööaeg ja graafik</h2><div class="hsub">${esc(((objOf((S.cals.find(c => c.id === S.cal) || {}).object_id) || {}).name || '') + ' · ' + ((S.cals.find(c => c.id === S.cal) || {}).name || ''))}${S.all ? '' : ' · ainult sinu graafik'}</div></div>
    ${S.cals.length > 1 ? `<div class="gseg">${S.cals.map(c => `<button data-cal="${esc(c.id)}"${c.id === S.cal ? ' class="on"' : ''}>${esc((!S.obj && new Set(S.cals.map(x => x.object_id)).size > 1 ? ((objOf(c.object_id) || {}).name || '') + ' · ' : '') + c.name)}</button>`).join('')}</div>` : ''}
    <div class="gseg"><button data-v="week"${S.view === 'week' ? ' class="on"' : ''}>Nädal</button><button data-v="month"${S.view === 'month' ? ' class="on"' : ''}>Kuu</button></div>
    <div class="gnav"><button data-g="prev">◀</button><button data-g="today">Täna</button><button data-g="next">▶</button><b>${esc(title())}</b></div><span class="gsp"></span>
    <div class="gbtn">${!S.edit && can('cal_req') ? '<button data-g="req">✉ Saada soov</button>' : ''}${(S.me && can('cal_ot')) || S.edit ? '<button data-g="ot">＋ Ületunnid</button>' : ''}${S.edit ? '<button data-g="ev">＋ Sündmus</button><button data-g="ppl">Inimesed</button>' : ''}${S.edit && S.view === 'week' ? '<button data-g="copy" title="Kopeeri eelmise nädala vahetused tühjadele päevadele">⧉ Eelmine nädal</button>' : ''}${S.edit ? '<button data-g="imp">⇪ Impordi Excel</button>' : ''}${can('cal_export') ? '<button data-g="exp">⇩ Excel</button>' : ''}${isAdm ? '<button data-g="ics">Teams</button>' : ''}${isAdm && S.obj && !L().viewAs ? '<button data-g="newcal" title="Lisa sellele objektile veel üks graafik">＋ Graafik</button>' : ''}</div></div>
    ${S.next ? `<div class="gnext">Selles vaates graafikut pole. Graafik jätkub <b>${esc(S.next.slice(8) + '.' + S.next.slice(5, 7) + '.' + S.next.slice(0, 4))}</b> <button data-g="gonext">Mine sinna →</button></div>` : ''}<div class="gbody"><div class="gscroll">${S.view === 'week' ? weekGrid() : monthGrid()}</div><aside class="gside">${side()}</aside></div>`;
  el.querySelectorAll('[data-cal]').forEach(b => b.onclick = async () => { S.cal = b.dataset.cal; L().LS.set('gcal', S.cal); await loadCal(); icsSync(); });
  el.querySelectorAll('[data-v]').forEach(b => b.onclick = async () => { S.view = b.dataset.v; L().LS.set('gview', S.view); await reload(); });
  el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => ACT[b.dataset.g]());
  el.querySelectorAll('td.gk').forEach(td => td.onclick = e => { if (e.target.closest('[data-ev]')) return; cellForm(+td.dataset.p, td.dataset.d); });
  el.querySelectorAll('[data-ev]').forEach(x => x.onclick = e => { e.stopPropagation(); const ev = S.ev.find(v => v.id === +x.dataset.ev); if (S.edit && ev.source !== 'ics') evForm(ev); else evInfo(ev); });
  el.querySelectorAll('[data-rq]').forEach(b => b.onclick = () => decide(+b.dataset.id, b.dataset.rq));
  el.querySelectorAll('[data-oa]').forEach(b => b.onclick = async () => { try { await L().rest('cal_ot?id=eq.' + b.dataset.oa, { method: 'PATCH', body: JSON.stringify({ approved: true, approved_by: myName() }) }); L().toast('Kooskõlastatud'); reload(); } catch (e) { L().toast('Viga: ' + e.message); } });
}
const move = k => { if (S.view === 'week') S.ref = addD(S.ref, 7 * k); else S.ref = new Date(S.ref.getFullYear(), S.ref.getMonth() + k, 1); reload(); };
const ACT = {
  prev: () => move(-1), next: () => move(1), today: () => { S.ref = new Date(); reload(); },
  req: () => reqForm(), ot: () => otForm(S.me && S.me.id, L().today()), ev: () => evForm(null), ppl: () => peopleForm(), copy: () => copyWeek(), gonext: () => { S.ref = D(S.next); reload(); }, newcal: () => newCal(), imp: () => importXlsx(), exp: () => exportXlsx(), ics: () => icsForm(),
};

// ---------- muutmine ----------
async function setShift(pid, d, v) {
  if (v) await L().rest('cal_shifts?on_conflict=person_id,day', { method: 'POST', prefer: 'resolution=merge-duplicates', body: JSON.stringify({ person_id: pid, day: d, val: v, updated_by: myName(), updated_at: new Date().toISOString() }) });
  else await L().rest(`cal_shifts?person_id=eq.${pid}&day=eq.${d}`, { method: 'DELETE' });
  (S.sh[pid] = S.sh[pid] || {})[d] = v; if (!v) delete S.sh[pid][d];
}
function cellForm(pid, d) {
  const p = S.people.find(x => x.id === pid), v = shift(pid, d), ots = S.ot.filter(o => o.person_id === pid && o.day === d), evs = evOn(d, pid);
  const hn = holName(d);
  const C = L().modal(`<i class="gf"></i><h2>${esc(p.name)} · ${esc(fmt(d))}.${d.slice(0, 4)}</h2><div class="sub">${hn ? '🎌 ' + esc(hn) + ' · ' : ''}${isShort(d) ? 'lühendatud päev (−3 h) · ' : ''}päeva norm ${dayNorm(d)} h</div>
    ${S.edit ? `<label>Vahetus</label><div class="gq2">${GCFG.QUICK.map(q => `<button data-q="${q}"${q === v ? ' class="on"' : ''}>${/^[0-9]/.test(q) ? q + ' h' : q}</button>`).join('')}<input id="gcv" placeholder="nt 7.5" value="${/^[0-9]/.test(v) && !GCFG.QUICK.includes(v) ? esc(v) : ''}" style="width:80px"><button data-q="">Tühjenda</button></div>`
      : `<div class="gbig">${chip(v) || '<span class="sub">vahetust pole</span>'}</div>`}
    ${ots.length ? `<h3>Ületunnid</h3>${ots.map(o => `<div class="row">+${o.hours} h ${o.note ? '· ' + esc(o.note) : ''} · ${o.approved ? '✓ kooskõlastatud' : '<span class="miss">kooskõlastamata</span>'} ${S.edit && !o.approved ? `<button data-oa2="${o.id}">✓</button>` : ''}${S.edit || (!o.approved && o.created_by === uid()) ? `<button data-od="${o.id}">Kustuta</button>` : ''}</div>`).join('')}` : ''}
    ${evs.length ? `<h3>Sündmused</h3>${evs.map(e => `<div class="row">${evChip(e)}</div>`).join('')}` : ''}
    <div class="act"><button data-close>Sulge</button>${S.edit || (S.me && S.me.id === pid && can('cal_ot')) ? '<button id="gcOt">＋ Ületunnid</button>' : ''}${S.edit ? '<button id="gcEv">＋ Paigaldus</button>' : can('cal_req') ? '<button class="pmb" id="gcRq">✉ Saada soov</button>' : ''}${S.edit ? '<button class="pmb" id="gcOk">Salvesta</button>' : ''}</div>`);
  const save = async val => { if (val && !VALRE.test(val)) { L().toast('Lubatud: tunnid (nt 8, 7.5) või V, TV, P, H, K'); return; } try { await setShift(pid, d, val); $close(); render(); } catch (e) { L().toast('Viga: ' + e.message); } };
  C.querySelectorAll('[data-q]').forEach(b => b.onclick = () => save(b.dataset.q));
  if (C.querySelector('#gcOk')) C.querySelector('#gcOk').onclick = () => { const x = C.querySelector('#gcv').value.trim().replace(',', '.').toUpperCase(); if (x) save(x); else $close(); };
  if (C.querySelector('#gcOt')) C.querySelector('#gcOt').onclick = () => otForm(pid, d);
  if (C.querySelector('#gcEv')) C.querySelector('#gcEv').onclick = () => evForm({ day: d, people: [pid], kind: 'install' });
  if (C.querySelector('#gcRq')) C.querySelector('#gcRq').onclick = () => reqForm(d);
  C.querySelectorAll('[data-ev]').forEach(x => x.onclick = () => { const ev = S.ev.find(v => v.id === +x.dataset.ev); S.edit && ev.source !== 'ics' ? evForm(ev) : evInfo(ev); });
  C.querySelectorAll('[data-oa2]').forEach(b => b.onclick = async () => { await L().rest('cal_ot?id=eq.' + b.dataset.oa2, { method: 'PATCH', body: JSON.stringify({ approved: true, approved_by: myName() }) }); $close(); reload(); });
  C.querySelectorAll('[data-od]').forEach(b => b.onclick = async () => { await L().rest('cal_ot?id=eq.' + b.dataset.od, { method: 'DELETE' }); $close(); reload(); });
}
const $close = () => document.getElementById('dlg2').classList.remove('open');
function otForm(pid, d) {
  const pv = S.edit ? vis() : [S.me].filter(Boolean); if (!pv.length) { L().toast('Sind pole selle graafiku inimeste hulgas.'); return; }
  const C = L().modal(`<i class="gf"></i><h2>＋ Ületunnid</h2><div class="sub">Kvartali lõpus võrreldakse tehtud tunde normiga. ${esc(GCFG.NOTE)}</div>
    <label>Kes</label><select id="goP">${pv.map(p => `<option value="${p.id}"${p.id === pid ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
    <label>Kuupäev</label><input type="date" id="goD" value="${esc(d || L().today())}"><label>Tunde</label><input id="goH" inputmode="decimal" placeholder="nt 2"><label>Mis tööd (märkus)</label><input id="goN">
    ${S.edit ? '<label class="gck"><input type="checkbox" id="goA" checked> Juhiga kooskõlastatud</label>' : ''}
    <div class="act"><button data-close>Katkesta</button><button class="pmb" id="goOk">Salvesta</button></div>`);
  C.querySelector('#goOk').onclick = async () => {
    const h = parseFloat(C.querySelector('#goH').value.replace(',', '.')); if (!(h > 0 && h <= 16)) { L().toast('Tunnid 0,5–16'); return; }
    try { await L().rest('cal_ot', { method: 'POST', body: JSON.stringify({ person_id: +C.querySelector('#goP').value, day: C.querySelector('#goD').value, hours: h, note: C.querySelector('#goN').value.trim() || null, approved: S.edit && C.querySelector('#goA').checked, approved_by: S.edit && C.querySelector('#goA').checked ? myName() : null, created_by_name: myName() }) }); $close(); L().toast('Ületunnid lisatud'); reload(); } catch (e) { L().toast('Viga: ' + e.message); }
  };
}
function reqForm(d) {
  const C = L().modal(`<i class="gf"></i><h2>✉ Saada soov</h2><div class="sub">Kirjuta vabalt, mida soovid (vaba päev, päeva vahetus, lisatunnid…). Graafikut muudab juht.</div>
    <label>Kuupäev (kui puudutab kindlat päeva)</label><input type="date" id="grD" value="${esc(d || '')}"><label>Soov</label><textarea id="grT" rows="4" placeholder="nt Palun vaba päev 15.01, vahetan Angelaga"></textarea>
    <div class="act"><button data-close>Katkesta</button><button class="pmb" id="grOk">Saada</button></div>`);
  C.querySelector('#grOk').onclick = async () => {
    const t = C.querySelector('#grT').value.trim(); if (!t) { L().toast('Kirjuta soov'); return; }
    try { await L().rest('cal_requests', { method: 'POST', body: JSON.stringify({ cal_id: S.cal, person_id: S.me ? S.me.id : null, day: C.querySelector('#grD').value || null, text: t, user_id: uid(), user_name: myName() }) }); $close(); L().toast('Soov saadetud juhile'); reload(); } catch (e) { L().toast('Viga: ' + e.message); }
  };
}
async function decide(id, how) {
  const r = S.req.find(x => x.id === id); let ans = null;
  if (how === 'deny') { ans = prompt('Põhjus (näeb soovija):', ''); if (ans === null) return; }
  try {
    if (how === 'tv') await setShift(r.person_id, r.day, 'TV');
    await L().rest('cal_requests?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ status: how === 'deny' ? 'denied' : 'done', answer: how === 'tv' ? 'Vaba päev (TV) ' + fmt(r.day) + ' kinnitatud' : ans, decided_by: myName(), decided_at: new Date().toISOString() }) });
    L().toast(how === 'deny' ? 'Tagasi lükatud' : 'Tehtud'); reload();
  } catch (e) { L().toast('Viga: ' + e.message); }
}
function evInfo(e) { L().modal(`<i class="gf"></i><h2>${e.kind === 'meeting' ? '👥 Koosolek' : e.kind === 'install' ? '🔧 Paigaldus' : 'Sündmus'}</h2><div class="row"><b>${esc(e.title)}</b></div><div class="row">${esc(fmt(e.day))}${e.day_to && e.day_to !== e.day ? ' – ' + esc(fmt(e.day_to)) : ''} ${e.t_from ? esc(e.t_from.slice(0, 5) + '–' + (e.t_to || '').slice(0, 5)) : ''}</div>${e.floor ? `<div class="row">Korrus: ${esc(e.floor)}</div>` : ''}${e.people.length ? `<div class="row">${esc(e.people.map(pName).join(', '))}</div>` : ''}${e.source === 'ics' ? '<div class="sub">Tuleb Outlooki/Teamsi kalendrist – muuda seal.</div>' : ''}<div class="act"><button data-close>Sulge</button></div>`); }
function evForm(e) {
  e = e || { day: L().today(), people: [], kind: 'install' };
  const pj = (L().PROJECTS || []).filter(p => p.status === 'active');
  const C = L().modal(`<i class="gf"></i><h2>${e.id ? 'Muuda sündmust' : '＋ Sündmus'}</h2>
    <label>Liik</label><select id="geK"><option value="install">🔧 Paigaldus</option><option value="meeting">👥 Koosolek</option><option value="other">Muu</option></select>
    <div id="geProj"><label>Projekt</label><select id="geP"><option value="">–</option>${pj.map(p => `<option value="${esc(p.id)}"${p.id === e.project_id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select><label>Korrus / maja</label><input id="geF" value="${esc(e.floor || '')}" placeholder="nt 3. korrus, K22"></div>
    <label>Pealkiri</label><input id="geT" value="${esc(e.title || '')}" placeholder="tühjaks jättes = projekti nimi">
    <div class="g2"><div><label>Alates</label><input type="date" id="geD" value="${esc(e.day)}"></div><div><label>Kuni</label><input type="date" id="geD2" value="${esc(e.day_to || '')}"></div></div>
    <div class="g2"><div><label>Kell</label><input type="time" id="geA" value="${esc((e.t_from || '').slice(0, 5))}"></div><div><label>kuni</label><input type="time" id="geB" value="${esc((e.t_to || '').slice(0, 5))}"></div></div>
    <label>Kes</label><div class="gpl">${S.people.filter(p => p.active).map(p => `<label class="gck"><input type="checkbox" value="${p.id}"${e.people.includes(p.id) ? ' checked' : ''}> ${esc(p.name)}</label>`).join('')}</div><div class="sub">Kedagi märkimata = näidatakse real „Kõik“.</div>
    <div class="act">${e.id ? '<button id="geDel" class="dang">Kustuta</button>' : ''}<button data-close>Katkesta</button><button class="pmb" id="geOk">Salvesta</button></div>`);
  const k = C.querySelector('#geK'); k.value = e.kind; const sp = () => C.querySelector('#geProj').style.display = k.value === 'install' ? '' : 'none'; k.onchange = sp; sp();
  C.querySelector('#geOk').onclick = async () => {
    const pid = C.querySelector('#geP').value, kind = k.value, fl = C.querySelector('#geF').value.trim();
    const t = C.querySelector('#geT').value.trim() || (kind === 'install' && pid ? (pj.find(p => p.id === pid) || {}).name : '');
    if (!t) { L().toast('Lisa pealkiri või projekt'); return; }
    const body = { cal_id: S.cal, kind, title: t, project_id: kind === 'install' ? pid || null : null, floor: kind === 'install' ? fl || null : null, day: C.querySelector('#geD').value, day_to: C.querySelector('#geD2').value || null, t_from: C.querySelector('#geA').value || null, t_to: C.querySelector('#geB').value || null, people: [...C.querySelectorAll('.gpl input:checked')].map(x => +x.value), created_by_name: myName() };
    if (!body.day) { L().toast('Kuupäev puudub'); return; } if (body.day_to && body.day_to < body.day) { L().toast('„Kuni“ on enne „Alates“'); return; }
    try { await L().rest('cal_events' + (e.id ? '?id=eq.' + e.id : ''), { method: e.id ? 'PATCH' : 'POST', body: JSON.stringify(body) }); $close(); reload(); } catch (er) { L().toast('Viga: ' + er.message); }
  };
  if (C.querySelector('#geDel')) C.querySelector('#geDel').onclick = async () => { if (!confirm('Kustuta sündmus?')) return; await L().rest('cal_events?id=eq.' + e.id, { method: 'DELETE' }); $close(); reload(); };
}
async function peopleForm() {
  let users = []; try { users = await L().rest('profiles?select=user_id,name,role&active=is.true&order=name') || []; } catch (e) { }
  const row = (p, i) => `<tr data-i="${i}"><td><input class="gpn" value="${esc(p.name)}"></td><td>${users.length ? `<select class="gpu"><option value="">– pole kasutaja –</option>${users.map(u => `<option value="${u.user_id}"${u.user_id === p.user_id ? ' selected' : ''}>${esc(u.name)} (${esc(L().ROLE_N[u.role] || u.role)})</option>`).join('')}</select>` : esc((users.find(u => u.user_id === p.user_id) || {}).name || (p.user_id ? 'seotud' : '–'))}</td><td><input class="gpl2" value="${p.load ?? 1}" style="width:56px"></td><td><input class="gpo" value="${p.ot_prev ?? 0}" style="width:56px"></td><td><input class="gps" value="${p.sort ?? 0}" style="width:46px"></td><td><input type="checkbox" class="gpa"${p.active !== false ? ' checked' : ''}></td></tr>`;
  const list = S.people.map(p => ({ ...p }));
  const C = L().modal(`<i class="gf"></i><h2>Graafiku inimesed · ${esc((S.cals.find(c => c.id === S.cal) || {}).name)}</h2><div class="sub">Nimesid saab vahetada. Kasutajaga sidumisel näeb inimene oma graafikut ja saab saata soove. Koormus 1 = täiskoht (norm korrutatakse). Eemaldatud inimene jääb ajalukku.</div>
    <div class="tbl"><table id="gpT"><tr><th>Nimi</th><th>Kasutaja</th><th>Koormus</th><th>Eelm. a ületunnid</th><th>Järjekord</th><th>Aktiivne</th></tr>${list.map(row).join('')}</table></div>
    <div class="act" style="justify-content:flex-start"><button id="gpAdd">＋ Lisa inimene</button></div><div class="act"><button data-close>Katkesta</button><button class="pmb" id="gpOk">Salvesta</button></div>`);
  C.querySelector('#gpAdd').onclick = () => { list.push({ name: '', load: 1, ot_prev: 0, sort: list.length + 1, active: true }); C.querySelector('#gpT').insertAdjacentHTML('beforeend', row(list[list.length - 1], list.length - 1)); };
  C.querySelector('#gpOk').onclick = async () => {
    try {
      for (const tr of C.querySelectorAll('#gpT tr[data-i]')) {
        const p = list[+tr.dataset.i], u = tr.querySelector('.gpu');
        const b = { name: tr.querySelector('.gpn').value.trim(), load: parseFloat(tr.querySelector('.gpl2').value.replace(',', '.')) || 1, ot_prev: parseFloat(tr.querySelector('.gpo').value.replace(',', '.')) || 0, sort: parseInt(tr.querySelector('.gps').value) || 0, active: tr.querySelector('.gpa').checked };
        if (u) b.user_id = u.value || null;
        if (!b.name) continue;
        if (p.id) { const o = S.people.find(x => x.id === p.id); if (Object.keys(b).some(k => String(b[k] ?? '') !== String(o[k] ?? ''))) await L().rest('cal_people?id=eq.' + p.id, { method: 'PATCH', body: JSON.stringify(b) }); }
        else await L().rest('cal_people', { method: 'POST', body: JSON.stringify({ ...b, cal_id: S.cal }) });
      }
      $close(); L().toast('Salvestatud'); loadCal();
    } catch (e) { L().toast('Viga: ' + e.message); }
  };
}
async function copyWeek() {
  const [a] = vRange(), pv = vis(); let n = 0;
  if (!confirm('Kopeerin eelmise nädala vahetused selle nädala tühjadele päevadele. Riigipühale tööpäeva ei kopeerita. Jätkan?')) return;
  try {
    if (a.slice(0, 7) !== iso(addD(D(a), -7)).slice(0, 7) || iso(addD(D(a), -7)) < S.loaded[0]) { const sh = await restAll(`cal_shifts?select=person_id,day,val&person_id=in.(${pv.map(p => p.id)})&day=gte.${iso(addD(D(a), -7))}&day=lt.${a}`); sh.forEach(r => { (S.sh[r.person_id] = S.sh[r.person_id] || {})[r.day] = r.val; }); }
    const rows = [];
    pv.forEach(p => days(a, iso(addD(D(a), 6))).forEach(d => { const src = shift(p.id, iso(addD(D(d), -7))); if (!src || shift(p.id, d)) return; if (holName(d) && /^[0-9]/.test(src)) return; rows.push({ person_id: p.id, day: d, val: src, updated_by: myName() }); }));
    if (rows.length) await L().rest('cal_shifts?on_conflict=person_id,day', { method: 'POST', prefer: 'resolution=merge-duplicates', body: JSON.stringify(rows) });
    n = rows.length; L().toast(n ? `Kopeeritud ${n} vahetust` : 'Midagi polnud kopeerida'); reload();
  } catch (e) { L().toast('Viga: ' + e.message); }
}

// ---------- Excel ----------
let xlsxP = null;
const xlsx = () => xlsxP || (xlsxP = new Promise((ok, no) => { if (window.XLSX) return ok(window.XLSX); const s = document.createElement('script'); s.src = GCFG.XLSX; s.onload = () => ok(window.XLSX); s.onerror = () => { xlsxP = null; no(new Error('Exceli moodulit ei saanud laadida (internet?)')); }; document.head.appendChild(s); }));
function importXlsx() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xls';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const X = await xlsx(), wb = X.read(await f.arrayBuffer(), { type: 'array' });
      const res = {}, meta = {}; let year = 0;
      const sd = wb.Sheets.Seaded; if (sd) for (let r = 7; r <= 18; r++) { const nm = (sd['A' + r] || {}).v; if (nm) meta[String(nm).trim().toLowerCase()] = { load: +(sd['B' + r] || {}).v || 1, ot: +(sd['C' + r] || {}).v || 0 }; }
      wb.SheetNames.forEach(sn => {
        const mi = MON.findIndex(m => m.toLowerCase() === sn.trim().toLowerCase().slice(0, m.length)); if (mi < 0) return;
        const rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null });
        const yt = rows.slice(0, 4).map(r => (r || []).join(' ')).join(' ').match(/20\d\d/); const y = yt ? +yt[0] : year || new Date().getFullYear(); year = y;
        const hr = rows.findIndex(r => r && /^kuup/i.test(String(r[0] || ''))); if (hr < 0) return;
        const cols = []; rows[hr].forEach((v, c) => { if (c > 0 && +v >= 1 && +v <= 31) cols.push([c, +v]); });
        for (let r = hr + 1; r < Math.min(rows.length, hr + 30); r++) {
          const nm = String((rows[r] || [])[0] || '').trim(); if (!nm || /^(nädalap|märge|norm|kokku|legend|tähis|ületunn)/i.test(nm)) continue;
          cols.forEach(([c, dd]) => { let v = rows[r][c]; if (v == null || v === '') return; v = typeof v === 'number' ? String(Math.round(v * 2) / 2) : String(v).trim().toUpperCase().replace(',', '.'); if (!VALRE.test(v)) return; const d = y + '-' + pad(mi + 1) + '-' + pad(dd); if (D(d).getMonth() !== mi) return; (res[nm] = res[nm] || {})[d] = v; });
        }
      });
      const names = Object.keys(res); if (!names.length) { L().toast('Failist ei leitud graafikut (lehed kuude nimedega, rida „Kuupäev“).'); return; }
      const cnt = names.reduce((s, n) => s + Object.keys(res[n]).length, 0), ds = names.flatMap(n => Object.keys(res[n])).sort();
      if (!confirm(`Leitud ${cnt} vahetust (${ds[0]} – ${ds[ds.length - 1]})\nInimesed: ${names.join(', ')}\n\nPuuduvad inimesed lisatakse graafikusse „${(S.cals.find(c => c.id === S.cal) || {}).name}“. Samade päevade olemasolevad vahetused kirjutatakse üle. Impordin?`)) return;
      for (const nm of names) {
        let p = S.people.find(x => x.name.trim().toLowerCase() === nm.toLowerCase());
        if (!p) { const m = meta[nm.toLowerCase()] || {}; const r = await L().rest('cal_people', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ cal_id: S.cal, name: nm, load: m.load || 1, ot_prev: m.ot || 0, sort: S.people.length + 1 }) }); p = r[0]; S.people.push(p); }
        const rows = Object.entries(res[nm]).map(([day, val]) => ({ person_id: p.id, day, val, updated_by: myName() }));
        for (let i = 0; i < rows.length; i += 500) await L().rest('cal_shifts?on_conflict=person_id,day', { method: 'POST', prefer: 'resolution=merge-duplicates', body: JSON.stringify(rows.slice(i, i + 500)) });
      }
      L().toast(`Imporditud ${cnt} vahetust`); S.ref = D(ds[0]); loadCal();
    } catch (e) { L().toast('Import ebaõnnestus: ' + e.message); }
  };
  inp.click();
}
async function exportXlsx() {
  const y = S.ref.getFullYear(), cal = S.cals.find(c => c.id === S.cal) || {};
  try {
    const X = await xlsx(), pv = vis(), ids = S.people.map(p => p.id);
    const save = { sh: S.sh, ot: S.ot }; S.sh = {}; S.ot = [];
    (await restAll(`cal_shifts?select=person_id,day,val&person_id=in.(${ids})&day=gte.${y}-01-01&day=lte.${y}-12-31&order=day`)).forEach(r => { (S.sh[r.person_id] = S.sh[r.person_id] || {})[r.day] = r.val; });
    S.ot = await restAll(`cal_ot?select=*&person_id=in.(${ids})&day=gte.${y}-01-01&day=lte.${y}-12-31&order=day`);
    const wb = X.utils.book_new();
    MON.forEach((mn, m) => {
      const [a, b] = mRange(y, m), ds = days(a, b);
      const aoa = [[`Tööajagraafik – ${mn} ${y}`], [cal.name || ''], [], ['Kuupäev', ...ds.map(d => +d.slice(8)), 'Kokku', 'Norm', 'Vahe', 'Ületunnid (kooskõl.)'], ['Nädalapäev', ...ds.map(d => WD[D(d).getDay()])], ['Märge', ...ds.map(d => holName(d) ? 'P' : isShort(d) ? '-3h' : '')]];
      pv.forEach(p => { const st = stats(p, a, b); aoa.push([p.name, ...ds.map(d => { const v = shift(p.id, d); return /^[0-9]/.test(v) ? num(v) : v; }), st.w, st.n, st.v, st.oa]); });
      aoa.push([], ['Norm (1,0)', ...ds.map(d => dayNorm(d) || ''), '', ds.reduce((s, d) => s + dayNorm(d), 0)], [], ['Tähised: tunnid; V vaba; TV tellitud vaba; P puhkus; H haigus; K koolitus. P (märge) = riigipüha, -3h = lühendatud päev.'], [GCFG.NOTE]);
      const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 14 }, ...ds.map(() => ({ wch: 4 })), { wch: 7 }, { wch: 7 }, { wch: 7 }, { wch: 10 }]; X.utils.book_append_sheet(wb, ws, mn);
    });
    const kq = [['Kvartalid – summeeritud tööaeg ' + y], [], ['Nimi', 'Kvartal', 'Tehtud h', 'Norm h', 'Vahe h', 'Ületunnid kooskõlastatud h', 'Ületunnid kooskõlastamata h']];
    pv.forEach(p => { for (let q = 0; q < 4; q++) { const [a, b] = qRange(y, q), st = stats(p, a, b); kq.push([p.name, q + 1 + '. kv', st.w, st.n, st.v, st.oa, st.ou]); } const st = stats(p, y + '-01-01', y + '-12-31'); kq.push([p.name, 'Aasta', st.w, st.n, st.v, st.oa, st.ou], [p.name, 'Eelm. aasta ületunnid', +p.ot_prev || 0], []); });
    kq.push([GCFG.NOTE]); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(kq), 'Kvartalid');
    const ol = [['Kuupäev', 'Nimi', 'Tunnid', 'Märkus', 'Kooskõlastatud', 'Kooskõlastas', 'Sisestas']]; S.ot.filter(o => pv.some(p => p.id === o.person_id)).forEach(o => ol.push([o.day, pName(o.person_id), +o.hours, o.note || '', o.approved ? 'jah' : 'ei', o.approved_by || '', o.created_by_name || '']));
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(ol), 'Ületunnid');
    X.writeFile(wb, `Tooaeg_${(cal.name || S.cal).replace(/[^\wÕÄÖÜõäöü-]+/g, '_')}_${y}.xlsx`);
    S.sh = save.sh; S.ot = save.ot;
  } catch (e) { L().toast('Eksport ebaõnnestus: ' + e.message); reload(); }
}
async function icsForm() {
  let st = {}; try { st = (await L().rest('cal_settings?select=*&cal_id=eq.' + S.cal) || [])[0] || {}; } catch (e) { L().toast('Viga: ' + e.message); return; }
  const C = L().modal(`<i class="gf"></i><h2>Teamsi / Outlooki koosolekud</h2><div class="sub">Graafik ${esc((S.cals.find(c => c.id === S.cal) || {}).name)}. Koosolekud tulevad sisse ainult lugemiseks, uuenevad kõige rohkem iga 15 min järel (kui keegi graafiku avab).</div>
    <ol class="sub"><li>Outlook veebis → ⚙ Seaded → Kalender → Jagatud kalendrid → <b>Avalda kalender</b>.</li><li>Vali kalender ja õigus <b>„Saab vaadata kõiki üksikasju“</b> → Avalda.</li><li>Kopeeri <b>ICS</b>-link ja kleebi siia.</li></ol>
    <label>ICS-link</label><input id="giU" value="${esc(st.ics_url || '')}" placeholder="https://outlook.office365.com/owa/calendar/…/calendar.ics">
    <div class="sub">${st.ics_synced_at ? 'Viimati: ' + esc(new Date(st.ics_synced_at).toLocaleString('et-EE')) : 'Pole veel sünkrooninud'}${st.ics_error ? ' · <span class="miss">' + esc(st.ics_error) + '</span>' : ''}</div>
    <div class="act"><button data-close>Sulge</button><button id="giS">Sünkrooni kohe</button><button class="pmb" id="giOk">Salvesta</button></div>`);
  const saveU = async () => { const u = C.querySelector('#giU').value.trim(); if (u && !/^(https|webcal):\/\//i.test(u)) throw new Error('Link peab algama https://'); await L().rest('cal_settings?on_conflict=cal_id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: JSON.stringify({ cal_id: S.cal, ics_url: u || null }) }); };
  C.querySelector('#giOk').onclick = async () => { try { await saveU(); L().toast('Salvestatud'); $close(); } catch (e) { L().toast('Viga: ' + e.message); } };
  C.querySelector('#giS').onclick = async () => { try { await saveU(); const r = await fn('ics-sync', { cal_id: S.cal, force: true }); L().toast(r.skipped ? 'Vahele jäetud: ' + r.skipped : 'Koosolekuid: ' + r.events); $close(); reload(); } catch (e) { L().toast('Viga: ' + e.message); } };
}

window.Graafik = { open(el, obj) { S.el = el; S.obj = obj || ''; load(); }, _t: { hol, dayNorm, isShort, days, stats, S } };
})();
