  // ================= Segment tool: regions of a mesh (auto + hand tools) -> open surface bodies =================
  // S.seg.labels: region of each triangle of S.seg.body; S.seg.regs[r] = { type, fit, tris, area, rms, color }.
  // Auto Segment runs core.segment in a worker; the hand tools work on the labels here; Create surfaces makes one
  // open mesh body per region (geo.surf: its open border is not a hole).
  S.seg = { body: null, geo: null, labels: null, regs: [], sel: new Set(), adj: null, tol: 0.05, nTol: 0.25, mode: null, hist: [], gpu: null, paint: null, cut: null, brushPx: null };
  const SEG_NAME = { plane: ['Plane', 'Plane'], cyl: ['Cylinder', 'Cylinder'], cone: ['Cone', 'Cone'], sphere: ['Sphere', 'Sphere'], torus: ['Torus', 'Torus'], free: ['Freeform', 'Freeform'] };
  const segNum = function (id, d) { const v = parseFloat($(id).value); return isFinite(v) ? v : d; };
  function segOpt() {
    return { sens: Math.max(1, Math.min(100, segNum('segSens', 50))), rough: Math.max(0, Math.min(100, segNum('segRough', 30))),
      minPct: Math.max(0, segNum('segMin', 0.1)), planes: $('segPlanes').checked };
  }
  function segColor(i) {                                     // distinct soft colours, one per region
    const h = (i * 0.618034 + 0.12) % 1, s = 0.55, l = 0.62;
    const f = function (n) { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  const segLive = function () { return !!(S.seg.labels && S.seg.mode && S.tool === 'select' && !S.sk && segValid() && S.seg.body.visible); };
  // the body is followed by its uid (a global Undo / Redo makes new body objects for the same bodies)
  function segValid() {
    if (!S.seg.labels) return false;
    let b = S.seg.body;
    if (!b || S.bodies.indexOf(b) < 0) { b = S.bodies.find(function (x) { return x.uid === S.seg.uid; }) || null; S.seg.body = b; }
    if (!b || b.geo !== S.seg.geo) { segReset(); return false; }
    return true;
  }
  function segReset() {
    S.seg.body = null; S.seg.geo = null; S.seg.labels = null; S.seg.regs = []; S.seg.byType = false; S.seg.sel.clear(); S.seg.adj = null; S.seg.hist = []; S.seg.paint = null; S.seg.cut = null;
    segSetMode(null); segGpuFree(); segShow(); dirty = true;
  }
  function segAdj() { if (!S.seg.adj) S.seg.adj = core.segNeighbours(S.seg.geo); return S.seg.adj; }
  function segTris(r) { const out = [], L = S.seg.labels; for (let t = 0; t < L.length; t++) if (L[t] === r) out.push(t); return out; }
  function segPush() { S.seg.hist.push({ labels: S.seg.labels.slice(), regs: S.seg.regs.map(function (g) { return Object.assign({}, g); }) }); if (S.seg.hist.length > 25) S.seg.hist.shift(); }
  function segUndo() { const h = S.seg.hist.pop(); if (!h) return; S.seg.labels = h.labels; S.seg.regs = h.regs; S.seg.sel.clear(); segChanged(); }
  // fit a region again (force: a chosen kind of surface)
  function segRefit(r, force) {
    const tris = segTris(r), old = S.seg.regs[r];
    const f = core.segFit(S.seg.geo, tris, { tol: S.seg.tol, nTol: S.seg.nTol, force: force || null });
    S.seg.regs[r] = Object.assign({ color: old ? old.color : segColor(r) }, f, { forced: force || null });
  }
  // labels renumbered without gaps (empty regions dropped), largest first; selection kept
  function segCompact() {
    const L = S.seg.labels, n = S.seg.regs.length, cnt = new Float64Array(n), A = segAreas();
    for (let t = 0; t < L.length; t++) if (L[t] >= 0) cnt[L[t]] += A[t];
    const ids = []; for (let r = 0; r < n; r++) if (cnt[r] > 0 && S.seg.regs[r]) ids.push(r);
    ids.sort(function (a, b) { return cnt[b] - cnt[a]; });
    const re = new Int32Array(n).fill(-1); ids.forEach(function (r, i) { re[r] = i; });
    for (let t = 0; t < L.length; t++) if (L[t] >= 0) L[t] = re[L[t]];
    S.seg.regs = ids.map(function (r) { return S.seg.regs[r]; });
    const sel = new Set(); S.seg.sel.forEach(function (r) { if (re[r] >= 0) sel.add(re[r]); }); S.seg.sel = sel;
    const used = new Set();
    if (S.seg.byType) { S.seg.regs.forEach(function (g) { g.color = m2sColor(g.type); }); return; }   // Mesh -> STEP face map: one colour per type
    S.seg.regs.forEach(function (g, i) { let c = g.color, k = 0; const key = function (x) { return x.join(','); }; while (!c || used.has(key(c))) c = segColor(i + 7 * k++); g.color = c; used.add(key(c)); });
  }
  function segAreas() {
    const g = S.seg.geo; if (g.segA) return g.segA;
    const P = g.positions, I = g.indices, nt = I.length / 3, A = new Float32Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      A[t] = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
    }
    g.segA = A; return A;
  }
  function segChanged() { segCompact(); segGpu(); segShow(); dirty = true; }
  // ---------- panel ----------
  function segShow() {
    const el = $('segRes'), list = $('segList');
    const has = !!(S.seg.labels && S.seg.body);
    ['segPick', 'segPaint', 'segCut', 'segMerge', 'segSep', 'segReseg', 'segGrow', 'segShrink', 'segDissolve', 'segSetType', 'segUndo', 'segMake', 'segClear'].forEach(function (id) { $(id).disabled = !has; });
    if (has) { $('segUndo').disabled = !S.seg.hist.length; ['segMerge'].forEach(function (id) { $(id).disabled = S.seg.sel.size < 2; }); ['segSep', 'segReseg', 'segGrow', 'segShrink', 'segDissolve', 'segSetType'].forEach(function (id) { $(id).disabled = !S.seg.sel.size; }); }
    $('segBrushRow').style.opacity = S.seg.mode === 'paint' ? 1 : 0.45;
    if (!has) { el.textContent = ''; list.innerHTML = ''; return; }
    const cnt = {}; S.seg.regs.forEach(function (g) { cnt[g.type] = (cnt[g.type] || 0) + 1; });
    el.textContent = S.seg.body.name + ': ' + S.seg.regs.length + L(' vùng', ' regions') + ' (' + Object.keys(cnt).map(function (k) { return cnt[k] + ' ' + L.apply(null, SEG_NAME[k] || [k, k]); }).join(', ') + ')';
    const seq = {}, rows = [];
    S.seg.regs.forEach(function (g, i) {
      seq[g.type] = (seq[g.type] || 0) + 1; g.name = L.apply(null, SEG_NAME[g.type] || [g.type, g.type]) + ' ' + seq[g.type];
      let info = '';
      if (g.fit && g.fit.r) info = 'R' + f2(g.fit.r);
      else if (g.fit && g.type === 'cone') info = f2(2 * g.fit.half, 1) + '°';
      rows.push('<div class="segrow' + (S.seg.sel.has(i) ? ' sel' : '') + '" data-r="' + i + '"><span class="sw" style="background:rgb(' + g.color.join(',') + ')"></span><span>' + g.name + (info ? ' · ' + info : '') + '</span><span class="num">' + fmtN(g.tris) + '</span></div>');
    });
    list.innerHTML = rows.join('');
  }
  $('segList').addEventListener('click', function (e) {
    const row = e.target.closest('.segrow'); if (!row) return;
    const r = +row.dataset.r;
    if (e.shiftKey || e.ctrlKey || e.metaKey) { if (S.seg.sel.has(r)) S.seg.sel.delete(r); else S.seg.sel.add(r); }
    else { S.seg.sel.clear(); S.seg.sel.add(r); }
    segGpuColors(); segShow(); dirty = true;
  });
  function segSetMode(m) {
    S.seg.mode = m;
    document.querySelectorAll('#segSec .segm').forEach(function (b) { b.classList.toggle('on', b.dataset.m === m); });
    if (m && S.tool !== 'select') setTool('select');
    S.seg.brushOn = false; dirty = true;
    if ($('segBrushRow')) $('segBrushRow').style.opacity = m === 'paint' ? 1 : 0.45;
  }
  document.querySelectorAll('#segSec .segm').forEach(function (b) { b.addEventListener('click', function () { if (!S.seg.labels) return; segSetMode(S.seg.mode === b.dataset.m ? null : b.dataset.m); }); });
  // ---------- auto segment ----------
  async function segAuto() {
    if (blocked()) return;
    const list = needSel(); if (!list.length) return;
    const b = list[0];
    if (b.geo.walls) { flash(L('Không tách vùng được body này', 'This body cannot be segmented'), true); return; }
    setBusy(true, L('Đang tách vùng...', 'Segmenting...'));
    try {
      const r = await run('segment', { mesh: { positions: b.geo.positions, indices: b.geo.indices }, opt: segOpt() }, setProgress);
      setBusy(false);
      if (S.seg.body !== b || S.seg.geo !== b.geo) { S.seg.adj = null; S.seg.hist = []; }
      else segPush();
      S.seg.byType = false;
      S.seg.body = b; S.seg.uid = b.uid; S.seg.geo = b.geo; S.seg.labels = r.labels; S.seg.tol = r.tol; S.seg.nTol = r.nTol; S.seg.sel.clear();
      S.seg.regs = r.regions.map(function (g, i) { return Object.assign({ color: segColor(i) }, g); });
      segChanged(); if (!S.seg.mode) segSetMode('pick');
      flash(L('Đã tách ', 'Found ') + S.seg.regs.length + L(' vùng', ' regions'));
    } catch (e) { setBusy(false); showError(e); }
  }
  $('segAuto').addEventListener('click', function () { segAuto().catch(showError); });
  $('segClear').addEventListener('click', segReset);
  // ---------- hand tools ----------
  function segSelList() { return Array.from(S.seg.sel).sort(function (a, b) { return a - b; }); }
  function segMerge() {
    const s = segSelList(); if (s.length < 2 || !segValid()) return;
    segPush();
    const to = s[0], L0 = S.seg.labels, set = new Set(s.slice(1));
    for (let t = 0; t < L0.length; t++) if (set.has(L0[t])) L0[t] = to;
    segRefit(to); S.seg.sel = new Set([to]); segChanged();
  }
  function segSeparate() {
    const s = segSelList(); if (!s.length || !segValid()) return;
    segPush();
    const L0 = S.seg.labels, adj = segAdj(), done = new Uint8Array(L0.length), touched = new Set();
    for (const r of s) {
      let first = true;
      for (let t = 0; t < L0.length; t++) {
        if (L0[t] !== r || done[t]) continue;
        const nr = first ? r : S.seg.regs.length; if (!first) S.seg.regs.push({ type: 'free', tris: 0, area: 0, fit: null, rms: 0, color: null });
        first = false; touched.add(nr);
        const q = [t]; done[t] = 1;
        while (q.length) { const x = q.pop(); L0[x] = nr; for (let c = 0; c < 3; c++) { const u = adj[3 * x + c]; if (u >= 0 && !done[u] && L0[u] === r) { done[u] = 1; q.push(u); } } }
      }
    }
    touched.forEach(function (r) { segRefit(r, S.seg.regs[r].forced); });
    S.seg.sel = touched; segChanged();
  }
  function segGrowShrink(grow) {
    const s = segSelList(); if (!s.length || !segValid()) return;
    segPush();
    const L0 = S.seg.labels, adj = segAdj(), set = new Set(s), chg = [], touched = new Set(s);
    for (let t = 0; t < L0.length; t++) {
      if (grow) {
        if (set.has(L0[t])) continue;
        for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u >= 0 && set.has(L0[u])) { chg.push(t, L0[u]); touched.add(L0[t]); break; } }
      } else {
        if (!set.has(L0[t])) continue;
        const cnt = new Map();
        for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u >= 0 && !set.has(L0[u]) && L0[u] >= 0) cnt.set(L0[u], (cnt.get(L0[u]) || 0) + 1); }
        let best = -1, bn = 0; cnt.forEach(function (n, r) { if (n > bn) { bn = n; best = r; } });
        if (best >= 0) { chg.push(t, best); touched.add(best); }
      }
    }
    for (let i = 0; i < chg.length; i += 2) L0[chg[i]] = chg[i + 1];
    touched.forEach(function (r) { segRefit(r, S.seg.regs[r].forced); });
    segChanged();
  }
  function segDissolve() {
    const s = segSelList(); if (!s.length || !segValid()) return;
    if (s.length >= S.seg.regs.length) return;
    segPush();
    const L0 = S.seg.labels, adj = segAdj(), set = new Set(s), touched = new Set();
    for (let t = 0; t < L0.length; t++) if (set.has(L0[t])) L0[t] = -2;
    let front = []; for (let t = 0; t < L0.length; t++) if (L0[t] === -2) front.push(t);
    while (front.length) {
      const took = [], next = [];
      for (const t of front) { if (L0[t] !== -2) continue; for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u >= 0 && L0[u] >= 0) { took.push(t, L0[u]); break; } } }
      if (!took.length) break;
      for (let i = 0; i < took.length; i += 2) { L0[took[i]] = took[i + 1]; touched.add(took[i + 1]); }
      for (const t of front) if (L0[t] === -2) next.push(t);
      front = next;
    }
    for (let t = 0; t < L0.length; t++) if (L0[t] === -2) L0[t] = s[0];      // pieces with no neighbour keep a region
    S.seg.sel.clear();
    touched.forEach(function (r) { segRefit(r, S.seg.regs[r].forced); });
    segChanged();
  }
  function segSetType() {
    const s = segSelList(); if (!s.length || !segValid()) return;
    segPush();
    const k = $('segType').value;
    for (const r of s) {
      segRefit(r, k === 'auto' || k === 'torus' ? null : k);
      if (k === 'torus') { S.seg.regs[r].type = 'torus'; S.seg.regs[r].forced = 'torus'; S.seg.regs[r].fit = null; }   // the core has no torus: the type goes to Mesh -> STEP
    }
    segChanged();
  }
  async function segReseg() {
    const s = segSelList(); if (!s.length || !segValid() || blocked()) return;
    const L0 = S.seg.labels, set = new Set(s), mask = new Uint8Array(L0.length);
    for (let t = 0; t < L0.length; t++) if (set.has(L0[t])) mask[t] = 1;
    setBusy(true, L('Đang tách lại...', 'Resegmenting...'));
    try {
      const r = await run('segment', { mesh: { positions: S.seg.geo.positions, indices: S.seg.geo.indices }, opt: Object.assign(segOpt(), { mask: mask }) }, setProgress);
      setBusy(false);
      if (!segValid()) return;
      segPush();
      const base = S.seg.regs.length, sel = new Set();
      r.regions.forEach(function (g) { S.seg.regs.push(Object.assign({ color: null }, g)); });
      for (let t = 0; t < L0.length; t++) if (mask[t] && r.labels[t] >= 0) { L0[t] = base + r.labels[t]; sel.add(base + r.labels[t]); }
      S.seg.sel = sel; segChanged();
      flash(L('Đã tách lại thành ', 'Split again into ') + r.regions.length + L(' vùng', ' regions'));
    } catch (e) { setBusy(false); showError(e); }
  }
  $('segMerge').addEventListener('click', segMerge);
  $('segSep').addEventListener('click', segSeparate);
  $('segGrow').addEventListener('click', function () { segGrowShrink(true); });
  $('segShrink').addEventListener('click', function () { segGrowShrink(false); });
  $('segDissolve').addEventListener('click', segDissolve);
  $('segSetType').addEventListener('click', segSetType);
  $('segReseg').addEventListener('click', function () { segReseg().catch(showError); });
  $('segUndo').addEventListener('click', segUndo);
  [['segSensR', 'segSens'], ['segRoughR', 'segRough'], ['segMinR', 'segMin'], ['segBrushR', 'segBrush']].forEach(function (p) {
    const r = $(p[0]), n = $(p[1]);
    r.addEventListener('input', function () { n.value = r.value; dirty = true; });
    n.addEventListener('input', function () { r.value = n.value; dirty = true; });
  });
  // ---------- surfaces into the body list ----------
  function segMake() {
    if (!segValid() || blocked()) return;
    const src = S.seg.body;
    const which = $('segOnlySel').checked && S.seg.sel.size ? segSelList() : S.seg.regs.map(function (g, i) { return i; });
    if (!which.length) return;
    busyDo(trisOf([src]), L('Đang tạo surface...', 'Making the surfaces...'), function () { segMakeNow(src, which); });
  }
  function segMakeNow(src, which) {
    const P = src.geo.positions, I = src.geo.indices, L0 = S.seg.labels;
    pushUndo();
    const idxOf = new Map(); which.forEach(function (r, i) { idxOf.set(r, i); });
    const lists = which.map(function () { return []; });
    for (let t = 0; t < L0.length; t++) { const k = idxOf.get(L0[t]); if (k !== undefined) lists[k].push(t); }
    const made = [], map = new Int32Array(P.length / 3).fill(-1);
    which.forEach(function (r, k) {
      const tris = lists[k]; if (!tris.length) return;
      const used = []; for (const t of tris) for (let c = 0; c < 3; c++) { const v = I[3 * t + c]; if (map[v] < 0) { map[v] = used.length; used.push(v); } }
      const pos = new Float32Array(used.length * 3), idx = new Uint32Array(tris.length * 3);
      used.forEach(function (v, i) { pos[3 * i] = P[3 * v]; pos[3 * i + 1] = P[3 * v + 1]; pos[3 * i + 2] = P[3 * v + 2]; });
      tris.forEach(function (t, i) { idx[3 * i] = map[I[3 * t]]; idx[3 * i + 1] = map[I[3 * t + 1]]; idx[3 * i + 2] = map[I[3 * t + 2]]; });
      for (const v of used) map[v] = -1;
      const g = makeGeo(pos, idx); g.surf = true;
      const reg = S.seg.regs[r];
      const b = addBody(src.name + '_' + (reg.name || reg.type).replace(/\s+/g, ''), g, { matrix: src.matrix, matrix0: src.matrix0, color: reg.color, index: S.bodies.indexOf(src) + 1 + made.length });
      b.segType = reg.type; made.push(b);
    });
    if ($('segHide').checked) src.visible = false;
    S.sel.clear();
    segSetMode(null);
    sceneChanged(false); refresh();
    flash(L('Đã tạo ', 'Created ') + made.length + L(' surface', ' surfaces'));
  }
  $('segMake').addEventListener('click', segMake);
  // ---------- drawing ----------
  function segGpuFree() {
    const g = S.seg.gpu; if (!g || !gl) return;
    gl.deleteVertexArray(g.vao); gl.deleteBuffer(g.pb); gl.deleteBuffer(g.cb); if (g.lb) { gl.deleteVertexArray(g.lvao); gl.deleteBuffer(g.lb); }
    S.seg.gpu = null;
  }
  function segGpu() {
    if (!gl || !S.seg.labels) return;
    const geo = S.seg.geo, P = geo.positions, I = geo.indices, nt = I.length / 3;
    let g = S.seg.gpu;
    if (!g || g.geo !== geo) {
      segGpuFree();
      g = S.seg.gpu = { geo: geo, vao: gl.createVertexArray(), pb: gl.createBuffer(), cb: gl.createBuffer(), col: new Uint8Array(nt * 9), n: nt * 3, lvao: null, lb: null, ln: 0 };
      const pos = new Float32Array(nt * 9);
      for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const v = 3 * I[3 * t + k], o = 9 * t + 3 * k; pos[o] = P[v]; pos[o + 1] = P[v + 1]; pos[o + 2] = P[v + 2]; }
      gl.bindVertexArray(g.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.pb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.cb); gl.bufferData(gl.ARRAY_BUFFER, g.col, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.UNSIGNED_BYTE, true, 0, 0);
      gl.bindVertexArray(null);
    }
    // borders between regions, as lines over the mesh
    const adj = segAdj(), L0 = S.seg.labels, E = [];
    for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if ((u < 0 || u > t) && (u < 0 || L0[u] !== L0[t])) E.push(I[3 * t + c], I[3 * t + (c + 1) % 3]); }
    if (!g.lb) { g.lvao = gl.createVertexArray(); g.lb = gl.createBuffer(); }
    const o = ensureGL(geo);
    gl.bindVertexArray(g.lvao); gl.bindBuffer(gl.ARRAY_BUFFER, o.pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.lb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(E), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null); g.ln = E.length;
    segGpuColors();
  }
  function segGpuColors() {
    const g = S.seg.gpu; if (!g || !S.seg.labels) return;
    const L0 = S.seg.labels, col = g.col, regs = S.seg.regs, sel = S.seg.sel, hi = [255, 150, 30];
    const cache = regs.map(function (r, i) { const c = r.color || [200, 200, 200]; return sel.has(i) ? [(c[0] + 2 * hi[0]) / 3, (c[1] + 2 * hi[1]) / 3, (c[2] + 2 * hi[2]) / 3] : c; });
    for (let t = 0; t < L0.length; t++) {
      const c = L0[t] >= 0 ? cache[L0[t]] || [128, 128, 128] : [128, 128, 128];
      for (let k = 0; k < 3; k++) { const o = 9 * t + 3 * k; col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2]; }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, g.cb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, col);
  }
  function drawSegSel() {
    if (!S.seg.gpu || !segValid()) return;
    const g = S.seg.gpu, b = S.seg.body;
    if (!b.visible || S.sk) return;
    gl.uniformMatrix4fv(U.uM, false, dispMatrix(b)); gl.frontFace(M.det3(b.matrix) < 0 ? gl.CW : gl.CCW);
    secBody(b); gl.uniform4f(U.uColor, 1, 1, 1, 1); gl.uniform1f(U.uSel, 0); gl.uniform1i(U.uMode, 2);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
    gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.n);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (g.ln) { gl.uniform1i(U.uMode, 3); gl.uniform4f(U.uColor, 0.05, 0.06, 0.08, 1); gl.bindVertexArray(g.lvao); gl.drawElements(gl.LINES, g.ln, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null);
  }
  function drawSeg() {
    if (!S.seg.labels || S.sk) return;
    if (S.seg.mode === 'paint' && S.seg.brushOn && S.seg.brushPx) {
      const q = S.seg.brushPx; ctx.strokeStyle = '#ff9a1e'; ctx.lineWidth = 1.5; ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(q[0], q[1], segNum('segBrush', 20), 0, 7); ctx.stroke();
      ctx.globalAlpha = 0.12; ctx.fillStyle = ctx.strokeStyle; ctx.fill(); ctx.globalAlpha = 1;
    }
    if (S.seg.cut && S.seg.cut.b) {
      const c = S.seg.cut; ctx.strokeStyle = '#ff9a1e'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(c.a[0], c.a[1]); ctx.lineTo(c.b[0], c.b[1]); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // ---------- mouse ----------
  function segHit(px, py) { const h = pick(px, py, [S.seg.body]); return h && h.body === S.seg.body ? h : null; }
  function segPaintAt(h, px, py) {                           // every front triangle under the brush circle joins the target region
    const b = S.seg.body, dm = dispMatrix(b), mi = M.inv(dm), vd = camDir(), Rpx = segNum('segBrush', 20), to = S.seg.paint.to;
    const e = V.norm(V.cross(vd, Math.abs(vd[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), q0 = project(h.point), q1 = project(V.add(h.point, e)), ppm = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
    const rW = Rpx / ppm, sc = Math.cbrt(Math.abs(M.det ? M.det(dm) : 1)) || 1, lim = (rW + rdMaxEdge(b) * sc) / sc, lim2 = lim * lim, depthTol = Math.max(3 * rW, sceneSize() * 0.01);
    const pl = M.point(mi, h.point), P = b.geo.positions, I = b.geo.indices, L0 = S.seg.labels, view = M.vec(mi, vd), nt = I.length / 3, q = [px, py];
    let n = 0;
    for (let t = 0; t < nt; t++) {
      if (L0[t] === to) continue;
      let near = false;
      for (let k = 0; k < 3 && !near; k++) { const j = 3 * I[3 * t + k], dx = P[j] - pl[0], dy = P[j + 1] - pl[1], dz = P[j + 2] - pl[2]; if (dx * dx + dy * dy + dz * dz <= lim2) near = true; }
      if (!near) continue;
      const a = 3 * I[3 * t], c = 3 * I[3 * t + 1], d = 3 * I[3 * t + 2];
      const nn = V.cross([P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], [P[d] - P[a], P[d + 1] - P[a + 1], P[d + 2] - P[a + 2]]);
      if (V.dot(nn, view) >= 0) continue;
      const W3 = [a, c, d].map(function (j) { return M.point(dm, [P[j], P[j + 1], P[j + 2]]); });
      if (V.dot(V.sub(V.mul(V.add(V.add(W3[0], W3[1]), W3[2]), 1 / 3), h.point), vd) > depthTol) continue;
      if (rdTouch(q, Rpx, project(W3[0]), project(W3[1]), project(W3[2]))) { S.seg.paint.from.add(L0[t]); L0[t] = to; n++; }
    }
    return n;
  }
  function segCutApply(a, bp) {                              // split the selected regions (or the one under the line) by the plane of the drawn line
    if (Math.hypot(bp[0] - a[0], bp[1] - a[1]) < 4) return;
    const b = S.seg.body, dm = dispMatrix(b), mi = M.inv(dm), r0 = screenRay(a[0], a[1]), r1 = screenRay(bp[0], bp[1]);
    const n = V.norm(V.cross(V.sub(r1.o, r0.o), r0.d));
    if (!isFinite(n[0])) return;
    let targets = segSelList();
    if (!targets.length) {
      const mids = []; for (let i = 1; i < 8; i++) { const h = segHit(a[0] + (bp[0] - a[0]) * i / 8, a[1] + (bp[1] - a[1]) * i / 8); if (h) mids.push(S.seg.labels[h.tri]); }
      targets = Array.from(new Set(mids));
    }
    if (!targets.length) return;
    segPush();
    const P = b.geo.positions, I = b.geo.indices, L0 = S.seg.labels, set = new Set(targets), side = new Map(), touched = new Set();
    for (let t = 0; t < L0.length; t++) {
      if (!set.has(L0[t])) continue;
      let cx = 0, cy = 0, cz = 0; for (let k = 0; k < 3; k++) { const j = 3 * I[3 * t + k]; cx += P[j]; cy += P[j + 1]; cz += P[j + 2]; }
      const w = M.point(dm, [cx / 3, cy / 3, cz / 3]);
      if (V.dot(V.sub(w, r0.o), n) <= 0) continue;
      let to = side.get(L0[t]);
      if (to === undefined) { to = S.seg.regs.length; S.seg.regs.push({ type: 'free', tris: 0, area: 0, fit: null, rms: 0, color: null }); side.set(L0[t], to); touched.add(L0[t]); touched.add(to); }
      L0[t] = to;
    }
    void mi;
    if (!touched.size) { S.seg.hist.pop(); return; }
    touched.forEach(function (r) { segRefit(r); });
    S.seg.sel = new Set(touched); segChanged();
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (!segLive() || e.button !== 0 || busy || !segValid()) return;
    const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    const m = S.seg.mode;
    if (m === 'cut') { e.stopImmediatePropagation(); e.preventDefault(); S.seg.cut = { a: [px, py], b: null }; try { canvas.setPointerCapture(e.pointerId); } catch (er) { } return; }
    const h = segHit(px, py);
    if (!h) return;                                          // empty space: the view turns as usual
    e.stopImmediatePropagation(); e.preventDefault();
    if (m === 'pick') {
      const reg = S.seg.labels[h.tri];
      if (e.shiftKey || e.ctrlKey || e.metaKey) { if (S.seg.sel.has(reg)) S.seg.sel.delete(reg); else S.seg.sel.add(reg); }
      else { const only = S.seg.sel.size === 1 && S.seg.sel.has(reg); S.seg.sel.clear(); if (!only) S.seg.sel.add(reg); }
      segGpuColors(); segShow(); dirty = true;
    } else if (m === 'paint') {
      segPush();
      let to = S.seg.sel.size ? segSelList()[0] : -1;
      if (to < 0) { to = S.seg.regs.length; S.seg.regs.push({ type: 'free', tris: 0, area: 0, fit: null, rms: 0, color: null }); S.seg.sel = new Set([to]); }
      S.seg.paint = { to: to, from: new Set() };
      segPaintAt(h, px, py); segGpuColors(); dirty = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (er) { }
    }
  }, true);
  canvas.addEventListener('pointermove', function (e) {
    if (!segLive()) { if (S.seg.brushOn) { S.seg.brushOn = false; dirty = true; } return; }
    const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    if (S.seg.mode === 'cut' && S.seg.cut) { S.seg.cut.b = [px, py]; dirty = true; return; }
    if (S.seg.mode !== 'paint') return;
    S.seg.brushPx = [px, py]; S.seg.brushOn = true; dirty = true;
    if (S.seg.paint && (e.buttons & 1)) { const h = segHit(px, py); if (h && segPaintAt(h, px, py)) segGpuColors(); }
  }, true);
  window.addEventListener('pointerup', function () {
    if (S.seg.paint) {
      const p = S.seg.paint; S.seg.paint = null;
      p.from.add(p.to); p.from.forEach(function (r) { if (r >= 0 && S.seg.regs[r]) segRefit(r, r === p.to ? null : S.seg.regs[r].forced); });
      segChanged();
    }
    if (S.seg.cut) { const c = S.seg.cut; S.seg.cut = null; if (c.b) segCutApply(c.a, c.b); dirty = true; }
  });
  canvas.addEventListener('pointerleave', function () { if (S.seg.brushOn) { S.seg.brushOn = false; dirty = true; } });
  segShow();
