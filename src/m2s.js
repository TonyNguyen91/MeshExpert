  // ================= Mesh -> STEP: a mesh rebuilt as a solid on planes, cylinders, cones, spheres and tori =================
  // The B-rep engine paints the mesh into face groups, fits each an analytic surface and builds the solid; what no
  // surface holds stays the mesh's flat facets. The face groups come back as Segment regions on the source mesh (one
  // colour per type), so they can be fixed with the Segment tools and the solid built again from them.
  S.m2s = { src: null, cad: null, view: 'map', frac: 0.5, job: null, info: null };
  const M2S_MAX = 150000;
  const M2S_COL = { plane: [76, 139, 245], cyl: [60, 196, 124], cone: [240, 160, 48], sphere: [176, 124, 240], torus: [240, 108, 160], free: [138, 143, 152] };
  const M2S_NAME = { plane: ['Phẳng', 'Plane'], cyl: ['Trụ', 'Cylinder'], cone: ['Nón', 'Cone'], sphere: ['Cầu', 'Sphere'], torus: ['Xuyến', 'Torus'], free: ['Mặt lưới', 'Facets'] };
  function m2sColor(t) { return (M2S_COL[t] || M2S_COL.free).slice(); }
  const m2sLive = function (uid) { return uid ? S.bodies.find(function (b) { return b.uid === uid; }) || null : null; };
  const m2sSrc = function () { return m2sLive(S.m2s.src); };
  const m2sCad = function () { const b = m2sLive(S.m2s.cad); return b && b.geo.step ? b : null; };
  // what would make the engine refuse the mesh, found in a moment instead of after minutes of fitting:
  // open edges (holes), edges not shared by exactly two triangles running opposite ways, separate pieces
  function m2sCheck(g) {
    const I = g.indices, nv = g.positions.length / 3, nt = I.length / 3, E = new Map();
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const u = I[3 * t + k], v = I[3 * t + (k + 1) % 3];
      if (u === v) continue;
      const key = u * nv + v; E.set(key, (E.get(key) || 0) + 1);
    }
    let open = 0, bad = 0;
    for (const [key, c] of E) {
      const u = Math.floor(key / nv), v = key - u * nv, r = E.get(v * nv + u) || 0;
      if (c > 1 || r > 1) bad++; else if (!r) open++;
    }
    const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
    const find = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const used = new Uint8Array(nv);
    for (let t = 0; t < I.length; t += 3) { const a = find(I[t]); used[I[t]] = used[I[t + 1]] = used[I[t + 2]] = 1; par[find(I[t + 1])] = a; par[find(I[t + 2])] = a; }
    let parts = 0; for (let i = 0; i < nv; i++) if (used[i] && find(i) === i) parts++;
    return { open: open, bad: bad, parts: parts };
  }
  function m2sMaxT() { const v = parseFloat($('m2sMaxT').value); return isFinite(v) && v >= 5 ? v : 180; }
  function m2sTol() { const v = parseFloat($('m2sTol').value); return isFinite(v) && v > 0 ? Math.min(5, v) : 0.01; }
  // ---------- side by side: the mesh left of the divider, the solid right of it (one camera) ----------
  function m2sSplitOn() {
    const on = S.m2s.view === 'split' && !S.cmp && !!m2sSrc() && !!m2sCad() && m2sSrc().visible && m2sCad().visible;
    const h = $('m2sDivH'), d = on ? 'block' : 'none';
    if (h.style.display !== d) h.style.display = d;
    if (on) { const l = (100 * S.m2s.frac).toFixed(2) + '%'; if (h.style.left !== l) h.style.left = l; }
    return on;
  }
  function m2sDrawSplit(opaque, edges, pw, ph) {
    const src = m2sSrc(), cad = m2sCad(), fx = Math.round(S.m2s.frac * pw);
    for (const b of opaque) if (b !== src && b !== cad) drawBody(b, edges, false);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, fx, ph); drawBody(src, edges, false); drawSegSel();
    gl.scissor(fx, 0, pw - fx, ph); drawBody(cad, edges, false);
    gl.disable(gl.SCISSOR_TEST);
  }
  function m2sSetFrac(f) {
    S.m2s.frac = Math.max(0.02, Math.min(0.98, f));
    $('m2sDivR').value = $('m2sDiv').value = Math.round(100 * S.m2s.frac);
    dirty = true;
  }
  $('m2sDivH').addEventListener('pointerdown', function (e) {
    e.preventDefault(); e.stopPropagation();
    const h = $('m2sDivH'); h.setPointerCapture(e.pointerId);
    const move = function (ev) { const r = $('main').getBoundingClientRect(); m2sSetFrac((ev.clientX - r.left) / Math.max(1, r.width)); };
    const up = function () { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up);
  });
  // ---------- what is shown ----------
  function m2sApplyView() {
    S.m2s.view = $('m2sView').value;
    const src = m2sSrc(), cad = m2sCad();
    if (src && cad) { src.visible = S.m2s.view !== 'cad'; cad.visible = S.m2s.view !== 'map'; }
    if (src && S.seg.labels && S.seg.body === src && !S.seg.byType) { S.seg.byType = true; segChanged(); }
    sceneChanged(false); refresh(); m2sShow(); dirty = true;
  }
  function m2sShow() {
    const r = S.m2s.info, src = m2sSrc(), cad = m2sCad();
    $('m2sBuild').disabled = !(S.seg.labels && segValid());
    $('m2sExp').disabled = !cad;
    $('m2sView').disabled = !(src && cad);
    if (!r || !cad) { $('m2sRes').textContent = ''; $('m2sLeg').innerHTML = ''; return; }
    const cnt = {};
    r.groups.forEach(function (g) { cnt[g.kind] = (cnt[g.kind] || 0) + 1; });
    $('m2sRes').innerHTML = '<b>' + esc(cad.name) + '</b><br>' +
      L('Mặt chính xác: ', 'Exact faces: ') + r.surface + ' · ' + L('mặt lưới còn lại: ', 'facets left: ') + r.facet + '<br>' +
      (r.demoted ? L(r.demoted + ' mặt suy biến (lõi không dựng được) đã thành mặt lưới<br>', r.demoted + ' degenerate faces (the engine could not build them) became facets<br>') : '') +
      L('Sai lệch lớn nhất so với mesh: ', 'Largest difference from the mesh: ') + f2(r.maxDev, 4) + ' mm<br>' +
      L('Dung sai đã dùng: ', 'Tolerance used: ') + f2(r.tol, 4) + ' mm · ' + (r.ms / 1000).toFixed(1) + ' s';
    $('m2sLeg').innerHTML = ['plane', 'cyl', 'cone', 'sphere', 'torus', 'free'].filter(function (k) { return cnt[k]; }).map(function (k) {
      return '<span><i style="background:rgb(' + M2S_COL[k].join(',') + ')"></i>' + L.apply(null, M2S_NAME[k]) + ' ' + cnt[k] + '</span>';
    }).join('');
  }
  // ---------- convert ----------
  // the Segment regions as face groups: a type set by hand is kept, a typed region keeps its type, the rest is fitted
  function m2sGroups() {
    const L0 = S.seg.labels, regs = S.seg.regs, tris = regs.map(function () { return []; });
    for (let t = 0; t < L0.length; t++) if (L0[t] >= 0 && tris[L0[t]]) tris[L0[t]].push(t);
    return regs.map(function (g, r) { return { tris: tris[r], kind: g.forced || (g.type && g.type !== 'free' ? g.type : 'auto') }; });
  }
  async function m2sRun(fromRegions) {
    if (blocked()) return;
    let src;
    if (fromRegions) {
      if (!S.seg.labels || !segValid()) { flash(L('Chưa có vùng nào ở Segment tool', 'There are no regions in the Segment tool')); return; }
      src = S.seg.body;
    } else {
      const l0 = needSel(); if (!l0.length) return;
      // the ticked mesh bodies (a ticked solid of this tool stands for its mesh)
      const l = [];
      for (const b of l0) { const m = b.uid === S.m2s.cad && m2sSrc() ? m2sSrc() : b; if (!m.geo.brep && !m.geo.step && l.indexOf(m) < 0) l.push(m); }
      if (l.length > 1) { flash(L('Đang tick ' + l.length + ' body mesh (' + l.map(function (b) { return b.name; }).join(', ') + '): hãy tick chỉ một body', l.length + ' mesh bodies are ticked (' + l.map(function (b) { return b.name; }).join(', ') + '): tick only one'), true); return; }
      src = l[0] || l0[0];
    }
    if (src.geo.brep || src.geo.surf || src.geo.walls) { flash(L('Hãy tick một body mesh kín (STL)', 'Tick a closed mesh body (STL)'), true); return; }
    const nt = src.geo.indices.length / 3;
    if (nt > M2S_MAX) { flash(L(src.name + ' có ' + fmtN(nt) + ' tam giác, quá ' + fmtN(M2S_MAX) + ': hãy Decimate trước', src.name + ' has ' + fmtN(nt) + ' triangles, more than ' + fmtN(M2S_MAX) + ': Decimate it first'), true); return; }
    const ck = m2sCheck(src.geo), why = [];
    if (ck.open) why.push(L(ck.open + ' cạnh hở (lỗ): hãy vá lỗ', ck.open + ' open edges (holes): fill the holes'));
    if (ck.bad) why.push(L(ck.bad + ' cạnh lỗi (dùng chung bởi hơn 2 tam giác hoặc lật chiều): hãy sửa lưới', ck.bad + ' bad edges (shared by more than 2 triangles or flipped): repair the mesh'));
    if (ck.parts > 1) why.push(L(ck.parts + ' khối rời: hãy Tách body rồi chuyển từng khối', ck.parts + ' separate pieces: split the body and convert one at a time'));
    if (why.length) { flash(L('Không chuyển được ', 'Cannot convert ') + src.name + ': ' + why.join('; '), true); return; }
    const wm = worldMesh(src), tol = m2sTol(), maxS = m2sMaxT();
    const t0 = performance.now(), what = fromRegions ? L('Đang dựng khối theo vùng', 'Building the solid from the regions') : L('Đang nhận diện mặt và dựng khối', 'Finding the faces and building the solid');
    setBusy(true, what + '...'); await busyPaint();
    let job;
    try { job = brepRecon({ pos: Array.from(wm.positions), tri: Array.from(wm.indices), tol: tol, groups: fromRegions ? m2sGroups() : null }); }
    catch (e) { setBusy(false); showError(e); return; }
    S.m2s.job = job;
    $('busyStop').style.display = 'block';
    const tick = setInterval(function () {
      const s = (performance.now() - t0) / 1000;
      // the engine tells no stages: the bar only shows that it runs, next to the time passed and the time limit
      $('busyText').textContent = what + L('... (tối đa ', '... (at most ') + maxS + ' s)';
      if (s > maxS && !S.m2s.late) { S.m2s.late = true; job.stop(); }
    }, 500);
    S.m2s.late = false;
    let res = null;
    try { res = await job.done; } catch (e) {
      if (S.m2s.late) flash(L('Dừng sau ' + maxS + ' s: mesh quá phức tạp cho thời gian này (nhiều mặt cong tự do, chữ nổi, lưới dày). Thử tăng Dung sai, Decimate thêm, hoặc tăng Thời gian tối đa', 'Stopped after ' + maxS + ' s: the mesh is too complex for this time (much freeform, embossed text, dense mesh). Try a larger Tolerance, decimate more, or raise the Time limit'), true);
      else showError(e);
    }
    clearInterval(tick); $('busyStop').style.display = 'none'; setBusy(false); S.m2s.job = null;
    if (!res || S.bodies.indexOf(src) < 0) { refresh(); return; }
    pushUndo();
    const g = makeGeo(res.mesh.positions, res.mesh.indices);
    g.brep = true; g.brepE = res.mesh.edges; g.step = res.step;
    let cad = S.m2s.src === src.uid ? m2sCad() : null;
    if (cad && cad.lock) cad = null;                         // the solid made before is locked: it stays, the new one goes next to it
    if (cad) { setGeo(cad, g, false); cad.orig = g; cad.matrix = M.ident(); cad.matrix0 = M.ident(); }
    else cad = addBody(src.name + '_solid', g, { color: [178, 186, 196] });
    cad.geoBrep = true;
    S.m2s.src = src.uid; S.m2s.cad = cad.uid;
    const r = res.recon; r.ms = res.ms; S.m2s.info = r;
    // the face groups as Segment regions on the source mesh (a build from the regions keeps the regions as edited)
    if (!fromRegions) {
      S.seg.body = src; S.seg.uid = src.uid; S.seg.geo = src.geo; S.seg.adj = null; S.seg.hist = []; S.seg.sel.clear();
      S.seg.labels = Int32Array.from(r.owner); S.seg.byType = true; S.seg.tol = Math.max(r.tol, tol); S.seg.nTol = S.seg.nTol || 0.25;
      S.seg.regs = r.groups.map(function (q) { return { type: q.kind, fit: null, tris: q.n, area: 0, rms: q.dev, color: m2sColor(q.kind) }; });
    }
    segChanged(); if (!S.seg.mode) segSetMode('pick');
    S.sel = new Set([cad]);
    $('m2sView').value = S.m2s.view === 'cad' ? 'cad' : S.m2s.view;
    m2sApplyView();
    flash(L('Đã dựng khối: ', 'Solid built: ') + r.surface + L(' mặt chính xác, ', ' exact faces, ') + r.facet + L(' mặt lưới', ' facets'), true);
  }
  $('m2sRun').addEventListener('click', function () { m2sRun(false).catch(showError); });
  $('m2sBuild').addEventListener('click', function () { m2sRun(true).catch(showError); });
  $('busyStop').addEventListener('click', function () { if (S.m2s.job) S.m2s.job.stop(); });
  $('m2sView').addEventListener('change', m2sApplyView);
  $('m2sExp').addEventListener('click', function () {
    const cad = m2sCad(); if (!cad) return;
    if (M.isIdent(cad.matrix)) {
      outDir().then(async function (dir) { if (dir !== false) flash(L('Đã lưu STEP', 'STEP saved') + await outSave(dir, [[safe(cad.name) + '.step', [cad.geo.step]]])); }).catch(showError);
      return;
    }
    S.sel = new Set([cad]); exportStep();
  });
  $('m2sMaxTR').addEventListener('input', function () { $('m2sMaxT').value = $('m2sMaxTR').value; });
  $('m2sMaxT').addEventListener('input', function () { $('m2sMaxTR').value = $('m2sMaxT').value; });
  $('m2sTolR').addEventListener('input', function () { $('m2sTol').value = $('m2sTolR').value; });
  $('m2sTol').addEventListener('input', function () { $('m2sTolR').value = $('m2sTol').value; });
  $('m2sDivR').addEventListener('input', function () { m2sSetFrac(+$('m2sDivR').value / 100); });
  $('m2sDiv').addEventListener('input', function () { const v = +$('m2sDiv').value; if (isFinite(v)) m2sSetFrac(v / 100); });
  setInterval(function () { if (!busy && $('m2sSec').offsetParent) m2sShow(); }, 700);
