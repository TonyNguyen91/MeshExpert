  // ================= Quick cut: sweep (box, lasso, brush) or draw (line, spline) on the view, cut straight along the eye =================
  // The outline lies in the plane of the view: QC.V = { R, o } (the view it was drawn on), points are [u, v] mm from o, so it
  // follows zoom and pan. The view does not turn while a tool is on (Lock view); other views can be chosen when nothing is drawn.
  // Closed solids: Manifold cuts them with the outline pushed through (qcSolid, in its worker), the cut is closed by flat walls.
  // Everything else: core.qcTrim cuts the triangles, the border stays open.
  // item = { k: 'rect'|'lasso'|'brush'|'line'|'spline', p: points, w: brush radius mm, closed }
  const QC = { mode: null, items: [], cur: null, V: null, cam: null, drag: null, at: null, flip: false, note: '', tmp: null };
  const qcOpen = function () { return document.body.classList.contains('tabMesh') && $('pop_qct').classList.contains('on') && !S.sk && !S.cmp && !S.sla.env; };
  const qcLive = function () { return !!QC.mode && qcOpen() && S.tool === 'select' && !busy; };
  const qcSweep = function (k) { return k === 'rect' || k === 'lasso' || k === 'brush'; };
  const qcTiny = function (n) { return n * 2 * mainCam.zoom / H; };       // n pixels in mm
  const qcAll = function () { return QC.cur ? QC.items.concat([QC.cur]) : QC.items; };
  function qcTo(px, py) { const d = V.sub(screenRay(px, py).o, QC.V.o), R = QC.V.R; return [R[0] * d[0] + R[1] * d[1] + R[2] * d[2], R[3] * d[0] + R[4] * d[1] + R[5] * d[2]]; }
  function qcScr(p) { const R = QC.V.R; return project([0, 1, 2].map(function (i) { return QC.V.o[i] + R[i] * p[0] + R[3 + i] * p[1]; })); }
  function qcView() { QC.V = { R: mainCam.R.slice(), o: mainCam.target.slice() }; }
  function qcClear(quiet) { QC.items = []; QC.cur = null; QC.drag = null; QC.flip = false; dirty = true; if (!quiet) qcShow(); }
  function qcSet(m) {
    if (!m && !QC.mode) return;
    QC.mode = m; QC.at = null; qcClear(true); QC.note = '';
    if (m) { segSetMode(null); if (SM.on) smBrushSet(false); msSet(null); scSet(null); if (S.tool !== 'select') setTool('select'); qcView(); }
    else canvas.style.cursor = toolCursor();
    qcShow();
  }
  // ---------- the outline ----------
  function qcLine(it) {                                      // the points of an item as they are cut
    if (it.k === 'spline') return core.qcSpline(it.p, it.closed, Math.round(smNum('qcSeg', 2, 100, 24)));
    if (it.k === 'lasso') {
      const t = it.u, sm = smNum('qcSm', 0, 100, 30), key = it.p.length + '_' + sm;       // t: a pixel when it was drawn
      if (it.key !== key) { it.key = key; it.line = core.qcSimplify(core.qcSmooth(it.p, sm / 100, 3 * t), 0.15 * t); }
      return it.line;
    }
    if (it.k === 'brush') return core.qcSimplify(it.p, 0.02 * it.w);
    return it.p;
  }
  const qcShape = function (it) { return it.k === 'brush' ? it.p.length > 0 : it.closed ? it.p.length > 2 && Math.abs(core.qcArea(it.p)) > 1e-9 : it.p.length > 1; };
  const qcIsOpen = function (l) { return l.some(function (it) { return !qcSweep(it.k) && !it.closed; }); };
  // circle around all visible bodies, in the plane of the view
  function qcCircle() {
    const bb = unionBox(visibleBodies(), true), d = V.sub(boxCenter(bb), QC.V.o), R = QC.V.R;
    return { c: [R[0] * d[0] + R[1] * d[1] + R[2] * d[2], R[3] * d[0] + R[4] * d[1] + R[5] * d[2]], r: 3 * V.len(V.sub(bb.max, bb.min)) + qcTiny(10) };
  }
  function qcContours(l) {                                   // closed outlines, all turning the same way; what they cover together is "inside"
    const O = [];
    for (const it of l) {
      if (!qcShape(it)) continue; const p = qcLine(it);
      if (it.k === 'brush') { for (const c of core.qcStroke(p, it.w)) O.push(c); continue; }
      if (it.closed || it.k === 'rect' || it.k === 'lasso') { O.push(p); continue; }
      if (!visibleBodies().length) continue;
      const c = qcCircle(); O.push(core.qcKnife(p, c.c, c.r, QC.flip));
    }
    return O.map(function (c) { return core.qcArea(c) < 0 ? c.slice().reverse() : c; });
  }
  // ---------- the cut ----------
  // in the Manifold worker (feat.js) and on the page: q = { mesh, contours, F: body -> view, B: view -> body, z: [from, to], depth }
  function qcSolid(w, q, toM, keep) {
    const cs = keep(w.CrossSection.ofPolygons(q.contours, 'NonZero')), clean = cs.toPolygons(); if (!q.mesh) return { contours: clean };
    const A = toM(q.mesh), prism = function (z0, z1) { return keep(keep(keep(cs.extrude(z1 - z0)).translate([0, 0, z0])).transform(q.B)); };
    const mesh = function (s) {
      const o = s.getMesh(), n = o.numProp, V0 = o.vertProperties, nv = V0.length / n, P = new Float32Array(3 * nv);
      for (let i = 0; i < nv; i++) { P[3 * i] = V0[n * i]; P[3 * i + 1] = V0[n * i + 1]; P[3 * i + 2] = V0[n * i + 2]; }
      return { positions: P, indices: new Uint32Array(o.triVerts), volume: s.volume() };
    };
    const cut = function (z0) { const r = A.split(prism(z0, q.z[1])); keep(r[0]); keep(r[1]); return r; };
    let r = cut(q.z[0]);
    if (q.depth > 0 && !r[0].isEmpty()) { const top = keep(r[0].transform(q.F)).boundingBox().max[2]; if (top - q.depth > q.z[0]) r = cut(top - q.depth); }
    return { in: mesh(r[0]), out: mesh(r[1]) };
  }
  async function qcManifold(q) {
    const wk = mfWorker();
    if (wk) {
      const m = await new Promise(function (res) { const id = mfSeq++; mfJobs[id] = res; wk.postMessage({ id: id, qc: q }); });
      if (m.r) { mfUsedW = true; return m.r; }
      if (!m.init) { if (m.mf) throw MF_ERR(); throw new Error(m.err); }
      mfWok = false; mfW = null;
    }
    return withMF(function (w, toM, fromM, keep) { return qcSolid(w, q, toM, keep); });
  }
  function qcTargets() { const s = selBodies().filter(function (b) { return b.visible && !b.geo.walls; }); return s.length ? s : visibleBodies().filter(function (b) { return !b.geo.walls; }); }
  async function qcCut() {
    if (blocked() || !QC.V) return;
    const l = qcAll().filter(qcShape); if (!l.length) { flash(L('Hãy quét hoặc vẽ biên dạng trước', 'Sweep or draw an outline first')); return; }
    let cont = qcContours(l); const all = qcTargets(), op = $('qcOp').value, depth = $('qcThru').checked ? 0 : smNum('qcDep', 0.001, 1e6, 5), R = QC.V.R, o = QC.V.o;
    const W0 = [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, -(R[0] * o[0] + R[1] * o[1] + R[2] * o[2]), -(R[3] * o[0] + R[4] * o[1] + R[5] * o[2]), -(R[6] * o[0] + R[7] * o[1] + R[8] * o[2]), 1];   // world -> view
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const c of cont) for (const p of c) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    // only bodies whose box comes under the outline
    const jobs = [];
    for (const b of all) {
      const F = M.mul(W0, dispMatrix(b)), g = b.geo, bb = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
      for (let k = 0; k < 8; k++) { const p = M.point(F, [k & 1 ? g.max[0] : g.min[0], k & 2 ? g.max[1] : g.min[1], k & 4 ? g.max[2] : g.min[2]]); for (let c = 0; c < 3; c++) { bb[c][0] = Math.min(bb[c][0], p[c]); bb[c][1] = Math.max(bb[c][1], p[c]); } }
      if (g.indices.length && bb[0][0] < x1 && bb[0][1] > x0 && bb[1][0] < y1 && bb[1][1] > y0) jobs.push({ b: b, F: F, z: bb[2] });
    }
    const free = new Set(lockSkip(jobs.map(function (j) { return j.b; }))), list = jobs.filter(function (j) { return free.has(j.b); });
    if (!list.length) { if (!jobs.length) flash(L('Biên dạng không chạm body nào', 'The outline does not touch a body')); if (QC.auto) qcClear(); return; }
    showError(null); setBusy(true, 'Quick cut...');
    const out = [], t0 = performance.now(); let open = 0, whole = 0, cad = 0;
    try {
      await busyPaint();
      try { cont = (await qcManifold({ contours: cont })).contours; } catch (e) { console.warn('Quick cut:', e.message || e); }
      for (let i = 0; i < list.length; i++) {
        const j = list[i], g = j.b.geo, mesh = { positions: g.positions, indices: g.indices }, m = 1 + 0.01 * (j.z[1] - j.z[0]); let r = null;
        if (!g.surf) try { r = await qcManifold({ mesh: mesh, contours: cont, F: j.F, B: M.inv(j.F), z: [j.z[0] - m, j.z[1] + m], depth: depth }); } catch (e) { r = null; }
        if (!r) { r = await run('qcTrim', { mesh: mesh, contours: cont, F: j.F, depth: depth }, function (p) { setProgress((i + p) / list.length); }); r.open = !g.surf; }
        setProgress((i + 1) / list.length);
        if (!r.in.indices.length) continue;                  // beside the body
        if (!r.out.indices.length) { if (op !== 'in') whole++; continue; }
        if (r.open) open++; if (j.b.solid || g.step || g.brep) cad++;
        out.push({ b: j.b, r: r, surf: g.surf });
      }
    } catch (e) { setBusy(false); showError(e); return; }
    setBusy(false);
    if (!out.length) {
      flash(whole ? L('Biên dạng trùm hết body: không cắt gì', 'The outline covers the whole body: nothing was cut') : op === 'in' ? L('Không có gì phải cắt', 'There is nothing to cut') : L('Biên dạng không chạm body nào', 'The outline does not touch a body'));
      if (QC.auto) qcClear(); return;
    }
    pushUndo();
    for (const x of out) {
      const b = x.b, mk = function (m) { const g = makeGeo(m.positions, m.indices); if (x.surf) g.surf = true; return g; };
      setGeo(b, mk(op === 'in' ? x.r.in : x.r.out)); b.orig = b.geo;
      if (op === 'split') { const nb = addBody(b.name + '_cut', mk(x.r.in), { matrix: b.matrix, matrix0: b.matrix0, material: b.material, density: b.density, noDrw: b.noDrw, index: S.bodies.indexOf(b) + 1 }); if (S.sel.has(b)) S.sel.add(nb); }
    }
    qcClear(true); geomChanged();
    QC.note = L('Đã cắt ', 'Cut ') + '<b>' + out.length + '</b> body · ' + f2((performance.now() - t0) / 1000, 1) + L(' giây', ' s') +
      (open ? '<br>' + L(open + ' mesh hở hoặc lỗi: mép cắt để hở, dùng Vá lưới để bịt', open + ' open or faulty mesh(es): the cut is left open, close it with Repair') : '') +
      (cad ? '<br>' + L(cad + ' khối CAD nay là mesh', cad + ' CAD solid(s) are now meshes') : '');
    qcShow();
    flash('Quick cut: ' + out.length + ' body' + (open ? L(' · mép cắt để hở', ' · the cut is left open') : ''));
  }
  const qcGo = function (auto) { QC.auto = !!auto; qcCut().catch(function (e) { setBusy(false); showError(e); }); };
  // ---------- panel ----------
  function qcShow() {
    const m = QC.mode, l = qcAll(), any = l.some(qcShape), dim = function (id, on) { $(id).style.opacity = on ? 1 : 0.45; };
    document.querySelectorAll('#qctSec .qcm').forEach(function (b) { b.classList.toggle('on', b.dataset.m === m); });
    dim('qcBrRow', m === 'brush'); dim('qcSmRow', m === 'lasso'); dim('qcSegRow', m === 'spline'); dim('qcDepRow', !$('qcThru').checked);
    $('qcRun').disabled = !any; $('qcDel').disabled = !l.length; $('qcBack').disabled = !l.length; $('qcFlip').disabled = !qcIsOpen(l.filter(qcShape));
    $('qcRes').innerHTML = QC.note; dirty = true;
  }
  function qcBack() {                                        // the last point, or the last sweep, away
    if (QC.cur) { if (QC.cur.closed) QC.cur.closed = false; else QC.cur.p.pop(); QC.cur.done = false; if (!QC.cur.p.length) QC.cur = null; } else QC.items.pop();
    qcShow();
  }
  function qcRange() {                                       // the depth slider reaches through the bodies at hand
    const l = qcTargets(); if (!l.length) return; const bb = unionBox(l, false), d = V.len(V.sub(bb.max, bb.min)), g = Math.pow(10, Math.floor(Math.log10(d))), r = $('qcDepR');
    r.max = Math.max(Math.ceil(d / g) * g, smNum('qcDep', 0, 1e6, 5)); r.min = r.step = +(g / 100).toPrecision(1); r.value = $('qcDep').value;
  }
  [['qcPxR', 'qcPx'], ['qcSmR', 'qcSm'], ['qcSegR', 'qcSeg'], ['qcDepR', 'qcDep']].forEach(function (p) {
    const r = $(p[0]), n = $(p[1]), f = function () { if (p[1] === 'qcDep') $('qcThru').checked = false; QC.note = ''; qcShow(); };
    r.addEventListener('input', function () { n.value = r.value; f(); });
    n.addEventListener('input', function () { r.value = n.value; f(); });
  });
  document.querySelectorAll('#qctSec .qcm').forEach(function (b) { b.addEventListener('click', function () { qcSet(QC.mode === b.dataset.m ? null : b.dataset.m); b.blur(); }); });
  ['qcThru', 'qcOp', 'qcLock', 'qcAuto'].forEach(function (id) { $(id).addEventListener('change', function () { this.blur(); qcShow(); }); });
  $('qcFlip').addEventListener('click', function () { QC.flip = !QC.flip; dirty = true; this.blur(); });
  $('qcDel').addEventListener('click', function () { qcClear(); this.blur(); });
  $('qcBack').addEventListener('click', function () { qcBack(); this.blur(); });
  $('qcRun').addEventListener('click', function () { this.blur(); qcGo(false); });
  $('qcNorm').addEventListener('click', function () { this.blur(); if (qcAll().length) qcClear(); $('bNormal').click(); });
  new MutationObserver(function () { if ($('pop_qct').classList.contains('on')) { qcRange(); QC.note = ''; qcShow(); } else qcSet(null); }).observe($('pop_qct'), { attributes: true, attributeFilter: ['class'] });
  // before every frame: the view stays the one that was drawn on
  function qcSync() {
    if (!QC.mode) return;
    if (!qcOpen()) { if (qcAll().length) qcClear(); return; }
    const same = QC.V.R.every(function (v, i) { return Math.abs(v - mainCam.R[i]) < 1e-9; });
    if (!same) {
      if (qcAll().length && $('qcLock').checked && QC.cam) { mainCam.R = QC.cam.R.slice(); mainCam.target = QC.cam.t.slice(); mainCam.zoom = QC.cam.z; flash(L('Góc nhìn đang khóa theo biên dạng: cắt, xoá nét hoặc tắt Khóa góc nhìn trước', 'The view is locked to the outline: cut, clear it or turn Lock view off first')); }
      else { if (qcAll().length) qcClear(); qcView(); }
    }
    QC.cam = { R: mainCam.R.slice(), t: mainCam.target.slice(), z: mainCam.zoom };
  }
  // ---------- mouse ----------
  function qcSnap(p, from, on) {                              // Shift: steps of 15 degrees
    if (!on || !from) return p; const a = qcScr(from), dx = p[0] - a[0], dy = p[1] - a[1], s = Math.PI / 12, w = Math.round(Math.atan2(dy, dx) / s) * s, l = dx * Math.cos(w) + dy * Math.sin(w);
    return [a[0] + l * Math.cos(w), a[1] + l * Math.sin(w)];
  }
  function qcNear(p) { const c = QC.cur; if (c) for (let i = c.p.length - 1; i >= 0; i--) { const q = qcScr(c.p[i]); if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 9) return i; } return -1; }
  const qcEat = function (e) { e.stopImmediatePropagation(); e.preventDefault(); };
  canvas.addEventListener('pointerdown', function (e) {
    if (!qcLive()) return;
    const p = evPos(e);
    if (e.button === 2 && ($('qcLock').checked || QC.drag)) {   // the view must not turn: the right button moves it
      qcEat(e); closeMenu(); if (QC.drag) return; try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* pointer gone */ }
      drag = { type: 'pan', x: p[0], y: p[1], x0: p[0], y0: p[1], cam: mainCam, qc: true }; return;
    }
    if (e.button !== 0) return;
    qcEat(e); closeMenu(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* pointer gone */ }
    const m = QC.mode, q = qcTo(p[0], p[1]); QC.note = '';
    if (qcSweep(m)) {
      if (qcIsOpen(QC.items)) QC.items = [];
      QC.cur = { k: m, p: [q], closed: m !== 'brush', u: qcTiny(1), w: qcTiny(smNum('qcPx', 1, 1000, 20)) }; QC.drag = { k: m, last: p }; qcShow(); return;
    }
    const c = QC.cur, i = qcNear(p);
    if (c && i >= 0) {
      if (e.altKey) { c.p.splice(i, 1); if (c.p.length < 3) c.closed = false; if (!c.p.length) QC.cur = null; qcShow(); return; }
      QC.drag = { k: 'pt', i: i, p0: p, close: i === 0 && !c.closed && !c.done && c.p.length > 2 }; return;
    }
    if (c && (c.closed || c.done)) { if (c.closed) QC.items.push(c); QC.cur = null; }      // a further outline
    if (!QC.cur) { if (qcIsOpen(QC.items)) QC.items = []; QC.cur = { k: m, p: [], closed: false }; }
    const s = QC.cur.p, sp = qcSnap(p, s[s.length - 1], e.shiftKey); s.push(qcTo(sp[0], sp[1]));
    QC.drag = { k: 'pt', i: s.length - 1, p0: p, first: s.length === 1 }; qcShow();
  }, true);
  canvas.addEventListener('pointermove', function (e) {
    if (!qcLive()) { if (QC.at) { QC.at = null; dirty = true; } return; }
    const p = evPos(e), d = QC.drag; QC.shift = e.shiftKey; QC.at = p; dirty = true;
    if (drag) return;                                        // the view is being moved
    e.stopImmediatePropagation(); canvas.style.cursor = !d && QC.cur && !qcSweep(QC.mode) && qcNear(p) >= 0 ? 'grab' : 'crosshair';
    if (!d) return;
    const c = QC.cur; if (!c) return;
    if (d.k === 'rect') {
      let q = p; const a = qcScr(c.p[0]); if (e.shiftKey) { const s = Math.max(Math.abs(p[0] - a[0]), Math.abs(p[1] - a[1])); q = [a[0] + (p[0] < a[0] ? -s : s), a[1] + (p[1] < a[1] ? -s : s)]; }
      c.p = [c.p[0], qcTo(q[0], a[1]), qcTo(q[0], q[1]), qcTo(a[0], q[1])];
    } else if (d.k === 'lasso' || d.k === 'brush') {
      for (const ev of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) { const x = evPos(ev); if (Math.hypot(x[0] - d.last[0], x[1] - d.last[1]) >= 1.5) { d.last = x; c.p.push(qcTo(x[0], x[1])); } }
    } else {
      if (!d.moved && Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]) < 4) return;
      d.moved = true;
      if (d.first) { c.p.push(c.p[0]); d.i = 1; d.first = false; }     // pressed and pulled: a line in one go
      const s = qcSnap(p, c.p[d.i - 1] || c.p[d.i + 1], e.shiftKey); c.p[d.i] = qcTo(s[0], s[1]); qcShow();
    }
  }, true);
  window.addEventListener('pointerup', function (e) {
    const d = QC.drag; if (!d || e.button !== 0) return; QC.drag = null;
    const c = QC.cur; if (!c) return;
    if (d.k === 'pt') { if (d.close && !d.moved) c.closed = c.done = true; qcShow(); return; }
    QC.cur = null; const xs = c.p.map(function (p) { return p[0]; }), ys = c.p.map(function (p) { return p[1]; }), t = qcTiny(3);
    if (qcShape(c) && (c.k === 'brush' || (Math.max.apply(null, xs) - Math.min.apply(null, xs) > t && Math.max.apply(null, ys) - Math.min.apply(null, ys) > t))) { QC.items.push(c); qcShow(); if ($('qcAuto').checked) qcGo(true); }
    else qcShow();
  });
  // a right click (not a pull) or a double click ends the profile
  canvas.addEventListener('pointerup', function (e) {
    if (!drag || !drag.qc || e.button !== 2) return; const p = evPos(e); if (Math.hypot(p[0] - drag.x0, p[1] - drag.y0) < 4 && QC.cur) { QC.cur.done = true; qcShow(); }
  }, true);
  canvas.addEventListener('dblclick', function (e) { if (!qcLive()) return; qcEat(e); if (QC.cur && QC.cur.p.length > 1) { QC.cur.done = true; qcShow(); } }, true);
  window.addEventListener('pointercancel', function () { if (QC.drag) { if (qcSweep(QC.drag.k)) QC.cur = null; QC.drag = null; qcShow(); } });
  canvas.addEventListener('pointerleave', function () { if (QC.at) { QC.at = null; dirty = true; } });
  window.addEventListener('keydown', function (e) {
    if (!qcLive()) return; const t = e.target || {}; if (/TEXTAREA|SELECT/.test(t.tagName || '') || (t.tagName === 'INPUT' && t.type !== 'range' && t.type !== 'checkbox')) return;
    const l = qcAll().length;
    if (e.key === 'Escape') { qcEat(e); if (l) qcClear(); else qcSet(null); }
    else if (e.key === 'Enter' && l) { qcEat(e); if (!QC.drag) qcGo(false); }
    else if (l && (e.key === 'Backspace' || e.key === 'Delete' || ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ'))) { qcEat(e); if (!QC.drag) qcBack(); }
  }, true);
  // ---------- picture ----------
  function qcPath(g, P, closed) { g.beginPath(); P.forEach(function (p, i) { const q = qcScr(p); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); if (closed) g.closePath(); }
  function drawQcut() {
    if (!QC.mode || !qcOpen() || S.tool !== 'select') return;
    const op = $('qcOp').value, l = qcAll(), c = QC.cur, live = qcLive();
    // what the cut takes away (red) or splits off (blue)
    if (l.some(qcShape)) {
      const dpr = window.devicePixelRatio || 1, cv = QC.tmp || (QC.tmp = document.createElement('canvas')), w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const g = cv.getContext('2d'), col = op === 'split' ? '#2f9bff' : '#ff3b30'; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = g.strokeStyle = col; g.lineCap = g.lineJoin = 'round';
      for (const it of l) {
        if (!qcShape(it)) continue;
        if (it.k === 'brush') { g.lineWidth = 2 * it.w / qcTiny(1); const p = it.p.length > 1 ? it.p : [it.p[0], it.p[0]]; qcPath(g, p); g.stroke(); }
        else for (const k of qcContours([it])) { qcPath(g, k, true); g.fill('nonzero'); }
      }
      if (op === 'in') { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-out'; g.fillRect(0, 0, w, h); }
      ctx.globalAlpha = 0.28; ctx.drawImage(cv, 0, 0, W, H); ctx.globalAlpha = 1;
    }
    ctx.setLineDash([]); ctx.lineWidth = 2; ctx.strokeStyle = '#ffd23f'; ctx.lineJoin = 'round';
    for (const it of l) if (it.k !== 'brush' && it.p.length > 1) { qcPath(ctx, qcLine(it), it.closed); ctx.stroke(); }
    if (c && !qcSweep(c.k)) {
      if (live && QC.at && !QC.drag && !drag && !c.closed && !c.done) {     // to the mouse
        const s = c.p[c.p.length - 1], q = qcNear(QC.at) === 0 && c.p.length > 2 ? c.p[0] : (function () { const x = qcSnap(QC.at, s, QC.shift); return qcTo(x[0], x[1]); })(), t = c.k === 'spline' && c.p.length > 1 ? core.qcSpline(c.p.concat([q]), false, 16).slice(-17) : [s, q];
        ctx.setLineDash([6, 4]); ctx.lineWidth = 1.4; qcPath(ctx, t); ctx.stroke(); ctx.setLineDash([]);
        const a = qcScr(s), b = qcScr(q); if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 40) label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, f2(Math.hypot(q[0] - s[0], q[1] - s[1])) + ' mm', '#ffe9a0');
      }
      c.p.forEach(function (p, i) { const q = qcScr(p); dot2(q, '#14181d', 5.5); dot2(q, i ? '#ffd23f' : '#ffffff', 3.8); });
    }
    if (live && QC.mode === 'brush' && QC.at && !drag) { ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(QC.at[0], QC.at[1], smNum('qcPx', 1, 1000, 20), 0, 7); ctx.stroke(); }
  }
  qcShow();
