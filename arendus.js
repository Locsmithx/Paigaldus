// Pastakas – Testimine ja arendus (ainult admin): testide kontrollnimekiri ja arendusnimekiri. Andmed: dev_tests, dev_items.
(() => {
const L = () => window.LP, esc = s => L().esc(s);
const TS = { ok: ['OK', 'tok'], bug: ['Viga', 'tbug'], discuss: ['Arutelu', 'tdis'], skip: ['Ei testi', 'tskip'] };
const IS = { doing: 'Töös', plan: 'Plaanis', wait: 'Ootab', idea: 'Idee', done: 'Valmis', drop: 'Loobutud' };
const PRI = { 1: 'Kõrge', 2: 'Tavaline+', 3: 'Tavaline', 4: 'Madal', 5: 'Kunagi' };
const S = { el: null, tab: 'tests', tests: [], items: [], ver: '', only: false, showDone: false };
const me = () => (L().PROFILE || {}).name || '';
async function load() {
  S.el.innerHTML = '<div class="sub">Laadin…</div>';
  try { [S.tests, S.items] = await Promise.all([L().rest('dev_tests?select=*&order=version.desc,sort'), L().rest('dev_items?select=*&order=priority,sort,updated_at')]); }
  catch (e) { S.el.innerHTML = `<div class="warn">Ei saanud laadida: ${esc(e.message)}<br><small>Kas v11 SQL on Supabase'is käivitatud?</small></div>`; return; }
  S.tests = S.tests || []; S.items = S.items || [];
  if (!S.ver) S.ver = (S.tests[0] || {}).version || '';
  render();
}
function render() {
  const vers = [...new Set(S.tests.map(t => t.version))];
  const tv = S.tests.filter(t => !S.ver || t.version === S.ver), done = tv.filter(t => t.status).length, bugs = S.tests.filter(t => t.status === 'bug').length;
  const open = S.items.filter(i => !['done', 'drop'].includes(i.status)).length;
  S.el.innerHTML = `<div class="gtop"><div><h2>🧪 Testimine ja arendus</h2><div class="hsub">Claude lisab iga uuendusega uued testid ja täiendab arendusnimekirja – sinu tulemused ja märkused jäävad alles.</div></div>
    <div class="gseg"><button data-t="tests"${S.tab === 'tests' ? ' class="on"' : ''}>Testid ${bugs ? `<i class="gcnt">${bugs}</i>` : ''}</button><button data-t="dev"${S.tab === 'dev' ? ' class="on"' : ''}>Arendusnimekiri <small>${open}</small></button></div></div>
    <div id="dvBody">${S.tab === 'tests' ? testsH(vers, tv, done) : devH()}</div>`;
  S.el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { S.tab = b.dataset.t; render(); });
  S.tab === 'tests' ? bindTests() : bindDev();
}
function testsH(vers, tv, done) {
  const list = tv.filter(t => !S.only || !t.status);
  const areas = [...new Set(list.map(t => t.area || '–'))];
  return `<div class="dvbar"><select id="dvVer">${vers.map(v => `<option${v === S.ver ? ' selected' : ''}>${esc(v)}</option>`).join('')}<option value=""${!S.ver ? ' selected' : ''}>Kõik versioonid</option></select>
    <label class="gck"><input type="checkbox" id="dvOnly"${S.only ? ' checked' : ''}> ainult testimata</label><span class="gsp"></span><b>${done} / ${tv.length} testitud</b>
    ${['ok', 'bug', 'discuss'].map(k => { const n = tv.filter(t => t.status === k).length; return n ? `<span class="tpill ${TS[k][1]}">${TS[k][0]} ${n}</span>` : ''; }).join('')}</div>
    ${areas.map(a => `<h3 class="dvh">${esc(a)}</h3>${list.filter(t => (t.area || '–') === a).map(t => `<div class="dvt${t.status ? ' st-' + t.status : ''}" data-id="${esc(t.id)}">
      <div class="dvn">${esc(t.id.split('-').pop())}</div>
      <div class="dvm"><div class="dvw">${esc(t.where_txt || '')}${t.who ? ` <small>· ${esc(t.who)}</small>` : ''}</div><div><b>Tee:</b> ${esc(t.action)}</div>${t.expected ? `<div class="sub"><b>Peaks:</b> ${esc(t.expected)}</div>` : ''}
        <input class="dvnote" placeholder="Märkus (nt mis läks valesti)" value="${esc(t.note || '')}">${t.tested_at ? `<small class="sub">${esc(t.tested_by || '')} · ${esc(new Date(t.tested_at).toLocaleDateString('et-EE'))}</small>` : ''}</div>
      <div class="dvs">${Object.entries(TS).map(([k, [lb, c]]) => `<button data-s="${k}" class="${c}${t.status === k ? ' on' : ''}">${lb}</button>`).join('')}</div></div>`).join('')}`).join('') || '<div class="sub">Kõik testitud 👍</div>'}`;
}
async function saveTest(id, patch) {
  const t = S.tests.find(x => x.id === id); Object.assign(t, patch, { tested_by: me(), tested_at: new Date().toISOString() });
  try { await L().rest('dev_tests?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ ...patch, tested_by: t.tested_by, tested_at: t.tested_at }) }); } catch (e) { L().toast('Viga: ' + e.message); }
}
function bindTests() {
  const b = S.el;
  b.querySelector('#dvVer').onchange = e => { S.ver = e.target.value; render(); };
  b.querySelector('#dvOnly').onchange = e => { S.only = e.target.checked; render(); };
  b.querySelectorAll('.dvt').forEach(row => {
    const id = row.dataset.id;
    row.querySelectorAll('[data-s]').forEach(x => x.onclick = async () => { const t = S.tests.find(y => y.id === id); const st = t.status === x.dataset.s ? null : x.dataset.s; await saveTest(id, { status: st }); render(); });
    row.querySelector('.dvnote').onchange = e => saveTest(id, { note: e.target.value.trim() || null });
  });
}
function devH() {
  const order = ['doing', 'plan', 'wait', 'idea', 'done', 'drop'];
  return `<div class="dvbar"><button class="pmb" id="dvAdd">＋ Lisa rida</button><span class="gsp"></span><label class="gck"><input type="checkbox" id="dvDone"${S.showDone ? ' checked' : ''}> näita valmis ja loobutud</label></div>
    ${order.filter(s => S.showDone || !['done', 'drop'].includes(s)).map(s => { const its = S.items.filter(i => i.status === s); if (!its.length) return ''; return `<h3 class="dvh">${IS[s]} <small>${its.length}</small></h3>${its.map(i => `<div class="dvi" data-id="${esc(i.id)}">
      <div class="dvm"><div class="dvtit"><b>${esc(i.title)}</b>${i.area ? ` <span class="tpill">${esc(i.area)}</span>` : ''}${i.done_in ? ` <span class="tpill tok">${esc(i.done_in)}</span>` : ''}${i.source === 'user' ? ' <span class="tpill tdis">minu</span>' : ''}</div>${i.details ? (i.details.length > 160 || i.details.includes('\n') ? `<details class="dvdet"><summary class="sub">${esc(i.details.split('\n')[0].slice(0, 150))}${i.details.split('\n')[0].length > 150 ? '…' : ''} <span class="dvmore">Loe lähemalt</span></summary><div class="dvfull">${esc(i.details)}</div></details>` : `<div class="sub">${esc(i.details)}</div>`) : ''}
        <input class="dvnote" placeholder="Minu märkus" value="${esc(i.note || '')}"></div>
      <div class="dvsel"><select class="dvst">${Object.entries(IS).map(([k, v]) => `<option value="${k}"${k === i.status ? ' selected' : ''}>${v}</option>`).join('')}</select><select class="dvpr">${Object.entries(PRI).map(([k, v]) => `<option value="${k}"${+k === i.priority ? ' selected' : ''}>${v}</option>`).join('')}</select>${i.source === 'user' ? '<button class="dvdel" title="Kustuta">🗑</button>' : ''}</div></div>`).join('')}`; }).join('')}`;
}
async function saveItem(id, patch) {
  const i = S.items.find(x => x.id === id); Object.assign(i, patch);
  try { await L().rest('dev_items?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ ...patch, updated_by: me(), updated_at: new Date().toISOString() }) }); } catch (e) { L().toast('Viga: ' + e.message); }
}
function bindDev() {
  const b = S.el;
  b.querySelector('#dvDone').onchange = e => { S.showDone = e.target.checked; render(); };
  b.querySelector('#dvAdd').onclick = () => {
    const C = L().modal(`<i class="gf"></i><h2>＋ Arendusnimekirja</h2><label>Mis on vaja</label><input id="daT" placeholder="nt Ukse kaardile võtmete arv"><label>Täpsemalt</label><textarea id="daD" rows="4"></textarea>
      <div class="g2"><div><label>Valdkond</label><input id="daA" placeholder="nt Projektid"></div><div><label>Tähtsus</label><select id="daP">${Object.entries(PRI).map(([k, v]) => `<option value="${k}"${k === '3' ? ' selected' : ''}>${v}</option>`).join('')}</select></div></div>
      <div class="act"><button data-close>Katkesta</button><button class="pmb" id="daOk">Lisa</button></div>`);
    C.querySelector('#daOk').onclick = async () => {
      const title = C.querySelector('#daT').value.trim(); if (!title) { L().toast('Kirjuta, mis on vaja'); return; }
      const row = { id: 'u-' + Date.now().toString(36), title, details: C.querySelector('#daD').value.trim() || null, area: C.querySelector('#daA').value.trim() || null, priority: +C.querySelector('#daP').value, status: 'plan', source: 'user', sort: 999, updated_by: me() };
      try { await L().rest('dev_items', { method: 'POST', body: JSON.stringify(row) }); S.items.push({ ...row, updated_at: new Date().toISOString() }); document.getElementById('dlg2').classList.remove('open'); render(); } catch (e) { L().toast('Viga: ' + e.message); }
    };
  };
  b.querySelectorAll('.dvi').forEach(row => {
    const id = row.dataset.id;
    row.querySelector('.dvst').onchange = async e => { await saveItem(id, { status: e.target.value }); render(); };
    row.querySelector('.dvpr').onchange = async e => { await saveItem(id, { priority: +e.target.value }); render(); };
    row.querySelector('.dvnote').onchange = e => saveItem(id, { note: e.target.value.trim() || null });
    const del = row.querySelector('.dvdel'); if (del) del.onclick = async () => { if (!confirm('Kustuta rida?')) return; try { await L().rest('dev_items?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }); S.items = S.items.filter(x => x.id !== id); render(); } catch (e) { L().toast('Viga: ' + e.message); } };
  });
}
window.Arendus = { open(el) { S.el = el; load(); } };
})();
