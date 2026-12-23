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
const S = { obj: '', cals: [], cal: '', view: 'week', ref: new Date(), people: [], sh: {}, ot: [], ev: [], req: [], edit: false, all: false, me: null, el: null, loaded: [], side: false };
const can = p => L().can(p);
const uid = () => (L().PROFILE || {}).user_id;
const myName = () => (L().PROFILE || {}).name || '';
async function restAll(path) { let out = []; for (let o = 0; o < 20000; o += 1000) { const r = await L().rest(path + '&limit=1000&offset=' + o) || []; out = out.concat(r); if (r.length < 1000) break; } return out; }
const vRange = () => { if (S.view === 'week') { const m = monday(S.ref); return [iso(m), iso(addD(m, 6))]; } return mRange(S.ref.getFullYear(), S.ref.getMonth()); };
const vis = () => S.people.filter(p => p.active && (S.all || p.user_id === uid()));
const shift = (pid, d) => (S.sh[pid] || {})[d] || '';
const hasShifts = (a, b, pv) => (pv || vis()).some(p => Object.keys(S.sh[p.id] || {}).some(d => d >= a && d <= b));
const evAll = () => S.edit || can('cal_ev_all');
const evOwn = () => !!S.me && can('cal_ev_own');
const canEv = () => evAll() || evOwn();
const evEditable = e => e.source !== 'ics' && (evAll() || (evOwn() && e.created_by === uid()));
const cellClick = pid => S.edit || evAll() || pid === (S.me || {}).id;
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
  if (window.Chat && !L().viewAs) window.Chat.embed(document.getElementById('schedChat'), { cal: c });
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
const evChip = e => `<span class="ge g${e.kind}" data-ev="${e.id}" title="${esc(e.title)}">${e.t_from ? esc(e.t_from.slice(0, 5)) + ' ' : ''}${esc(e.title)}${e.floor ? ' · ' + esc(e.floor) : ''}${(e.files || []).length ? ' 📎' : ''}</span>`;
const evOn = (d, pid) => S.ev.filter(e => d >= e.day && d <= (e.day_to || e.day) && (pid == null ? !e.people.length : e.people.includes(pid)));
function title() { const [a, b] = vRange(); if (S.view === 'month') return MON[S.ref.getMonth()] + ' ' + S.ref.getFullYear(); const m = D(a); return `Nädal ${weekNo(m)} · ${pad(m.getDate())}.${pad(m.getMonth() + 1)}–${b.slice(8)}.${b.slice(5, 7)}.${b.slice(0, 4)}`; }
function weekNo(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); }
function dayHead(d, short) { const h = holName(d); return `<th class="${h ? 'hol' : isWE(d) ? 'we' : ''}${d === L().today() ? ' tdy' : ''}" title="${esc(h + (isShort(d) ? ' (lühendatud päev −3 h)' : ''))}">${short ? `${+d.slice(8)}<small>${WD[D(d).getDay()]}</small>` : `${fmt(d)}${h ? `<small>${esc(h)}</small>` : isShort(d) ? '<small>−3 h</small>' : ''}`}</th>`; }
function weekGrid() {
  const [a, b] = vRange(), ds = days(a, b), pv = vis();
  let h = `<table class="gw"><tr><th class="gn"></th>${ds.map(d => dayHead(d)).join('')}<th class="gtot">Kokku</th></tr>`;
  if (ds.some(d => evOn(d, null).length)) h += `<tr class="gall"><th class="gn">Kõik</th>${ds.map(d => `<td class="gc" data-d="${d}">${evOn(d, null).map(evChip).join('')}</td>`).join('')}<td></td></tr>`;
  pv.forEach(p => { const st = stats(p, a, b); h += `<tr><th class="gn">${esc(p.name)}</th>${ds.map(d => `<td class="gc${cellClick(p.id) ? ' gk' : ''}${holName(d) ? ' hol' : isWE(d) ? ' we' : ''}" data-p="${p.id}" data-d="${d}">${chip(shift(p.id, d))}${S.ot.filter(o => o.person_id === p.id && o.day === d).map(o => `<span class="gs got${o.approved ? '' : ' un'}">+${o.hours} h ül</span>`).join('')}${evOn(d, p.id).map(evChip).join('')}</td>`).join('')}<td class="gtot">${sgn(st.w).replace('+', '')} h</td></tr>`; });
  if (!pv.length) h += `<tr><td colspan="9" class="sub">${S.edit ? 'Graafikus pole veel inimesi – lisa need nupust „Inimesed“.' : 'Sind pole selle graafiku inimeste hulgas.'}</td></tr>`;
  if (S.all && pv.length > 1 && hasShifts(a, b, pv)) h += `<tr class="gcov"><th class="gn">9 h kaetud</th>${ds.map(d => { if (!isWork(d) || !pv.some(p => shift(p.id, d))) return '<td></td>'; const w = pv.filter(p => num(shift(p.id, d)) >= 9); return `<td class="${w.length ? 'ok' : 'bad'}">${w.length ? '✓ ' + esc(w.map(p => p.name).join(', ')) : '⚠ keegi pole 9 h'}</td>`; }).join('')}<td></td></tr>`;
  return h + '</table>';
}
function monthGrid() {
  const [a, b] = vRange(), ds = days(a, b), pv = vis();
  let h = `<table class="gm"><tr><th class="gn"></th>${ds.map(d => dayHead(d, 1)).join('')}<th>Kokku</th><th>Norm</th><th>Vahe</th></tr>`;
  pv.forEach(p => { const st = stats(p, a, b); h += `<tr><th class="gn">${esc(p.name)}</th>${ds.map(d => { const v = shift(p.id, d), ot = S.ot.filter(o => o.person_id === p.id && o.day === d), ins = evOn(d, p.id).some(e => e.kind === 'install'); return `<td class="gc${cellClick(p.id) ? ' gk' : ''}${holName(d) ? ' hol' : isWE(d) ? ' we' : ''} v${esc(/^[0-9]/.test(v) ? (num(v) >= 9 ? '9' : num(v) >= 7 ? '8' : 'x') : v)}" data-p="${p.id}" data-d="${d}">${esc(v)}${ot.length ? `<sup class="${ot.every(o => o.approved) ? '' : 'un'}">+${ot.reduce((s, o) => s + +o.hours, 0)}</sup>` : ''}${ins ? '<i class="gdot"></i>' : ''}</td>`; }).join('')}<td><b>${st.w}</b></td><td>${st.n}</td><td class="${st.v > 0 ? 'pos' : st.v < 0 ? 'neg' : ''}">${sgn(st.v)}</td></tr>`; });
  h += `<tr class="gnorm"><th class="gn">Norm (1,0)</th>${ds.map(d => `<td>${dayNorm(d) || ''}</td>`).join('')}<td></td><td><b>${ds.reduce((s, d) => s + dayNorm(d), 0)}</b></td><td></td></tr>`;
  if (S.all && pv.length > 1 && hasShifts(a, b, pv)) h += `<tr class="gcov"><th class="gn">9 h kaetud</th>${ds.map(d => !isWork(d) || !pv.some(p => shift(p.id, d)) ? '<td></td>' : pv.some(p => num(shift(p.id, d)) >= 9) ? '<td class="ok">✓</td>' : '<td class="bad">⚠</td>').join('')}<td colspan="3"></td></tr>`;
  return h + '</table>';
}
function side() {
  const v0 = vRange()[0], y = +v0.slice(0, 4), q = qOf(v0), [qa, qb] = qRange(y, q), pv = vis();
  const open = S.req.filter(r => r.status === 'open'), mine = S.req.filter(r => r.user_id === uid());
  const otU = S.ot.filter(o => !o.approved && pv.some(p => p.id === o.person_id));
  let h = '';
  if (S.edit) h += `<div class="gbox"><h4>Soovid ${open.length ? `<i class="gcnt">${open.length}</i>` : ''}</h4>${open.map(r => `<div class="greq"><b>${esc(r.user_name || pName(r.person_id))}</b>${r.day ? ' · ' + esc(fmt(r.day)) : ''}${!reqPerson(r) ? ' <span class="miss" title="Seo inimene nupu „Inimesed“ all">(pole graafikus)</span>' : ''}<div>${esc(r.text)}</div><div class="gact">${r.day && reqPerson(r) ? `<button data-rq="tv" data-id="${r.id}">→ TV</button>` : ''}<button data-rq="done" data-id="${r.id}">✓ Tehtud</button><button data-rq="deny" data-id="${r.id}">✕ Keeldu</button></div></div>`).join('') || '<div class="sub">Avatud soove pole.</div>'}</div>`;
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
// soovid, kvartali kokkuvõte ja tähised on nupu „Ülevaade“ all (vaikimisi peidus), et tiimi vestlus oleks graafiku all kohe näha
function sideBtnLabel() { const n = (S.req || []).filter(r => r.status === 'open').length; return (S.side ? '✓ ' : '') + 'Ülevaade (soovid, kvartal, tähised)' + (n ? ' · ' + n + ' soovi' : ''); }
function sideBtn() { const n = (S.req || []).filter(r => r.status === 'open').length; return `<button id="gSide"${S.side ? ' class="on"' : ''} title="Soovid, kvartali tunnid ja tähised">Ülevaade${n ? ` <i class="gcnt">${n}</i>` : ''}</button>`; }
function render() {
  const el = S.el; if (!el) return;
  const isAdm = (L().PROFILE || {}).role === 'admin';
  const acts = [[sideBtnLabel(), 'side'], !S.edit && can('cal_req') ? ['✉ Saada soov', 'req'] : 0, (S.me && can('cal_ot')) || S.edit ? ['＋ Ületunnid', 'ot'] : 0, canEv() ? ['＋ Töö / sündmus', 'ev'] : 0, S.edit ? ['Inimesed', 'ppl'] : 0, S.edit && S.view === 'week' ? ['⧉ Kopeeri eelmine nädal', 'copy'] : 0, S.edit ? ['⇪ Impordi Excel', 'imp'] : 0, can('cal_export') ? ['⇩ Ekspordi Excel', 'exp'] : 0, isAdm ? ['Teams kalender', 'ics'] : 0, isAdm && S.obj && !L().viewAs ? ['＋ Uus graafik', 'newcal'] : 0].filter(Boolean);
  const cal = S.cals.find(c => c.id === S.cal) || {};
  el.innerHTML = `<div class="gtop"><div class="gt1"><h2>Graafik</h2>${S.cals.length > 1 ? `<div class="gseg">${S.cals.map(c => `<button data-cal="${esc(c.id)}"${c.id === S.cal ? ' class="on"' : ''}>${esc((!S.obj && new Set(S.cals.map(x => x.object_id)).size > 1 ? ((objOf(c.object_id) || {}).name || '') + ' · ' : '') + c.name)}</button>`).join('')}</div>` : `<span class="hsub">${esc(cal.name || '')}</span>`}${S.all ? '' : '<span class="hsub">ainult sinu graafik</span>'}</div>
    <div class="gt2"><div class="gnav"><button data-g="prev">◀</button><button data-g="today">Täna</button><button data-g="next">▶</button><b>${esc(title())}</b></div><span class="gsp"></span>
    <div class="gseg"><button data-v="week"${S.view === 'week' ? ' class="on"' : ''}>Nädal</button><button data-v="month"${S.view === 'month' ? ' class="on"' : ''}>Kuu</button></div>
    <div class="gmenu"><button id="gMenuB" class="${S.side ? 'on' : ''}">Toimingud ▾${(S.req || []).filter(r => r.status === 'open').length ? ` <i class="gcnt">${(S.req || []).filter(r => r.status === 'open').length}</i>` : ''}</button><div class="gmenul" id="gMenuL" hidden>${acts.map(([t, a]) => `<button data-ga="${a}">${t}</button>`).join('')}</div></div></div></div>
    <div class="gbody${S.side ? '' : ' noside'}"><div class="gscroll">${S.view === 'week' ? weekGrid() : monthGrid()}</div>${S.side ? `<aside class="gside">${side()}</aside>` : ''}</div>`;
  el.querySelectorAll('[data-cal]').forEach(b => b.onclick = async () => { S.cal = b.dataset.cal; L().LS.set('gcal', S.cal); await loadCal(); icsSync(); });
  el.querySelectorAll('[data-v]').forEach(b => b.onclick = async () => { S.view = b.dataset.v; L().LS.set('gview', S.view); await reload(); });
  el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => ACT[b.dataset.g]());
  const mb = el.querySelector('#gMenuB'), ml = el.querySelector('#gMenuL');
  if (mb) { mb.onclick = e => { e.stopPropagation(); ml.hidden = !ml.hidden; if (!ml.hidden) setTimeout(() => document.addEventListener('click', function cl() { ml.hidden = true; document.removeEventListener('click', cl); }), 0); };
    ml.querySelectorAll('[data-ga]').forEach(b => b.onclick = e => { e.stopPropagation(); ml.hidden = true; const a = b.dataset.ga; if (a === 'side') { S.side = !S.side; L().LS.set('gside', S.side); render(); } else ACT[a](); }); }
  const sb = el.querySelector('#gSide'); if (sb) sb.onclick = () => { S.side = !S.side; L().LS.set('gside', S.side); render(); };
  el.querySelectorAll('td.gk').forEach(td => td.onclick = e => { if (e.target.closest('[data-ev]')) return; cellForm(+td.dataset.p, td.dataset.d); });
  el.querySelectorAll('[data-ev]').forEach(x => x.onclick = e => { e.stopPropagation(); const ev = S.ev.find(v => v.id === +x.dataset.ev); if (evEditable(ev)) evForm(ev); else evInfo(ev); });
  if (S.view === 'week') {
    el.querySelectorAll('.gw [data-ev]').forEach(x => { const ev = S.ev.find(v => v.id === +x.dataset.ev); if (!ev || !evEditable(ev)) return; x.draggable = true; x.classList.add('gdrag');
      x.ondragstart = e2 => { const td = x.closest('td'); e2.dataTransfer.setData('text/plain', JSON.stringify({ id: ev.id, p: td.dataset.p ? +td.dataset.p : null, d: td.dataset.d })); e2.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); };
      x.ondragend = () => el.classList.remove('dragging'); });
    el.querySelectorAll('.gw td.gc').forEach(td => { td.ondragover = e2 => { if (el.classList.contains('dragging')) { e2.preventDefault(); td.classList.add('gover'); } }; td.ondragleave = () => td.classList.remove('gover');
      td.ondrop = e2 => { e2.preventDefault(); td.classList.remove('gover'); el.classList.remove('dragging'); let g; try { g = JSON.parse(e2.dataTransfer.getData('text/plain')); } catch (er) { return; } moveEv(g, td.dataset.p ? +td.dataset.p : null, td.dataset.d); }; });
  }
  el.querySelectorAll('[data-rq]').forEach(b => b.onclick = () => decide(+b.dataset.id, b.dataset.rq));
  el.querySelectorAll('[data-oa]').forEach(b => b.onclick = async () => { try { await L().rest('cal_ot?id=eq.' + b.dataset.oa, { method: 'PATCH', body: JSON.stringify({ approved: true, approved_by: myName() }) }); L().toast('Kooskõlastatud'); reload(); } catch (e) { L().toast('Viga: ' + e.message); } });
}
const move = k => { if (S.view === 'week') S.ref = addD(S.ref, 7 * k); else S.ref = new Date(S.ref.getFullYear(), S.ref.getMonth() + k, 1); reload(); };
const ACT = {
  prev: () => move(-1), next: () => move(1), today: () => { S.ref = new Date(); reload(); },
  req: () => reqForm(), ot: () => otForm(S.me && S.me.id, L().today()), ev: () => evForm(evAll() ? null : { day: L().today(), people: S.me ? [S.me.id] : [], kind: 'install' }), ppl: () => peopleForm(), copy: () => copyWeek(), gonext: () => { S.ref = D(S.next); reload(); }, newcal: () => newCal(), imp: () => importXlsx(), exp: () => exportXlsx(), ics: () => icsForm(),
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
    <div class="act"><button data-close>Sulge</button>${S.edit || (S.me && S.me.id === pid && can('cal_ot')) ? '<button id="gcOt">＋ Ületunnid</button>' : ''}${evAll() || (evOwn() && S.me.id === pid) ? '<button id="gcEv">＋ Töö</button>' : ''}${!S.edit && can('cal_req') && S.me && S.me.id === pid ? '<button class="pmb" id="gcRq">✉ Saada soov</button>' : ''}${S.edit ? '<button class="pmb" id="gcOk">Salvesta</button>' : ''}</div>`);
  const save = async val => { if (val && !VALRE.test(val)) { L().toast('Lubatud: tunnid (nt 8, 7.5) või V, TV, P, H, K'); return; } try { await setShift(pid, d, val); $close(); render(); } catch (e) { L().toast('Viga: ' + e.message); } };
  C.querySelectorAll('[data-q]').forEach(b => b.onclick = () => save(b.dataset.q));
  if (C.querySelector('#gcOk')) C.querySelector('#gcOk').onclick = () => { const x = C.querySelector('#gcv').value.trim().replace(',', '.').toUpperCase(); if (x) save(x); else $close(); };
  if (C.querySelector('#gcOt')) C.querySelector('#gcOt').onclick = () => otForm(pid, d);
  if (C.querySelector('#gcEv')) C.querySelector('#gcEv').onclick = () => evForm({ day: d, people: [pid], kind: 'install' });
  if (C.querySelector('#gcRq')) C.querySelector('#gcRq').onclick = () => reqForm(d);
  C.querySelectorAll('[data-ev]').forEach(x => x.onclick = () => { const ev = S.ev.find(v => v.id === +x.dataset.ev); evEditable(ev) ? evForm(ev) : evInfo(ev); });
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
    try { await L().rest('cal_requests', { method: 'POST', body: JSON.stringify({ cal_id: S.cal, person_id: S.me ? S.me.id : null, day: C.querySelector('#grD').value || null, text: t, user_id: uid(), user_name: myName() }) }); $close(); L().toast('Soov saadetud juhile'); if (window.Chat) window.Chat.sys({ cal: S.cal }, `Soov: ${myName()}${C.querySelector('#grD').value ? ' · ' + fmt(C.querySelector('#grD').value) : ''} – ${t}`); reload(); } catch (e) { L().toast('Viga: ' + e.message); }
  };
}
async function moveEv(g, toP, toD) {
  const e = S.ev.find(v => v.id === g.id); if (!e || !toD) return;
  const shiftD = Math.round((D(toD) - D(g.d)) / 864e5);
  let people = [...e.people];
  if (toP !== g.p) { if (toP == null) people = []; else if (g.p == null) people = [toP]; else people = [...new Set(people.map(x => x === g.p ? toP : x))]; }
  if (!shiftD && JSON.stringify(people) === JSON.stringify(e.people)) return;
  if (!evAll() && !(people.length && people.every(x => x === (S.me || {}).id))) { L().toast('Saad tõsta töid ainult oma reale'); return; }
  const body = { day: iso(addD(D(e.day), shiftD)), day_to: e.day_to ? iso(addD(D(e.day_to), shiftD)) : null, people };
  try { await L().rest('cal_events?id=eq.' + e.id, { method: 'PATCH', body: JSON.stringify(body) }); L().toast('„' + e.title + '“ → ' + fmt(body.day) + (toP !== g.p ? ' · ' + (people.map(pName).join(', ') || 'Kõik') : '')); reload(); }
  catch (er) { L().toast('Ei saanud tõsta: ' + er.message); }
}
// soovi inimene: soovi küljes, kasutaja järgi või nime järgi (kui rida pole veel kasutajaga seotud)
const reqPerson = r => S.people.find(p => p.id === r.person_id) || S.people.find(p => p.active && r.user_id && p.user_id === r.user_id)
  || S.people.find(p => p.active && !p.user_id && r.user_name && p.name.trim().toLowerCase() === r.user_name.trim().split(/\s+/)[0].toLowerCase())
  || S.people.find(p => p.active && !p.user_id && r.user_name && p.name.trim().toLowerCase() === r.user_name.trim().toLowerCase());
async function decide(id, how) {
  const r = S.req.find(x => x.id === id); if (!r) return; let ans = null, val = null;
  const p = reqPerson(r);
  if (how === 'deny') { ans = prompt('Põhjus (näeb soovija):', ''); if (ans === null) return; }
  else if (how === 'tv') val = 'TV';
  else if (how === 'done' && r.day && p) {
    val = await new Promise(res => { const C = L().modal(`<i class="gf"></i><h2>Kinnita soov</h2><div class="row"><b>${esc(p.name)}</b> · ${esc(fmt(r.day))}.${r.day.slice(0, 4)}</div><div class="row">${esc(r.text)}</div><div class="sub">Mida graafikusse panna?${r.day >= S.loaded[0] && r.day <= S.loaded[1] ? ' Praegu: ' + esc(shift(p.id, r.day) || 'tühi') : ''}</div><div class="gq2">${['TV', 'V', 'P', 'H', 'K'].map(v => `<button data-v="${v}">${v} · ${esc(GCFG.CODES[v])}</button>`).join('')}</div><div class="act"><button data-v="">Ainult kinnita (graafik jääb samaks)</button></div>`);
      C.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { $close(); res(b.dataset.v || null); }); });
  }
  try {
    if (val && p && r.day) await setShift(p.id, r.day, val);
    if (p && !p.user_id && r.user_id && !L().viewAs) { try { await L().rest('cal_people?id=eq.' + p.id, { method: 'PATCH', body: JSON.stringify({ user_id: r.user_id }) }); p.user_id = r.user_id; L().toast(p.name + ' seoti kasutajaga ' + (r.user_name || '')); } catch (e) { } }
    await L().rest('cal_requests?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ status: how === 'deny' ? 'denied' : 'done', person_id: p ? p.id : r.person_id, answer: val && r.day ? (GCFG.CODES[val] || val) + ' ' + fmt(r.day) + ' kinnitatud' : ans, decided_by: myName(), decided_at: new Date().toISOString() }) });
    L().toast(how === 'deny' ? 'Tagasi lükatud' : val ? 'Kinnitatud ja graafikusse pandud: ' + val : 'Kinnitatud');
    if (window.Chat) window.Chat.sys({ cal: S.cal }, `${how === 'deny' ? 'Tagasi lükatud' : 'Kinnitatud'}: ${r.user_name || (p && p.name) || ''}${r.day ? ' · ' + fmt(r.day) : ''} – ${r.text}${val ? ' → ' + val : ''}${ans ? ' (' + ans + ')' : ''} · ${myName()}`);
    reload();
  } catch (e) { L().toast('Viga: ' + e.message); }
}
// ---------- töö / sündmuse aken (Teamsi moodi: vasakul vorm, paremal päeva ajatelg) ----------
const KINDS = [['install', '🔧 Töö'], ['meeting', '👥 Koosolek'], ['other', 'Muu']];
const t2m = t => t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null;
const m2t = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const fsize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB';
const fileUrls = {};
async function fileUrl(f) { if (fileUrls[f.path]) return fileUrls[f.path]; const r = await L().sbFetch('/storage/v1/object/authenticated/cal/' + f.path); return (fileUrls[f.path] = URL.createObjectURL(await r.blob())); }
function shrinkImg(f) { return new Promise(res => { if (!/^image\//.test(f.type) || f.type === 'image/gif') return res(f); const u = URL.createObjectURL(f), im = new Image(); im.onload = () => { const s = Math.min(1, 1600 / Math.max(im.width, im.height)); if (s >= 1 && f.size < 1.5e6) return res(f); const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); c.toBlob(b => res(new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.8); }; im.onerror = () => res(f); im.src = u; }); }
async function printEv(e) {
  const imgs = [], files = [];
  for (const f of e.files || []) { if (/^image\//.test(f.type)) { try { imgs.push(await fileUrl(f)); } catch (er) { } } else files.push(f.name); }
  const pj = e.project_id ? ((L().PROJECTS || []).find(p => p.id === e.project_id) || {}).name || e.project_id : '';
  const cal = (S.cals.find(c => c.id === e.cal_id) || {}).name || '';
  const row = (k, v) => v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : '';
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(e.title)}</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{font-size:22px;margin:0 0 4px}.k{color:#555;margin-bottom:16px}table{border-collapse:collapse;width:100%;margin-bottom:16px}th{text-align:left;width:150px;color:#555;font-weight:normal;padding:6px 8px;border-bottom:1px solid #ddd;vertical-align:top}td{padding:6px 8px;border-bottom:1px solid #ddd}.n{white-space:pre-wrap;border:1px solid #ccc;border-radius:6px;padding:10px;min-height:60px}img{max-width:100%;max-height:420px;margin:10px 0;display:block}.f{margin-top:30px;font-size:11px;color:#888}.s{margin-top:40px;display:flex;gap:60px}.s div{flex:1;border-top:1px solid #999;padding-top:4px;font-size:12px;color:#555}@page{margin:14mm}</style></head><body>
    <h1>${esc(e.title)}</h1><div class="k">${esc((KINDS.find(k => k[0] === e.kind) || [, ''])[1])} · Pastakas${cal ? ' · ' + esc(cal) : ''}</div>
    <table>${row('Kuupäev', fmt(e.day) + '.' + e.day.slice(0, 4) + (e.day_to && e.day_to !== e.day ? ' – ' + fmt(e.day_to) + '.' + e.day_to.slice(0, 4) : ''))}${row('Kellaaeg', e.t_from ? e.t_from.slice(0, 5) + '–' + (e.t_to || '').slice(0, 5) : 'terve päev')}${row('Tegijad', e.people.map(pName).join(', '))}${row('Asukoht', e.location)}${row('Projekt', pj + (e.floor ? ' · ' + e.floor : ''))}${row('Lisas', e.created_by_name)}${row('Failid', files.join(', '))}</table>
    ${e.note ? `<div class="n">${esc(e.note)}</div>` : ''}${imgs.map(u => `<img src="${u}">`).join('')}
    <div class="s"><div>Töö tehtud (kuupäev, kellaaeg)</div><div>Tegija allkiri</div><div>Kliendi allkiri</div></div><div class="f">Prinditud ${esc(new Date().toLocaleString('et-EE'))}</div></body></html>`;
  const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(fr);
  fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
  const go = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (er) { L().toast('Printimine ebaõnnestus'); } setTimeout(() => fr.remove(), 60000); };
  const ims = [...fr.contentDocument.images]; if (!ims.length) setTimeout(go, 100); else Promise.all(ims.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => setTimeout(go, 100));
}
function evInfo(e) {
  const C = L().modal(`<i class="gf"></i><h2>${(KINDS.find(k => k[0] === e.kind) || [, 'Sündmus'])[1]}</h2><div class="row"><b>${esc(e.title)}</b></div><div class="row">🕐 ${esc(fmt(e.day))}${e.day_to && e.day_to !== e.day ? ' – ' + esc(fmt(e.day_to)) : ''} ${e.t_from ? esc(e.t_from.slice(0, 5) + '–' + (e.t_to || '').slice(0, 5)) : '· terve päev'}</div>${e.location ? `<div class="row">📍 ${esc(e.location)}</div>` : ''}${e.project_id ? `<div class="row">📁 ${esc(((L().PROJECTS || []).find(p => p.id === e.project_id) || {}).name || e.project_id)}${e.floor ? ' · ' + esc(e.floor) : ''}</div>` : e.floor ? `<div class="row">Korrus: ${esc(e.floor)}</div>` : ''}${e.people.length ? `<div class="row">👥 ${esc(e.people.map(pName).join(', '))}</div>` : ''}${e.note ? `<div class="row gnote2">${esc(e.note)}</div>` : ''}${(e.files || []).length ? `<div class="gfl">${e.files.map((f, i) => `<a href="#" data-f="${i}">${/^image\//.test(f.type) ? '🖼' : '📎'} ${esc(f.name)}</a>`).join('')}</div>` : ''}${e.source === 'ics' ? '<div class="sub">Tuleb Outlooki/Teamsi kalendrist – muuda seal.</div>' : ''}<div class="act"><button id="giPr">🖨 Prindi</button><button data-close>Sulge</button></div>`);
  C.querySelector('#giPr').onclick = () => printEv(e);
  C.querySelectorAll('[data-f]').forEach(a => a.onclick = async ev => { ev.preventDefault(); try { window.open(await fileUrl(e.files[+a.dataset.f]), '_blank'); } catch (er) { L().toast('Ei saanud avada: ' + er.message); } });
}
function evForm(e) {
  e = { kind: 'install', people: [], files: [], ...(e || {}) }; if (!e.day) e.day = L().today();
  const pj = (L().PROJECTS || []).filter(p => p.status === 'active');
  const st = { kind: e.kind, people: [...e.people], files: [...(e.files || [])], removed: [], allDay: !!e.id && !e.t_from, day: e.day, a: t2m(e.t_from) ?? 8 * 60, b: t2m(e.t_to) ?? (t2m(e.t_from) ?? 8 * 60) + 60, cal: e.cal_id || S.cal, key: e.id ? 'e' + e.id : 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), busy: false };
  const choosable = () => S.people.filter(p => p.active && (evAll() || p.id === (S.me || {}).id));
  if (!evAll() && S.me && !st.people.length) st.people = [S.me.id];
  const C = L().modal(`<i class="gf"></i><div class="gev">
    <div class="gevbar"><button class="pmb" id="geOk">💾 Salvesta</button><div class="gseg" id="geK">${KINDS.map(k => `<button data-k="${k[0]}">${k[1]}</button>`).join('')}</div><span class="gsp"></span>${e.id ? '<button id="gePr" title="Prindi">🖨 Prindi</button><button id="geDel" title="Kustuta">🗑 Kustuta</button>' : ''}<button data-close title="Sulge">✕</button></div>
    <div class="gevmain"><div class="gevl">
      <div class="gevc">
        ${S.cals.length > 1 ? `<div class="gr"><i class="gdotc"></i><select id="geCal">${S.cals.map(c => `<option value="${esc(c.id)}"${c.id === st.cal ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` : ''}
        <div class="gr"><span class="gi">✎</span><input id="geT" class="getit" value="${esc(e.title || '')}" placeholder="Lisa pealkiri"></div>
        <div class="gr"><span class="gi">👥</span><div class="gppl"><span id="gePc"></span>${evAll() ? '<input id="geQ" placeholder="Lisa inimesi">' : ''}<div id="geDd" class="gdd"></div></div></div>
        <div class="gr"><span class="gi">🕐</span><div class="gtime"><input type="date" id="geD" value="${esc(e.day)}"><span id="geTm"><input type="time" id="geA" step="900"> – <input type="time" id="geB" step="900"></span><label class="gck"><input type="checkbox" id="geAll"> terve päev</label><span id="geTo">kuni <input type="date" id="geD2" value="${esc(e.day_to || '')}"></span></div></div>
        <div class="gr"><span class="gi">📍</span><input id="geL" value="${esc(e.location || '')}" placeholder="Lisa asukoht või aadress"></div>
        <div class="gr"><span class="gi">📁</span><div class="gproj"><select id="geP"><option value="">– projekt (valikuline) –</option>${pj.map(p => `<option value="${esc(p.id)}"${p.id === e.project_id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select><input id="geF" value="${esc(e.floor || '')}" placeholder="Korrus / maja"></div></div>
      </div>
      <div class="gevc gevn"><span class="gi">☰</span><div class="gnb"><textarea id="geN" placeholder="Märkus, töö kirjeldus…">${esc(e.note || '')}</textarea><div id="geFl" class="gfl"></div><div class="gnbar"><label title="Lisa fail">📎 Fail<input type="file" id="geFile" multiple hidden></label><label title="Lisa pilt">🖼 Pilt<input type="file" id="geImg" accept="image/*" multiple hidden></label><span id="geUp" class="sub"></span></div></div></div>
    </div>
    <div class="gevr"><div class="gdh"><button id="gePrev">‹</button><b id="geDay"></b><button id="geNext">›</button></div><div id="geAllRow" class="gallrow"></div><div class="gtl" id="geTl"></div></div></div></div>`);
  const $c = s => C.querySelector(s);
  const H0 = 6, H1 = 20, PX = 44;
  const paintKind = () => C.querySelectorAll('#geK [data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === st.kind));
  const paintPeople = () => {
    $c('#gePc').innerHTML = st.people.map(id => `<span class="gchip">${esc(pName(id))}${evAll() ? `<b data-rm="${id}">×</b>` : ''}</span>`).join('') || (evAll() ? '' : '<span class="sub">–</span>');
    C.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { st.people = st.people.filter(x => x !== +b.dataset.rm); paintPeople(); paintTl(); });
  };
  const dd = q => { const el = $c('#geDd'); if (q == null) { el.innerHTML = ''; return; } const list = choosable().filter(p => !st.people.includes(p.id) && (!q || p.name.toLowerCase().includes(q.toLowerCase()))); el.innerHTML = list.map(p => `<div data-add="${p.id}">${esc(p.name)}</div>`).join('') || '<div class="sub">Kedagi ei leitud</div>'; el.querySelectorAll('[data-add]').forEach(x => x.onmousedown = ev => { ev.preventDefault(); st.people.push(+x.dataset.add); $c('#geQ').value = ''; paintPeople(); dd(''); paintTl(); }); };
  const paintTime = () => { $c('#geA').value = m2t(st.a); $c('#geB').value = m2t(st.b); $c('#geAll').checked = st.allDay; $c('#geTm').style.display = st.allDay ? 'none' : ''; $c('#geTo').style.display = st.allDay ? '' : 'none'; };
  const paintFiles = () => {
    $c('#geFl').innerHTML = st.files.map((f, i) => `<span class="gfile">${/^image\//.test(f.type) ? '🖼' : '📎'} <a href="#" data-o="${i}">${esc(f.name)}</a> <small>${fsize(f.size || 0)}</small> <b data-x="${i}" title="Eemalda">×</b></span>`).join('');
    C.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { st.removed.push(st.files.splice(+b.dataset.x, 1)[0]); paintFiles(); });
    C.querySelectorAll('[data-o]').forEach(a => a.onclick = async ev => { ev.preventDefault(); try { window.open(await fileUrl(st.files[+a.dataset.o]), '_blank'); } catch (er) { L().toast('Ei saanud avada'); } });
  };
  let dayEv = [], dayFor = '';
  const paintTl = async () => {
    const d = st.day; $c('#geDay').textContent = fmt(d) + '.' + d.slice(0, 4);
    if (dayFor !== d + st.cal) { dayFor = d + st.cal; try { dayEv = await L().rest(`cal_events?select=*&cal_id=eq.${st.cal}&day=lte.${d}&or=(day.eq.${d},day_to.gte.${d})&order=t_from`) || []; } catch (er) { dayEv = []; } }
    const who = st.people.length ? st.people : vis().map(p => p.id);
    const evs = dayEv.filter(x => x.id !== e.id && (!x.people.length || x.people.some(p => who.includes(p))));
    const shifts = who.map(id => [id, shift(id, d)]).filter(x => x[1]);
    $c('#geAllRow').innerHTML = shifts.map(([id, v]) => `<span class="gs ${/^[0-9]/.test(v) ? 'g8' : 'g' + v}">${esc(pName(id))} ${esc(/^[0-9]/.test(v) ? v + ' h' : v)}</span>`).join('') + evs.filter(x => !x.t_from).map(x => `<span class="ge g${x.kind}">${esc(x.title)}</span>`).join('') + (st.allDay ? `<span class="ge gnew">${esc($c('#geT').value || 'Uus töö')}</span>` : '');
    let h = ''; for (let k = H0; k < H1; k++) h += `<div class="gh" style="top:${(k - H0) * PX}px"><span>${k}</span></div>`;
    const blk = (a, b, cls, txt, sub) => { const t = Math.max(0, (a - H0 * 60) / 60 * PX), hh = Math.max(16, ((b || a + 30) - a) / 60 * PX); return `<div class="gblk ${cls}" style="top:${t}px;height:${hh}px"><b>${esc(m2t(a))}${b ? '–' + esc(m2t(b)) : ''}</b> ${esc(txt)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>`; };
    evs.filter(x => x.t_from).forEach(x => { h += blk(t2m(x.t_from), t2m(x.t_to), 'g' + x.kind, x.title, x.people.map(pName).join(', ')); });
    if (!st.allDay) h += blk(st.a, st.b, 'gnew', $c('#geT').value || 'Uus töö', st.people.map(pName).join(', '));
    $c('#geTl').innerHTML = `<div class="gtlin" style="height:${(H1 - H0) * PX}px">${h}</div>`;
    $c('#geTl .gtlin').onclick = ev => { if (ev.target.closest('.gblk:not(.gnew)')) return; const r = ev.currentTarget.getBoundingClientRect(); let m = H0 * 60 + Math.floor((ev.clientY - r.top) / PX * 60 / 30) * 30; const dur = st.b - st.a; m = Math.min(m, H1 * 60 - dur); st.allDay = false; st.a = m; st.b = m + dur; paintTime(); paintTl(); };
    if (!paintTl.scrolled) { paintTl.scrolled = 1; $c('#geTl').scrollTop = Math.max(0, (st.a / 60 - H0 - 1) * PX); }
  };
  // sündmused
  C.querySelectorAll('#geK [data-k]').forEach(b => b.onclick = () => { st.kind = b.dataset.k; paintKind(); });
  if ($c('#geQ')) { const q = $c('#geQ'); q.onfocus = () => dd(q.value); q.oninput = () => dd(q.value); q.onblur = () => setTimeout(() => dd(null), 150); }
  if ($c('#geCal')) $c('#geCal').onchange = ev => { st.cal = ev.target.value; paintTl(); };
  $c('#geD').onchange = ev => { if (ev.target.value) { st.day = ev.target.value; paintTl(); } };
  $c('#gePrev').onclick = () => { st.day = iso(addD(D(st.day), -1)); $c('#geD').value = st.day; paintTl(); };
  $c('#geNext').onclick = () => { st.day = iso(addD(D(st.day), 1)); $c('#geD').value = st.day; paintTl(); };
  $c('#geA').onchange = ev => { const m = t2m(ev.target.value); if (m == null) return; const dur = st.b - st.a; st.a = m; st.b = Math.min(24 * 60 - 15, m + dur); paintTime(); paintTl(); };
  $c('#geB').onchange = ev => { const m = t2m(ev.target.value); if (m == null) return; st.b = m > st.a ? m : st.a + 30; paintTime(); paintTl(); };
  $c('#geAll').onchange = ev => { st.allDay = ev.target.checked; paintTime(); paintTl(); };
  $c('#geT').oninput = () => { clearTimeout(paintTl.tt); paintTl.tt = setTimeout(paintTl, 250); };
  $c('#geP').onchange = ev => { if (!$c('#geT').value && ev.target.value) $c('#geT').value = (pj.find(p => p.id === ev.target.value) || {}).name || ''; };
  const addFiles = async list => {
    for (const f0 of list) {
      if (f0.size > 25e6) { L().toast(f0.name + ': fail on üle 25 MB'); continue; }
      $c('#geUp').textContent = 'Laen üles: ' + f0.name + '…';
      try {
        const f = await shrinkImg(f0), safe = f.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80), path = `${st.cal}/${st.key}/${Date.now().toString(36)}_${safe}`;
        const r = await L().sbFetch('/storage/v1/object/cal/' + path, { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        st.files.push({ name: f0.name, path, type: f.type || '', size: f.size }); paintFiles();
      } catch (er) { L().toast('Ei saanud üles laadida: ' + er.message); }
    }
    $c('#geUp').textContent = '';
  };
  $c('#geFile').onchange = ev => addFiles([...ev.target.files]); $c('#geImg').onchange = ev => addFiles([...ev.target.files]);
  $c('#geOk').onclick = async () => {
    if (st.busy) return; const t = $c('#geT').value.trim();
    if (!t) { L().toast('Lisa pealkiri'); $c('#geT').focus(); return; }
    if (!evAll() && !st.people.length) { L().toast('Sind pole selle graafiku inimeste hulgas'); return; }
    const d2 = st.allDay ? $c('#geD2').value || null : null; if (d2 && d2 < st.day) { L().toast('„Kuni“ on enne algust'); return; }
    const pid = $c('#geP').value;
    const body = { cal_id: st.cal, kind: st.kind, title: t, project_id: pid || null, floor: $c('#geF').value.trim() || null, location: $c('#geL').value.trim() || null, note: $c('#geN').value.trim() || null, files: st.files, day: st.day, day_to: d2, t_from: st.allDay ? null : m2t(st.a), t_to: st.allDay ? null : m2t(st.b), people: st.people, created_by_name: e.created_by_name || myName() };
    st.busy = true;
    try {
      await L().rest('cal_events' + (e.id ? '?id=eq.' + e.id : ''), { method: e.id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      for (const f of st.removed) { try { await L().sbFetch('/storage/v1/object/cal/' + f.path, { method: 'DELETE' }); } catch (er) { } }
      $close(); L().toast(e.id ? 'Salvestatud' : 'Lisatud'); reload();
    } catch (er) { st.busy = false; L().toast('Viga: ' + er.message); }
  };
  if ($c('#geDel')) $c('#geDel').onclick = async () => { if (!confirm('Kustuta „' + (e.title || '') + '“?')) return; try { await L().rest('cal_events?id=eq.' + e.id, { method: 'DELETE' }); for (const f of st.files) { try { await L().sbFetch('/storage/v1/object/cal/' + f.path, { method: 'DELETE' }); } catch (er) { } } $close(); reload(); } catch (er) { L().toast('Viga: ' + er.message); } };
  if ($c('#gePr')) $c('#gePr').onclick = () => printEv(e);
  paintKind(); paintPeople(); paintTime(); paintFiles(); paintTl();
  setTimeout(() => { if (!e.id) $c('#geT').focus(); }, 50);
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

window.Graafik = { open(el, obj) { S.el = el; S.obj = obj || ''; S.side = !!L().LS.get('gside', false); load(); }, _t: { hol, dayNorm, isShort, days, stats, S } };
})();
