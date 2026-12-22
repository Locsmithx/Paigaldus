// Pastakas – korruse 3D-vaade (seinad tõstetud plaanilt). Seinte fail: projects/<PID>/walls<korrus>.json
// Faili kuju: { v:1, W, H, h, segs:[x0,y0,x1,y1,...] }  – W×H = plaanipildi mõõt (PDF punktides), h = seina kõrgus samades ühikutes
(function () {
  const A = () => window.LP;
  const G = new Proxy({}, { get: (_, k) => window.LP[k] });
  const TV = '0.160.0', CDN = 'https://cdn.jsdelivr.net/npm/three@' + TV;
  const WALLS = {};            // PID/korrus -> andmed | null (pole)
  let lib = null, V = null;    // V = avatud vaade

  async function walls(k) {
    const key = G.PID + '/' + k;
    if (key in WALLS) return WALLS[key];
    WALLS[key] = null;
    try { const r = await G.projFetch(G.PID + '/walls' + k + '.json'); if (r && r.ok) { const j = await r.json(); if (j && Array.isArray(j.segs)) WALLS[key] = j; } } catch (e) { }
    return WALLS[key];
  }
  // 3D nupp plaani suumi nuppude kõrval: ainult korrustel, millel on seinte fail
  async function sync() {
    const b = document.getElementById('z3d'); if (!b || !G.P) return;
    const k = G.cur, w = await walls(k); if (k !== G.cur) return;
    b.style.display = w ? '' : 'none';
    if (V && (V.pid !== G.PID || V.k !== G.cur)) close();
  }
  async function loadLib() {
    if (lib) return lib;
    const THREE = await import(CDN + '/build/three.module.js');
    const { OrbitControls } = await import(CDN + '/examples/jsm/controls/OrbitControls.js');
    return (lib = { THREE, OrbitControls });
  }

  async function open() {
    if (V) return close();
    const k = G.cur, D = await walls(k); if (!D) return;
    const pb = document.getElementById('pb'), host = pb.parentElement;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const box = document.createElement('div'); box.className = 'v3d';
    box.innerHTML = `<div class="zoom v3dz"><button data-a="fit" title="Kogu korrus">⤢</button><button data-a="top" title="Pealtvaade">Pealt</button><button data-a="plan" class="on" title="Plaan põrandal">Plaan</button><button data-a="x" title="Tagasi plaanile">2D</button></div><div class="v3dl"><svg class="v3ds"></svg></div><div class="v3dw">Laen 3D-vaadet…</div>`;
    host.appendChild(box);
    const fitBox = () => { const a = pb.getBoundingClientRect(), h = host.getBoundingClientRect(); box.style.left = (a.left - h.left + host.scrollLeft) + 'px'; box.style.top = (a.top - h.top + host.scrollTop) + 'px'; box.style.width = pb.clientWidth + 'px'; box.style.height = Math.min(pb.clientHeight, innerHeight - Math.max(0, a.top)) + 'px'; };
    fitBox();
    document.getElementById('z3d').classList.add('on');
    V = { pid: G.PID, k, box, fitBox, stop: false };
    let L; try { L = await loadLib(); } catch (e) { box.querySelector('.v3dw').textContent = '3D-vaadet ei saanud laadida (internet?)'; return; }
    if (!V || V.box !== box) return;
    box.querySelector('.v3dw').remove();
    const { THREE, OrbitControls } = L, W = D.W, H = D.H, cx = W / 2, cz = H / 2, HG = D.h || 85;
    const R = new THREE.WebGLRenderer({ antialias: true }); R.setPixelRatio(Math.min(2, devicePixelRatio)); box.prepend(R.domElement); R.domElement.className = 'v3dc';
    const S = new THREE.Scene(); S.background = new THREE.Color(document.body.classList.contains('dark') ? 0x15181d : 0xf3f5f8);
    const cam = new THREE.PerspectiveCamera(45, 1, 5, 40000);
    const ctl = new OrbitControls(cam, R.domElement); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI / 2.05; ctl.screenSpacePanning = false;
    S.add(new THREE.HemisphereLight(0xffffff, 0xb8c2cc, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(-W * .4, W * .6, H); S.add(sun);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.05, H * 1.1), new THREE.MeshBasicMaterial({ color: 0xffffff })); base.rotation.x = -Math.PI / 2; base.position.y = -.5; S.add(base);
    let floor = null;
    try {
      const f = G.P.floors.find(x => x.k === k), url = await G.fileUrlAsync(f.img);
      const tex = await new THREE.TextureLoader().loadAsync(url); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .55 })); floor.rotation.x = -Math.PI / 2; S.add(floor);
    } catch (e) { }
    // seinad ühes geomeetrias
    const T = 1.4, s = D.segs, side = [], top = [];
    for (let i = 0; i + 3 < s.length; i += 4) {
      const x0 = s[i] - cx, z0 = s[i + 1] - cz, x1 = s[i + 2] - cx, z1 = s[i + 3] - cz, dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (!l) continue;
      const nx = -dz / l * T / 2, nz = dx / l * T / 2, a = [x0 + nx, z0 + nz], b = [x1 + nx, z1 + nz], c = [x1 - nx, z1 - nz], d = [x0 - nx, z0 - nz];
      const q = (p, r) => side.push(p[0], 0, p[1], r[0], 0, r[1], r[0], HG, r[1], p[0], 0, p[1], r[0], HG, r[1], p[0], HG, p[1]);
      q(a, b); q(c, d); q(b, c); q(d, a);
      top.push(a[0], HG, a[1], c[0], HG, c[1], b[0], HG, b[1], a[0], HG, a[1], d[0], HG, d[1], c[0], HG, c[1]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(side, 3)); g.computeVertexNormals();
    S.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xd9dde3, side: THREE.DoubleSide })));
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
    S.add(new THREE.Mesh(g2, new THREE.MeshBasicMaterial({ color: 0x3b4250, side: THREE.DoubleSide })));
    // uksenumbrid – samad märgised mis 2D plaanil
    const lay = box.querySelector('.v3dl'), svg = box.querySelector('.v3ds');
    const ds = G.P.doors.filter(d => d.f === k && d.x != null);
    const mk = ds.map(d => { const e = document.createElement('div'); e.dataset.id = d.id; e.textContent = d.nr; e.onclick = ev => { ev.stopPropagation(); G.openCard(d.id); }; lay.appendChild(e);
      return { d, e, p: new THREE.Vector3(d.x / 100 * W - cx, 0, d.y / 100 * H - cz) }; });
    function paintMarks() {
      const af = G.anyFilter();
      mk.forEach(o => { const d = o.d, rings = []; if (d.pass === 1) rings.push('#FFE600'); if (d.pass === 2) rings.push('#FF6D00'); if (G.isFront(d)) rings.push('#1565c0');
        o.e.className = 'mk s' + G.state(d) + (G.diff(d) ? ' G.diff' : '') + (af && !G.matches(d) ? ' dim' : '');
        o.e.style.boxShadow = rings.map((c, i) => `0 0 0 ${4 * (i + 1)}px ${c}`).join(',') || ''; });
    }
    paintMarks(); V.paint = paintMarks;
    const v = new THREE.Vector3(), u = new THREE.Vector3();
    function place() {
      const w = box.clientWidth, h = box.clientHeight; let lines = '';
      for (const o of mk) {
        v.copy(o.p).project(cam); u.copy(o.p); u.y = Math.min(HG * .5, 40); u.project(cam);
        if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) { o.e.style.display = 'none'; continue; }
        const X = (u.x + 1) / 2 * w, Y = (1 - u.y) / 2 * h, X0 = (v.x + 1) / 2 * w, Y0 = (1 - v.y) / 2 * h;
        o.e.style.display = ''; o.e.style.left = X + 'px'; o.e.style.top = Y + 'px'; o.e.style.zIndex = String(Math.round((1 - v.z) * 1e5));
        lines += `<line x1="${X0}" y1="${Y0}" x2="${X}" y2="${Y}"/><circle cx="${X0}" cy="${Y0}" r="2.5"/>`;
      }
      svg.innerHTML = lines;
    }
    const fitDist = (w, h) => { const vf = cam.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * cam.aspect); return Math.max(w / 2 / Math.tan(hf), h / 2 / Math.tan(vf)) * 1.08; };
    const view3d = () => { const dd = fitDist(W * 1.12, H * 1.2); cam.position.set(0, dd * .7, dd * .7); ctl.target.set(0, 0, 0); ctl.update(); };
    const viewTop = () => { cam.position.set(0, fitDist(W, H), 1); ctl.target.set(0, 0, 0); ctl.update(); };
    function size() { fitBox(); const w = box.clientWidth, h = box.clientHeight; R.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    size(); view3d(); V.size = size;
    box.querySelector('.v3dz').onclick = e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
      if (a === 'fit') view3d(); else if (a === 'top') viewTop(); else if (a === 'x') close();
      else if (a === 'plan' && floor) { floor.visible = !floor.visible; b.classList.toggle('on', floor.visible); } };
    addEventListener('resize', size);
    let t = 0;
    (function loop() { if (!V || V.box !== box) return; requestAnimationFrame(loop); ctl.update(); R.render(S, cam); place(); if (++t % 30 === 0) paintMarks(); })();
    V.dispose = () => { removeEventListener('resize', size); ctl.dispose(); R.dispose(); g.dispose(); g2.dispose(); };
  }
  function close() {
    if (!V) return; const o = V; V = null; try { o.dispose && o.dispose(); } catch (e) { } o.box.remove();
    const b = document.getElementById('z3d'); if (b) b.classList.remove('on');
  }
  // admin: seinte faili lisamine aktiivsele korrusele
  function upload() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return;
      try { const j = JSON.parse(await f.text()); if (!Array.isArray(j.segs) || !j.W || !j.H) throw new Error('vale fail');
        await G.putFile(G.PID + '/walls' + G.cur + '.json', JSON.stringify(j), 'application/json'); delete WALLS[G.PID + '/' + G.cur]; await sync(); G.toast('3D seinad lisatud: ' + (G.P.floors.find(x => x.k === G.cur) || {}).n); }
      catch (e) { G.toast('Ei õnnestunud: ' + e.message); } };
    inp.click();
  }
  window.Ruum3D = { sync, open, close, upload, isOpen: () => !!V, repaint: () => V && V.paint && V.paint() };
})();
