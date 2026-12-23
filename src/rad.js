  // ================= Radius under the mouse =================
  // With the Radius tool on, the point under the cursor shows its radii at once: R min and R max (the two principal
  // curvatures), each with its direction, hollow or bulging, and the normal. A recognised cylinder / sphere gives its exact
  // radius, anything else is fitted around the point (core.curvAt). A click keeps the reading as a measurement (type
  // 'radius', m.cv = the full reading); on a flat place (or with Alt) clicks take 3 points of an arc.
  // cv: { src: 'cyl' | 'sphere' | 'plane' | 'fit', p, n, r1, r2, d1, d2, s1, s2, rms, rad, cnt }
  //     r1 = R min, r2 = R max, 0 = straight that way; s = 1 hollow, -1 bulging, 0 straight
  const RD_COL = { a: '#5fe0ff', b: '#ff9f43', n: '#9ee37d' }, RD_SET = [['rdRing', 4, 1, 15], ['rdFlat', 5000, 10, 100000], ['rdVec', 70, 20, 250]];
  RD_SET.forEach(function (q) {
    const id = q[0], n = $(id), r = $(id + 'R');
    let v = q[1]; try { const t = parseFloat(localStorage.getItem('mx.' + id)); if (t >= q[2] && t <= q[3]) v = t; } catch (e) { /* no storage */ }
    // Flat from: the slider runs in powers of ten, so 10 mm and 100 m are both easy to reach
    const toR = function (x) { return id === 'rdFlat' ? Math.log10(x) : x; }, fromR = function (x) { return id === 'rdFlat' ? +Math.pow(10, x).toPrecision(2) : x; };
    n.value = v; r.value = toR(v);
    const put = function (x, from) { x = Math.max(q[2], Math.min(q[3], isFinite(x) ? x : q[1])); if (from !== n) n.value = x; if (from !== r) r.value = toR(x); try { localStorage.setItem('mx.' + id, x); } catch (e) { /* no storage */ } S.radHov = null; dirty = true; };
    r.addEventListener('input', function () { put(fromR(+r.value), r); });
    n.addEventListener('input', function () { put(parseFloat(n.value), n); });
    n.addEventListener('change', function () { put(parseFloat(n.value)); });
    r.addEventListener('dblclick', function () { put(q[1]); });
  });
  const radSet = function (i) { const q = RD_SET[i], v = parseFloat($(q[0]).value); return isFinite(v) ? Math.max(q[2], Math.min(q[3], v)) : q[1]; };
  const radPerp = function (n) { return V.norm(V.cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); };
  // the recognised faces of a body, unless it is a big mesh that is still being looked at in the background
  function radFeat(b) {
    const ready = b.feat && b.feat.geo === b.geo && b.feat.key === b.matrix.join();
    return ready || b.geo.indices.length < 150000 ? featOf(b) : null;
  }
  // A gently curved panel also passes for a sphere or a cylinder when faces are recognised (within 1% of R): here the vertices
  // must really lie on it, within a thousandth of how far the face bends, or the radius is fitted at the spot instead.
  const radTrue = new WeakMap();
  function radExact(b, f, id) {
    const R = f.regions[id];
    if (radTrue.has(R)) return radTrue.get(R);
    const P = b.geo.positions, I = b.geo.indices, reg = f.reg, m = b.matrix, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    let e = 0, n = 0, big = 0;
    for (let i = 0; i < I.length; i++) {
      if (reg[(i / 3) | 0] !== id) continue;
      const v = 3 * I[i], q = M.point(m, [P[v], P[v + 1], P[v + 2]]), u = V.sub(q, R.c), a = R.type === 'cyl' ? V.sub(u, V.mul(R.axis, V.dot(u, R.axis))) : u, d = V.len(a) - R.r;
      e += d * d; n++;
      for (let k = 0; k < 3; k++) { if (a[k] < mn[k]) mn[k] = a[k]; if (a[k] > mx[k]) mx[k] = a[k]; big = Math.max(big, Math.abs(q[k])); }
    }
    const w = V.len(V.sub(mx, mn)), ok = Math.sqrt(e / n) <= 1e-3 * Math.min(R.r, w * w / (8 * R.r)) + 5e-7 * big;
    radTrue.set(R, ok); return ok;
  }
  function radCurv(h) {
    const b = h.body, off = S.cmp ? [0, 0, 0] : b.off, f = radFeat(b), R = f ? f.regions[f.reg[h.tri]] : null, n = h.normal, big = radSet(1);
    const out = { src: 'fit', p: h.point.slice(), n: n.slice(), r1: 0, r2: 0, d1: null, d2: null, s1: 0, s2: 0 };
    if (R && R.type === 'plane') { out.src = 'plane'; return out; }
    if (R && (R.type === 'cyl' || R.type === 'sphere') && R.r < big && radExact(b, f, f.reg[h.tri])) {
      const c = V.add(R.c, off), at = R.type === 'cyl' ? footLine(h.point, { p: c, d: R.axis }) : c, u = V.norm(V.sub(h.point, at)), s = V.dot(u, n) > 0 ? -1 : 1;
      out.src = R.type; out.p = V.add(at, V.mul(u, R.r)); out.n = V.mul(u, -s); out.r1 = R.r; out.s1 = s;
      if (R.type === 'cyl') { out.d2 = V.norm(R.axis); out.d1 = V.cross(out.d2, out.n); }
      else { out.r2 = R.r; out.s2 = s; out.d1 = radPerp(out.n); out.d2 = V.cross(out.n, out.d1); }
      return out;
    }
    let pr = SM.prep.get(b.geo.indices);
    if (!pr) SM.prep.set(b.geo.indices, pr = core.smPrep(b.geo.positions, b.geo.indices));
    const c = core.curvAt(pr, b.geo.positions, h.dm, h.tri, h.point, n, { rings: Math.round(radSet(0)), reg: R ? f.reg : null });
    if (!c || !isFinite(c.k1) || !isFinite(c.k2)) return null;
    const flat = function (k) { return Math.abs(k) * big <= 1; };
    out.p = c.p; out.n = c.n; out.d1 = c.d1; out.d2 = c.d2; out.rms = c.rms; out.rad = c.rad; out.cnt = c.cnt;
    if (!flat(c.k1)) { out.r1 = 1 / Math.abs(c.k1); out.s1 = c.k1 > 0 ? 1 : -1; }
    if (!flat(c.k2)) { out.r2 = 1 / Math.abs(c.k2); out.s2 = c.k2 > 0 ? 1 : -1; }
    return out;
  }
  // what is under the cursor: { cv, edge (a round edge, or null), h }
  function radAt(px, py) {
    const h = pickNear(px, py);
    if (!h) return null;
    let edge = null;
    if (S.flt.circle && radFeat(h.body)) { const e = entityAt(h, px, py, false); if (e.kind === 'edge' && e.sub === 'arc' && e.c) edge = e; }
    return { h: h, edge: edge, cv: radCurv(h) };
  }
  function radHover(px, py) {
    const q = S.radHov = radAt(px, py);
    if (q) q.at = [px, py];
    let ent = null;
    if (q && q.edge) { ent = Object.assign({}, q.edge); delete ent.text; }
    else if (q && q.cv) {
      ent = { kind: q.cv.src === 'fit' ? 'curv' : q.cv.src, p: q.cv.p, at: q.cv.p };
      if (q.cv.src === 'cyl' || q.cv.src === 'sphere') { const f = radFeat(q.h.body), off = S.cmp ? [0, 0, 0] : q.h.body.off; ent.lines = f.regions[f.reg[q.h.tri]].chains.map(function (i) { return f.chains[i].pts.map(function (p) { return V.add(p, off); }); }); }
    }
    updateMeasPanel();
    return ent;
  }
  // centre of the circle of curvature k (1: R min, 2: R max), or null when straight
  const radCen = function (cv, k) { const r = cv['r' + k]; return r ? V.add(cv.p, V.mul(cv.n, cv['s' + k] * r)) : null; };
  const radSame = function (cv) { return cv.r1 > 0 && cv.s1 === cv.s2 && cv.r2 - cv.r1 < 0.002 * cv.r1; };      // the same in every direction
  const radSide = function (s) { return s > 0 ? L('lõm', 'concave') : s < 0 ? L('lồi', 'convex') : L('thẳng', 'straight'); };
  const radXYZ = function (d, k) { return '(' + d.map(function (v) { const t = v.toFixed(k); return +t === 0 ? (0).toFixed(k) : t; }).join(', ') + ')'; };
  const radR = function (r) { return r ? f2(r) + ' mm' : '∞'; };
  function radKind(cv) {
    return cv.src === 'plane' || !cv.r1 ? L('Mặt phẳng', 'Flat') : cv.src === 'cyl' ? L('Mặt trụ', 'Cylinder') : cv.src === 'sphere' || radSame(cv) ? L('Mặt cầu', 'Sphere') : !cv.r2 ? L('Cong 1 chiều', 'Curved one way') :
      cv.s1 === cv.s2 ? L('Cong 2 chiều', 'Curved both ways') : L('Cong 2 chiều, yên ngựa', 'Curved both ways, saddle');
  }
  // the measurement a click makes: the circle of R min, with the full reading in cv
  function radMeas(cv) { const c = radCen(cv, 1); return { type: 'radius', pts: [cv.p], c: c, n: V.norm(V.cross(cv.n, cv.d1)), r: cv.r1, cv: cv }; }
  const radEdgeMeas = function (e) { return { type: 'radius', pts: [e.pts[0]], c: e.c, n: e.n, r: e.r }; };
  function radClick(px, py, free) {
    const q = radAt(px, py);
    if (!q) return false;
    if (!free && q.edge) { S.tmp = []; pushMeasure(radEdgeMeas(q.edge)); return true; }
    if (!free && q.cv && q.cv.r1) { S.tmp = []; pushMeasure(radMeas(q.cv)); return true; }
    S.tmp.push(snapPoint(q.h, px, py).slice()); dirty = true;                        // flat (or Alt): 3 points of an arc
    if (S.tmp.length === 3) { const t = S.tmp; S.tmp = []; addMeasure('radius', t); }
    else flash(L('3 điểm trên một cung: đã lấy ', '3 points on an arc: ') + S.tmp.length + '/3');
    return true;
  }
  // rows of the Measure panel: [label, value, unit, null]; points and vectors on one line
  function radRows(cv, e) { return radRowsX(cv, e).map(function (r) { return r[3] ? [r[0], radXYZ(r[3], 3), '', null] : r; }); }
  function radRowsX(cv, e) {
    const o = [];
    if (e) o.push([e.closed ? L('Đường tròn R', 'Circle R') : L('Cạnh tròn R', 'Round edge R'), e.r, 'mm', null], [L('Tâm cạnh tròn', 'Edge centre'), null, '', e.c]);
    if (!cv) { o.push([L('Lưới quá thưa ở đây', 'Mesh too coarse here'), null, '', null]); return o; }
    o.push([L('Bề mặt', 'Surface'), radKind(cv), '', null]);
    if (cv.r1) {
      const same = radSame(cv), one = same || cv.src === 'cyl';
      if (same) o.push(['R (' + radSide(cv.s1) + ')', cv.r1, 'mm', null]);
      else for (const k of [1, 2]) o.push([(k === 1 ? 'R min' : 'R max') + ' (' + radSide(cv['s' + k]) + ')', cv['r' + k] || '∞', cv['r' + k] ? 'mm' : '', null], [L('Vector ', 'Vector ') + (k === 1 ? 'R min' : 'R max'), null, '', cv['d' + k]]);
      if (one) o.push([L('Đường kính', 'Diameter'), 2 * cv.r1, 'mm', null]);
      o.push([same ? L('Tâm', 'Centre') : L('Tâm R min', 'Centre of R min'), null, '', radCen(cv, 1)]);
      if (cv.r2 && !same) o.push([L('Tâm R max', 'Centre of R max'), null, '', radCen(cv, 2)]);
    }
    o.push([L('Pháp tuyến', 'Normal'), null, '', cv.n], [L('Điểm đo', 'Point'), null, '', cv.p]);
    if (cv.src === 'fit' && cv.cnt) o.push([L('Vùng đo', 'Area used'), cv.rad, 'mm', null], [L('Sai lệch so với lưới', 'Fit error'), cv.rms, 'mm', null]);
    return o;
  }
  // short rows for the label in the view
  function radCall(cv, e) {
    const o = [];
    if (e) o.push({ k: 'r', t: 'R ' + f2(e.r) + ' mm  ' + L('cạnh tròn', 'round edge') });
    if (!cv) { if (!e) o.push({ k: 'sup', t: L('Lưới quá thưa ở đây', 'Mesh too coarse here') }); return o; }
    if (!cv.r1) { o.push({ k: 'sup', t: radKind(cv) + '  R ∞' }); return o; }
    if (radSame(cv)) o.push({ k: 'min', t: 'R  ' + radR(cv.r1) + '  ' + radSide(cv.s1) + L(', mọi hướng', ', every direction'), seg: [radCen(cv, 1), cv.p] });
    else for (const k of [1, 2]) { const c = radCen(cv, k); o.push({ k: k === 1 ? 'min' : 'max', t: (k === 1 ? 'R min  ' : 'R max  ') + radR(cv['r' + k]) + '  ' + radSide(cv['s' + k]) + '  ' + radXYZ(cv['d' + k], 2), seg: c ? [c, cv.p] : null }); }
    if (cv.src === 'cyl' || radSame(cv)) o.push({ k: 'd', t: 'Ø  ' + f2(2 * cv.r1) + ' mm' });
    o.push({ k: 'len', t: L('Pháp tuyến  ', 'Normal  ') + radXYZ(cv.n, 2) });
    return o;
  }
  // the two directions as arrows, the bend of the surface along each, the normal, and the line to the centre of R min
  function radDraw(cv, strong) {
    const px = 2 * cam.zoom / H, len = radSet(2) * px, w = strong ? 2.6 : 1.8, p = project(cv.p), dark = 'rgba(8,10,14,0.8)';
    const at = function (k, a) {                              // the point an arc length a along direction k, on its circle
      const r = cv['r' + k], d = cv['d' + k], s = cv['s' + k];
      return r ? V.add(cv.p, V.add(V.mul(d, r * Math.sin(a / r)), V.mul(cv.n, s * r * (1 - Math.cos(a / r))))) : V.add(cv.p, V.mul(d, a));
    };
    const arrow = function (d, col, both) {
      for (const s of both ? [1, -1] : [1]) { const q = project(V.add(cv.p, V.mul(d, s * len))); if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 4) continue; line2(p, q, dark, w + 2.5); line2(p, q, col, w); arrow2(p, q, col, 11, 4.5, dark); }
    };
    if (cv.r1) {
      for (const k of [2, 1]) {
        const r = cv['r' + k], col = k === 1 ? RD_COL.a : RD_COL.b;
        if (!r || (k === 2 && radSame(cv))) continue;
        const whole = r < 6 * len, a = whole ? Math.PI * r : 1.6 * len, q = [];
        for (let i = -48; i <= 48; i++) q.push(project(at(k, a * i / 48)));
        ctx.setLineDash([5, 4]); poly2(q, col, 1.4); ctx.setLineDash([]);
        if (whole) { const c = project(radCen(cv, k)); ctx.setLineDash([2, 3]); line2(p, c, col, 1.4); ctx.setLineDash([]); dot2(c, dark, 4.5); dot2(c, col, 3); }
      }
      arrow(cv.d2, radSame(cv) ? RD_COL.a : RD_COL.b, true); arrow(cv.d1, RD_COL.a, true);
    }
    arrow(cv.n, RD_COL.n, false);
    dot2(p, '#14181d', 5); dot2(p, '#ffffff', 3.2);
  }
  // hovering: arrows at the point, label beside the cursor
  function drawRadHov() {
    const q = S.radHov;
    if (!q || S.tool !== 'radius' || !q.at) return;
    if (q.cv) radDraw(q.cv, true);
    const rows = radCall(q.cv, q.edge), rh = 18;
    ctx.font = '13px "Segoe UI", Arial, sans-serif';
    let w = 0; for (const r of rows) w = Math.max(w, ctx.measureText(r.t).width);
    w += 22; const h = rows.length * rh + 6;
    let x = q.at[0] + 22, y = q.at[1] + 22;
    const dk = $('pop_measure').getBoundingClientRect(), cr = canvas.getBoundingClientRect(), right = dk.width ? Math.min(W, dk.left - cr.left) : W;      // not under the Measure panel
    if (x + w > right - 6) x = q.at[0] - 22 - w; if (y + h > H - 6) y = q.at[1] - 22 - h;
    ctx.fillStyle = 'rgba(14,18,22,0.93)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = 'rgba(255,225,74,0.8)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    rows.forEach(function (r, k) { const ry = y + 3 + k * rh; ctx.fillStyle = ROWC[r.k] || '#e8f6ff'; ctx.fillRect(x + 5, ry + 4, 4, rh - 8); ctx.fillStyle = '#ffffff'; ctx.fillText(r.t, x + 14, ry + 13.5); });
  }
