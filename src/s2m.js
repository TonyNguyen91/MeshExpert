  // ================= STP -> STL: STEP files read by the B-rep engine and turned into meshes, saved or opened =================
  // Runs in the STEP reader's worker (stepRead in brep.js) without the busy screen: the 3D view stays usable. The dialog
  // shows the part done, the time run and the time left. The engine tells how many solids are built and meshed; inside one
  // long call the time is judged from the number of faces in the file and from how fast this computer was before.
  const S2 = { files: [], job: null, out: null, lang: '', err: '' };
  const s2num = function (id, d, lo, hi) { const v = parseFloat($(id).value); return isFinite(v) && v > 0 ? Math.min(hi, Math.max(lo, v)) : d; };
  const s2base = function (n) { return safe(n.replace(/\.[^.]+$/, '')); };
  const s2time = function (ms) { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' ' + L('phút', 'min') + ' ' + String(s % 60).padStart(2, '0') + ' s'; };
  // ---------- time estimate ----------
  let s2k = 1;                                                // how slow this computer / these files are against the first guess
  try { const v = parseFloat(localStorage.getItem('mx.s2m.k')); if (v > 0) s2k = Math.min(30, Math.max(0.1, v)); } catch (e) { /* not kept */ }
  function s2faces(buf) {                                     // how many faces the STEP text has
    const m = new TextDecoder('latin1').decode(buf).match(/=\s*(ADVANCED_FACE|FACE_SURFACE)\s*\(/g);
    return m ? m.length : 0;
  }
  function s2guess(f) {                                       // first guess of the stages of a file (ms)
    const mb = f.size / 1e6, build = (100 + 15 * f.faces) * s2k;
    return { load: 0, read: 30 + 35 * mb, build: build, finish: S2_FIN * build, mesh: 20 + 1.5 * f.faces };
  }
  const S2_ST = ['load', 'read', 'build', 'finish', 'mesh'];
  const S2_TAIL = 1.4, S2_FIN = 0.2;                          // after the last solid the engine still checks them; putting together, against building
  function s2left(J, now) {                                   // time left of the whole job (ms)
    let sum = 0;
    J.plan.forEach(function (g, i) {
      if (i < J.i) return;
      const at = i === J.i ? S2_ST.indexOf(J.stage) : -1;
      let build = g.build;
      if (at === 2 && J.total && J.done) build = (g.build + S2_TAIL * J.tDone / J.done * J.total * J.done) / (1 + J.done);   // what is seen outweighs the guess
      if (at > 2) build = J.tBuild;
      S2_ST.forEach(function (k, n) {
        if (n < at) return;
        let t = k === 'build' ? build : k === 'finish' ? S2_FIN * build : g[k];
        if (n === at) {
          const el = now - J.tStage;
          if (k === 'mesh' && J.done) t = (g.mesh + J.tDone * J.total) / (1 + J.done);
          t = Math.max(t, el * 1.12 + 150) - el;              // longer than thought: the rest grows with it
        }
        sum += t;
      });
    });
    return sum;
  }
  function s2tick() {
    const J = S2.job; if (!J) return;
    const now = performance.now(), el = now - J.t0, left = s2left(J, now);
    J.left = J.left === undefined ? left : J.left + (left - J.left) * 0.25;
    J.p = Math.max(J.p, Math.min(0.99, el / (el + J.left)));
    $('s2Bar').firstElementChild.style.width = (100 * J.p).toFixed(1) + '%';
    $('s2Pct').textContent = Math.floor(100 * J.p) + '%';
    $('s2El').textContent = s2time(el);
    $('s2Eta').textContent = '≈ ' + s2time(Math.max(1000, J.left));
    const n = J.total ? ' ' + J.done + ' / ' + J.total : '';
    $('s2Stage').textContent = (S2.files.length > 1 ? (J.i + 1) + '/' + S2.files.length + ' · ' : '') + s2cap(
      { load: L('nạp lõi CAD', 'loading the CAD engine'), read: L('đọc file', 'reading the file'), build: J.done && J.done === J.total ? L('kiểm tra khối', 'checking the solids') : L('dựng khối', 'building solids') + n, finish: L('ghép khối', 'putting the solids together'), mesh: L('chia lưới', 'meshing') + n }[J.stage]) + (S2.files.length > 1 ? ' · ' + S2.files[J.i].name : '');
  }
  function s2cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function s2stage(J, k) { J.stage = k; J.tStage = performance.now(); J.done = 0; J.total = 0; J.tDone = 0; }
  // ---------- convert ----------
  function s2pick(list) {
    if (S2.job) return;
    const l = list.filter(function (f) { return /\.(stp|step)$/i.test(f.name); });
    if (!l.length) { flash(L('Hãy chọn file .stp hoặc .step', 'Choose a .stp or .step file'), true); return; }
    S2.files = l; S2.out = null; S2.err = ''; s2show();
  }
  async function s2run() {
    if (S2.job || !S2.files.length) return;
    const J = S2.job = { i: 0, plan: [], stage: 'load', t0: performance.now(), p: 0, ctl: {}, tBuild: 0, stopped: false };
    const chord = s2num('s2Tol', 0.02, 0.001, 5), out = { bodies: [], bad: [], open: 0, chord: chord, ms: 0 };
    S2.out = null; S2.err = ''; s2stage(J, 'load');
    J.plan = S2.files.map(function (f) { return s2guess({ size: f.size, faces: f.size / 3000 }); });
    J.plan[0].load = 1500;
    s2show(); s2tick();
    const timer = setInterval(s2tick, 200);
    try {
      const bufs = [];
      for (let i = 0; i < S2.files.length; i++) {
        const b = await S2.files[i].arrayBuffer(), load = J.plan[i].load;
        bufs.push(b); J.plan[i] = s2guess({ size: b.byteLength, faces: s2faces(b) }); J.plan[i].load = load;
      }
      for (let i = 0; i < bufs.length && !J.stopped; i++) {
        J.i = i; if (i) s2stage(J, 'load');
        const base = s2base(S2.files[i].name), n0 = out.bodies.length;
        try {
          await stepRead(bufs[i], function (m) {
            if (m.kind === 'stage') { if (m.name === 'finish') J.tBuild = performance.now() - J.tStage; s2stage(J, m.name); }
            else if (m.kind === 'progress') {
              if (J.stage !== 'build') s2stage(J, 'build');
              if (m.done !== J.done) J.tDone = performance.now() - J.tStage;
              J.done = m.done; J.total = m.total;
            } else if (m.kind === 'head') { s2stage(J, 'mesh'); J.total = m.count; if ((m.warnings || []).length) console.warn('STP → STL ' + base + ':', m.warnings); }
            else if (m.kind === 'body') {
              J.done = m.i + 1; J.tDone = performance.now() - J.tStage;
              if (!m.mesh || !m.mesh.indices.length) { out.bad.push(m.name || base); console.warn('STP → STL ' + base + ' / ' + m.name + ':', m.err); return; }
              if (!m.closed) out.open++;
              out.bodies.push({ file: base, name: safe(m.name || base), color: m.color, mesh: { positions: m.mesh.positions, indices: m.mesh.indices } });
            }
          }, { chord: chord, ctl: J.ctl });
          if (out.bodies.length === n0 && !out.bad.length) throw new Error(L('file không có khối nào', 'the file has no solids'));
          // remember the speed for the next guess (a long file says more than a short one)
          const r = J.tBuild / (J.plan[i].build / s2k);
          if (J.tBuild > 300 && r > 0) { s2k = Math.min(30, Math.max(0.1, Math.exp(0.5 * Math.log(s2k) + 0.5 * Math.log(r)))); try { localStorage.setItem('mx.s2m.k', s2k.toFixed(3)); } catch (e) { /* not kept */ } }
        } catch (e) { if (!J.stopped) { S2.err += (S2.err ? '\n' : '') + S2.files[i].name + ': ' + (e.message || e); console.error(e); } }
        bufs[i] = null;
      }
    } catch (e) { S2.err = String(e.message || e); console.error(e); }
    clearInterval(timer);
    out.ms = performance.now() - J.t0; S2.job = null;
    if (J.stopped) S2.err = L('Đã dừng', 'Stopped');
    else if (out.bodies.length) { S2.out = out; flash(L('Đã chuyển xong STP sang STL', 'STP to STL is done')); }
    s2show();
  }
  function s2stop() { const J = S2.job; if (J) { J.stopped = true; if (J.ctl.stop) J.ctl.stop(); } }
  // ---------- result ----------
  // the STL files the choice gives: one for each STP file, or one for each solid
  function s2parts() {
    const o = S2.out, each = $('s2Mode').value === 'each', used = new Set(), res = [];
    const uniq = function (n) { let q = n, i = 2; while (used.has(q.toLowerCase())) q = n + '_' + i++; used.add(q.toLowerCase()); return q; };
    if (each) { o.bodies.forEach(function (b) { res.push({ name: uniq(b.name), color: b.color, mesh: b.mesh }); }); return res; }
    const by = new Map(); o.bodies.forEach(function (b) { if (!by.has(b.file)) by.set(b.file, []); by.get(b.file).push(b); });
    by.forEach(function (l, file) {
      let np = 0, ni = 0; l.forEach(function (b) { np += b.mesh.positions.length; ni += b.mesh.indices.length; });
      const P = new Float32Array(np), I = new Uint32Array(ni); let a = 0, c = 0;
      l.forEach(function (b) { P.set(b.mesh.positions, a); const v = a / 3, T = b.mesh.indices; for (let k = 0; k < T.length; k++) I[c + k] = T[k] + v; a += b.mesh.positions.length; c += T.length; });
      res.push({ name: uniq(file), color: l.length === 1 ? l[0].color : null, mesh: { positions: P, indices: I } });
    });
    return res;
  }
  const s2stl = function (q) { return core.writeSTL(q.mesh, 'MeshExpert'); };
  async function s2write(h, q) { const w = await h.createWritable(); await w.write(s2stl(q)); await w.close(); }
  async function s2save() {
    if (!S2.out) return;
    if (busy) return;
    const big = trisOf(S2.out.bodies.map(function (b) { return b.mesh; })) >= HEAVY;
    const start = async function () { if (big) { setBusy(true, stlText()); await busyPaint(); } };
    const l = s2parts();
    try {
      if (l.length === 1) {
        const name = l[0].name + '.stl';
        if (!window.showSaveFilePicker) { await start(); download([s2stl(l[0])], name); return; }
        const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'STL', accept: { 'model/stl': ['.stl'] } }] });
        await start(); await s2write(h, l[0]); flash(L('Đã lưu ', 'Saved ') + (h.name || name)); return;
      }
      if (!window.showDirectoryPicker) { await start(); download(core.zipStore(l.map(function (q) { return { name: q.name + '.stl', data: s2stl(q) }; })), s2base(S2.files[0].name) + '_stl.zip'); return; }
      const d = await window.showDirectoryPicker({ mode: 'readwrite' }), had = new Set();
      for await (const k of d.keys()) had.add(k.toLowerCase());
      let ren = 0, done = 0;
      await start();
      for (const q of l) {                                    // a file already in the folder is never written over
        let n = q.name + '.stl', i = 2; while (had.has(n.toLowerCase())) n = q.name + '_' + i++ + '.stl';
        if (n !== q.name + '.stl') ren++;
        had.add(n.toLowerCase()); await busyStep(done++ / l.length, L('Đang xuất STL... ', 'Writing STL... ') + done + ' / ' + l.length); await s2write(await d.getFileHandle(n, { create: true }), q);
      }
      flash(L('Đã lưu ', 'Saved ') + l.length + L(' file STL vào ', ' STL files to ') + d.name + (ren ? L(' · ' + ren + ' file trùng tên được thêm số', ' · ' + ren + ' got a number (name in use)') : ''), true);
    } catch (e) { if (!(e && e.name === 'AbortError')) showError(e); }
    finally { if (big && busy) setBusy(false); }
  }
  function s2open() {
    if (!S2.out || blocked()) return;
    busyDo(trisOf(S2.out.bodies.map(function (b) { return b.mesh; })), L('Đang mở STL...', 'Opening the STL...'), s2openNow);
  }
  function s2openNow() {
    showError(null);
    const l = s2parts(), add = [];
    pushUndo();
    for (const q of l) add.push(addBody(q.name, makeGeo(q.mesh.positions.slice(), q.mesh.indices.slice()), { color: q.color ? q.color.map(function (c) { return Math.round(255 * Math.min(1, Math.max(0, c))); }) : undefined }));
    S.sel = new Set(add);
    let nt = 0; for (const b of S.bodies) nt += b.geo.indices.length / 3;
    if (nt > 500000) $('cWire').checked = false;
    updateExplode(); sceneChanged(true); refresh();
    flash(L('Đã mở ', 'Opened ') + add.length + ' body');
  }
  function s2show() {
    const run = !!S2.job, o = S2.out, f = S2.files;
    S2.lang = lang;
    $('s2Name').textContent = !f.length ? L('Chưa chọn file', 'No file') : f.length === 1 ? f[0].name : f.length + ' file';
    $('s2Name').title = f.map(function (x) { return x.name; }).join('\n');
    $('s2Pick').disabled = $('s2TolR').disabled = $('s2Tol').disabled = run;
    $('s2Run').disabled = run || !f.length; $('s2Stop').style.display = run ? '' : 'none';
    $('s2Prog').style.display = run || o ? '' : 'none';
    $('s2EtaRow').style.display = run ? '' : 'none';
    $('s2Save').disabled = $('s2Open').disabled = $('s2Mode').disabled = !o;
    if (o) {
      let nt = 0; o.bodies.forEach(function (b) { nt += b.mesh.indices.length / 3; });
      $('s2Bar').firstElementChild.style.width = '100%'; $('s2Pct').textContent = '100%'; $('s2El').textContent = s2time(o.ms); $('s2Stage').textContent = L('Xong', 'Done');
      $('s2Res').innerHTML = L('Khối: ', 'Solids: ') + '<b>' + o.bodies.length + '</b> · ' + L('tam giác: ', 'triangles: ') + '<b>' + fmtN(nt) + '</b><br>STL: ' + f2((84 + 50 * nt) / 1048576, 2) + ' MB · ' + L('dung sai ', 'tolerance ') + o.chord + ' mm' +
        (o.open ? '<br><span class="bad">' + o.open + L(' khối hở (thiếu mặt)', ' open solids (faces missing)') + '</span>' : '') +
        (o.bad.length ? '<br><span class="bad">' + o.bad.length + L(' khối không chia lưới được', ' solids could not be meshed') + '</span>' : '');
    } else $('s2Res').textContent = '';
    if (S2.err) { const e = document.createElement('div'); e.className = 'bad'; e.style.whiteSpace = 'pre-line'; e.textContent = S2.err; $('s2Res').appendChild(e); }
    $('s2Res').style.display = o || S2.err ? '' : 'none';
  }
  $('s2Pick').addEventListener('click', function () { $('s2File').click(); });
  $('s2File').addEventListener('change', function () { const l = Array.from(this.files); this.value = ''; if (l.length) s2pick(l); });
  $('s2Run').addEventListener('click', function () { s2run().catch(showError); });
  $('s2Stop').addEventListener('click', s2stop);
  $('s2Save').addEventListener('click', s2save);
  $('s2Open').addEventListener('click', s2open);
  $('s2TolR').addEventListener('input', function () { $('s2Tol').value = $('s2TolR').value; });
  $('s2Tol').addEventListener('input', function () { $('s2TolR').value = $('s2Tol').value; });
  // a STEP file dropped on the dialog is taken for converting, not opened as solids
  $('pop_s2m').addEventListener('dragover', function (e) { e.preventDefault(); e.stopPropagation(); });
  $('pop_s2m').addEventListener('drop', function (e) { e.preventDefault(); e.stopPropagation(); $('leftTop').classList.remove('over'); s2pick(Array.from(e.dataTransfer.files)); });
  setInterval(function () { if (S2.lang !== lang) s2show(); }, 700);
  s2show();
