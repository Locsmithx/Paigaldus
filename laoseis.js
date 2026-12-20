// Pastakas – objektilao seis projekti vaates.
// Laos = Directo objektilao kogus (vahelähetusi enne akteerimist ei tehta, seega = objektile tarnitud kaup).
// Paigaldamata = laos − Pastakas paigaldatuks märgitud, aga veel akteerimata (akteerimisel läheb kaup lähetusega Directost maha).
(() => {
const L = () => window.LP, esc = s => L().esc(s);
const N = s => String(s || '').trim().toUpperCase();
const fq = n => (Math.round(n * 100) / 100).toLocaleString('et-EE');
const S = { tab: 'all', q: '' };
async function open() {
  const P = L().P, PROJ = L().PROJ; if (!P || !PROJ) return;
  const C = L().modal('<div class="sub">Laen laoseisu…</div>');
  let rows = [], meta = null, acted = new Set();
  try {
    [rows, meta] = await Promise.all([L().rest('project_stock?select=code,name,qty,unit&project_id=eq.' + encodeURIComponent(PROJ.id) + '&order=code'), L().rest('project_stock_meta?select=*&project_id=eq.' + encodeURIComponent(PROJ.id))]);
    meta = meta && meta[0]; acted = new Set(await L().rpc('acted_doors', { p_project: PROJ.id }).catch(() => []) || []);
  } catch (e) { C.innerHTML = `<h2>Objektiladu</h2><div class="warn">Laoseisu ei saanud laadida: ${esc(e.message)}<br><small>Kas v14 SQL on Supabase'is käivitatud?</small></div><div class="act"><button data-close>Sulge</button></div>`; C.querySelector('[data-close]').onclick = () => document.getElementById('dlg2').classList.remove('open'); return; }
  // Pastakas paigaldatud (akteerimata) ja vajalikud kogused koodi kaupa; tegelik toode asendab planeeritu
  const inst = {}, need = {}, names = {};
  for (const d of P.doors) {
    const r = L().ST[d.id] || {};
    for (const [k, code, nm] of d.comps) {
      // ühes lahtris võib olla mitu koodi (A/B/C) – loeme igaüht
      for (const c of N((r.act || {})[k] || code).split('/').map(x => x.trim()).filter(Boolean)) {
        names[c] = names[c] || nm || ''; need[c] = (need[c] || 0) + 1;
        if ((r.inst || {})[k] && !acted.has(String(d.id))) inst[c] = (inst[c] || 0) + 1;
      }
    }
  }
  const map = {}; (rows || []).forEach(r => { const c = N(r.code); map[c] = { code: c, name: r.name || names[c] || '', qty: +r.qty || 0, unit: r.unit || 'tk' }; });
  Object.keys(inst).forEach(c => { if (!map[c]) map[c] = { code: c, name: names[c] || '', qty: 0, unit: 'tk' }; });
  const all = Object.values(map).map(x => ({ ...x, inst: inst[x.code] || 0, left: x.qty - (inst[x.code] || 0), need: need[x.code] || 0 })).sort((a, b) => a.code.localeCompare(b.code));
  const when = meta ? new Date(meta.synced_at).toLocaleString('et-EE', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const draw = () => {
    const q = S.q.toLowerCase();
    const list = all.filter(x => (S.tab === 'all' ? x.qty !== 0 : x.left > 0) && (!q || (x.code + ' ' + x.name).toLowerCase().includes(q)));
    const short = all.filter(x => x.left < 0);
    const tot = list.reduce((s, x) => s + (S.tab === 'all' ? x.qty : x.left), 0);
    C.innerHTML = `<i class="gf"></i><div class="lsh"><div><h2>Objektiladu</h2><div class="sub">${meta ? `Directo ladu <b>${esc(meta.ladu || PROJ.ladu || '')}</b> · seis ${esc(when)}${meta.synced_by ? ' · ' + esc(meta.synced_by) : ''}` : 'Laoseisu pole veel Directost toodud.'}</div></div><span class="sp"></span><button class="xcl" data-close title="Sulge">✕</button></div>
      <div class="lsbar"><div class="gseg"><button data-t="all"${S.tab === 'all' ? ' class="on"' : ''}>Kogu objektiladu</button><button data-t="left"${S.tab === 'left' ? ' class="on"' : ''}>Paigaldamata tooted objektilaos</button></div><input id="lsQ" placeholder="Otsi koodi või nime…" value="${esc(S.q)}"><span class="sp"></span><button id="lsX">⇩ Excel</button></div>
      ${meta && short.length ? `<div class="lswarn">${short.length} toodet on Pastakas paigaldatuks märgitud rohkem, kui Directo objektilaos on: ${short.slice(0, 6).map(x => `<b>${esc(x.code)}</b> (${fq(x.inst)} / ${fq(x.qty)})`).join(', ')}${short.length > 6 ? '…' : ''}</div>` : ''}
      ${!meta ? `<div class="lsempty">Objektilao seis tuuakse Directost. Palu Claude'il: <b>„uuenda ${esc(PROJ.name)} objektilao seis“</b>.${PROJ.ladu ? '' : '<br>Projekti seadetes on Directo objektiladu veel täitmata.'}</div>` : ''}
      <div class="lst"><table><thead><tr><th>Kood</th><th>Nimetus</th><th class="n">Laos (Directo)</th><th class="n">Paigaldatud, akteerimata</th><th class="n">Paigaldamata</th></tr></thead><tbody>
      ${list.map(x => `<tr${x.left < 0 ? ' class="neg"' : ''}><td class="c">${esc(x.code)}</td><td>${esc(x.name)}</td><td class="n">${fq(x.qty)}</td><td class="n">${x.inst ? fq(x.inst) : '–'}</td><td class="n"><b>${fq(x.left)}</b>${x.left < 0 ? ' <small>puudu laos</small>' : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="lsempty">${S.tab === 'all' ? 'Laos pole tooteid.' : 'Kõik laos olevad tooted on paigaldatud.'}</td></tr>`}
      </tbody><tfoot><tr><td colspan="2">${list.length} rida</td><td class="n" colspan="3">Kokku ${S.tab === 'all' ? 'laos' : 'paigaldamata'}: <b>${fq(tot)}</b></td></tr></tfoot></table></div>
      <div class="sub lsnote">Paigaldatud tooted lähevad Directo objektilaost maha alles akteerimisel (lähetusega). Punane rida = Pastakas on paigaldatuks märgitud rohkem, kui Directo järgi laos on.</div>`;
    C.querySelector('[data-close]').onclick = () => document.getElementById('dlg2').classList.remove('open');
    C.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { S.tab = b.dataset.t; draw(); });
    const qi = C.querySelector('#lsQ'); qi.oninput = () => { S.q = qi.value; const p = qi.selectionStart; draw(); const n = C.querySelector('#lsQ'); n.focus(); n.setSelectionRange(p, p); };
    C.querySelector('#lsX').onclick = () => L().saveXlsx(`${PROJ.name} objektiladu.xlsx`, [[S.tab === 'all' ? 'Kogu objektiladu' : 'Paigaldamata', [['Kood', 'Nimetus', 'Laos (Directo)', 'Paigaldatud, akteerimata', 'Paigaldamata'], ...list.map(x => [x.code, x.name, x.qty, x.inst, x.left]), [], ['Directo seis', when, meta ? meta.ladu : '']]]]).catch(e => L().toast('Viga: ' + e.message));
  };
  draw();
}
window.Laoseis = { open };
})();
