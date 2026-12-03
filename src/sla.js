  // ================= SLA build plate: orient every body for a resin printer and spread them out from the plate centre =================
  // Plate: origin at the world origin, printing on the XY plane over +X 0..W, +Y 0..D. The recoater blade lies along X and travels along Y.
  // Orientation: the longest extent goes up (Z), the middle one along the blade travel (Y), the thinnest across the blade (X),
  // so each layer meets the blade over as little width as possible, edge-on (about 90°).
  S.sla = { last: null, armed: true };
  const slaNum = function (id, d) { const v = parseFloat($(id).value); return isFinite(v) ? v : d; };
  function slaOpt() {
    return { W: Math.max(10, slaNum('slaW', 450)), D: Math.max(10, slaNum('slaD', 450)), lift: Math.max(0, slaNum('slaLift', 5)), margin: Math.max(0, slaNum('slaMargin', 30)), gap: Math.max(0, slaNum('slaGap', 10)), spread: Math.max(0, Math.min(100, slaNum('slaSpread', 30))),
      tilt: $('slaTiltOn').checked ? Math.max(10, Math.min(45, slaNum('slaTilt', 15))) : 0, guard: $('slaGuardOn').checked, gx: Math.max(0.5, slaNum('slaGX', 20)), gy: Math.max(0.5, slaNum('slaGY', 20)), gt: Math.max(0.2, slaNum('slaGT', 2)), gd: Math.max(0, slaNum('slaGD', 30)) };
  }
  // world vertices of a body, thinned out for very large meshes
  function slaVerts(b, maxN) {
    const P = b.geo.positions, m = b.matrix, n = P.length / 3, step = Math.max(1, Math.ceil(n / (maxN || 200000))), o = [];
    for (let i = 0; i < n; i += step) { const k = i * 3; o.push(M.point(m, [P[k], P[k + 1], P[k + 2]])); }
    return o;
  }
  // area-weighted centroid and covariance of the surface
  function slaMoments(b) {
    const P = b.geo.positions, I = b.geo.indices, m = b.matrix, nt = I.length / 3, step = Math.max(1, Math.ceil(nt / 200000));
    let A = 0; const c = [0, 0, 0], C = [0, 0, 0, 0, 0, 0];
    const tri = [];
    for (let t = 0; t < nt; t += step) {
      const a = M.point(m, [P[I[t * 3] * 3], P[I[t * 3] * 3 + 1], P[I[t * 3] * 3 + 2]]), bb = M.point(m, [P[I[t * 3 + 1] * 3], P[I[t * 3 + 1] * 3 + 1], P[I[t * 3 + 1] * 3 + 2]]), cc = M.point(m, [P[I[t * 3 + 2] * 3], P[I[t * 3 + 2] * 3 + 1], P[I[t * 3 + 2] * 3 + 2]]);
      const ar = 0.5 * V.len(V.cross(V.sub(bb, a), V.sub(cc, a))); if (!(ar > 0)) continue;
      const g = [(a[0] + bb[0] + cc[0]) / 3, (a[1] + bb[1] + cc[1]) / 3, (a[2] + bb[2] + cc[2]) / 3];
      tri.push([g, ar]); A += ar; c[0] += g[0] * ar; c[1] += g[1] * ar; c[2] += g[2] * ar;
    }
    if (!(A > 0)) return null;
    c[0] /= A; c[1] /= A; c[2] /= A;
    for (const q of tri) { const d = V.sub(q[0], c), w = q[1]; C[0] += w * d[0] * d[0]; C[1] += w * d[1] * d[1]; C[2] += w * d[2] * d[2]; C[3] += w * d[0] * d[1]; C[4] += w * d[0] * d[2]; C[5] += w * d[1] * d[2]; }
    return { c: c, C: [[C[0], C[3], C[4]], [C[3], C[1], C[5]], [C[4], C[5], C[2]]] };
  }
  // eigenvectors of a symmetric 3x3 matrix (Jacobi), as orthonormal columns
  function slaEig(A0) {
    const A = A0.map(function (r) { return r.slice(); }), Vm = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let it = 0; it < 50; it++) {
      let p = 0, q = 1;
      if (Math.abs(A[0][2]) > Math.abs(A[p][q])) { p = 0; q = 2; }
      if (Math.abs(A[1][2]) > Math.abs(A[p][q])) { p = 1; q = 2; }
      if (Math.abs(A[p][q]) < 1e-14 * (Math.abs(A[0][0]) + Math.abs(A[1][1]) + Math.abs(A[2][2]) + 1e-300)) break;
      const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(th), s = Math.sin(th);
      for (let k = 0; k < 3; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = Vm[k][p], vkq = Vm[k][q]; Vm[k][p] = c * vkp - s * vkq; Vm[k][q] = s * vkp + c * vkq; }
    }
    return [0, 1, 2].map(function (j) { return { v: [Vm[0][j], Vm[1][j], Vm[2][j]], l: A[j][j] }; });
  }
  function slaHull2(pts) {                                  // convex hull (monotone chain) of [x, y] points
    const p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (p.length < 3) return p;
    const cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }, lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    lo.pop(); up.pop(); return lo.concat(up);
  }
  // angle of the smallest-area rectangle around 2D points (a side lies on a hull edge)
  function slaMinRect(pts) {
    const h = slaHull2(pts);
    let best = { a: 0, area: Infinity };
    for (let i = 0; i < h.length; i++) {
      const p = h[i], q = h[(i + 1) % h.length], ang = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(ang), s = Math.sin(ang);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const r of h) { const x = r[0] * c + r[1] * s, y = -r[0] * s + r[1] * c; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const ar = (x1 - x0) * (y1 - y0);
      if (ar < best.area) best = { a: ang, area: ar };
    }
    return best.a;
  }
  // a tight box frame: PCA start, then the smallest rectangle in each pair of axes, twice round
  function slaFrame(pts, mom) {
    let ax = slaEig(mom.C).sort(function (a, b) { return b.l - a.l; }).map(function (e) { return V.norm(e.v); });
    ax[2] = V.norm(V.cross(ax[0], ax[1])); ax[1] = V.cross(ax[2], ax[0]);
    const pairs = [[1, 2], [0, 1], [0, 2]];
    for (let it = 0; it < 2; it++) for (const pr of pairs) {
      const u = ax[pr[0]], v = ax[pr[1]], d = pts.map(function (p) { return [V.dot(p, u), V.dot(p, v)]; });
      const a = slaMinRect(d), c = Math.cos(a), s = Math.sin(a);
      ax[pr[0]] = V.norm(V.add(V.mul(u, c), V.mul(v, s))); ax[pr[1]] = V.norm(V.add(V.mul(u, -s), V.mul(v, c)));
    }
    return ax;
  }
  // the rotation (about the body's centre) that puts the body upright for the plate
  function slaOrientMatrix(b) {
    const mom = slaMoments(b); if (!mom) return null;
    const pts = slaVerts(b, 120000), ax = slaFrame(pts, mom);
    const ext = ax.map(function (a) { let lo = Infinity, hi = -Infinity; for (const p of pts) { const t = V.dot(p, a); if (t < lo) lo = t; if (t > hi) hi = t; } return { a: a, lo: lo, hi: hi, e: hi - lo }; });
    ext.sort(function (p, q) { return p.e - q.e; });           // thin → X, middle → Y, long → Z
    let X = ext[0].a.slice(), Y = ext[1].a.slice(), Z = ext[2].a.slice();
    if (V.dot(V.cross(X, Y), Z) < 0) X = V.mul(X, -1);
    // heavier end down: put the side with more surface towards the plate
    const zc = V.dot(mom.c, Z), zm = (ext[2].lo + ext[2].hi) / 2;
    if (zc > zm + 1e-9 * (ext[2].e + 1)) { Z = V.mul(Z, -1); X = V.mul(X, -1); }
    const R = [X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, 0, 0, 0, 1];   // rows X, Y, Z
    const tilt = slaOpt().tilt;                              // lean about X: the thin side stays across the blade, big faces no longer lie flat
    return M.about(mom.c, tilt ? M.mul(M.rot([1, 0, 0], -tilt * Math.PI / 180), R) : R);
  }
  // rows along X: small parts first, a row is filled across X before the next one starts (further along Y); parts of the same size stay in the same row.
  // The whole block is then centred on the plate. Items {w, d, h} → {x, y} (min corners).
  function slaRows(items, gap, o) {
    const aw = o.W - 2 * o.margin, ad = o.D - 2 * o.margin, res = o.guard ? 2 * (o.gd + o.gy) : 0;
    const vol = function (it) { return Math.max(1e-9, it.w * it.d * it.h); };
    const ord = items.map(function (it, i) { return i; }).sort(function (a, b) { return vol(items[a]) - vol(items[b]) || items[a].d - items[b].d; });
    const groups = [];
    for (const i of ord) { const g = groups[groups.length - 1]; if (g && vol(items[i]) <= vol(items[g[0]]) * 1.03) g.push(i); else groups.push([i]); }
    const pos = new Array(items.length), rows = [];
    let row = null;
    const newRow = function () { const y = rows.length ? rows[rows.length - 1].y + rows[rows.length - 1].d + gap : 0; row = { y: y, x: 0, d: 0, n: 0 }; rows.push(row); };
    const groupW = function (g) { return g.reduce(function (s, i) { return s + items[i].w; }, 0) + gap * (g.length - 1); };
    for (const g of groups) {
      if (row && row.n && row.x + groupW(g) > aw + 1e-9 && groupW(g) <= aw + 1e-9) newRow();   // keep a same-size group together when it fits in a fresh row
      for (const i of g) {
        const it = items[i];
        if (!row || (row.n && row.x + it.w > aw + 1e-9)) newRow();
        pos[i] = [row.x, row.y]; row.x += it.w + gap; row.n++; row.d = Math.max(row.d, it.d);
      }
    }
    const W = Math.max.apply(null, items.map(function (it, i) { return pos[i][0] + it.w; })), Hh = rows.length ? rows[rows.length - 1].y + rows[rows.length - 1].d : 0;
    const ox = o.W / 2 - W / 2, oy = o.D / 2 - Hh / 2;
    for (const p of pos) { p[0] += ox; p[1] += oy; }
    const wide = items.some(function (it) { return it.w > aw + 1e-9; });
    return { pos: pos, W: W, H: Hh, fits: !wide && W <= aw + 1e-9 && Hh + res <= ad + 1e-9 };
  }
  // spread 0..100 % goes from the smallest gap to the largest one that still fits on the plate
  function slaLayout(items, o) {
    const ok = slaRows(items, o.gap, o).fits;
    let gmax = o.gap;
    if (ok) { let lo = o.gap, hi = o.gap + Math.max(o.W, o.D); for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (slaRows(items, mid, o).fits) lo = mid; else hi = mid; } gmax = lo; }
    const g = o.gap + (gmax - o.gap) * o.spread / 100, L1 = slaRows(items, g, o);
    return { pos: L1.pos, gap: g, fits: ok, W: L1.W, H: L1.H };
  }
  // ---------- the two guard blocks: always the outermost parts along the blade travel (one at each end), as tall as the tallest part ----------
  const slaIsGuard = function (b) { return /^SLA_guard_[12]$/.test(b.name); };
  function slaBoxGeo(sx, sy, sz) {
    const P = new Float32Array([0, 0, 0, sx, 0, 0, sx, sy, 0, 0, sy, 0, 0, 0, sz, sx, 0, sz, sx, sy, sz, 0, sy, sz]);
    const I = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
    return makeGeo(P, I);
  }
  function slaGuards() {
    const old = S.bodies.filter(slaIsGuard), o = slaOpt();
    for (const b of old) removeBody(b);
    if (!o.guard) return null;
    const last = (S.sla.last || []).filter(function (b) { return S.bodies.indexOf(b) >= 0 && b.visible; });
    const parts = last.length ? last : slaBodies(); if (!parts.length) return null;
    const bb = parts.map(tightBox);
    const y0 = Math.min.apply(null, bb.map(function (t) { return t.min[1]; })), y1 = Math.max.apply(null, bb.map(function (t) { return t.max[1]; })), h = Math.max.apply(null, bb.map(function (t) { return t.max[2]; }));
    if (!(h > 0)) return null;
    const z0 = Math.max(0, h - o.gt), out = [];
    [[o.W - o.margin - o.gx, y0 - o.gd - o.gy], [o.margin, y1 + o.gd]].forEach(function (p, i) {
      out.push(addBody('SLA_guard_' + (i + 1), slaBoxGeo(o.gx, o.gy, h - z0), { matrix: M.trans([p[0], p[1], z0]), color: [235, 120, 60] }));
    });
    return out;
  }
  // ---------- the 3D print table ----------
  S.sla.table = false;
  try { S.sla.table = localStorage.getItem('mx.slaTable') === '1'; } catch (e) { }
  function slaTableUI() { $('bSlaTable').classList.toggle('on', S.sla.table); dirty = true; }
  $('bSlaTable').addEventListener('click', function () { S.sla.table = !S.sla.table; try { localStorage.setItem('mx.slaTable', S.sla.table ? '1' : '0'); } catch (e) { } slaTableUI(); });
  slaTableUI();
  // the panel floats over the 3D view: drag it by its title, default at the left
  (function () {
    const p = $('pop_sla'), hd = p.querySelector('.pophd');
    $('tpop').parentNode.appendChild(p);
    try { const s = JSON.parse(localStorage.getItem('mx.slaPop') || 'null'); if (s) { p.style.left = s.l; p.style.top = s.t; } } catch (e) { }
    let dr = null;
    hd.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || e.target.closest('button')) return; e.preventDefault(); e.stopPropagation();
      dr = { x: e.clientX, y: e.clientY, l: p.offsetLeft, t: p.offsetTop, w: p.offsetWidth };
    });
    window.addEventListener('mousemove', function (e) {
      if (!dr) return;
      const par = p.offsetParent, W = par ? par.clientWidth : innerWidth, H = par ? par.clientHeight : innerHeight;
      p.style.left = Math.max(0, Math.min(W - dr.w - 2, dr.l + e.clientX - dr.x)) + 'px';
      p.style.top = Math.max(0, Math.min(H - 30, dr.t + e.clientY - dr.y)) + 'px';
    });
    window.addEventListener('mouseup', function () { if (dr) { dr = null; try { localStorage.setItem('mx.slaPop', JSON.stringify({ l: p.style.left, t: p.style.top })); } catch (e) { } } });
    hd.addEventListener('dblclick', function (e) { if (e.target.closest('button')) return; p.style.left = ''; p.style.top = ''; try { localStorage.removeItem('mx.slaPop'); } catch (er) { } });
  })();
  // ---------- the SLA panel is a temporary workspace ----------
  // Opening it remembers where every body is (and the undo history); inside, bodies may be oriented, laid out and moved
  // anywhere. Closing it puts every body back where it was, removes the guard blocks and drops the undo steps made
  // inside, so the model is exactly as before the panel was opened.
  S.sla.env = null;
  function slaEnter() {
    if (S.sla.env) return;
    const pos = new Map();
    for (const b of S.bodies) if (!slaIsAux(b)) pos.set(b.id, { matrix: b.matrix.slice(), matrix0: b.matrix0.slice(), off: (b.off || [0, 0, 0]).slice() });
    S.sla.env = { pos: pos, undo: hist.undo.slice(), redo: hist.redo.slice(), cam: { R: mainCam.R.slice(), t: mainCam.target.slice(), z: mainCam.zoom, c: mainCam.center.slice(), r: mainCam.radius } };
    S.sla.last = null; S.sla.armed = true;
    $('slaRes').textContent = '';
    { const o = slaOpt(); let zt = 10; for (const b of S.bodies) if (b.visible) zt = Math.max(zt, tightBox(b).max[2]); fitCam(mainCam, { min: [-10, -16, 0], max: [o.W + 10, o.D + 10, zt] }); }
    dirty = true;
  }
  function slaLeave() {
    const env = S.sla.env; if (!env) return;
    S.sla.env = null;
    for (const b of S.bodies.filter(slaIsAux)) removeBody(b);
    const moved = [];
    for (const b of S.bodies) {
      const q = env.pos.get(b.id); if (!q) continue;
      b.matrix = q.matrix.slice(); b.matrix0 = q.matrix0.slice(); b.off = q.off.slice(); moved.push(b);
    }
    hist.undo.length = 0; Array.prototype.push.apply(hist.undo, env.undo);
    hist.redo.length = 0; Array.prototype.push.apply(hist.redo, env.redo);
    updateHistBtns();
    S.sla.last = null; $('slaRes').textContent = '';
    if (S.tool === 'move' || S.tool === 'rotate') setTool('select');
    commitTransform(moved);
    mainCam.R = env.cam.R; mainCam.target = env.cam.t; mainCam.zoom = env.cam.z; mainCam.center = env.cam.c; mainCam.radius = env.cam.r;
    dirty = true;
  }
  new MutationObserver(function () { if ($('pop_sla').classList.contains('on')) slaEnter(); else slaLeave(); }).observe($('pop_sla'), { attributes: true, attributeFilter: ['class'] });
  // only the selected (ticked) bodies take part in the SLA plate tools
  function slaBodies() { return selBodies().filter(function (b) { return b.visible && !slaIsAux(b); }); }
  function slaApply(orient, undo) {
    if (blocked()) return;
    const list = slaBodies();
    if (!list.length) { flash(L('Hãy tick hoặc bấm chọn các body cần xếp lên bàn in', 'Tick or click the bodies to lay out on the plate')); return; }
    const o = slaOpt();
    setBusy(true, L('Đang xếp lên bàn in…', 'Laying out on the plate…'));
    setTimeout(function () {
      try {
        if (undo) pushUndo();
        slaClearSup();
        if (orient) for (const b of list) { const R = slaOrientMatrix(b); if (R) b.matrix = M.mul(R, b.matrix); }
        const items = list.map(function (b) { const t = tightBox(b); return { w: t.max[0] - t.min[0], d: t.max[1] - t.min[1], h: t.max[2] - t.min[2], t: t }; });
        const L1 = slaLayout(items, o);
        list.forEach(function (b, i) { const it = items[i]; b.matrix = M.mul(M.trans([L1.pos[i][0] - it.t.min[0], L1.pos[i][1] - it.t.min[1], o.lift - it.t.min[2]]), b.matrix); b.off = [0, 0, 0]; });
        S.sla.last = list; S.sla.gap = L1.gap;
        const gd = slaGuards() || [];
        commitTransform(list.concat(gd));
        { const c = mainCam.center, r = mainCam.radius, zt = Math.max.apply(null, list.map(function (b) { return tightBox(b).max[2]; })); fitCam(mainCam, { min: [-10, -16, 0], max: [o.W + 10, o.D + 10, zt] }); mainCam.center = c; mainCam.radius = r; }
        const hmax = Math.max.apply(null, list.map(function (b) { const t = tightBox(b); return t.max[2]; }));
        $('slaRes').textContent = (L1.fits ? L('Đã xếp ', 'Laid out ') + list.length + L(' body · khe ', ' bodies · gap ') + f2(L1.gap) + ' mm · ' + f2(L1.W) + ' × ' + f2(L1.H) + ' mm · ' + L('cao nhất ', 'tallest ') + f2(hmax) + ' mm'
          : L('Không đủ chỗ trên bàn ', 'Does not fit on the plate ') + o.W + ' × ' + o.D + L(' mm: khối xếp chiếm ', ' mm: the layout takes ') + f2(L1.W) + ' × ' + f2(L1.H) + ' mm');
        if (!L1.fits) flash(L('Các body không vừa bàn in, đã xếp sát nhất có thể', 'The bodies do not fit on the plate; packed as tight as possible'));
        dirty = true;
      } catch (e) { showError(e); }
      setBusy(false);
    }, 20);
  }
  // only move the last laid-out set (the spread slider)
  function slaRespread() {
    const list = (S.sla.last || []).filter(function (b) { return S.bodies.indexOf(b) >= 0; });
    if (!list.length) return;
    if (S.sla.armed) { pushUndo(); S.sla.armed = false; }
    slaClearSup();
    const o = slaOpt(), items = list.map(function (b) { const t = tightBox(b); return { w: t.max[0] - t.min[0], d: t.max[1] - t.min[1], h: t.max[2] - t.min[2], t: t }; }), L1 = slaLayout(items, o);
    list.forEach(function (b, i) { const it = items[i]; b.matrix = M.mul(M.trans([L1.pos[i][0] - it.t.min[0], L1.pos[i][1] - it.t.min[1], o.lift - it.t.min[2]]), b.matrix); });
    S.sla.gap = L1.gap; const gd = slaGuards() || [];
    commitTransform(list.concat(gd));
    $('slaRes').textContent = L('Khe ', 'Gap ') + f2(L1.gap) + ' mm · ' + f2(L1.W) + ' × ' + f2(L1.H) + ' mm';
  }
  // lift only the ticked bodies to the "lift off the plate" height
  function slaLiftSel() {
    if (blocked()) return;
    const list = selBodies().filter(function (b) { return !slaIsAux(b); });
    if (!list.length) { flash(L('Hãy tick hoặc bấm chọn body cần nâng', 'Tick or click the bodies to lift')); return; }
    const o = slaOpt();
    pushUndo();
    slaClearSup();
    for (const b of list) { const t = tightBox(b); b.matrix = M.mul(M.trans([0, 0, o.lift - t.min[2]]), b.matrix); }
    const gd = S.bodies.some(slaIsGuard) || o.guard ? slaGuards() || [] : [];
    commitTransform(list.concat(gd));
    $('slaRes').textContent = L('Đã đặt ', 'Set ') + list.length + L(' body cách bàn ', ' bodies at ') + f2(o.lift) + ' mm';
  }
  $('slaLiftSel').addEventListener('click', slaLiftSel);
  $('slaGuardOn').addEventListener('change', function () { if (blocked()) return; pushUndo(); const gd = slaGuards() || []; commitTransform(gd); dirty = true; });
  ['slaGX', 'slaGY', 'slaGT'].forEach(function (id) { $(id).addEventListener('change', function () { if (!$('slaGuardOn').checked) return; pushUndo(); commitTransform(slaGuards() || []); }); });
  (function () { const r = $('slaGDR'), n = $('slaGD'); let armed = true;
    const go = function () { if (!$('slaGuardOn').checked) return; if (armed) { pushUndo(); armed = false; } commitTransform(slaGuards() || []); };
    r.addEventListener('input', function () { n.value = r.value; go(); }); n.addEventListener('input', function () { r.value = n.value; go(); });
    r.addEventListener('change', function () { armed = true; }); n.addEventListener('change', function () { armed = true; }); })();
  [['slaTiltR', 'slaTilt'], ['slaLiftR', 'slaLift']].forEach(function (p) { const r = $(p[0]), n = $(p[1]); r.addEventListener('input', function () { n.value = r.value; }); n.addEventListener('input', function () { r.value = n.value; }); });
  $('slaGo').addEventListener('click', function () { slaApply(true, true); });
  $('slaGoA').addEventListener('click', function () { slaApply(false, true); });
  [['slaSpreadR', 'slaSpread'], ['slaGapR', 'slaGap']].forEach(function (p) {
    const r = $(p[0]), n = $(p[1]);
    r.addEventListener('input', function () { n.value = r.value; slaRespread(); });
    n.addEventListener('input', function () { r.value = n.value; slaRespread(); });
    r.addEventListener('change', function () { S.sla.armed = true; }); n.addEventListener('change', function () { S.sla.armed = true; });
  });
  ['slaW', 'slaD', 'slaMargin'].forEach(function (id) { $(id).addEventListener('change', function () { S.sla.armed = true; slaRespread(); S.sla.armed = true; dirty = true; }); });
  // the plate, its grid and the blade, drawn while the panel is open
  function drawSla() {
    if ((!$('pop_sla').classList.contains('on') && !S.sla.table) || S.sk) return;
    const o = slaOpt(), P = function (x, y) { return project([x, y, 0]); };
    const ln = function (a, b, c, w, dash) { const p = P(a[0], a[1]), q = P(b[0], b[1]); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]); };
    const st = o.W > 200 || o.D > 200 ? 50 : 20, lt = isLight(), cg = lt ? 'rgba(52,96,150,.22)' : 'rgba(156,196,238,.18)', ce = lt ? '#3f74ad' : '#9cc4ee', cb = lt ? '#1f9a3c' : '#52d06a';
    for (let x = st; x < o.W; x += st) ln([x, 0], [x, o.D], cg, 1);
    for (let y = st; y < o.D; y += st) ln([0, y], [o.W, y], cg, 1);
    if (o.margin > 0) { const m = o.margin; ln([m, m], [o.W - m, m], (lt ? 'rgba(210,120,10,.6)' : 'rgba(240,160,48,.35)'), 1, [4, 4]); ln([o.W - m, m], [o.W - m, o.D - m], (lt ? 'rgba(210,120,10,.6)' : 'rgba(240,160,48,.35)'), 1, [4, 4]); ln([o.W - m, o.D - m], [m, o.D - m], (lt ? 'rgba(210,120,10,.6)' : 'rgba(240,160,48,.35)'), 1, [4, 4]); ln([m, o.D - m], [m, m], (lt ? 'rgba(210,120,10,.6)' : 'rgba(240,160,48,.35)'), 1, [4, 4]); }
    ln([0, 0], [o.W, 0], ce, 1.6); ln([o.W, 0], [o.W, o.D], ce, 1.6); ln([o.W, o.D], [0, o.D], ce, 1.6); ln([0, o.D], [0, 0], ce, 1.6);
    ln([o.W / 2 - 8, o.D / 2], [o.W / 2 + 8, o.D / 2], '#f0a030', 1.4); ln([o.W / 2, o.D / 2 - 8], [o.W / 2, o.D / 2 + 8], '#f0a030', 1.4);
    // blade along X at the front edge, arrow along +Y
    ln([0, -6], [o.W, -6], cb, 3);
    const a = P(o.W / 2, -6), b = P(o.W / 2, Math.min(o.D * 0.18, 60));
    ctx.strokeStyle = cb; ctx.fillStyle = cb; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    ctx.beginPath(); ctx.moveTo(b[0] + ux * 9, b[1] + uy * 9); ctx.lineTo(b[0] - uy * 5, b[1] + ux * 5); ctx.lineTo(b[0] + uy * 5, b[1] - ux * 5); ctx.fill();
    const t = P(o.W + 4, -6); ctx.font = '11px Arial'; ctx.fillText(L('Dao gạt → Y', 'Blade → Y'), t[0] + 4, t[1] + 4);
  }
  // ================= SLA supports: for the parts laid out on the plate =================
  // The settings follow Voxeldance's "Smart Support for SLA" (a .vdssf file can be loaded). Contact points: points along
  // the edge of every overhang patch (inset a little), a hex grid inside it, one point for a patch both missed, and the
  // local lowest points (islands). Patches smaller than the minimum area get no area points. Each point gets a support
  // straight down: a cone tip that dips into the part, a square (or round) body that widens downwards, a cone foot pad on
  // the plate (or a raft). A point whose way down meets the part again is dropped, or stands on the part with a second
  // tip. Neighbouring supports are tied with crossing (diamond) braces. One body per part, named SLA_sup_<part>.
  const slaIsSup = function (b) { return /^SLA_sup_/.test(b.name); };
  const slaIsAux = function (b) { return slaIsGuard(b) || slaIsSup(b); };
  // [input id, Voxeldance key, default (Smart Support for SLA - Default), min, max]
  const SUP_NUM = [['supAng', 'area.criticalAngle', 35, 1, 89], ['supD', 'anchorDis', 2.8, 0.3, 50], ['supBD', 'anchorDisBorder', 1.5, 0.2, 50], ['supBO', 'borderOffset', 0.125, 0, 5],
    ['supMinA', 'area.minArea', 1, 0, 1000], ['supLowI', 'lowestPtsInterval', 2, 0.2, 50], ['supLowR', 'lowestPointinfluenceRadius', 1.5, 0, 50],
    ['supTip', 'structure.connect.topConnect.topWidth', 0.25, 0.05, 5], ['supPen', 'structure.connect.topConnect.distanceInPart', 0.1, 0, 3], ['supHead', 'structure.connect.topConnect.tipLength', 2, 0.2, 30],
    ['supHeadW', 'structure.connect.topConnect.bottomWidth', 1, 0.1, 10], ['supBodyT', 'structure.structure.cluster.topWidth', 1, 0.1, 10], ['supBodyB', 'structure.structure.cluster.bottomWidth', 1.3, 0.1, 10],
    ['supRot', 'structure.structure.rotateAngle', 15, 0, 90], ['supDW', 'structure.structure.diamond.diamondWidth', 6, 0.5, 50], ['supDA', 'structure.structure.diamond.diamondAngle', 45, 10, 80],
    ['supDE', 'structure.structure.diamond.edgeWidth', 1, 0.1, 5], ['supFootR', 'structure.connect.platConnect.radius', 4, 0.2, 20], ['supFootH', 'structure.connect.platConnect.height', 2, 0.1, 20],
    ['supShort', 'structure.filter.shortSupLength', 1, 0, 50], ['supRaftT', '', 1, 0.1, 10], ['supRaftM', '', 2, 0, 30]];
  const SUP_BOOL = [['supBraceOn', '', true], ['supFootOn', 'structure.connect.platConnect.hasPlatConnect', true], ['supReinf', 'bReinforceLowestPts', true], ['supShortOn', 'structure.filter.filterShort', true],
    ['supOnPart', 'structure.structure.locateOnNeightbor', true], ['supRaftOn', '', false]];
  function supOpt() {
    const o = {};
    for (const r of SUP_NUM) o[r[0]] = Math.max(r[3], Math.min(r[4], slaNum(r[0], r[2])));
    for (const r of SUP_BOOL) o[r[0]] = $(r[0]).checked;
    o.square = $('supShape').value === '4';
    return o;
  }
  // a growing triangle list with the primitives the supports are made of (all outward facing)
  function supMesh() {
    const p = [], ix = [];
    const vtx = function (x, y, z) { p.push(x, y, z); return p.length / 3 - 1; };
    return {
      p: p, ix: ix,
      // a closed frustum from a (width wa) to b (width wb); n sides, the flats are wa / wb apart; ph = turn about a vertical axis (degrees)
      cone: function (a, wa, b, wb, n, ph) {
        const ax = V.sub(b, a), L0 = V.len(ax); if (!(L0 > 1e-6)) return;
        const w = V.mul(ax, 1 / L0); let u, v;
        if (Math.abs(w[2]) > 0.999) { const t = (ph || 0) * Math.PI / 180; u = [Math.cos(t), Math.sin(t), 0]; v = V.cross(w, u); }
        else { const h = Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; u = V.norm(V.cross(h, w)); v = V.cross(w, u); }
        const k = 0.5 / Math.cos(Math.PI / n), ra = wa * k, rb = wb * k, r0 = [], r1 = [];
        for (let i = 0; i < n; i++) {
          const t = 2 * Math.PI * (i + 0.5) / n, cs = Math.cos(t), sn = Math.sin(t), q = [u[0] * cs + v[0] * sn, u[1] * cs + v[1] * sn, u[2] * cs + v[2] * sn];
          r0.push(vtx(a[0] + q[0] * ra, a[1] + q[1] * ra, a[2] + q[2] * ra)); r1.push(vtx(b[0] + q[0] * rb, b[1] + q[1] * rb, b[2] + q[2] * rb));
        }
        const c0 = vtx(a[0], a[1], a[2]), c1 = vtx(b[0], b[1], b[2]);
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; ix.push(r0[i], r0[j], r1[j], r0[i], r1[j], r1[i], c0, r0[j], r0[i], c1, r1[i], r1[j]); }
      },
      // a prism over a counter-clockwise XY polygon, from z0 to z1
      prism: function (poly, z0, z1) {
        const n = poly.length; if (n < 3) return;
        const bo = poly.map(function (q) { return vtx(q[0], q[1], z0); }), to = poly.map(function (q) { return vtx(q[0], q[1], z1); });
        let cx = 0, cy = 0; for (const q of poly) { cx += q[0]; cy += q[1]; } cx /= n; cy /= n;
        const cb = vtx(cx, cy, z0), ct = vtx(cx, cy, z1);
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; ix.push(bo[i], bo[j], to[j], bo[i], to[j], to[i], cb, bo[j], bo[i], ct, to[i], to[j]); }
      }
    };
  }
  // contact points on one part (world coordinates): [{p, k}]  k: 0 grid, 1 patch fallback, 2 lowest point, 3 edge
  function supPoints(wm, o, zFloor) {
    const P = wm.positions, I = wm.indices, nt = I.length / 3, nv = P.length / 3, ca = Math.cos(o.supAng * Math.PI / 180);
    const d = o.supD, dy = d * Math.sqrt(3) / 2, cs = Math.max(d, o.supBD, o.supLowI, o.supLowR, 0.5), grid = new Map(), pts = [];
    const over = new Uint8Array(nt), tn = new Float64Array(nt * 3), ta = new Float64Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (!(l > 0)) continue;
      ta[t] = l / 2; nx /= l; ny /= l; nz /= l; tn[t * 3] = nx; tn[t * 3 + 1] = ny; tn[t * 3 + 2] = nz;
      if (-nz <= ca) continue;
      if (Math.min(P[a + 2], P[b + 2], P[c + 2]) <= zFloor + 1e-3) continue;      // already standing on the plate
      over[t] = 1;
    }
    const near = function (x, y, z, r, kind) {
      const gi = Math.floor(x / cs), gj = Math.floor(y / cs);
      for (let i = gi - 1; i <= gi + 1; i++) for (let j = gj - 1; j <= gj + 1; j++) {
        const l = grid.get(i + ',' + j); if (!l) continue;
        for (const q of l) if ((kind === undefined || q.k === kind) && Math.hypot(q.p[0] - x, q.p[1] - y) < r && Math.abs(q.p[2] - z) < Math.max(r, 1)) return true;
      }
      return false;
    };
    const add = function (x, y, z, kind) {
      const q = { p: [x, y, z], k: kind }, key = Math.floor(x / cs) + ',' + Math.floor(y / cs);
      pts.push(q); let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(q); return q;
    };
    // overhang patches (joined across shared edges), their area and their outline edges
    const par = new Int32Array(nt); for (let t = 0; t < nt; t++) par[t] = t;
    const fd = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const em = new Map();
    for (let t = 0; t < nt; t++) {
      if (!over[t]) continue;
      for (let e = 0; e < 3; e++) {
        const v0 = I[t * 3 + e], v1 = I[t * 3 + (e + 1) % 3], key = v0 < v1 ? v0 * nv + v1 : v1 * nv + v0, u = em.get(key);
        if (u === undefined) em.set(key, [t, e, 1]); else { u[2]++; const ra = fd(u[0]), rb = fd(t); if (ra !== rb) par[ra] = rb; }
      }
    }
    const comp = new Map();
    for (let t = 0; t < nt; t++) {
      if (!over[t]) continue;
      const r = fd(t); let c = comp.get(r); if (!c) comp.set(r, c = { area: 0, hit: false, v: -1, z: Infinity });
      c.area += ta[t] * -tn[t * 3 + 2];                                           // area seen from below
      for (let e = 0; e < 3; e++) { const v = I[t * 3 + e]; if (P[v * 3 + 2] < c.z) { c.z = P[v * 3 + 2]; c.v = v; } }
    }
    const big = function (t) { return comp.get(fd(t)).area >= o.supMinA; };
    // 1. along the outline of each patch, every "edge spacing", inset by the edge offset
    for (const u of em.values()) {
      if (u[2] !== 1 || !big(u[0])) continue;
      const t = u[0], e = u[1], i0 = I[t * 3 + e] * 3, i1 = I[t * 3 + (e + 1) % 3] * 3, i2 = I[t * 3 + (e + 2) % 3] * 3;
      const A = [P[i0], P[i0 + 1], P[i0 + 2]], B = [P[i1], P[i1 + 1], P[i1 + 2]], C = [P[i2], P[i2 + 1], P[i2 + 2]], ev = V.sub(B, A), len = V.len(ev);
      if (!(len > 1e-9)) continue;
      let inw = V.norm(V.cross([tn[t * 3], tn[t * 3 + 1], tn[t * 3 + 2]], ev)); if (V.dot(inw, V.sub(C, A)) < 0) inw = V.mul(inw, -1);
      const k = Math.max(1, Math.round(len / o.supBD));
      for (let s = 0; s <= k; s++) {
        const q = V.add(V.add(A, V.mul(ev, s / k)), V.mul(inw, o.supBO));
        if (!near(q[0], q[1], q[2], o.supBD * 0.7)) { add(q[0], q[1], q[2], 3); comp.get(fd(t)).hit = true; }
      }
    }
    // 2. the hex grid inside the patches
    for (let t = 0; t < nt; t++) {
      if (!over[t] || !big(t)) continue;
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      const x0 = Math.min(P[a], P[b], P[c]), x1 = Math.max(P[a], P[b], P[c]), y0 = Math.min(P[a + 1], P[b + 1], P[c + 1]), y1 = Math.max(P[a + 1], P[b + 1], P[c + 1]);
      const den = (P[b + 1] - P[c + 1]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 1] - P[c + 1]); if (Math.abs(den) < 1e-12) continue;
      for (let j = Math.ceil(y0 / dy); j * dy <= y1; j++) {
        const y = j * dy, sh = (j & 1) ? d / 2 : 0;
        for (let i = Math.ceil((x0 - sh) / d); i * d + sh <= x1; i++) {
          const x = i * d + sh;
          const l1 = ((P[b + 1] - P[c + 1]) * (x - P[c]) + (P[c] - P[b]) * (y - P[c + 1])) / den, l2 = ((P[c + 1] - P[a + 1]) * (x - P[c]) + (P[a] - P[c]) * (y - P[c + 1])) / den, l3 = 1 - l1 - l2;
          if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
          const z = l1 * P[a + 2] + l2 * P[b + 2] + l3 * P[c + 2];
          comp.get(fd(t)).hit = true;
          if (!near(x, y, z, d * 0.6)) add(x, y, z, 0);
        }
      }
    }
    // 3. a patch with no point yet: one at its lowest corner
    for (const c of comp.values()) if (!c.hit && c.area >= o.supMinA && c.v >= 0 && !near(P[c.v * 3], P[c.v * 3 + 1], c.z, d * 0.6)) add(P[c.v * 3], P[c.v * 3 + 1], c.z, 1);
    // 4. local lowest points (a corner lower than every neighbour), at least "lowest interval" apart; reinforced ones only
    //    give way to a point inside the influence radius
    {
      const nb = new Float64Array(nv).fill(Infinity), used = new Uint8Array(nv), cand = [];
      for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) {
        const v0 = I[t * 3 + e], v1 = I[t * 3 + (e + 1) % 3]; used[v0] = 1;
        if (P[v1 * 3 + 2] < nb[v0]) nb[v0] = P[v1 * 3 + 2]; if (P[v0 * 3 + 2] < nb[v1]) nb[v1] = P[v0 * 3 + 2];
      }
      for (let v = 0; v < nv; v++) { const z = P[v * 3 + 2]; if (used[v] && z < nb[v] - 1e-6 && z > zFloor + 1e-3) cand.push(v); }
      cand.sort(function (a, b) { return P[a * 3 + 2] - P[b * 3 + 2]; });
      for (const v of cand) {
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        if (near(x, y, z, o.supLowI, 2)) continue;
        if (near(x, y, z, o.supReinf ? o.supLowR : d * 0.6)) continue;
        add(x, y, z, 2);
      }
    }
    return pts;
  }
  // build the supports of one part; returns {mesh, n, dropped, short} or null
  function supBuild(b, o) {
    const wm = worldMesh(b), base = o.supRaftOn ? o.supRaftT : 0, footH = o.supFootOn ? o.supFootH : 0, footTop = base + footH;
    const pts = supPoints(wm, o, footTop + 0.05);
    if (!pts.length) return { mesh: null, n: 0, dropped: 0, short: 0 };
    const bvh = core.buildBVH(wm.positions, wm.indices), m = supMesh(), n = o.square ? 4 : 12, ph = o.square ? o.supRot : 0;
    const wT = o.supTip, wH = o.supHeadW, w1 = o.supBodyT, w0 = o.supBodyB, wF = 2 * o.supFootR;
    const legs = [], feet = [];
    let dropped = 0, short = 0;
    for (const q of pts) {
      const p = q.p;
      // way down: the first time the vertical line under the contact meets the part again
      const h = core.raycast(bvh, [p[0], p[1], p[2] - 1e-3], [0, 0, -1], 0, Math.max(0, p[2] - base));
      let zLow = base, onPart = false;
      if (h) {
        if (!o.supOnPart) { dropped++; continue; }
        zLow = p[2] - 1e-3 - h.t; onPart = true;
      }
      if (o.supShortOn && p[2] - zLow < o.supShort) { short++; continue; }
      const top = [p[0], p[1], p[2] + o.supPen];
      if (!onPart) {
        const hz = Math.max(footTop, p[2] - o.supHead), bw = function (z) { return hz - footTop > 1e-9 ? w0 + (w1 - w0) * (z - footTop) / (hz - footTop) : w1; };
        m.cone([p[0], p[1], hz], wH, top, wT, n, ph);                                // tip
        if (hz > footTop + 1e-6) m.cone([p[0], p[1], footTop], w0, [p[0], p[1], hz], w1, n, ph);   // body, wider at the bottom
        if (footH > 0) m.cone([p[0], p[1], base], wF, [p[0], p[1], footTop], w0, n, ph);       // foot pad
        if (o.supRaftOn) feet.push([p[0], p[1]]);
        legs.push({ x: p[0], y: p[1], lo: footTop, hi: hz, w: bw });
      } else {
        const bot = [p[0], p[1], zLow - o.supPen], hz = p[2] - o.supHead, lz = zLow + o.supHead;
        if (hz < lz) {                                                               // too short for two full tips: meet in the middle
          const mz = (p[2] + zLow) / 2; m.cone([p[0], p[1], mz], wH, top, wT, n, ph); m.cone(bot, wT, [p[0], p[1], mz], wH, n, ph); continue;
        }
        m.cone([p[0], p[1], hz], wH, top, wT, n, ph);
        if (hz > lz + 1e-6) m.cone([p[0], p[1], lz], w1, [p[0], p[1], hz], w1, n, ph);
        m.cone(bot, wT, [p[0], p[1], lz], wH, n, ph);                               // second tip, standing on the part
        legs.push({ x: p[0], y: p[1], lo: lz, hi: hz, w: function () { return w1; } });
      }
    }
    // diamond braces: each leg to its two nearest neighbours within the diamond width, two bars crossing at the diamond angle
    if (o.supBraceOn && legs.length > 1) {
      const span = o.supDW, g = new Map(), done = new Set(), tg = Math.tan(o.supDA * Math.PI / 180);
      legs.forEach(function (l, i) { const k = Math.floor(l.x / span) + ',' + Math.floor(l.y / span); let a = g.get(k); if (!a) g.set(k, a = []); a.push(i); });
      legs.forEach(function (l, i) {
        const nn = [], gi = Math.floor(l.x / span), gj = Math.floor(l.y / span);
        for (let a = gi - 1; a <= gi + 1; a++) for (let c = gj - 1; c <= gj + 1; c++) for (const j of g.get(a + ',' + c) || []) {
          if (j === i) continue; const dd = Math.hypot(legs[j].x - l.x, legs[j].y - l.y); if (dd > 1.5 * w0 && dd <= span) nn.push([dd, j]);
        }
        nn.sort(function (x, y) { return x[0] - y[0]; });
        for (const e of nn.slice(0, 2)) {
          const j = e[1], key = Math.min(i, j) + ',' + Math.max(i, j); if (done.has(key)) continue; done.add(key);
          const k = legs[j], dd = e[0], dz = dd * tg, lo = Math.max(l.lo, k.lo) + o.supDE, hi = Math.min(l.hi, k.hi) - o.supDE;
          if (hi - lo < dz) continue;
          const z0 = lo + ((hi - lo) % dz) / 2;                                      // centre the diamonds in the free height
          for (let z = z0; z + dz <= hi + 1e-9; z += dz) {
            m.cone([l.x, l.y, z], o.supDE, [k.x, k.y, z + dz], o.supDE, 4, 0);
            m.cone([k.x, k.y, z], o.supDE, [l.x, l.y, z + dz], o.supDE, 4, 0);
          }
        }
      });
    }
    // raft: the convex hull of every foot, widened by the raft margin
    if (o.supRaftOn && feet.length) {
      const r = (footH > 0 ? o.supFootR : w0 / 2) + o.supRaftM, ring = [];
      for (const f of feet) for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4; ring.push([f[0] + r * Math.cos(t), f[1] + r * Math.sin(t)]); }
      m.prism(slaHull2(ring), 0, base);
    }
    if (!m.ix.length) return { mesh: null, n: 0, dropped: dropped, short: short };
    return { mesh: makeGeo(new Float32Array(m.p), new Uint32Array(m.ix)), n: legs.length, dropped: dropped, short: short };
  }
  function slaClearSup() { const l = S.bodies.filter(slaIsSup); for (const b of l) removeBody(b); return l.length; }
  function supTargets() {
    const t = slaBodies(); if (t.length) return t;
    return (S.sla.last || []).filter(function (b) { return S.bodies.indexOf(b) >= 0 && b.visible && !slaIsAux(b); });
  }
  function supGenerate() {
    if (blocked()) return;
    const list = supTargets();
    if (!list.length) { flash(L('Hãy tick các part trên bàn in cần tạo support', 'Tick the parts on the plate that need supports')); return; }
    const o = supOpt();
    setBusy(true, L('Đang tạo support…', 'Generating supports…'));
    setTimeout(function () {
      try {
        pushUndo();
        const names = new Set(list.map(function (b) { return 'SLA_sup_' + b.name; }));
        for (const b of S.bodies.filter(function (b) { return slaIsSup(b) && names.has(b.name); })) removeBody(b);
        let n = 0, dr = 0, sh = 0, np = 0; const made = [];
        for (const b of list) {
          const r = supBuild(b, o); dr += r.dropped; sh += r.short;
          if (!r.mesh) continue;
          n += r.n; np++;
          made.push(addBody('SLA_sup_' + b.name, r.mesh, { color: [176, 180, 190] }));
        }
        commitTransform(made);
        $('slaRes').textContent = L('Đã tạo ', 'Generated ') + n + L(' support cho ', ' supports for ') + np + ' part' + (dr ? L(' · bỏ ', ' · skipped ') + dr + L(' điểm bị chính part che', ' points blocked by the part') : '') + (sh ? L(' · lọc ', ' · filtered ') + sh + L(' support ngắn', ' short supports') : '');
        dirty = true;
      } catch (e) { showError(e); }
      setBusy(false);
    }, 20);
  }
  $('supGo').addEventListener('click', supGenerate);
  $('supDel').addEventListener('click', function () { if (blocked()) return; if (!S.bodies.some(slaIsSup)) return; pushUndo(); slaClearSup(); commitTransform([]); $('slaRes').textContent = L('Đã xóa support', 'Supports removed'); dirty = true; });
  // export what is on the plate: the laid-out parts, their supports and the guard blocks
  function slaPlateBodies() {
    const parts = (S.sla.last || []).filter(function (b) { return S.bodies.indexOf(b) >= 0 && b.visible; });
    const base = parts.length ? parts : S.bodies.filter(function (b) { return b.visible && !slaIsAux(b); });
    return base.concat(S.bodies.filter(function (b) { return slaIsAux(b) && b.visible; }));
  }
  $('supZip').addEventListener('click', function () { const l = slaPlateBodies(); if (!l.length) return; try { zipBodies(l, 'sla_plate.zip'); } catch (e) { showError(e); } });
  $('supMerge').addEventListener('click', function () { const l = slaPlateBodies(); if (!l.length) return; try { download([core.writeSTL(concatMeshes(l), 'sla_plate')], 'sla_plate.stl'); } catch (e) { showError(e); } });

  // ---------- the settings: sliders, remembered between sessions, loaded from a Voxeldance .vdssf file ----------
  function supSave() {
    const s = {}; for (const r of SUP_NUM) s[r[0]] = $(r[0]).value; for (const r of SUP_BOOL) s[r[0]] = $(r[0]).checked; s.supShape = $('supShape').value;
    try { localStorage.setItem('mx.supOpt', JSON.stringify(s)); } catch (e) { }
  }
  function supSet(s) {
    for (const r of SUP_NUM) if (s[r[0]] !== undefined && isFinite(+s[r[0]])) { $(r[0]).value = +(+s[r[0]]).toFixed(4); if ($(r[0] + 'R')) $(r[0] + 'R').value = $(r[0]).value; }
    for (const r of SUP_BOOL) if (s[r[0]] !== undefined) $(r[0]).checked = !!s[r[0]];
    if (s.supShape !== undefined) $('supShape').value = String(s.supShape) === '4' ? '4' : '0';
    supFig();
  }
  function supDefaults() { const s = { supShape: '4' }; for (const r of SUP_NUM) s[r[0]] = r[2]; for (const r of SUP_BOOL) s[r[0]] = r[2]; return s; }
  // .vdssf = Qt QDataStream of a QMap<QString, QVariant>: count, then (UTF-16 key, type, null flag, value) pairs
  function vdssfRead(buf) {
    const dv = new DataView(buf), out = {}; let p = 0;
    const u32 = function () { const v = dv.getUint32(p); p += 4; return v; };
    const qs = function () { const n = u32(); if (n === 0xffffffff) return null; let s = ''; for (let i = 0; i < n; i += 2) s += String.fromCharCode(dv.getUint16(p + i)); p += n; return s; };
    const n = u32(); if (n > 100000) throw new Error('bad file');
    for (let i = 0; i < n; i++) {
      const k = qs(), t = u32(); p++;
      let v;
      if (t === 1) { v = !!dv.getUint8(p); p += 1; } else if (t === 2 || t === 3) { v = dv.getInt32(p); p += 4; } else if (t === 4 || t === 5) { v = Number(dv.getBigInt64(p)); p += 8; }
      else if (t === 6 || t === 38) { v = dv.getFloat64(p); p += 8; } else if (t === 10) v = qs(); else throw new Error('type ' + t);
      const j = k.indexOf('/Script/'); out[j >= 0 ? k.slice(k.indexOf('/', j + 8) + 1) : k] = v;
    }
    return out;
  }
  function supLoadVd(buf, name) {
    let m; try { m = vdssfRead(buf); } catch (e) { flash(L('File không phải cấu hình support Voxeldance (.vdssf)', 'Not a Voxeldance support settings file (.vdssf)')); return 0; }
    const s = {}; let k = 0;
    for (const r of SUP_NUM.concat(SUP_BOOL)) if (r[1] && m[r[1]] !== undefined) { s[r[0]] = m[r[1]]; k++; }
    if (m['structure.structure.polyEdgeNum'] !== undefined) { s.supShape = m['structure.structure.polyEdgeNum'] === 4 ? '4' : '0'; k++; }
    if (!k) { flash(L('Không thấy thông số support trong file', 'No support settings found in the file')); return 0; }
    if (s.supFootOn) s.supRaftOn = false;
    supSet(s); supSave();
    $('slaRes').textContent = L('Đã nạp ', 'Loaded ') + k + L(' thông số từ ', ' settings from ') + name;
    return k;
  }
  $('supVd').addEventListener('click', function () { $('supVdFile').value = ''; $('supVdFile').click(); });
  $('supVdFile').addEventListener('change', function () {
    const f = this.files && this.files[0]; if (!f) return;
    f.arrayBuffer().then(function (buf) { supLoadVd(buf, f.name); });
  });
  $('supReset').addEventListener('click', function () { supSet(supDefaults()); supSave(); $('slaRes').textContent = L('Về thông số mặc định (Smart Support for SLA - Default)', 'Back to the defaults (Smart Support for SLA - Default)'); });
  SUP_NUM.forEach(function (r) {
    const nn = $(r[0]), rr = $(r[0] + 'R'); if (!nn) return;
    if (rr) { rr.addEventListener('input', function () { nn.value = rr.value; supFig(); }); rr.addEventListener('change', supSave); }
    nn.addEventListener('input', function () { if (rr) rr.value = nn.value; supFig(); }); nn.addEventListener('change', supSave);
  });
  SUP_BOOL.forEach(function (r) { $(r[0]).addEventListener('change', function () { supSave(); supFig(); }); });
  $('supShape').addEventListener('change', function () { supSave(); supFig(); });

  // ---------- the drawing beside the panel: a side view of two supports drawn from the numbers, and a view from below
  // of an overhang patch; the part of the drawing that belongs to the setting under the mouse (or being typed in) lights up
  S.sla.figK = '';
  function supFig() {
    const box = $('supFig'); if (!box) return;
    const o = supOpt(), lt = isLight(), hk = S.sla.figK;
    const C = { ink: lt ? '#2b3440' : '#c9d4e0', dim: lt ? '#6b7785' : '#7f8c9a', part: lt ? '#c9d3de' : '#3b4a5c', partE: lt ? '#7d8a99' : '#7d93ab', sup: lt ? '#9aa5b2' : '#8d99a8', hl: '#f0a030', plate: lt ? '#3f74ad' : '#9cc4ee' };
    const on = function (k) { return hk && k.split(' ').indexOf(hk) >= 0; };
    const col = function (k, c) { return on(k) ? C.hl : c; }, op = function (k) { return hk && !on(k) ? 0.45 : 1; };
    const fmt = function (v) { return String(+(+v).toFixed(3)); };
    const sx = 13, sz = 16;                                     // px per mm: widths, heights (exaggerated, the layout is schematic)
    const Wd = 320, plateY = 352, fh = o.supFootOn ? Math.min(60, o.supFootH * sz) : 0, rt = o.supRaftOn ? Math.min(20, o.supRaftT * sz) : 0;
    const footTop = plateY - rt - fh, contY = 92, headY = contY + Math.min(80, o.supHead * sz), penY = contY - Math.min(16, o.supPen * sz * 2);
    const X1 = 92, X2 = 196, w = function (mm) { return Math.max(1.2, mm * sx); };
    let s = '<svg viewBox="0 0 ' + Wd + ' 470" width="' + Wd + '" height="470" xmlns="http://www.w3.org/2000/svg" font-family="Arial" font-size="10.5">';
    s += '<defs><marker id="sfA" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="context-stroke"/></marker>'
      + '<pattern id="sfH" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="' + C.partE + '" stroke-width="1" opacity=".5"/></pattern></defs>';
    const dimH = function (x1, x2, y, k, t) { const c = col(k, C.dim); return '<g opacity="' + op(k) + '"><line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '" stroke="' + c + '" stroke-width="1" marker-start="url(#sfA)" marker-end="url(#sfA)"/><text x="' + (x1 + x2) / 2 + '" y="' + (y - 4) + '" fill="' + col(k, C.ink) + '" text-anchor="middle">' + t + '</text></g>'; };
    const dimV = function (x, y1, y2, k, t, side) { const c = col(k, C.dim), tx = side < 0 ? x - 5 : x + 5; return '<g opacity="' + op(k) + '"><line x1="' + x + '" y1="' + y1 + '" x2="' + x + '" y2="' + y2 + '" stroke="' + c + '" stroke-width="1" marker-start="url(#sfA)" marker-end="url(#sfA)"/><text x="' + tx + '" y="' + ((y1 + y2) / 2 + 4) + '" fill="' + col(k, C.ink) + '" text-anchor="' + (side < 0 ? 'end' : 'start') + '">' + t + '</text></g>'; };
    const lab = function (x, y, k, t, anc) { return '<text x="' + x + '" y="' + y + '" fill="' + col(k, C.ink) + '" opacity="' + op(k) + '" text-anchor="' + (anc || 'start') + '">' + t + '</text>'; };
    const trap = function (x, yTop, wTop, yBot, wBot, k, fill) { return '<polygon points="' + (x - wTop / 2) + ',' + yTop + ' ' + (x + wTop / 2) + ',' + yTop + ' ' + (x + wBot / 2) + ',' + yBot + ' ' + (x - wBot / 2) + ',' + yBot + '" fill="' + col(k, fill) + '" opacity="' + op(k) + '"/>'; };
    // the part: flat underside on the left, rising at the support angle on the right
    const ang = o.supAng * Math.PI / 180, rx = 248, ry = contY - Math.min(70, (300 - rx) * Math.tan(ang));
    s += '<g opacity="' + op('ang') + '"><polygon points="20,' + contY + ' ' + rx + ',' + contY + ' 300,' + ry + ' 300,24 20,24" fill="url(#sfH)" stroke="' + C.partE + '"/><rect x="20" y="24" width="280" height="' + (contY - 24) + '" fill="' + C.part + '" opacity=".35"/></g>';
    s += '<text x="30" y="40" fill="' + C.dim + '">Part</text>';
    { const c = col('ang', C.dim), r = 34, ex = rx + r * Math.cos(ang), ey = contY - r * Math.sin(ang);
      s += '<g opacity="' + op('ang') + '"><line x1="' + rx + '" y1="' + contY + '" x2="' + (rx + 50) + '" y2="' + contY + '" stroke="' + c + '" stroke-dasharray="3 3"/><path d="M' + (rx + r) + ' ' + contY + ' A' + r + ' ' + r + ' 0 0 0 ' + ex + ' ' + ey + '" fill="none" stroke="' + c + '" stroke-width="1.4"/></g>' + lab(rx + 38, contY - 6, 'ang', fmt(o.supAng) + '°'); }
    // two supports
    for (const X of [X1, X2]) {
      s += trap(X, penY, w(o.supTip), headY, w(o.supHeadW), 'tip pen head headw', C.sup);
      if (footTop > headY) s += trap(X, headY, w(o.supBodyT), footTop, w(o.supBodyB), 'bodyt bodyb shape', C.sup);
      if (fh) s += trap(X, footTop, w(o.supBodyB), plateY - rt, w(2 * o.supFootR), 'footr footh', C.sup);
    }
    if (rt) s += '<rect x="' + (X1 - o.supFootR * sx - o.supRaftM * sx) + '" y="' + (plateY - rt) + '" width="' + (X2 - X1 + 2 * (o.supFootR + o.supRaftM) * sx) + '" height="' + rt + '" fill="' + col('raft', C.sup) + '" opacity="' + op('raft') + '"/>';
    // diamond braces between them
    if (o.supBraceOn) {
      const dz = Math.min(220, (X2 - X1) * Math.tan(o.supDA * Math.PI / 180)), lo = headY + 8, hi = footTop - 8, c = col('dw da de', C.sup), sw = Math.max(1, o.supDE * sx * 0.45);
      if (hi - lo >= dz) { const z0 = lo + ((hi - lo) % dz) / 2; for (let z = z0; z + dz <= hi + 0.01; z += dz) s += '<g opacity="' + op('dw da de') + '" stroke="' + c + '" stroke-width="' + sw + '"><line x1="' + X1 + '" y1="' + (z + dz) + '" x2="' + X2 + '" y2="' + z + '"/><line x1="' + X1 + '" y1="' + z + '" x2="' + X2 + '" y2="' + (z + dz) + '"/></g>';
        const zm = z0 + dz; s += lab((X1 + X2) / 2, zm - dz / 2 - 6, 'da', fmt(o.supDA) + '°', 'middle'); }
      s += lab((X1 + X2) / 2, footTop - 12, 'dw de', L('giằng ≤ ', 'brace ≤ ') + fmt(o.supDW) + ' · ' + L('thanh ', 'bar ') + fmt(o.supDE), 'middle');
    }
    // the plate
    s += '<line x1="12" y1="' + plateY + '" x2="308" y2="' + plateY + '" stroke="' + C.plate + '" stroke-width="2"/>' + '<text x="300" y="' + (plateY + 13) + '" fill="' + C.plate + '" text-anchor="end">' + L('Bàn in', 'Plate') + '</text>';
    // dimensions
    s += dimH(X1 + 8, X2 - 8, contY + 26, 'sp', L('khoảng cách ', 'spacing ') + fmt(o.supD));
    s += dimV(X1 - 18, penY, contY, 'pen', L('ngập ', 'depth ') + fmt(o.supPen), -1);
    s += dimV(X1 - 18, contY, headY, 'head', L('đầu ', 'tip ') + fmt(o.supHead), -1);
    s += lab(X2 + w(o.supHeadW) / 2 + 8, contY + 12, 'tip', 'Ø ' + fmt(o.supTip));
    s += lab(X2 + w(o.supHeadW) / 2 + 8, headY + 2, 'headw', 'Ø ' + fmt(o.supHeadW));
    if (footTop > headY) { s += lab(X2 + w(o.supBodyT) / 2 + 8, headY + 18, 'bodyt', L('thân ', 'body ') + fmt(o.supBodyT)); s += lab(X2 + w(o.supBodyB) / 2 + 8, footTop - 4, 'bodyb', L('thân ', 'body ') + fmt(o.supBodyB)); }
    if (fh) { s += dimV(X2 + 70, footTop, plateY - rt, 'footh', fmt(o.supFootH), 1); s += dimH(X1 - o.supFootR * sx, X1, plateY + 14, 'footr', 'R ' + fmt(o.supFootR)); }
    if (rt) s += lab(20, plateY - rt - 3, 'raft', 'raft ' + fmt(o.supRaftT));
    // the body section
    { const cx = 270, cy = 200, r = 15, c = col('shape', C.sup); let pts = '';
      if (o.square) { for (let i = 0; i < 4; i++) { const t = (i * 90 + 45 + o.supRot) * Math.PI / 180; pts += (cx + r * 1.2 * Math.cos(t)) + ',' + (cy - r * 1.2 * Math.sin(t)) + ' '; } s += '<polygon points="' + pts + '" fill="' + c + '" opacity="' + op('shape') + '"/>'; }
      else s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + c + '" opacity="' + op('shape') + '"/>';
      s += lab(cx, cy + 32, 'shape', o.square ? L('vuông ', 'square ') + fmt(o.supRot) + '°' : L('tròn', 'round'), 'middle'); }
    // view from below: an overhang patch with the edge points (inset) and the grid inside
    { const y0 = 384, x0 = 20, ww = 280, hh = 70, c = C.partE;
      s += '<text x="' + x0 + '" y="' + (y0 - 4) + '" fill="' + C.dim + '">' + L('Nhìn từ dưới lên: vùng overhang', 'Seen from below: an overhang patch') + '</text>';
      s += '<rect x="' + x0 + '" y="' + y0 + '" width="' + ww + '" height="' + hh + '" fill="' + C.part + '" opacity=".5" stroke="' + c + '"/>';
      const pxm = 9, bo = Math.min(10, o.supBO * pxm * 3), cb = col('bd bo', C.hl), cg = col('sp', C.sup);
      const st = Math.max(6, o.supBD * pxm), ex = function (a, b, n) { const r = []; for (let i = 0; i <= n; i++) r.push(a + (b - a) * i / n); return r; };
      const nx = Math.max(1, Math.round((ww - 2 * bo) / st)), ny = Math.max(1, Math.round((hh - 2 * bo) / st));
      let dots = '';
      for (const x of ex(x0 + bo, x0 + ww - bo, nx)) { dots += '<circle cx="' + x + '" cy="' + (y0 + bo) + '" r="2"/><circle cx="' + x + '" cy="' + (y0 + hh - bo) + '" r="2"/>'; }
      for (const y of ex(y0 + bo, y0 + hh - bo, ny).slice(1, -1)) { dots += '<circle cx="' + (x0 + bo) + '" cy="' + y + '" r="2"/><circle cx="' + (x0 + ww - bo) + '" cy="' + y + '" r="2"/>'; }
      s += '<g fill="' + cb + '" opacity="' + op('bd bo') + '">' + dots + '</g>';
      const gs = Math.max(8, o.supD * pxm), gy = gs * 0.866; let gd = '';
      for (let j = 1; y0 + bo + j * gy < y0 + hh - bo - gs * 0.3; j++) for (let x = x0 + bo + (j & 1 ? gs / 2 : gs); x < x0 + ww - bo - gs * 0.3; x += gs) gd += '<circle cx="' + x + '" cy="' + (y0 + bo + j * gy) + '" r="2.2"/>';
      s += '<g fill="' + cg + '" opacity="' + op('sp') + '">' + gd + '</g>';
      s += lab(x0 + ww, y0 + hh + 13, 'bd bo', L('mép: cách ', 'edge: every ') + fmt(o.supBD) + L(', lùi ', ', inset ') + fmt(o.supBO), 'end');
      s += lab(x0, y0 + hh + 13, 'sp', L('lưới ', 'grid ') + fmt(o.supD), 'start'); }
    s += '<text x="300" y="16" fill="' + C.dim + '" text-anchor="end">mm</text></svg>';
    box.innerHTML = s;
  }
  // place the drawing just right of the panel (or left when there is no room), show it while the support section is open
  function supFigPlace() {
    const box = $('supFig'), p = $('pop_sla'); if (!box) return;
    const show = p.classList.contains('on') && $('supSec').open;
    box.style.display = show ? 'block' : 'none'; if (!show) return;
    const par = p.offsetParent, W = par ? par.clientWidth : innerWidth, bw = box.offsetWidth || 336;
    let x = p.offsetLeft + p.offsetWidth + 6; if (x + bw > W) x = Math.max(0, p.offsetLeft - bw - 6);
    box.style.left = x + 'px'; box.style.top = p.offsetTop + 'px';
  }
  (function () {
    const p = $('pop_sla'), box = $('supFig');
    p.parentNode.appendChild(box);
    new MutationObserver(supFigPlace).observe(p, { attributes: true, attributeFilter: ['class', 'style'] });
    $('supSec').addEventListener('toggle', supFigPlace);
    window.addEventListener('resize', supFigPlace);
    const pick = function (e) { const r = e.target.closest && e.target.closest('[data-fig]'); const k = r ? r.dataset.fig : ''; if (k !== S.sla.figK) { S.sla.figK = k; supFig(); } };
    $('supSec').addEventListener('mouseover', pick); $('supSec').addEventListener('focusin', pick);
    const focusK = function () { const a = document.activeElement, r = a && a.closest && a.closest('#supSec [data-fig]'); return r ? r.dataset.fig : ''; };
    $('supSec').addEventListener('mouseleave', function () { const k = focusK(); if (k !== S.sla.figK) { S.sla.figK = k; supFig(); } });
    $('supSec').addEventListener('focusout', function () { setTimeout(function () { if (!$('supSec').matches(':hover')) { S.sla.figK = ''; supFig(); } }, 0); });
    new MutationObserver(supFig).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    let s = null; try { s = JSON.parse(localStorage.getItem('mx.supOpt') || 'null'); } catch (e) { }
    supSet(Object.assign(supDefaults(), s || {}));
  })();
