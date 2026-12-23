// Pastakas – osakonna tahvel: tiimi ülesanded, isiklikud ülesanded („Ainult mulle“) ja ühine joonistustahvel.
// Andmed: tasks, task_users, task_comments, board_strokes (v27 SQL); arhiivipildid hoidlas 'board'.
(() => {
  const L = () => window.LP, esc = s => L().esc(s == null ? '' : String(s));
  const S = { o: null, host: null, tasks: [], people: [], strokes: [], last: 0, tool: 'pen', color: '#1b1c1f', poll: null, draw: null };
  const W = 1000, H = 600, COLORS = ['#1b1c1f', '#d93025', '#145FAC', '#2e7d32'];
  const ini = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const pname = id => (S.people.find(p => p.user_id === id) || {}).name || (L().PROFILE && L().PROFILE.user_id === id ? L().PROFILE.name : '') || '';
  const me = () => (L().PROFILE || {}).user_id;
  const canTeam = () => L().can('task_team');
  const ddmm = d => { if (!d) return ''; const x = new Date(d + (String(d).length === 10 ? 'T00:00' : '')); return String(x.getDate()).padStart(2, '0') + '.' + String(x.getMonth() + 1).padStart(2, '0'); };
  const today = () => new Date().toISOString().slice(0, 10);
  const late = t => t.due && t.status !== 'done' && t.due < today();
  const projName = id => ((L().PROJECTS || []).find(p => p.id === id) || {}).name || '';
  const SVG = p => `<svg class="ico" viewBox="0 0 24 24">${p}</svg>`;
  const I = {
    pen: SVG('<path d="M4 20l4-1 11-11-3-3L5 16z"/>'), text: SVG('<path d="M5 6h14M12 6v13"/>'), erase: SVG('<path d="M4 16l8-8 7 7-5 5H8z"/>'),
    undo: SVG('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'), clear: SVG('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')
  };
  const avs = uids => `<span class="tavs">${uids.map(u => `<span class="tav${u.done ? ' ok' : ''}" title="${esc(pname(u.user_id))}${u.done ? ' – tehtud' : ''}">${esc(ini(pname(u.user_id)))}</span>`).join('')}</span>`;
  const isHidden = () => { const p = (L().PROFILE || {}).prefs || {}; return !!p.board_hidden; };
  async function setHidden(v) { const P = L().PROFILE; P.prefs = { ...(P.prefs || {}), board_hidden: v }; try { await L().rpc('set_my_pref', { k: 'board_hidden', v }); } catch (e) { } }

  // ---------- andmed ----------
  async function loadTasks() {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    S.tasks = await L().rest(`tasks?select=id,object_id,personal,title,body,tag,project_id,due,status,created_by,created_at,done_at,chat_room,chat_msg,task_users(user_id,done)&object_id=eq.${encodeURIComponent(S.o.id)}&or=(status.neq.done,done_at.gte.${encodeURIComponent(since)})&order=due.asc.nullslast,id.desc`) || [];
  }
  async function loadPeople(oid) { try { return await L().rpc('object_people', { o: oid }) || []; } catch (e) { return []; } }
  async function loadStrokes(more) {
    const r = await L().rest(`board_strokes?select=id,user_id,kind,data,created_at&object_id=eq.${encodeURIComponent(S.o.id)}${more ? '&id=gt.' + S.last : ''}&order=id`) || [];
    if (!more) S.strokes = r; else r.forEach(x => { if (!S.strokes.some(y => y.id === x.id)) S.strokes.push(x); });
    S.last = S.strokes.reduce((m, x) => Math.max(m, x.id), S.last || 0);
    return r.length;
  }

  // ---------- tahvli vaade ----------
  async function render(host, o) {
    stop(); S.host = host; S.o = o; if (!host) return;
    if (isHidden()) { await loadTasks().catch(() => { }); return hiddenBar(); }
    host.innerHTML = `<section class="tboard"><div class="tbh"><h2>Tahvel</h2><span class="tbchip" id="tbN"></span><span class="sp"></span><button class="tbtn" id="tbHide">Peida tahvel</button>${canTeam() ? '<button class="pmb tbtn" id="tbNew">+ Koosta ülesanne</button>' : ''}</div>
      <div class="tbgrid"><div><div class="tbcols" id="tbCols"><div class="tbe">Laen…</div></div><div class="tbmine" id="tbMine"></div></div><div class="tdraw" id="tbDraw"></div></div></section>`;
    host.querySelector('#tbHide').onclick = async () => { await setHidden(true); hiddenBar(); };
    if (host.querySelector('#tbNew')) host.querySelector('#tbNew').onclick = () => newTask({ object_id: o.id });
    S.people = await loadPeople(o.id);
    try { await loadTasks(); } catch (e) { host.querySelector('#tbCols').innerHTML = '<div class="tbe">Ülesandeid ei saanud laadida.</div>'; }
    drawTasks(); initDraw(host.querySelector('#tbDraw'));
    S.poll = setInterval(tick, 8000);
  }
  function stop() { if (S.poll) clearInterval(S.poll); S.poll = null; }
  async function tick() {
    if (!S.host || !document.body.contains(S.host) || document.hidden) { if (S.host && !document.body.contains(S.host)) stop(); return; }
    try { if (await loadStrokes(true)) paint(); } catch (e) { }
    S.tk = (S.tk || 0) + 1; if (S.tk % 4 === 0) { try { await loadTasks(); drawTasks(); } catch (e) { } }
  }
  function hiddenBar() {
    stop(); const n = S.tasks.filter(t => !t.personal && t.status !== 'done').length;
    S.host.innerHTML = `<div class="tbbar"><b>Tahvel</b><span>${n} avatud</span><button class="tbtn" id="tbShow">Näita</button></div>`;
    S.host.querySelector('#tbShow').onclick = async () => { await setHidden(false); render(S.host, S.o); };
  }
  function card(t) {
    const tg = t.tag === 'help' ? '<span class="ttag help">Abi vaja</span>' : t.tag === 'watch' ? '<span class="ttag">Silma all</span>' : '';
    return `<div class="tcard${late(t) ? ' late' : ''}${t.status === 'done' ? ' done' : ''}" data-t="${t.id}"><b>${esc(t.title)}</b><div class="tmeta">${tg}${t.due ? `<span class="${late(t) ? 'tlate' : ''}">${ddmm(t.due)}</span>` : ''}${t.project_id ? `<span class="tprj">${esc(projName(t.project_id))}</span>` : ''}${avs(t.task_users || [])}</div></div>`;
  }
  function drawTasks() {
    const h = S.host; if (!h || !h.querySelector('#tbCols')) return;
    const team = S.tasks.filter(t => !t.personal), mine = S.tasks.filter(t => t.personal);
    const col = (st, name, extra) => { const ts = team.filter(t => t.status === st); return `<div class="tbcol"><h3>${name} <span>${extra || ts.length}</span></h3>${ts.map(card).join('') || '<div class="tbe">–</div>'}</div>`; };
    h.querySelector('#tbN').textContent = team.filter(t => t.status !== 'done').length + ' avatud';
    h.querySelector('#tbCols').innerHTML = col('open', 'Avatud') + col('doing', 'Töös') + col('done', 'Tehtud', '7 päeva');
    h.querySelector('#tbMine').innerHTML = `<div class="tbmh"><b>Ainult mulle</b><span>· nähtav ainult sulle</span><span class="sp"></span><button class="tbtn" id="tbMAdd">+ Lisa</button></div><div class="tbmrow">${mine.map(t => `<label class="tbmt${t.status === 'done' ? ' done' : ''}"><input type="checkbox" data-mt="${t.id}"${t.status === 'done' ? ' checked' : ''}><span data-t="${t.id}">${esc(t.title)}</span>${t.due ? `<small class="${late(t) ? 'tlate' : ''}">${ddmm(t.due)}</small>` : ''}</label>`).join('') || '<span class="tbe">Isiklikke ülesandeid pole.</span>'}</div>`;
    h.querySelectorAll('[data-t]').forEach(c => c.onclick = e => { e.preventDefault(); openTask(+c.dataset.t); });
    h.querySelectorAll('[data-mt]').forEach(c => c.onchange = async () => { try { await L().rest('tasks?id=eq.' + c.dataset.mt, { method: 'PATCH', body: JSON.stringify({ status: c.checked ? 'done' : 'open' }) }); await loadTasks(); drawTasks(); badge(); } catch (e) { L().toast('Ei salvestunud: ' + e.message); } });
    h.querySelector('#tbMAdd').onclick = () => newTask({ object_id: S.o.id, personal: true });
  }

  // ---------- ülesande vorm ----------
  async function newTask(pre = {}, edit) {
    const objs = (L().OBJS || []).filter(o => o.access);
    let oid = pre.object_id || (S.o && S.o.id) || (objs[0] || {}).id; if (!oid) return L().toast('Sul pole ühtegi osakonda');
    const team = canTeam(); let personal = pre.personal || !team;
    const x = edit || {}, sel = new Set((x.task_users || []).map(u => u.user_id));
    const C = L().modal(`<div class="tform"><h2>${edit ? 'Muuda ülesannet' : 'Koosta ülesanne'}</h2>
      <label>Pealkiri<input id="tfT" maxlength="200" value="${esc(x.title || pre.title || '')}"></label>
      <label>Kirjeldus<textarea id="tfB" rows="3">${esc(x.body || pre.body || '')}</textarea></label>
      <div class="tfrow"><label>Osakond<select id="tfO"${edit ? ' disabled' : ''}>${objs.map(o => `<option value="${esc(o.id)}"${o.id === oid ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
        <label>Tähtaeg<input type="date" id="tfD" value="${esc(x.due || '')}"></label>
        <label>Projekt<select id="tfP"></select></label></div>
      ${team && !edit ? `<div class="tfseg" id="tfVis"><button data-v="0" class="${personal ? '' : 'on'}">Tiimi ülesanne</button><button data-v="1" class="${personal ? 'on' : ''}">Ainult mulle</button></div>` : ''}
      <div id="tfTeam"><div class="tflab">Silt</div><div class="tfseg" id="tfTag"><button data-g="" class="${!x.tag ? 'on' : ''}">Puudub</button><button data-g="help" class="${x.tag === 'help' ? 'on' : ''}">Abi vaja</button><button data-g="watch" class="${x.tag === 'watch' ? 'on' : ''}">Silma all</button></div>
        <div class="tflab">Lahendajad</div><div class="tfppl" id="tfU"></div></div>
      <div class="act"><button data-close>Tühista</button><button class="pmb" id="tfS">${edit ? 'Salvesta' : 'Lisa ülesanne'}</button></div></div>`);
    let tag = x.tag || '';
    const q = s => C.querySelector(s);
    const fillProj = () => { q('#tfP').innerHTML = '<option value="">–</option>' + (L().PROJECTS || []).filter(p => p.object_id === oid && p.status === 'active').map(p => `<option value="${esc(p.id)}"${p.id === (x.project_id || pre.project_id) ? ' selected' : ''}>${esc(p.name)}</option>`).join(''); };
    const fillPeople = async () => { const ps = await loadPeople(oid); q('#tfU').innerHTML = ps.map(p => `<label class="tfp${sel.has(p.user_id) ? ' on' : ''}"><input type="checkbox" value="${p.user_id}"${sel.has(p.user_id) ? ' checked' : ''}><span class="tav">${esc(ini(p.name))}</span>${esc(p.name)}</label>`).join('') || '<span class="tbe">Osakonnas pole inimesi.</span>';
      q('#tfU').querySelectorAll('input').forEach(i => i.onchange = () => { i.checked ? sel.add(i.value) : sel.delete(i.value); i.parentElement.classList.toggle('on', i.checked); }); };
    const vis = () => { q('#tfTeam').style.display = personal ? 'none' : ''; };
    fillProj(); vis(); if (!personal) fillPeople();
    q('#tfO').onchange = () => { oid = q('#tfO').value; sel.clear(); fillProj(); if (!personal) fillPeople(); };
    if (q('#tfVis')) q('#tfVis').querySelectorAll('button').forEach(b => b.onclick = () => { personal = b.dataset.v === '1'; q('#tfVis').querySelectorAll('button').forEach(y => y.classList.toggle('on', y === b)); vis(); if (!personal && !q('#tfU').innerHTML) fillPeople(); });
    q('#tfTag').querySelectorAll('button').forEach(b => b.onclick = () => { tag = b.dataset.g; q('#tfTag').querySelectorAll('button').forEach(y => y.classList.toggle('on', y === b)); });
    if (edit && !x.personal) fillPeople();
    q('#tfT').focus();
    q('#tfS').onclick = async () => {
      const title = q('#tfT').value.trim(); if (!title) return L().toast('Lisa pealkiri');
      const row = { title, body: q('#tfB').value.trim() || null, due: q('#tfD').value || null, project_id: q('#tfP').value || null, tag: personal ? null : (tag || null) };
      const btn = q('#tfS'); btn.disabled = true;
      try {
        let id = x.id;
        if (edit) { await L().rest('tasks?id=eq.' + id, { method: 'PATCH', body: JSON.stringify(row) }); }
        else { const r = await L().rest('tasks', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ ...row, object_id: oid, personal, created_by: me(), chat_room: pre.chat_room || null, chat_msg: pre.chat_msg || null }) }); id = r[0].id; }
        if (!personal) {
          const old = new Set((x.task_users || []).map(u => u.user_id)), add = [...sel].filter(u => !old.has(u)), del = [...old].filter(u => !sel.has(u));
          if (add.length) await L().rest('task_users', { method: 'POST', body: JSON.stringify(add.map(u => ({ task_id: id, user_id: u }))) });
          for (const u of del) await L().rest(`task_users?task_id=eq.${id}&user_id=eq.${u}`, { method: 'DELETE' });
          if (add.length) push(id, 'new');
        }
        document.getElementById('dlg2').classList.remove('open'); L().toast(edit ? 'Salvestatud' : 'Ülesanne lisatud');
        if (pre.onDone) pre.onDone(id);
        if (S.o && S.o.id === oid && S.host && document.body.contains(S.host)) { await loadTasks(); isHidden() ? hiddenBar() : drawTasks(); }
        badge();
      } catch (e) { btn.disabled = false; L().toast('Ei salvestunud: ' + e.message); }
    };
  }
  function push(id, ev, text) { L().sbFetch('/functions/v1/push-send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: { id, ev, text } }) }).catch(() => { }); }

  // ---------- ülesande kaart ----------
  async function openTask(id) {
    let t, cm = [];
    try { t = ((await L().rest(`tasks?select=*,task_users(user_id,done,done_at)&id=eq.${id}`)) || [])[0]; } catch (e) { }
    if (!t) return L().toast('Ülesannet ei leitud või see pole sulle nähtav');
    try { cm = await L().rest(`task_comments?select=id,user_id,body,at&task_id=eq.${id}&order=id`) || []; } catch (e) { }
    if (!S.people.length || (S.o && S.o.id !== t.object_id)) S.people = await loadPeople(t.object_id);
    const mine = (t.task_users || []).find(u => u.user_id === me()), mgr = t.personal ? t.created_by === me() : (t.created_by === me() || canTeam());
    const part = mgr || !!mine, oname = ((L().OBJS || []).find(o => o.id === t.object_id) || {}).name || '';
    const when = s => new Date(s).toLocaleString('et-EE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
    const C = L().modal(`<div class="tview"><h2>${esc(t.title)}</h2>
      <div class="tvsub">${esc(oname)}${t.personal ? ' · ainult sulle' : ''}${t.project_id ? ' · ' + esc(projName(t.project_id)) : ''}${t.due ? ` · tähtaeg <span class="${late(t) ? 'tlate' : ''}">${ddmm(t.due)}</span>` : ''}${t.tag ? ' · ' + (t.tag === 'help' ? '<span class="ttag help">Abi vaja</span>' : 'Silma all') : ''}</div>
      ${t.body ? `<div class="tvbody">${esc(t.body)}</div>` : ''}
      ${part ? `<div class="tfseg" id="tvSt">${[['open', 'Avatud'], ['doing', 'Töös'], ['done', 'Tehtud']].map(([k, n]) => `<button data-s="${k}" class="${t.status === k ? 'on' : ''}">${n}</button>`).join('')}</div>` : `<div class="tvsub">Olek: ${t.status === 'done' ? 'Tehtud' : t.status === 'doing' ? 'Töös' : 'Avatud'}</div>`}
      ${!t.personal ? `<div class="tflab">Lahendajad</div><div class="tvusers">${(t.task_users || []).map(u => `<label class="tvu"><input type="checkbox" data-u="${u.user_id}"${u.done ? ' checked' : ''}${u.user_id === me() || mgr ? '' : ' disabled'}><span class="tav">${esc(ini(pname(u.user_id)))}</span>${esc(pname(u.user_id))}${u.done ? '<small>tehtud</small>' : ''}</label>`).join('') || '<span class="tbe">Lahendajaid pole määratud.</span>'}</div>` : ''}
      ${t.chat_msg && t.chat_room ? '<button class="tbtn" id="tvChat">Ava sõnum vestluses</button>' : ''}
      <div class="tflab">Kommentaarid</div><div class="tvcm">${cm.map(c => `<div class="tvc"><b>${esc(pname(c.user_id) || '–')}</b><small>${when(c.at)}</small><div>${esc(c.body)}</div></div>`).join('') || '<span class="tbe">Kommentaare pole.</span>'}</div>
      <div class="tvadd"><input id="tvC" placeholder="Kirjuta kommentaar…"><button class="tbtn" id="tvCS">Lisa</button></div>
      <div class="act">${mgr ? '<button id="tvDel" class="danger">Kustuta</button><button id="tvEd">Muuda</button>' : ''}<span style="flex:1"></span><button data-close>Sulge</button></div>
      <div class="tvsub" style="margin-top:6px">Lõi ${esc(pname(t.created_by) || '–')} · ${when(t.created_at)}</div></div>`);
    const q = s => C.querySelector(s), refresh = async () => { if (S.o && S.o.id === t.object_id && S.host && document.body.contains(S.host)) { await loadTasks(); isHidden() ? hiddenBar() : drawTasks(); } badge(); };
    if (q('#tvSt')) q('#tvSt').querySelectorAll('button').forEach(b => b.onclick = async () => { try { await L().rest('tasks?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ status: b.dataset.s }) }); if (b.dataset.s === 'done' && !t.personal) push(id, 'done'); await refresh(); openTask(id); } catch (e) { L().toast('Ei salvestunud: ' + e.message); } });
    C.querySelectorAll('[data-u]').forEach(c => c.onchange = async () => { try { await L().rest(`task_users?task_id=eq.${id}&user_id=eq.${c.dataset.u}`, { method: 'PATCH', body: JSON.stringify({ done: c.checked, done_at: c.checked ? new Date().toISOString() : null }) }); const t2 = ((await L().rest('tasks?select=status&id=eq.' + id)) || [])[0]; if (t2 && t2.status === 'done' && t.status !== 'done') push(id, 'done'); await refresh(); openTask(id); } catch (e) { L().toast('Ei salvestunud: ' + e.message); } });
    q('#tvCS').onclick = async () => { const b = q('#tvC').value.trim(); if (!b) return; try { await L().rest('task_comments', { method: 'POST', body: JSON.stringify({ task_id: id, user_id: me(), body: b }) }); if (!t.personal) push(id, 'comment', b); openTask(id); } catch (e) { L().toast('Ei salvestunud: ' + e.message); } };
    q('#tvC').onkeydown = e => { if (e.key === 'Enter') q('#tvCS').click(); };
    if (q('#tvChat')) q('#tvChat').onclick = () => { document.getElementById('dlg2').classList.remove('open'); L().openChat({ room: t.chat_room, msg: t.chat_msg }); };
    if (q('#tvEd')) q('#tvEd').onclick = () => newTask({ object_id: t.object_id }, t);
    if (q('#tvDel')) q('#tvDel').onclick = async () => { if (!confirm('Kustuta ülesanne „' + t.title + '“?')) return; try { await L().rest('tasks?id=eq.' + id, { method: 'DELETE' }); document.getElementById('dlg2').classList.remove('open'); await refresh(); L().toast('Kustutatud'); } catch (e) { L().toast('Ei kustutunud: ' + e.message); } };
  }

  // ---------- minu ülesanded (menüü) ----------
  async function myTasks() {
    let ts = [];
    try { ts = await L().rest('tasks?select=id,object_id,personal,title,tag,due,status,project_id,created_by,task_users(user_id,done)&status=neq.done&order=due.asc.nullslast,id.desc') || []; } catch (e) { return L().toast('Ei saanud laadida: ' + e.message); }
    ts = ts.filter(t => t.personal || (t.task_users || []).some(u => u.user_id === me() && !u.done) || t.created_by === me());
    const by = {}; ts.forEach(t => (by[t.object_id] = by[t.object_id] || []).push(t));
    const on = id => ((L().OBJS || []).find(o => o.id === id) || {}).name || id;
    const C = L().modal(`<div class="tview"><h2>Minu ülesanded</h2>${Object.keys(by).map(oid => `<div class="tflab">${esc(on(oid))}</div>${by[oid].map(t => `<div class="tmrow" data-t="${t.id}"><b>${esc(t.title)}</b><span class="tmeta">${t.personal ? '<span class="ttag">Ainult mulle</span>' : ''}${t.tag === 'help' ? '<span class="ttag help">Abi vaja</span>' : ''}${t.due ? `<span class="${late(t) ? 'tlate' : ''}">${ddmm(t.due)}</span>` : ''}${t.status === 'doing' ? '<span>Töös</span>' : ''}${t.project_id ? `<span class="tprj">${esc(projName(t.project_id))}</span>` : ''}</span></div>`).join('')}`).join('') || '<div class="tbe">Avatud ülesandeid pole.</div>'}
      <div class="act"><button data-close>Sulge</button></div></div>`);
    C.querySelectorAll('[data-t]').forEach(r => r.onclick = () => openTask(+r.dataset.t));
  }
  async function badge() {
    let n = 0; try { n = await L().rpc('my_open_tasks', {}) || 0; } catch (e) { }
    document.querySelectorAll('[data-taskn]').forEach(b => { b.textContent = n || ''; b.style.display = n ? '' : 'none'; });
    return n;
  }

  // ---------- joonistustahvel ----------
  function initDraw(el) {
    if (!el) return; const big = canTeam();
    el.innerHTML = `<div class="tdtool">${['pen', 'text', 'erase'].map(k => `<button class="tdt${S.tool === k ? ' on' : ''}" data-tool="${k}" title="${{ pen: 'Pliiats', text: 'Tekst', erase: 'Kustukumm' }[k]}">${I[k]}</button>`).join('')}<span class="tdsep"></span>${COLORS.map(c => `<button class="tdc${S.color === c ? ' on' : ''}" data-c="${c}" style="background:${c}" title="Värv"></button>`).join('')}<span class="tdsep"></span><button class="tdt" id="tdUndo" title="Võta tagasi (minu viimane)">${I.undo}</button>${big ? `<button class="tdt" id="tdClear" title="Tühjenda kõik (vana tahvel läheb arhiivi)">${I.clear}</button>` : ''}<span class="sp"></span><span class="tdname" title="Nähtav kogu osakonnale">Ühine joonistustahvel</span></div>
      <div class="tdcan"><canvas id="tdCv"></canvas><div class="tdtip" id="tdTip" hidden></div></div>
      <div class="tdfoot"><span class="sp"></span><button class="tbtn" id="tdChat">Saada vestlusesse</button><button class="tbtn" id="tdProj">Lisa projekti juurde</button><button class="tbtn" id="tdPng">Pilt</button></div>`;
    const cv = el.querySelector('#tdCv'), wrap = el.querySelector('.tdcan'), tip = el.querySelector('#tdTip');
    S.draw = { cv, wrap }; let cur = null;
    const size = () => { const w = wrap.clientWidth || 400, h = Math.round(w * H / W), d = window.devicePixelRatio || 1; cv.width = w * d; cv.height = h * d; cv.style.width = w + 'px'; cv.style.height = h + 'px'; wrap.style.height = h + 'px'; paint(); };
    S.draw.ro && S.draw.ro.disconnect(); S.draw.ro = new ResizeObserver(size); S.draw.ro.observe(wrap);
    const pt = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]; };
    el.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { S.tool = b.dataset.tool; el.querySelectorAll('[data-tool]').forEach(y => y.classList.toggle('on', y === b)); cv.style.cursor = S.tool === 'text' ? 'text' : S.tool === 'erase' ? 'cell' : 'crosshair'; });
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { S.color = b.dataset.c; el.querySelectorAll('[data-c]').forEach(y => y.classList.toggle('on', y === b)); });
    cv.style.cursor = 'crosshair'; cv.style.touchAction = 'none';
    cv.onpointerdown = e => {
      const p = pt(e);
      if (S.tool === 'pen') { cur = { kind: 'line', data: { c: S.color, w: 3, p: [p] }, user_id: me(), live: true }; S.strokes.push(cur); cv.setPointerCapture(e.pointerId); }
      else if (S.tool === 'erase') { const s = hit(p); if (s) erase(s); }
      else if (S.tool === 'text') { e.preventDefault(); textAt(p, e); }
    };
    cv.onpointermove = e => {
      const p = pt(e);
      if (cur) { const l = cur.data.p[cur.data.p.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 2) { cur.data.p.push(p); paint(); } return; }
      const s = e.pointerType === 'mouse' ? hit(p) : null;
      if (s) { tip.hidden = false; tip.textContent = (pname(s.user_id) || '–') + ' · ' + new Date(s.created_at || Date.now()).toLocaleString('et-EE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); const r = cv.getBoundingClientRect(); tip.style.left = Math.min(e.clientX - r.left + 12, r.width - 160) + 'px'; tip.style.top = (e.clientY - r.top + 12) + 'px'; } else tip.hidden = true;
    };
    cv.onpointerleave = () => { tip.hidden = true; };
    cv.onpointerup = async () => { if (!cur) return; const s = cur; cur = null; if (s.data.p.length < 2) s.data.p.push([s.data.p[0][0] + 1, s.data.p[0][1]]); await save(s); };
    el.querySelector('#tdUndo').onclick = () => { const s = [...S.strokes].reverse().find(x => x.user_id === me() && x.id); if (s) erase(s, true); };
    if (el.querySelector('#tdClear')) el.querySelector('#tdClear').onclick = clearAll;
    el.querySelector('#tdPng').onclick = async () => { const b = await png(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'tahvel-' + (S.o.name || 'osakond').replace(/[^\wäöüõÄÖÜÕ-]+/g, '_') + '-' + today() + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
    el.querySelector('#tdChat').onclick = toChat; el.querySelector('#tdProj').onclick = toProject;
    loadStrokes().then(paint).catch(() => { });
  }
  async function save(s) {
    try { const r = await L().rest('board_strokes', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ object_id: S.o.id, user_id: me(), kind: s.kind, data: s.data }) }); Object.assign(s, r[0]); delete s.live; S.last = Math.max(S.last, s.id); }
    catch (e) { S.strokes = S.strokes.filter(x => x !== s); paint(); L().toast('Ei salvestunud: ' + e.message); }
  }
  async function erase(s, undo) {
    if (!s.id) return; if (s.user_id !== me() && !canTeam()) return L().toast('Teiste joonistusi saavad kustutada ainult juhid');
    try { await L().rest('board_strokes?id=eq.' + s.id, { method: 'DELETE' }); S.strokes = S.strokes.filter(x => x !== s); paint(); } catch (e) { L().toast((undo ? 'Ei võtnud tagasi: ' : 'Ei kustutanud: ') + e.message); }
  }
  function textAt(p, e) {
    const wrap = S.draw.wrap, r = S.draw.cv.getBoundingClientRect(), inp = document.createElement('input');
    inp.className = 'tdinp'; inp.style.left = (e.clientX - r.left) + 'px'; inp.style.top = (e.clientY - r.top - 12) + 'px'; inp.style.color = S.color; inp.placeholder = 'Kirjuta, Enter salvestab';
    wrap.appendChild(inp); inp.focus(); setTimeout(() => inp.focus(), 0);
    let done = false; const fin = async ok => { if (done) return; done = true; const t = inp.value.trim(); inp.remove(); if (!ok || !t) return; const s = { kind: 'text', data: { c: S.color, s: 32, x: p[0], y: p[1], t: t.slice(0, 200) }, user_id: me(), live: true }; S.strokes.push(s); paint(); await save(s); };
    inp.onkeydown = ev => { if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') fin(false); };
    inp.onblur = () => fin(true);
  }
  function hit(p) {
    for (let i = S.strokes.length - 1; i >= 0; i--) { const s = S.strokes[i], d = s.data;
      if (s.kind === 'text') { const w = d.t.length * d.s * 0.55; if (p[0] >= d.x - 4 && p[0] <= d.x + w && p[1] >= d.y - d.s && p[1] <= d.y + 6) return s; }
      else for (const q of d.p) if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 9) return s; }
    return null;
  }
  function drawOn(ctx, k) {
    ctx.save(); ctx.scale(k, k); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const s of S.strokes) { const d = s.data;
      if (s.kind === 'text') { ctx.fillStyle = d.c; ctx.font = `500 ${d.s}px Inter, system-ui, Segoe UI, sans-serif`; ctx.fillText(d.t, d.x, d.y); continue; }
      ctx.strokeStyle = d.c; ctx.lineWidth = d.w || 3; ctx.beginPath(); d.p.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); }
    ctx.restore();
  }
  function paint() {
    if (!S.draw || !document.body.contains(S.draw.cv)) return; const cv = S.draw.cv, ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height); drawOn(ctx, cv.width / W);
    if (!S.strokes.length) { ctx.fillStyle = '#9aa0a6'; ctx.font = `${13 * (window.devicePixelRatio || 1)}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText('Tühi tahvel – joonista või kirjuta siia', cv.width / 2, cv.height / 2); ctx.textAlign = 'start'; }
  }
  function png() { const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); drawOn(x, 2); return new Promise(r => c.toBlob(r, 'image/png')); }
  async function clearAll() {
    if (!S.strokes.length) return; if (!confirm('Tühjendan kogu joonistustahvli. Praegusest tahvlist salvestatakse pilt arhiivi. Jätkan?')) return;
    try { const b = await png(); const path = S.o.id + '/' + new Date().toISOString().replace(/[:.]/g, '-') + '.png';
      const r = await L().sbFetch('/storage/v1/object/board/' + path, { method: 'POST', headers: { 'content-type': 'image/png' }, body: b }); if (!r.ok) throw new Error('arhiivipilt ei salvestunud');
      await L().rest('board_strokes?object_id=eq.' + encodeURIComponent(S.o.id), { method: 'DELETE' }); S.strokes = []; paint(); L().toast('Tahvel tühjendatud, vana pilt arhiivis'); }
    catch (e) { L().toast('Ei tühjendanud: ' + e.message); }
  }
  async function toChat() {
    if (!window.Chat) return L().toast('Vestlus ei laadinud'); let rs = [];
    try { rs = await window.Chat.rooms() || window.Chat.list() || []; } catch (e) { rs = window.Chat.list ? window.Chat.list() : []; }
    rs = (rs || []).filter(r => !r.archived);
    const C = L().modal(`<div class="tform"><h2>Saada tahvel vestlusesse</h2><label>Vestlus<select id="tcR">${rs.map(r => `<option value="${r.room_id}">${esc(r.title)}</option>`).join('')}</select></label><label>Sõnum (valikuline)<input id="tcT" placeholder="nt Vaadake seda skeemi"></label><div class="act"><button data-close>Tühista</button><button class="pmb" id="tcS">Saada</button></div></div>`);
    C.querySelector('#tcS').onclick = async () => { const b = C.querySelector('#tcS'); b.disabled = true;
      try { const f = new File([await png()], 'tahvel ' + today() + '.png', { type: 'image/png' }); await window.Chat.send(C.querySelector('#tcR').value, C.querySelector('#tcT').value.trim(), [f]); document.getElementById('dlg2').classList.remove('open'); L().toast('Saadetud vestlusesse'); }
      catch (e) { b.disabled = false; L().toast('Ei saatnud: ' + e.message); } };
  }
  async function toProject() {
    const ps = (L().PROJECTS || []).filter(p => p.object_id === S.o.id && p.status === 'active');
    if (!ps.length) return L().toast('Selles osakonnas pole aktiivseid projekte');
    const C = L().modal(`<div class="tform"><h2>Lisa tahvel projekti juurde</h2><label>Projekt<select id="tpP">${ps.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><div class="tvsub">Pilt salvestub projekti failidesse.</div><div class="act"><button data-close>Tühista</button><button class="pmb" id="tpS">Lisa</button></div></div>`);
    C.querySelector('#tpS').onclick = async () => { const b = C.querySelector('#tpS'); b.disabled = true; const pid = C.querySelector('#tpP').value, name = 'tahvel ' + today() + '.png', path = pid + '/' + Date.now() + '-tahvel_' + today() + '.png';
      try { const blob = await png(); const r = await L().sbFetch('/storage/v1/object/pfiles/' + path, { method: 'POST', headers: { 'content-type': 'image/png', 'x-upsert': 'true' }, body: blob }); if (!r.ok) throw new Error(r.status === 403 || r.status === 400 ? 'õigus puudub (projekti failid)' : 'üleslaadimine ebaõnnestus');
        await L().rest('project_files', { method: 'POST', body: JSON.stringify({ project_id: pid, path, name, size: blob.size, type: 'image/png', uploaded_by_name: (L().PROFILE || {}).name || '' }) });
        document.getElementById('dlg2').classList.remove('open'); L().toast('Lisatud projekti failidesse'); }
      catch (e) { b.disabled = false; L().toast('Ei lisanud: ' + e.message); } };
  }

  // menüü märk, sügavlink ?task= ja teavituse klõps
  (function boot() {
    if (!L() || !L().PROFILE) return setTimeout(boot, 1500);
    badge(); setInterval(() => { if (!document.hidden) badge(); }, 60000);
    const t = new URLSearchParams(location.search).get('task'); if (t) { history.replaceState(null, '', location.pathname); openTask(+t); }
  })();
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { const u = e.data && e.data.chat; if (!u) return; const t = new URL(u, location.href).searchParams.get('task'); if (t && L() && L().PROFILE) openTask(+t); });
  window.Tahvel = { render, stop, newTask, openTask, myTasks, badge, _S: S };
})();
