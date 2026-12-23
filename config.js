// LukuExpert paigaldus – seadistused ühes kohas.
// Siin muudetakse värve, filtreid, tooni reegleid ja menüüd ilma rakenduse loogikat puutumata.
window.LP_CFG = {
  // uste olek: 0 = paigaldamata, 1 = osaliselt, 2 = valmis
  STATUS: [
    { k: 0, label: 'Paigaldamata', color: '#d32f2f' },
    { k: 1, label: 'Osaliselt', color: '#f59e0b' },
    { k: 2, label: 'Valmis', color: '#16a34a' },
  ],

  // lingi toon (viimistlus). Kontrollitakse järjekorras; esimene sobiv võidab.
  // Allikas: komponendid TONE_FROM (kood + nimi), siis uksetüüp.
  TONE_FROM: ['Link', 'Wc lukustus', 'WC lukustus', 'Käepide'],
  TONES: [
    { id: 'pronks', label: 'Pronks', color: '#a0652e', re: /pronks|bronze|\bbrz\b/i },
    { id: 'must', label: 'Must', color: '#111827', darkColor: '#E5E7EB', re: /\bmust\b|(?:^|[\s\-\/])n?mu\b|\bblack\b/i },
    { id: 'hobe', label: 'Roostevaba', color: '#9ca3af', re: /roostevaba|rst\b|kroom|satiin/i },
  ],

  // filtrid plaanivaates. Iga filter lülitub eraldi; sisselülitatud filtrid liituvad (VÕI). g 'st' = näidatakse olekunuppudena, kv = kiibi tekst „Võti: väärtus“.
  // test(d, x): d = uks, x = abifunktsioonid (state, isFront, diff, mine, tone)
  FILTERS: [
    { id: 's0', g: 'st', label: 'Paigaldamata', color: '#d32f2f', test: (d, x) => x.state(d) === 0 },
    { id: 's1', g: 'st', label: 'Osaliselt', color: '#f59e0b', dark: true, test: (d, x) => x.state(d) === 1 },
    { id: 's2', g: 'st', label: 'Valmis', color: '#16a34a', test: (d, x) => x.state(d) === 2 },
    { id: 'front', kv: ['Front', 'aktiivne'], label: 'Aktiivne front', color: '#145FAC', test: (d, x) => x.isFront(d) },
    { id: 'pass1', g: 'pass', kv: ['Läbipääs', '1p'], label: 'Läbipääs 1p', color: '#eab308', dark: true, test: d => d.pass === 1, hideEmpty: true },
    { id: 'pass2', g: 'pass', kv: ['Läbipääs', '2p'], label: 'Läbipääs 2p', color: '#f97316', test: d => d.pass === 2, hideEmpty: true },
    { id: 'prob', label: 'Probleem', color: '#8e24aa', test: (d, x) => x.diff(d) },
    // kiirnupud otsingu kõrval (quick): märkusega / piltidega uksed
    { id: 'note', quick: 1, label: 'Märkuse või probleemiga', icon: '<path d="M5 3h14v12l-6 6H5z"/><path d="M13 21v-6h6M8 8h8M8 12h5"/>', test: (d, x) => x.note(d) },
    { id: 'photo', quick: 1, label: 'Piltidega', icon: '<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>', test: (d, x) => x.photo(d) },
    { id: 'mine', kv: ['Vastutaja', 'mina'], label: 'Minu uksed', color: '#0e7490', test: (d, x) => x.mine(d), noCount: false },
    { group: 'tone' },
    { id: 'hobe', g: 'tone', kv: ['Toon', 'roostevaba'], label: 'Roostevaba', color: '#9ca3af', dark: true, test: (d, x) => x.tone(d) === 'hobe', hideEmpty: true },
    { id: 'must', g: 'tone', kv: ['Toon', 'must'], label: 'Must', color: 'var(--mustc)', test: (d, x) => x.tone(d) === 'must', hideEmpty: true, mustText: true },
    { id: 'pronks', g: 'tone', kv: ['Toon', 'pronks'], label: 'Pronks', color: '#a0652e', test: (d, x) => x.tone(d) === 'pronks', hideEmpty: true },
  ],

  // projekti külgmenüü (arvutis vasakul ülalt alla, telefonis „Rohkem“ all).
  // roles: kes näeb; act: tegevuse nimi rakenduses (vt PROJECT_ACTIONS app.js-is)
  // rollid (nimed) ja õigused, mida admin saab rollidele anda/ära võtta (👥 → 🔐 Rollid ja õigused)
  ROLES: { admin: 'Administraator', pm: 'Projektijuht', store_mgr: 'Kauplusejuhataja', store: 'Kaupluse töötaja', installer: 'Paigaldaja', builder: 'Ehitaja' },
  PERMS: [
    { sec: 'Tööaeg ja graafik' },
    { id: 'cal_view', label: 'Näeb graafikut', hint: 'oma objekti graafik või kui on graafiku inimeste hulgas' },
    { id: 'cal_all', label: 'Näeb kõigi inimeste graafikut', hint: 'ilma selleta ainult enda rida' },
    { id: 'cal_edit', label: 'Muudab graafikut otse', hint: 'vahetused, sündmused, inimesed, kinnitab soovid ja ületunnid' },
    { id: 'cal_ev_all', label: 'Lisab töid ja sündmusi teistele', hint: 'kõigile graafiku inimestele, muudab ka teiste lisatuid' },
    { id: 'cal_ev_own', label: 'Lisab töid ja sündmusi endale', hint: 'oma reale, muudab ainult enda lisatuid' },
    { id: 'cal_req', label: 'Saab saata muutmissoovi' },
    { id: 'cal_ot', label: 'Saab ise ületunde märkida', hint: 'läheb tabelisse kooskõlastamata märkega' },
    { id: 'cal_export', label: 'Excel büroole' },
    { sec: 'Ülesanded ja tahvel' },
    { id: 'task_team', label: 'Loob tiimi ülesandeid ja määrab lahendajaid', hint: 'ka vestluse sõnumist; kustutab tahvlilt teiste joonistusi ja tühjendab tahvli. Isiklikke ülesandeid saavad kõik teha.' },
    { sec: 'Hinnapakkumised' },
    { id: 'offers', label: 'Näeb pakkumisi ja nende faile' },
    { id: 'offers_edit', label: 'Lisab ja muudab pakkumisi', hint: 'uus päring, failid, arhiiv, projekti loomine' },
    { sec: 'Paigaldus ja projektid' },
    { id: 'door_save', label: 'Märgib uksi ja komponente paigaldatuks', hint: 'linnukesed, probleem, märkus' },
    { id: 'door_actual', label: 'Muudab tegelikku toodet (✎)' },
    { id: 'photo_add', label: 'Lisab fotosid' },
    { id: 'photo_del', label: 'Kustutab fotosid' },
    { id: 'door_move', label: 'Liigutab uksemärgist plaanil', hint: 'algne asukoht jääb alles, taastatav' },
    { id: 'front_set', label: 'Määrab aktiivse frondi' },
    { id: 'pick', label: 'Komplekteerimisnimekiri: vaatab ja prindib' },
    { id: 'pick_send', label: 'Komplekteerimine: koostab ja saadab lattu' },
    { id: 'act', label: 'Akt (kuuakt) ja projekti hinnad' },
    { id: 'members', label: 'Kutsub kasutajaid, haldab liikmeid ja objektide sidumist' },
    { id: 'access_decide', label: 'Kinnitab ligipääsutaotlusi', hint: 'oma objektidel' },
    { id: 'wh', label: 'Laod (laoaadressid)' },
    { id: 'pset', label: 'Projekti seaded', hint: 'loob projekti, laeb plaani, muudab andmeid, arhiveerib' },
    { id: 'obj_edit', label: 'Muudab objektide pilte' },
    { id: 'diary', label: 'Näeb projekti päevikut', hint: 'plaani all: vestlus, uste märkused, probleemid, fotod ja projekti failid' },
    { id: 'pfiles', label: 'Lisab ja kustutab projekti faile', hint: 'päeviku kõrval' },
    { id: 'hist', label: 'Muudatuste ajalugu ja taastamine' },
    { id: 'hist_acted', label: 'Taastab ajaloost ka akteeritud uksi' },
  ],
  // kui õiguste tabelit pole veel andmebaasis (v8 SQL käivitamata)
  PERM_DEFAULTS: { pm: ['task_team', 'pfiles', 'offers', 'offers_edit', 'diary', 'cal_view', 'cal_all', 'cal_edit', 'cal_req', 'cal_ot', 'cal_export', 'cal_ev_all', 'hist', 'door_save', 'door_actual', 'photo_add', 'photo_del', 'door_move', 'front_set', 'pick', 'pick_send', 'act', 'members', 'access_decide', 'wh', 'pset'], builder: ['front_set'], store_mgr: ['task_team', 'diary', 'cal_view', 'cal_all', 'cal_edit', 'cal_req', 'cal_ot', 'cal_export', 'cal_ev_all'], store: ['diary', 'cal_view', 'cal_req', 'cal_ot', 'cal_ev_all', 'cal_ev_own'], installer: ['diary', 'cal_view', 'cal_req', 'cal_ot', 'cal_ev_own', 'door_save', 'door_actual', 'photo_add', 'pick'] },

  MENU: [
    { sec: 'Projekt' },
    { id: 'plan', label: 'Plaan', icon: 'map', act: 'plan' },
    { id: 'list', label: 'Uste nimekiri', icon: 'list', act: 'list', count: 'doors' },
    { id: 'front', label: 'Aktiivne front', icon: 'front', act: 'front', count: 'front' },
    { id: 'cal', label: 'Kalender ja päevaraport', icon: 'cal', act: 'cal' },
    { id: 'tab', label: 'Paigaldused (tabel)', icon: 'chart', act: 'tab' },
    { id: 'sched', label: 'Tööaeg ja graafik', icon: 'week', act: 'sched', perm: 'cal_view' },
    { id: 'chat', label: 'Vestlus', icon: 'chat', act: 'chat', count: 'chat' },
    { id: 'stock', label: 'Objektiladu', icon: 'box', act: 'stock', perm: ['pick', 'pick_send'] },
    { sec: 'Projektijuht' },
    { id: 'pick', label: 'Komplekteerimine', icon: 'layers', act: 'pick', perm: ['pick', 'pick_send'] },
    { id: 'act', label: 'Akt', icon: 'doc', act: 'act', perm: 'act' },
    { id: 'move', label: 'Liiguta uksemärgiseid', icon: 'move', act: 'move', perm: 'door_move' },
    { id: 'w3d', label: '3D seinad (korrusele)', icon: 'box', act: 'w3d', perm: 'pset' },
    { id: 'inv', label: 'Liikmed ja kutse', icon: 'userplus', act: 'inv', perm: 'members' },
    { id: 'wh', label: 'Laod', icon: 'stack', act: 'wh', perm: 'wh' },
    { id: 'hist', label: 'Ajalugu', icon: 'clock', act: 'hist', perm: 'hist' },
    { id: 'pset', label: 'Projekti seaded', icon: 'gear', act: 'pset', perm: 'pset' },
  ],

  ICONS: {
    box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    map: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    front: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>',
    cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
    layers: '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 12l9 4 9-4M3 17l9 4 9-4"/>',
    doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    userplus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>',
    stack: '<rect x="4" y="4" width="16" height="6" rx="1"/><rect x="4" y="14" width="16" height="6" rx="1"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
    out: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
    more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    ok: '<path d="M5 12l5 5 9-10"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
    week: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 10h18M8 14h2M12 14h2M16 14h2M8 17h2M12 17h2"/>',
  },
};

// Avalehe tähtpäevapildid (kuvatakse objektikaartide all). from/to = 'KK-PP', üle aastavahetuse lubatud.
window.GREETINGS = [
  { id: 'joulud-uusaasta', from: '12-20', to: '01-06', img: 'tervitus-uusaasta.jpg', alt: 'Võti uude aastasse – LukuExpert' },
];
