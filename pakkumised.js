// Pastakas – hinnapakkumised: päringud ja kõik nendega seotud failid ühes kohas; võidetud pakkumisest saab projekti.
// Andmed: tabelid offers, offer_files; failid privaatses hoidlas 'offers' (tee <offer_id>/<aeg>-<nimi>)
(function () {
  const L = () => window.LP, esc = s => L().esc(s);
  const S = { list: [], files: {}, sel: null, q: '', arch: false, host: null };
  const KB = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB';
  const fmt = t => new Date(t).toLocaleDateString('et-EE', { day: 'numeric', month: 'short', year: 'numeric' });
  const canEdit = () => L().can('offers_edit');
  const objName = id => (L().OBJS.find(o => o.id === id) || {}).name || '';
  const ICON = { pdf: 'PDF', xls: 'XLS', xlsx: 'XLS', doc: 'DOC', docx: 'DOC', dwg: 'DWG', jpg: 'IMG', jpeg: 'IMG', png: 'IMG', zip: 'ZIP', eml: 'EML', msg: 'EML' };
  const ext = n => (String(n).split('.').pop() || '').toLowerCase();
  const STAT = { paring: 'Päring', too: 'Töös', saadetud: 'Saadetud', voidetud: 'Võidetud', kaotatud: 'Kaotatud' };
  const FOLD = ['Joonised', 'Spetsifikatsioonid', 'Kirjad', 'Meie pakkumine', 'Muu'];
  const folderOf = n => { const x = String(n).toLowerCase(), e = ext(n);
    if (e === 'eml' || e === 'msg') return 'Kirjad';
    if (/^(ar|ea|ek|ev|ve|kv|ehp|ak)[-_ ]?\d|plaan|joonis|korrus|lõige|loige|fassaad/.test(x) || /^(dwg|dxf|ifc)$/.test(e)) return 'Joonised';
    if (/spets|spec|tabel|uste|avatäit|avatait|lukust|ruumiprogramm|seletuskiri/.test(x) || /^(xls|xlsx|csv)$/.test(e)) return 'Spetsifikatsioonid';
    if (/lukuexpert|pakkumine|hinnapakk|offer/.test(x)) return 'Meie pakkumine';
    return 'Muu'; };
  const daysTo = d => d ? Math.round((new Date(d + 'T00:00:00') - new Date(new Date().toDateString())) / 864e5) : null;
  const dueCls = o => { const n = daysTo(o.deadline); return n === null || !['paring', 'too'].includes(o.status || 'paring') ? '' : n < 0 ? ' late' : n <= 3 ? ' soon' : ''; };
  const dueTxt = o => { if (!o.deadline) return ''; const n = daysTo(o.deadline); return fmt(o.deadline) + (['paring', 'too'].includes(o.status || 'paring') ? (n < 0 ? ' (möödas)' : n === 0 ? ' (täna)' : n === 1 ? ' (homme)' : '') : ''); };
  const eur = n => n == null || n === '' ? '' : Number(n).toLocaleString('et-EE', { maximumFractionDigits: 0 }) + ' €';
  const PM_URL = 'https://cdn.jsdelivr.net/npm/postal-mime@2.7.6/+esm';
  let PM = null;
  async function parseEml(file) {
    if (!PM) PM = (await import(PM_URL)).default;
    const m = await PM.parse(await file.arrayBuffer());
    let text = m.text || (m.html ? new DOMParser().parseFromString(m.html, 'text/html').body.innerText : '') || '';
    text = text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    const atts = (m.attachments || []).filter(a => a.disposition !== 'inline' || !/^image\//.test(a.mimeType || '') || (a.content && a.content.byteLength > 30000));
    return { from: m.from || {}, subject: m.subject || '', date: m.date || null, text, atts };
  }
  // telefon allkirjast (Eesti numbrid)
  const phoneOf = t => { const x = String(t).match(/(\+372[\s-]?)?\b5\d(?:[\s-]?\d){5,6}\b/); return x ? x[0].trim() : ''; };
  // edastatud kiri: otsi tekstist algse saatja plokk (From:/Saatja:/Kellelt:); oma firma aadressid jäetakse vahele
  const INTERNAL = /@(lukuexpert\.ee|headsolutions\.ee|luku-expert\.ee)$/i;
  function origin(p) {
    const t = p.text || '', re = /^[ \t>*]*(?:From|Saatja|Kellelt|Lähetaja|Отправитель|От)\s*:\s*(.+)$/gim; let m, hits = [];
    while ((m = re.exec(t))) { const line = m[1].replace(/\*/g, '').trim(), em = (line.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/) || [])[0] || '', nm = line.replace(/[<\[(]?(mailto:)?[\w.+-]+@[\w.-]+[>\])]?/g, '').replace(/["']/g, '').trim();
      hits.push({ name: nm, address: em, at: m.index }); }
    const ext = hits.filter(h => h.address && !INTERNAL.test(h.address));
    const h = ext.length ? ext[ext.length - 1] : null;      // kõige sügavam (algne) väline saatja
    if (!h && p.from.address && !INTERNAL.test(p.from.address)) return { name: p.from.name || '', address: p.from.address, block: t, subject: p.subject };
    if (!h) return { name: '', address: '', block: '', subject: p.subject };
    const block = t.slice(h.at), subj = (block.match(/^[ \t>*]*(?:Subject|Teema|Тема)\s*:\s*(.+)$/im) || [])[1];
    return { name: h.name, address: h.address, block, subject: subj ? subj.replace(/\*/g, '').trim() : p.subject };
  }
  // lähteinfo kirja tekstist: aadress, tähtaeg, tellija, hange, kestus, lingid, mahud
  const infoOf = I => ({ rows: I.rows || [], links: I.links || [], maht: I.maht || [] });
  function extractInfo(text) {
    const t = String(text || '').replace(/\r/g, ''), one = t.replace(/\s+/g, ' '), I = { rows: [], links: [], maht: [] };
    const g = (re) => { const m = one.match(re); return m ? m[1].trim().replace(/[.,;]+$/, '') : ''; };
    I.address = g(/(?:asub aadressil|aadressil|objekti aadress|aadress)\s*:?\s*([^.;]{5,120}?)(?:,? ja tellija|\.\s|;|$)/i);
    const d = one.match(/(?:hiljemalt|tähtaeg|tähtajaks|esitada|saata|oodatakse)[^0-9]{0,40}(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})/i);
    if (d) I.deadline = `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
    const tell = g(/tellija(?:\s+on|\s*:)\s*([^.,;]{3,80})/i); if (tell) I.rows.push(['Tellija', tell]);
    const hn = g(/(?:riigihankel|hankel|hange)\s*[„"«]([^“"»]{3,120})[“"»]/i), vn = g(/viitenumber\s*:?\s*(\d{4,})/i);
    if (hn || vn) I.rows.push(['Hange', [hn, vn ? 'viitenr ' + vn : ''].filter(Boolean).join(' · ')]);
    const k = g(/(?:tööde|ehitustööde)?\s*kestus\s*(?:on|:)\s*([^.;]{2,40})/i); if (k) I.rows.push(['Ehituse kestus', k]);
    (t.match(/https?:\/\/[^\s<>\]\)"]+/g) || []).forEach(u => { u = u.replace(/[.,;]+$/, ''); if (!/\.(png|jpe?g|gif)(\?|$)/i.test(u) && !/lukuexpert|headsolutions|krc\.ee\/?$|safelinks|aka\.ms/i.test(u) && !I.links.includes(u)) I.links.push(u); });
    const ls = t.split('\n').map(x => x.trim()).filter(Boolean);
    for (let i = 0; i + 1 < ls.length; i++) { if (/^\d{1,5}$/.test(ls[i + 1]) && !/^\d/.test(ls[i]) && ls[i].length < 90 && !/^(tel|mob|\+)/i.test(ls[i])) { I.maht.push([ls[i], ls[i + 1]]); i++; } }
    return I;
  }
  const cleanSubj = s => String(s).replace(/^((re|fw|fwd|vs|ed|edasi|vast)\s*:\s*)+/i, '').trim();

  async function load() {
    S.list = await L().rest('offers?select=*&order=updated_at.desc') || [];
    const fs = await L().rest('offer_files?select=offer_id') || [];
    S.cnt = {}; fs.forEach(f => { S.cnt[f.offer_id] = (S.cnt[f.offer_id] || 0) + 1; });
  }
  async function open(host, id) {
    S.host = host; host.innerHTML = '<div class="ofw"><div class="ofl"><div class="ofe">Laen…</div></div><div class="ofd"></div></div>';
    try { await load(); } catch (e) { host.innerHTML = `<div class="warn">Pakkumisi ei saanud laadida: ${esc(e.message)}<br><small>Kas v19 SQL on Supabase'is käivitatud?</small></div>`; return; }
    S.sel = id || (S.sel && S.list.find(o => o.id === S.sel) ? S.sel : null);
    draw();
  }
  function draw() {
    const h = S.host; if (!h) return;
    const q = S.q.toLowerCase(), rows = S.list.filter(o => !!o.archived === S.arch && (!q || [o.title, o.client, o.address, o.contact_name, o.directo_nr, objName(o.object_id)].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => { const oa = ['paring', 'too'].includes(a.status || 'paring') ? 0 : 1, ob = ['paring', 'too'].includes(b.status || 'paring') ? 0 : 1; if (oa !== ob) return oa - ob; return (a.deadline || '9999') < (b.deadline || '9999') ? -1 : (a.deadline || '9999') > (b.deadline || '9999') ? 1 : 0; });
    h.innerHTML = `<div class="ofw${S.sel ? ' insel' : ''}"><div class="ofl">
      <div class="ofh"><h2>Pakkumised</h2><span class="sp"></span>${canEdit() ? '<button class="pmb" id="ofNew">+ Uus päring</button>' : ''}</div>
      <input id="ofQ" placeholder="Otsi: objekt, klient, aadress…" value="${esc(S.q)}">
      <label class="hck"><input type="checkbox" id="ofArc"${S.arch ? ' checked' : ''}> arhiveeritud</label>
      <div class="ofrows">${rows.map(o => `<button class="ofr${o.id === S.sel ? ' on' : ''}" data-id="${o.id}"><b>${esc(o.title)}</b><small>${esc([o.client, objName(o.object_id)].filter(Boolean).join(' · ') || '–')}</small><small class="ofdl${dueCls(o)}">${o.deadline ? '⏱ ' + esc(dueTxt(o)) : ''}</small><span class="ofm"><i class="ofst st-${esc(o.status || 'paring')}">${STAT[o.status || 'paring']}</i></span></button>`).join('') || `<div class="ofe">${S.arch ? 'Arhiiv on tühi.' : 'Pakkumisi veel pole.'}</div>`}</div>
    </div><div class="ofd" id="ofD"></div></div>`;
    h.querySelector('#ofQ').oninput = e => { S.q = e.target.value; const p = e.target.selectionStart; draw(); const i = h.querySelector('#ofQ'); i.focus(); i.setSelectionRange(p, p); };
    h.querySelector('#ofArc').onchange = e => { S.arch = e.target.checked; draw(); };
    h.querySelectorAll('.ofr').forEach(b => b.onclick = () => { S.sel = b.dataset.id; draw(); });
    if (h.querySelector('#ofNew')) h.querySelector('#ofNew').onclick = () => form(null);
    if (S.sel) detail(S.list.find(o => o.id === S.sel)); else h.querySelector('#ofD').innerHTML = '<div class="ofe ofbig">Vali vasakult päring või lisa uus.</div>';
  }
  async function detail(o) {
    const d = S.host.querySelector('#ofD'); if (!o) { d.innerHTML = ''; return; }
    const ed = canEdit();
    d.innerHTML = `<div class="ofdh"><button class="chib ofback" title="Tagasi">‹</button><div><h2>${esc(o.title)}</h2><small>${esc(objName(o.object_id) || 'Osakond määramata')} · lisatud ${fmt(o.created_at)}${o.created_by_name ? ' · ' + esc(o.created_by_name) : ''}</small></div><span class="sp"></span>
      ${ed ? `<button id="ofEdit">Muuda</button>${o.project_id ? '' : '<button class="pmb" id="ofProj">Loo projekt</button>'}<button id="ofArch">${o.archived ? 'Taasta' : 'Arhiivi'}</button>` : ''}</div>
      <div class="ofstat">${ed ? `<select id="ofSt">${Object.entries(STAT).map(([k, v]) => `<option value="${k}"${(o.status || 'paring') === k ? ' selected' : ''}>${v}</option>`).join('')}</select>` : `<i class="ofst st-${esc(o.status || 'paring')}">${STAT[o.status || 'paring']}</i>`}
        ${o.deadline ? `<span class="ofdl${dueCls(o)}">Tähtaeg ${esc(dueTxt(o))}</span>` : ''}${o.status === 'kaotatud' && o.lost_reason ? `<span class="ofe">Põhjus: ${esc(o.lost_reason)}</span>` : ''}</div>
      <div class="ofgrid">
        <div><label>Directo pakkumine</label><div>${o.directo_nr ? `<a href="https://login.directo.ee/ocra_lukuexpert/pakk_pakkumine.asp?number=${encodeURIComponent(o.directo_nr)}" target="_blank" rel="noopener">${esc(o.directo_nr)}</a>` : '–'}${o.amount != null ? ' · ' + eur(o.amount) : ''}${o.margin != null ? ` · <span class="${+o.margin < 25 ? 'oflow' : ''}">kate ${esc(o.margin)}%</span>` : ''}</div></div>
        <div><label>Klient</label><div>${esc(o.client || '–')}</div></div>
        <div><label>Aadress</label><div>${esc(o.address || '–')}</div></div>
        <div><label>Kontakt</label><div>${esc(o.contact_name || '–')}${o.contact_phone ? `<br><a href="tel:${esc(o.contact_phone)}">${esc(o.contact_phone)}</a>` : ''}${o.contact_email ? `<br><a href="mailto:${esc(o.contact_email)}">${esc(o.contact_email)}</a>` : ''}</div></div>
        ${o.project_id ? `<div><label>Projekt</label><div><a href="#" id="ofGoP">Ava projekt</a></div></div>` : ''}
      </div>
      ${o.notes ? `<div class="ofnote">${esc(o.notes)}</div>` : ''}
      ${infoH(o, ed)}
      <div id="ofMs"></div>
      <h3>Failid</h3>
      ${ed ? '<label class="ofdrop" id="ofDrop"><input type="file" id="ofIn" multiple hidden><b>Lohista failid siia</b> või <u>vali arvutist</u><small>plaanid, spetsifikatsioonid, Excelid, PDF-id, pildid… E-kiri (.eml) võetakse lahti: manused eraldi failideks, tekst „Kirjad“ alla.</small></label>' : ''}
      <div class="offs" id="ofFs"><div class="ofe">Laen faile…</div></div>`;
    d.querySelector('.ofback').onclick = () => { S.sel = null; draw(); };
    if (d.querySelector('#ofSt')) d.querySelector('#ofSt').onchange = async e => { const st = e.target.value; let lr = o.lost_reason || null;
      if (st === 'kaotatud') { lr = prompt('Miks kaotasime? (hind, tähtaeg, konkurent…)', lr || ''); if (lr === null) { e.target.value = o.status || 'paring'; return; } }
      try { await L().rest('offers?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ status: st, lost_reason: st === 'kaotatud' ? lr : null, updated_at: new Date().toISOString() }) }); o.status = st; o.lost_reason = st === 'kaotatud' ? lr : null; draw(); } catch (er) { L().toast('Ei salvestunud: ' + er.message); } };
    if (ed) {
      d.querySelector('#ofEdit').onclick = () => form(o);
      d.querySelector('#ofArch').onclick = async () => { await L().rest('offers?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ archived: !o.archived, updated_at: new Date().toISOString() }) }); o.archived = !o.archived; S.sel = null; draw(); };
      if (d.querySelector('#ofProj')) d.querySelector('#ofProj').onclick = () => toProject(o);
      const drop = d.querySelector('#ofDrop'), inp = d.querySelector('#ofIn');
      inp.onchange = () => upload(o, [...inp.files]);
      ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', e => upload(o, [...e.dataTransfer.files]));
    }
    if (d.querySelector('#ofInfoE')) d.querySelector('#ofInfoE').onclick = () => infoForm(o);
    if (d.querySelector('#ofGoP')) d.querySelector('#ofGoP').onclick = e => { e.preventDefault(); if (window.LP.startProject) window.LP.startProject(o.project_id); };
    files(o); mails(o);
  }
  function infoH(o, ed) {
    const I = o.info || {}, rows = I.rows || [], links = I.links || [], maht = I.maht || [];
    if (!rows.length && !links.length && !maht.length && !ed) return '';
    return `<div class="ofinfo"><div class="ofinh"><h3>Lähteinfo</h3><span class="sp"></span>${ed ? '<button id="ofInfoE">Muuda</button>' : ''}</div>
      ${rows.length ? `<div class="ofgrid">${rows.map(([k, v]) => `<div><label>${esc(k)}</label><div>${esc(v)}</div></div>`).join('')}</div>` : ''}
      ${links.length ? `<div class="oflinks"><label>Dokumendid / lingid</label>${links.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\//, '').slice(0, 70))}${u.length > 77 ? '…' : ''}</a>`).join('')}</div>` : ''}
      ${maht.length ? `<table class="ofmaht"><thead><tr><th>Maht</th><th>tk</th></tr></thead><tbody>${maht.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${!rows.length && !links.length && !maht.length ? '<div class="ofe">Lähteinfo tuleb e-kirjast (tellija, hange, lingid, mahud) või lisa ise „Muuda“ alt.</div>' : ''}</div>`;
  }
  function infoForm(o) {
    const I = o.info || {}, txt = a => (a || []).map(r => r.join(' | ')).join('\n');
    const C = L().modal(`<h2>Lähteinfo</h2><div class="sub">Üks rida = üks kirje, kujul „nimetus | väärtus“.</div>
      <label>Andmed (tellija, hange, kestus…)<textarea id="oiR" rows="4">${esc(txt(I.rows))}</textarea></label>
      <label>Lingid (üks rea kohta)<textarea id="oiL" rows="3">${esc((I.links || []).join('\n'))}</textarea></label>
      <label>Mahud („nimetus | tk“)<textarea id="oiM" rows="6">${esc(txt(I.maht))}</textarea></label>
      <div class="act"><button data-close>Tühista</button><button class="pmb" id="oiS">Salvesta</button></div>`);
    const pr = v => v.split('\n').map(x => x.split('|').map(y => y.trim())).filter(x => x[0]).map(x => [x[0], x.slice(1).join(' | ')]);
    C.querySelector('#oiS').onclick = async () => { const info = { rows: pr(C.querySelector('#oiR').value), links: C.querySelector('#oiL').value.split('\n').map(x => x.trim()).filter(Boolean), maht: pr(C.querySelector('#oiM').value) };
      try { await L().rest('offers?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ info, updated_at: new Date().toISOString() }) }); o.info = info; document.getElementById('dlg2').classList.remove('open'); detail(o); } catch (e) { L().toast('Ei salvestunud: ' + e.message); } };
  }
  async function mails(o) {
    const box = S.host.querySelector('#ofMs'); if (!box) return;
    let ms = []; try { ms = await L().rest('offer_mails?select=*&offer_id=eq.' + o.id + '&order=sent_at.desc.nullslast') || []; } catch (e) { return; }
    if (!ms.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<h3>Kirjad</h3>' + ms.map((m, i) => `<details class="ofmail"><summary><b>${esc(m.subject || '(teemata)')}</b><small>${esc(m.from_name || m.from_email || '')}${m.sent_at ? ' · ' + fmt(m.sent_at) : ''}</small></summary><div class="ofmb">${m.from_email ? `<div class="ofmh">${esc(m.from_name || '')} &lt;<a href="mailto:${esc(m.from_email)}">${esc(m.from_email)}</a>&gt;</div>` : ''}<div class="ofmt">${esc(m.body || '')}</div><div class="ofma">${m.file_path ? `<button data-oeml="${i}">Ava Outlookis (.eml)</button>` : ''}<button data-osrch="${i}">Otsi Outlooki postkastist</button></div></div></details>`).join('');
    box.querySelectorAll('[data-oeml]').forEach(b => b.onclick = async () => { const x = ms[+b.dataset.oeml]; try { const r = await L().sbFetch('/storage/v1/object/authenticated/offers/' + x.file_path); if (!r.ok) throw new Error(r.status); const u = URL.createObjectURL(await r.blob()), a = document.createElement('a'); a.href = u; a.download = (x.file_path.split('/').pop() || 'kiri.eml').replace(/^\d+_/, ''); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); L().toast('Kiri laeti alla – ava fail, see avaneb Outlookis'); } catch (e) { L().toast('Kirja faili ei saanud: ' + e.message); } });
    box.querySelectorAll('[data-osrch]').forEach(b => b.onclick = async () => { const x = ms[+b.dataset.osrch], t = cleanSubj(x.subject || ''); try { await navigator.clipboard.writeText(t); } catch (e) { } window.open('https://outlook.office.com/mail/', '_blank', 'noopener'); L().toast('Teema kopeeritud – kleebi Outlooki otsingusse (Ctrl+V)'); });
  }
  async function files(o) {
    const box = S.host.querySelector('#ofFs'); if (!box) return;
    let fs = []; try { fs = await L().rest('offer_files?select=*&offer_id=eq.' + o.id + '&order=at.desc') || []; } catch (e) { box.innerHTML = '<div class="ofe">Faile ei saanud laadida.</div>'; return; }
    S.files[o.id] = fs; S.cnt[o.id] = fs.length;
    const cur = fs.filter(f => !f.superseded), old = fs.filter(f => f.superseded);
    const fRow = (f, v) => `<div class="off${v ? ' ofold' : ''}"><span class="ofx">${ICON[ext(f.name)] || ext(f.name).toUpperCase().slice(0, 4) || 'FAIL'}</span><a href="#" data-dl="${f.id}" class="ofn">${esc(f.name)}</a><small>${v ? 'vanem versioon · ' : ''}${KB(f.size || 0)}${f.at ? ' · ' + fmt(f.at) : ''}${f.uploaded_by_name ? ' · ' + esc(f.uploaded_by_name) : ''}${f.src === 'pastakas' ? ' · Pastakas' : ''}</small>${canEdit() && !v ? `<select class="offo" data-mv="${f.id}" title="Kaust">${FOLD.map(k => `<option${(f.folder || folderOf(f.name)) === k ? ' selected' : ''}>${k}</option>`).join('')}</select>` : '<span></span>'}${canEdit() ? `<button class="chib" data-del="${f.id}" title="Kustuta">×</button>` : ''}</div>`;
    box.innerHTML = (cur.length ? `<div class="ofzip"><button id="ofZip">Laadi kõik alla (ZIP)</button></div>` : '') + FOLD.map(k => { const g = cur.filter(f => (f.folder || folderOf(f.name)) === k); return g.length ? `<div class="offold">${k} <small>${g.length}</small></div>` + g.map(f => fRow(f)).join('') : ''; }).join('') + (old.length ? `<details class="ofolds"><summary>Vanemad versioonid (${old.length})</summary>${old.map(f => fRow(f, 1)).join('')}</details>` : '') || '<div class="ofe">Faile veel pole.</div>';
    box.querySelectorAll('[data-mv]').forEach(sel => sel.onchange = async () => { try { await L().rest('offer_files?id=eq.' + sel.dataset.mv, { method: 'PATCH', body: JSON.stringify({ folder: sel.value }) }); files(o); } catch (e) { L().toast('Ei õnnestunud: ' + e.message); } });
    if (box.querySelector('#ofZip')) box.querySelector('#ofZip').onclick = () => zipAll(o, cur);
    box.querySelectorAll('[data-dl]').forEach(a => a.onclick = async e => { e.preventDefault(); const f = fs.find(x => x.id == a.dataset.dl); try { const r = await L().sbFetch('/storage/v1/object/authenticated/offers/' + f.path); const u = URL.createObjectURL(await r.blob()); if (/^(pdf|jpg|jpeg|png|gif|webp)$/.test(ext(f.name))) return preview(f, u); const x = document.createElement('a'); x.href = u; x.download = f.name; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (er) { L().toast('Faili ei saanud avada: ' + er.message); } });
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const f = fs.find(x => x.id == b.dataset.del); if (!confirm('Kustuta „' + f.name + '“?')) return;
      try { await L().sbFetch('/storage/v1/object/offers/' + f.path, { method: 'DELETE' }); } catch (e) { }
      await L().rest('offer_files?id=eq.' + f.id, { method: 'DELETE' }); files(o); });
  }
  function preview(f, u) {
    const C = L().modal(`<div class="ofpvh"><b>${esc(f.name)}</b><span class="sp"></span><a class="pmb" href="${u}" download="${esc(f.name)}">Laadi alla</a><a href="${u}" target="_blank" rel="noopener">Ava uues aknas</a><button data-close>Sulge</button></div><div class="ofpv">${ext(f.name) === 'pdf' ? `<iframe src="${u}"></iframe>` : `<img src="${u}" alt="">`}</div>`);
    C.classList.add('ofpvc'); const dl = document.getElementById('dlg2'), mo = new MutationObserver(() => { if (!dl.classList.contains('open')) { C.classList.remove('ofpvc'); mo.disconnect(); setTimeout(() => URL.revokeObjectURL(u), 1000); } }); mo.observe(dl, { attributes: true, attributeFilter: ['class'] });
  }
  async function zipAll(o, list) {
    const b = S.host.querySelector('#ofZip'); if (b) { b.disabled = true; b.textContent = 'Pakin…'; }
    try { const JSZip = (await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm')).default, z = new JSZip(), used = {};
      for (const f of list) { const r = await L().sbFetch('/storage/v1/object/authenticated/offers/' + f.path); let n = (f.folder || folderOf(f.name)) + '/' + f.name; if (used[n]) n = n.replace(/(\.[^.]+)?$/, ' (' + (++used[n]) + ')$1'); else used[n] = 1; z.file(n, await r.blob()); }
      const blob = await z.generateAsync({ type: 'blob' }), u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = safe(o.title) + '.zip'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    } catch (e) { L().toast('ZIP ei õnnestunud: ' + e.message); }
    if (b) { b.disabled = false; b.textContent = 'Laadi kõik alla (ZIP)'; }
  }
  const safe = n => String(n).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_').slice(-120);
  async function attach(o, file, name, src) {
    const path = o.id + '/' + Date.now() + '-' + safe(name);
    try { await L().rest('offer_files?offer_id=eq.' + o.id + '&name=eq.' + encodeURIComponent(name) + '&superseded=eq.false', { method: 'PATCH', body: JSON.stringify({ superseded: true }) }); } catch (e) { }
    await L().sbFetch('/storage/v1/object/offers/' + path, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream', 'x-upsert': 'true' }, body: file });
    await L().rest('offer_files', { method: 'POST', body: JSON.stringify({ offer_id: o.id, path, name, size: file.size, type: file.type || '', folder: src === 'eml' && folderOf(name) === 'Muu' ? 'Joonised' : folderOf(name), src: src || 'upload', uploaded_by_name: L().PROFILE.name || '' }) });
    await L().rest('offers?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ updated_at: new Date().toISOString() }) });
    return path;
  }
  async function addEml(o, file, parsed) {
    const m = parsed || await parseEml(file);
    const path = await attach(o, file, file.name, 'upload');
    if (!parsed && o.title) { try { const I = extractInfo(origin(m).block || m.text), cur = o.info || {}; const inf = { rows: (cur.rows && cur.rows.length) ? cur.rows : I.rows, links: [...new Set([...(cur.links || []), ...I.links])], maht: (cur.maht && cur.maht.length) ? cur.maht : I.maht };
      const patch = { info: inf }; if (!o.address && I.address) patch.address = I.address; if (!o.deadline && I.deadline) patch.deadline = I.deadline;
      await L().rest('offers?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify(patch) }); Object.assign(o, patch); } catch (e) { } }
    let n = 1;
    for (const a of m.atts) { const nm = a.filename || ('manus.' + ((a.mimeType || '').split('/')[1] || 'bin')); await attach(o, new Blob([a.content], { type: a.mimeType || 'application/octet-stream' }), nm, 'eml'); n++; }
    await L().rest('offer_mails', { method: 'POST', body: JSON.stringify({ offer_id: o.id, from_name: m.from.name || '', from_email: m.from.address || '', subject: m.subject, sent_at: m.date ? new Date(m.date).toISOString() : null, body: m.text.slice(0, 20000), file_path: path, added_by_name: L().PROFILE.name || '' }) });
    return n;
  }
  async function upload(o, list) {
    if (!list.length) return; const box = S.host.querySelector('#ofFs'); let ok = 0;
    for (const [i, f] of list.entries()) { if (box) box.insertAdjacentHTML('afterbegin', `<div class="ofe">Laen üles ${i + 1}/${list.length}: ${esc(f.name)}…</div>`);
      try { if (ext(f.name) === 'eml') ok += await addEml(o, f); else { await attach(o, f, f.name, 'upload'); ok++; } } catch (e) { L().toast('„' + f.name + '“ ei läinud üles: ' + e.message); } }
    if (ok) L().toast(ok + ' faili lisatud'); files(o);
  }
  function form(o, pre) {
    const objs = L().OBJS, x = o || pre || {};
    const m = L().modal(`<div class="ofform"><h2>${o ? 'Muuda päringut' : 'Uus päring'}</h2>
      ${o ? '' : '<label class="ofdrop ofeml" id="ofEmlL"><input type="file" id="ofEml" accept=".eml,message/rfc822" hidden><b>Täida e-kirjast</b> – lohista siia päringu kiri (.eml) või <u>vali</u><small>teema → objekt, saatja → kontakt; manused lähevad pakkumise alla</small></label>'}
      <label>Objekt / päringu nimi *<input id="ofT" value="${esc(x.title || '')}" placeholder="nt Tüve 6 korterelamu"></label>

      <div class="ofrow3"><label>Klient (tellija / peatöövõtja)<input id="ofC" value="${esc(x.client || '')}"></label>
      <label>Objekti aadress<input id="ofA" value="${esc(x.address || '')}"></label>
<label>Osakond<select id="ofO"><option value="">–</option>${objs.map(b => `<option value="${esc(b.id)}"${b.id === x.object_id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label></div>
      <div class="ofrow3"><label>Kontaktisik<input id="ofCn" value="${esc(x.contact_name || '')}"></label><label>Telefon<input id="ofCp" value="${esc(x.contact_phone || '')}"></label><label>E-post<input id="ofCe" value="${esc(x.contact_email || '')}"></label></div>
      <div class="ofrow3"><label>Tähtaeg<input type="date" id="ofDl" value="${esc(x.deadline || '')}"></label><label>Staatus<select id="ofSs">${Object.entries(STAT).map(([k, v]) => `<option value="${k}"${(x.status || 'paring') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label><label>Directo pakkumise nr<input id="ofDn" value="${esc(x.directo_nr || '')}"></label></div>
      <div class="ofrow3"><label>Summa (€, km-ta)<input type="number" step="1" id="ofAm" value="${esc(x.amount ?? '')}"></label><label>Kate %<input type="number" step="0.1" id="ofMg" value="${esc(x.margin ?? '')}"></label><label>Kaotuse põhjus<input id="ofLr" value="${esc(x.lost_reason || '')}" placeholder="kui kaotatud"></label></div>
      <label>Märkmed<textarea id="ofN" rows="3">${esc(x.notes || '')}</textarea></label>
      <div class="act"><button data-close>Tühista</button><button class="pmb" id="ofSave">Salvesta</button></div></div>`);
    const $ = id => m.querySelector('#' + id); let EML = null;
    const fillEml = async f => { if (!f) return; try { const p = await parseEml(f); EML = { f, p };
        const o = origin(p);
        if (!$('ofT').value) $('ofT').value = cleanSubj(o.subject);
        if (!$('ofCn').value) $('ofCn').value = o.name; if (!$('ofCe').value) $('ofCe').value = o.address;
        if (!$('ofCp').value) $('ofCp').value = o.block ? phoneOf(o.block.replace(/\+?372[\s-]?43\s?51\s?155/g, '')) : '';
        const co = (o.block.match(/^[^\n]{2,60}\s(OÜ|AS|MTÜ|SA|UÜ)\s*$/m) || [])[0]; if (!$('ofC').value && co && !/luku-?expert|head solutions/i.test(co)) $('ofC').value = co.trim();
        const dom = (o.address || '').split('@')[1] || ''; if (!$('ofC').value && dom && !/gmail|hot|outlook|yahoo|mail\.ee|online\.ee|neti/i.test(dom)) $('ofC').value = dom.split('.')[0].replace(/^./, c => c.toUpperCase());
        p.fwdBy = INTERNAL.test(p.from.address || '') ? (p.from.name || p.from.address) : '';
        p.info = extractInfo(o.block || p.text); if (!$('ofA').value && p.info.address) $('ofA').value = p.info.address; if (!$('ofDl').value && p.info.deadline) $('ofDl').value = p.info.deadline;
        $('ofEmlL').innerHTML = `<b>✓ ${esc(p.subject || f.name)}</b><small>${o.name || o.address ? 'Päringu esitaja: ' + esc(o.name || o.address) : 'Välist saatjat ei leitud – täida kontakt käsitsi'}${p.fwdBy ? ' · edastas ' + esc(p.fwdBy) : ''} · ${p.atts.length} manust – lisatakse pärast salvestamist</small>`;
      } catch (e) { L().toast('Kirja ei saanud lugeda: ' + e.message); } };
    if ($('ofEml')) { const dl = $('ofEmlL'); $('ofEml').onchange = e => fillEml(e.target.files[0]);
      ['dragenter', 'dragover'].forEach(t => dl.addEventListener(t, e => { e.preventDefault(); dl.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(t => dl.addEventListener(t, e => { e.preventDefault(); dl.classList.remove('over'); }));
      dl.addEventListener('drop', e => fillEml([...e.dataTransfer.files].find(f => ext(f.name) === 'eml'))); }
    $('ofSave').onclick = async () => {
      const row = { title: $('ofT').value.trim(), object_id: $('ofO').value || null, client: $('ofC').value.trim(), address: $('ofA').value.trim(), contact_name: $('ofCn').value.trim(), contact_phone: $('ofCp').value.trim(), contact_email: $('ofCe').value.trim(), notes: $('ofN').value.trim(), deadline: $('ofDl').value || null, status: $('ofSs').value, directo_nr: $('ofDn').value.trim() || null, amount: $('ofAm').value === '' ? null : +$('ofAm').value, margin: $('ofMg').value === '' ? null : +$('ofMg').value, lost_reason: $('ofLr').value.trim() || null, updated_at: new Date().toISOString() };
      if (!row.title) return L().toast('Lisa objekti nimi');
      try {
        if (o) await L().rest('offers?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify(row) });
        else { const r = await L().rest('offers', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ ...row, info: EML && EML.p.info ? infoOf(EML.p.info) : {}, created_by_name: L().PROFILE.name || '' }) }); S.sel = r && r[0] && r[0].id;
          if (EML && S.sel) { try { await addEml({ id: S.sel }, EML.f, EML.p); } catch (e) { L().toast('Kirja manuseid ei saanud lisada: ' + e.message); } } }
        document.getElementById('dlg2').classList.remove('open'); await open(S.host, S.sel);
      } catch (e) { L().toast('Ei salvestunud: ' + e.message); }
    };
  }
  function toProject(o) {
    if (!window.LP.newProjectFromOffer) return L().toast('Projekti loomine ei ole saadaval');
    window.LP.newProjectFromOffer(o, async pid => { await L().rest('offers?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ project_id: pid, updated_at: new Date().toISOString() }) }); o.project_id = pid; L().toast('Projekt loodud – pakkumise failid jäävad pakkumise alla'); });
  }
  // teised moodulid (nt kliendipakkumise Excel) saavad faili pakkumise alla salvestada
  async function saveFile(offerId, blob, name) { const o = S.list.find(x => x.id === offerId) || { id: offerId }; await attach(o, blob, name, 'pastakas'); }
  async function newOffer(objId) { const w = () => S.host ? form(null, { object_id: objId }) : setTimeout(w, 100); setTimeout(w, 150); }
  window.Offers = { open, saveFile, newOffer, STAT, dueCls, dueTxt, _x: { extractInfo, origin } };
})();
