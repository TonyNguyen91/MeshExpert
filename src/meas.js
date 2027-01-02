  // ================= Distance / Angle: snapping, lit-up entities, live preview, entities made by hand =================
  // What the mouse is over (point, edge, round edge / cylinder / sphere, plane) lights up before the click; picked things
  // stay lit in the colour of their box (1 orange, 2 cyan, 3 green). With one thing picked the result follows the mouse.
  // Where nothing is recognised a small menu offers to make a point, line, plane or circle by hand.
  // An entity is what entityAt() gives; here it also carries body / geo / key / tris (to light the face on the graphics card).
  // S.tmp holds the picks that wait: points with .e (entity) and .g (point / line / plane it stands for).
  const MZ = { man: null, once: false, pts: [], last: null, hov: null, prev: null, ask: null, at: [0, 0], alt: false };
  const MZ_COL = ['#ffa52e', '#35d0ff', '#9ee37d'], MZ_RGB = [[1, 0.6, 0.12], [0.16, 0.78, 1], [0.6, 0.9, 0.45]], MZ_HOT = '#ffe14a';
  const MZ_NEED = { point: 1, line: 2, plane: 3, circle: 3, fit: 1 };
  const MZ_CHIP = { point: ['point', 'center'], edge: ['line'], radius: ['circle', 'axis', 'face'], plane: ['plane'] };
  const MZ_SET = [['mzTol', 12, 4, 30], ['mzGlow', 60, 10, 100], ['mzTxt', 14, 10, 28], ['mzFit', 30, 8, 200]];
  MZ_SET.forEach(function (q) {
    const n = $(q[0]), r = $(q[0] + 'R');
    let v = q[1]; try { const t = parseFloat(localStorage.getItem('mx.' + q[0])); if (t >= q[2] && t <= q[3]) v = t; } catch (e) { /* no storage */ }
    n.value = r.value = v;
    const put = function (x, from) { x = Math.max(q[2], Math.min(q[3], isFinite(x) ? x : q[1])); if (from !== n) n.value = x; if (from !== r) r.value = x; try { localStorage.setItem('mx.' + q[0], x); } catch (e) { /* no storage */ } dirty = true; };
    r.addEventListener('input', function () { put(+r.value, r); });
    n.addEventListener('input', function () { put(parseFloat(n.value), n); });
    n.addEventListener('change', function () { put(parseFloat(n.value)); });
    r.addEventListener('dblclick', function () { put(q[1]); });
  });
  const mzSet = function (i) { const q = MZ_SET[i], v = parseFloat($(q[0]).value); return isFinite(v) ? Math.max(q[2], Math.min(q[3], v)) : q[1]; };
  const mzOn = function () { return S.tool === 'dist' || S.tool === 'angle'; };
  const mzMid = function (e) { return V.mul(V.add(e.pts[0], e.pts[e.pts.length - 1]), 0.5); };
  const isArc = function (e) { return e.kind === 'edge' && e.sub === 'arc' && !!e.c; };
  const isRound = function (e) { return e.kind === 'cyl' || e.kind === 'sphere'; };

  // ---------- what is under the mouse ----------
  function mzTag(e, h) {                                     // remember the body, so the light goes out when it is moved or changed
    const b = h.body; e.body = b; e.geo3 = b.geo; e.key = b.matrix.join() + '|' + b.off.join(); e.bname = b.name;
    if ((e.kind === 'plane' || isRound(e)) && featKnown(b)) e.tris = skRegTris(b, b.feat.f, b.feat.f.reg[h.tri]);
    return e;
  }
  const mzLive = function (e) { const b = e.body; return !b || (b.visible && S.bodies.indexOf(b) >= 0 && b.geo === e.geo3 && b.matrix.join() + '|' + b.off.join() === e.key); };
  // centres of round edges and middles of straight edges near the cursor; a hole has its centre in empty space, so every body counts
  function mzCentre(px, py) {
    const F = S.flt, tol = mzSet(0) * 0.8, pxw = 2 * cam.zoom / H, w = viewer(), mids = F.point && (MZ.man || S.tmp.length); let best = null, bd = tol;     // the first click in the middle of an edge takes the edge
    for (const b of S.bodies) {
      if (!b.visible || !featKnown(b)) continue;
      const off = S.cmp ? [0, 0, 0] : b.off;
      for (const c of b.feat.f.chains) {
        let q, t;
        if (c.type === 'arc' && c.c && F.center) { if (c.r < 9 * pxw) continue; q = V.add(c.c, off); t = 'c'; }
        else if (c.type === 'line' && mids) { if (c.len < 50 * pxw) continue; q = V.add(V.mul(V.add(c.pts[0], c.pts[c.pts.length - 1]), 0.5), off); t = 'm'; }
        else continue;
        const s = project(q), d = Math.hypot(s[0] - px, s[1] - py);
        if (d > bd + 0.01 || (t === 'm' && d > tol * 0.5) || (best && d > bd - 0.01 && V.dot(q, w) <= V.dot(best.p, w))) continue;
        const o = pick(s[0], s[1]); if (o && V.dot(o.point, w) > V.dot(q, w) + 6 * pxw) continue;   // behind something
        bd = d; best = { kind: 'point', p: q, at: q, lines: [c.pts.map(function (x) { return V.add(x, off); })], text: t === 'c' ? L('Tâm R ', 'Centre R ') + f2(c.r) : L('Trung điểm', 'Midpoint'), body: b };
      }
    }
    if (best) { const b = best.body; best.geo3 = b.geo; best.key = b.matrix.join() + '|' + b.off.join(); best.bname = b.name; best.d = bd; }
    return best;
  }
  function mzRaw(px, py, alt) {
    const cm = comAt(px, py); if (cm) return { kind: 'point', p: cm, at: cm, text: L('Trọng tâm', 'Centre of mass') };
    const h = pickNear(px, py), fk = !alt && h ? featSoon(h.body) : null, ct = alt ? null : mzCentre(px, py), g = alt ? null : geoAt(px, py, { thru: false });
    let e = null;
    if (h && alt) { const p = snapPoint(h, px, py); return mzTag({ kind: 'point', p: p, at: p, free: true, alt: true }, h); }
    if (fk) {
      e = entityAt(h, px, py, false, mzSet(0));
      if (e.free) e.p = e.at = h.point;
      if (ct && !(e.kind === 'point' && !e.free && Math.hypot(project(e.p)[0] - px, project(e.p)[1] - py) <= ct.d)) e = ct;
    } else if (!g) e = ct;
    if (g && !(g.kind !== 'point' && e && e.kind === 'point' && !e.free)) { g.bname = ''; return g; }      // a corner, centre or midpoint goes before a line or plane of the Geometry
    if (!h || e === ct) return e || (h ? mzTag({ kind: 'point', p: h.point, at: h.point, free: true, wait: true }, h) : null);
    return mzTag(e, h);
  }
  // nearest point of a polyline to p
  function mzOnPoly(p, l) {
    let bd = Infinity, bp = l[0];
    for (let i = 0; i + 1 < l.length; i++) { const a = l[i], ab = V.sub(l[i + 1], a), t2 = V.dot(ab, ab), t = t2 > 0 ? Math.max(0, Math.min(1, V.dot(V.sub(p, a), ab) / t2)) : 0, q = V.add(a, V.mul(ab, t)), d = V.len(V.sub(q, p)); if (d < bd) { bd = d; bp = q; } }
    return [bd, bp];
  }
  const mzDirs = function () { return S.tool === 'angle' && S.tmp.length > 0 && S.tmp[0].g.t !== 'point'; };     // the angle waits for a second line / plane
  const mzPts = function () { return S.tool === 'angle' && S.tmp.length > 0 && S.tmp[0].g.t === 'point'; };      // the angle waits for points
  function mzEnt(px, py, alt) {
    if (MZ.man === 'fit') return mzFit(px, py);
    const wantP = MZ.man || mzPts(), wantD = !wantP && mzDirs(), f0 = S.flt;
    if (wantD) S.flt = Object.assign({}, f0, { point: false, center: false });      // corners must not get in the way of edges
    let e; try { e = mzRaw(px, py, alt && !wantD); } finally { S.flt = f0; }
    if (!e || e.wait) return e;
    if (wantD && mzGeo(e).t === 'point') { e.free = true; e.no = true; return e; }
    if (wantP && e.kind !== 'point') {
      const p = e.kind === 'edge' ? mzOnPoly(e.at, e.pts)[1] : e.at;
      return { kind: 'point', p: p, at: p, lines: e.kind === 'edge' ? e.lines : null, text: e.kind === 'edge' ? L('Điểm trên cạnh', 'Point on edge') : L('Điểm trên mặt', 'Point on face'), body: e.body, geo3: e.geo3, key: e.key, bname: e.bname };
    }
    if (wantP && e.free) { e.free = false; e.text = L('Điểm trên mặt', 'Point on face'); }
    return e;
  }
  // best flat plane through the mesh around the cursor: heights over the face under the mouse, weighted by area
  function mzFit(px, py) {
    const h = pickNear(px, py); if (!h) return null;
    const g = h.body.geo, P = g.positions, I = g.indices, m = h.dm, R = mzSet(3) * 2 * cam.zoom / H, T = [], W = [], o = h.point;
    const X = function (i) { const v = 3 * i, x = P[v], y = P[v + 1], z = P[v + 2]; return [m[0] * x + m[4] * y + m[8] * z + m[12] - o[0], m[1] * x + m[5] * y + m[9] * z + m[13] - o[1], m[2] * x + m[6] * y + m[10] * z + m[14] - o[2]]; };
    const fl = M.det3(m) < 0 ? -1 : 1, nh = h.normal, t3 = function (t) { return [X(I[t]), X(I[t + 1]), X(I[t + 2])]; };
    const q0 = t3(3 * h.tri), side = V.dot(V.cross(V.sub(q0[1], q0[0]), V.sub(q0[2], q0[0])), nh) * fl < 0 ? -fl : fl;
    const far = 4 * R;
    for (let t = 0; t < I.length; t += 3) {
      if (t !== 3 * h.tri) {                                 // far triangles go out before anything is allocated
        const v = 3 * I[t], x = P[v], y = P[v + 1], z = P[v + 2];
        if (Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12] - o[0]) > far || Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13] - o[1]) > far || Math.abs(m[2] * x + m[6] * y + m[10] * z + m[14] - o[2]) > far) continue;
      }
      const a = X(I[t]);
      const b = X(I[t + 1]), c = X(I[t + 2]), x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3;
      if (t !== 3 * h.tri && x * x + y * y + z * z > R * R) continue;
      const k = V.cross(V.sub(b, a), V.sub(c, a)), l = V.len(k); if (!(l > 0) || side * V.dot(k, nh) < 0.5 * l) continue;
      T.push(t / 3); W.push([a, b, c, l]);
    }
    let n = nh, c0 = [0, 0, 0], rms = 0;
    if (T.length > 2) for (let it = 0; it < 4; it++) {
      const u = anyPerp(n), v = V.cross(n, u); let s = 0, x = 0, y = 0, z = 0, xx = 0, xy = 0, yy = 0, xz = 0, yz = 0, zz = 0;
      for (const w of W) for (let k = 0; k < 3; k++) { const q = w[k], g3 = w[3], a = V.dot(q, u), b = V.dot(q, v), d = V.dot(q, n); s += g3; x += g3 * a; y += g3 * b; z += g3 * d; xx += g3 * a * a; xy += g3 * a * b; yy += g3 * b * b; xz += g3 * a * d; yz += g3 * b * d; zz += g3 * d * d; }
      x /= s; y /= s; z /= s; xx = xx / s - x * x; xy = xy / s - x * y; yy = yy / s - y * y; xz = xz / s - x * z; yz = yz / s - y * z; zz = zz / s - z * z;
      const det = xx * yy - xy * xy; if (!(det > 1e-12 * xx * yy)) break;
      const A = (xz * yy - yz * xy) / det, B = (yz * xx - xz * xy) / det;
      c0 = V.add(V.add(V.mul(u, x), V.mul(v, y)), V.mul(n, z)); rms = Math.sqrt(Math.max(0, zz - A * xz - B * yz) / (1 + A * A + B * B));
      n = V.norm(V.sub(n, V.add(V.mul(u, A), V.mul(v, B))));
    }
    const at = V.add(o, V.mul(n, V.dot(c0, n))), u = anyPerp(n), v = V.cross(n, u), ring = [];
    for (let k = 0; k <= 48; k++) ring.push(V.add(at, V.add(V.mul(u, R * Math.cos(k / 48 * 6.2832)), V.mul(v, R * Math.sin(k / 48 * 6.2832)))));
    const e = mzTag({ kind: 'plane', n: n, p: at, at: at, lines: [ring], fill: true, text: L('Mặt khớp ±', 'Fitted plane ±') + f2(rms, 3) }, h);
    e.tris = T; return e;
  }

  // ---------- from picks to a result ----------
  function mzGeo(e) {
    if (e.kind === 'cyl') return { t: 'line', p: footLine(e.at, { p: e.c, d: e.dir }), d: e.dir };
    if (S.tool === 'angle' && isArc(e) && e.n) return { t: 'line', p: e.c, d: V.norm(e.n) };
    return entGeo(e);
  }
  // two round things with centres (or axes) at A and B: nearest and farthest places of their surfaces
  function mzSurf(A, B, r1, r2, perp, nest, far) {
    const w = V.sub(B, A), d = V.len(w), u = d > 1e-7 * (1 + r1 + r2) ? V.mul(w, 1 / d) : perp, at = function (p, k) { return V.add(p, V.mul(u, k)); }, out = {};
    if (d >= r1 + r2) out.mn = [at(A, r1), at(B, -r2)];
    else if (nest && d <= Math.abs(r1 - r2)) out.mn = r1 > r2 ? [at(A, r1), at(B, r2)] : [at(A, -r1), at(B, -r2)];
    if (far) out.mx = [at(A, -r1), at(B, r2)];
    return out;
  }
  function mzDist(e1, e2) {
    const a = mzGeo(e1), b = mzGeo(e2), d = entDist(a, b); if (!d) return null;
    const m = measNew('dist', d), put = function (s) { m.pts = [s[0].slice(), s[1].slice()]; const w = V.sub(s[1], s[0]); m.v = V.len(w); m.dv = w; m.d = w.map(Math.abs); };
    put(d); m.ents = [entLabel(e1), entLabel(e2)]; m.an = [e1.at.slice(), e2.at.slice()];
    if (isRound(e1) || isRound(e2)) {
      m.ax = true;
      if (!isArc(e1) && !isArc(e2) && !(e1.kind === 'edge' && e1.sub !== 'line') && !(e2.kind === 'edge' && e2.sub !== 'line')) {
        const r1 = isRound(e1) ? e1.r : 0, r2 = isRound(e2) ? e2.r : 0, c = e1.kind === 'cyl' ? e1 : e2.kind === 'cyl' ? e2 : null, pl = e1.kind === 'plane' || e2.kind === 'plane';
        const par = !(a.t === 'line' && b.t === 'line') || Math.abs(V.dot(a.d, b.d)) > 1 - 1e-6;
        const s = mzSurf(d[0], d[1], r1, r2, c ? anyPerp(c.dir) : pl ? (e1.kind === 'plane' ? e1 : e2).n : [1, 0, 0], par && !pl, par);
        if (s.mn) m.mn = s.mn; if (s.mx) m.mx = s.mx;
      }
    } else if (isArc(e1) || isArc(e2)) {
      const p1 = entPoints(e1), p2 = entPoints(e2);
      if (!p1 || !p2) m.ax = true;                           // centre to a plane
      else {
        m.cd = [m.pts[0], m.pts[1]]; m.show = 'cen';
        const k = isArc(e1) && isArc(e2) && e1.closed && e2.closed && e1.n && e2.n && Math.abs(V.dot(V.norm(e1.n), V.norm(e2.n))) > 1 - 1e-6 && Math.abs(V.dot(V.sub(e2.c, e1.c), V.norm(e1.n))) < 1e-5 * (e1.r + e2.r);
        const s = k ? mzSurf(e1.c, e2.c, e1.r, e2.r, anyPerp(V.norm(e1.n)), true, true) : {};
        m.mx = s.mx || mzFar(p1, p2); put(s.mn || mzNear(p1, p2));
      }
    } else {
      const p1 = entPoints(e1), p2 = entPoints(e2);
      if (p1 && p2 && (p1.length > 1 || p2.length > 1)) { m.mx = mzFar(p1, p2); const s = mzNear(p1, p2); if (V.len(V.sub(s[1], s[0])) < m.v - 1e-9 || (e1.sub === 'curve' || e2.sub === 'curve')) put(s); }
    }
    const lens = [e1, e2].filter(function (e) { return e.kind === 'edge'; }).map(function (e) { return e.len; });
    if (lens.length) m.lens = lens;
    return m;
  }
  function mzFar(p1, p2) { let best = -1, pr = null; for (const a of p1) for (const b of p2) { const d = V.len(V.sub(b, a)); if (d > best) { best = d; pr = [a, b]; } } return pr; }
  function mzNear(p1, p2) {
    let bm = Infinity, pm = null;
    for (const a of p1) { const r = mzOnPoly(a, p2); const d = V.len(V.sub(r[1], a)); if (d < bm) { bm = d; pm = [a, r[1]]; } }
    for (const b of p2) { const r = mzOnPoly(b, p1); const d = V.len(V.sub(r[1], b)); if (d < bm) { bm = d; pm = [r[1], b]; } }
    return pm;
  }
  // the angle between two lines / planes: the vertex where they meet, the legs towards what was picked
  function mzAngle(e1, e2) {
    const a = mzGeo(e1), b = mzGeo(e2), far = 2 * mainCam.radius, neg = function (v) { return V.mul(v, -1); }; let at = e2.at, u, w;
    if (a.t === 'line' && b.t === 'line') {
      const k = V.dot(a.d, b.d), D = entDist(a, b); u = a.d; w = k < 0 ? neg(b.d) : b.d;
      if (Math.abs(k) < 1 - 1e-9) {
        if (V.len(V.sub(D[1], at)) < far) at = D[1];
        const s1 = e1.kind === 'edge' && e1.sub === 'line' ? V.sub(mzMid(e1), D[0]) : null, s2 = e2.kind === 'edge' && e2.sub === 'line' ? V.sub(mzMid(e2), D[1]) : null;
        if (s1 && s2 && V.len(V.sub(D[0], D[1])) < 0.01 * (e1.len + e2.len) && V.len(s1) > 0.05 * e1.len && V.len(s2) > 0.05 * e2.len) { u = V.dot(s1, a.d) < 0 ? neg(a.d) : a.d; w = V.dot(s2, b.d) < 0 ? neg(b.d) : b.d; }   // two edges that meet: the angle as seen
      }
    } else if (a.t === 'plane' && b.t === 'plane') {
      const ax = V.cross(a.n, b.n);
      if (V.len(ax) < 1e-6) u = w = anyPerp(a.n);
      else {
        const X = V.mul(V.add(V.mul(V.cross(b.n, ax), V.dot(a.n, a.p)), V.mul(V.cross(ax, a.n), V.dot(b.n, b.p))), 1 / V.dot(ax, ax)), axn = V.norm(ax), v = V.add(X, V.mul(axn, V.dot(V.sub(at, X), axn)));
        u = V.norm(V.cross(ax, a.n)); if (V.dot(u, V.sub(a.p, v)) < 0) u = neg(u);
        w = V.norm(V.cross(ax, b.n)); if (V.dot(w, V.sub(b.p, v)) < 0) w = neg(w);
        if (V.len(V.sub(v, at)) < far) at = v;
      }
    } else {
      const ln = a.t === 'line' ? a : b, pl = a.t === 'line' ? b : a, k = V.dot(ln.d, pl.n);
      u = k < 0 ? neg(ln.d) : ln.d;
      const pr = V.sub(u, V.mul(pl.n, Math.abs(k)));
      w = V.len(pr) < 1e-6 ? anyPerp(pl.n) : V.norm(pr);
      if (Math.abs(k) > 1e-4) { const x = V.add(ln.p, V.mul(ln.d, V.dot(V.sub(pl.p, ln.p), pl.n) / k)); if (V.len(V.sub(x, at)) < far) at = x; }
      if (a.t !== 'line') { const q = u; u = w; w = q; }
    }
    const s0 = mainCam.radius * 0.18, leg = function (p) { return Math.max(0.5 * s0, Math.min(1.6 * s0, V.len(V.sub(p, at)))); };
    const m = measNew('angle', [V.add(at, V.mul(u, leg(e1.at))), at, V.add(at, V.mul(w, leg(e2.at)))]);
    m.ents = [entLabel(e1), entLabel(e2)];
    return m;
  }
  // the result of these entities, null while something is missing
  function mzCalc(E) {
    if (S.tool === 'dist') return E.length < 2 ? null : mzDist(E[0], E[1]) || mzAngle(E[0], E[1]);
    if (E.length < 2) return null;
    if (mzGeo(E[0]).t !== 'point') return mzGeo(E[1]).t !== 'point' ? mzAngle(E[0], E[1]) : null;
    if (E.length < 3) return null;
    const m = measNew('angle', E.slice(0, 3).map(function (e) { return e.kind === 'point' ? e.p : e.at; })); m.ents = E.map(entLabel); return m;
  }

  // ---------- clicks ----------
  function mzClear() { S.tmp = []; S.lenFirst = undefined; MZ.pts = []; MZ.last = null; MZ.prev = null; }
  function mzReset() { MZ.man = null; MZ.pts = []; MZ.last = null; MZ.hov = null; MZ.prev = null; mzAskClose(); mzShow(); }
  function mzEsc() {
    if (!mzOn()) return false;
    if (MZ.ask) mzAskClose(); else if (MZ.man) { MZ.man = null; MZ.pts = []; } else if (S.tmp.length) mzClear(); else return false;
    MZ.prev = null; dirty = true; updateMeasPanel(); return true;
  }
  function mzHover(px, py) {
    MZ.at = [px, py];
    let e = mzEnt(px, py, MZ.alt);
    MZ.hov = e; MZ.prev = null;
    if (e && !e.no && !e.wait && !MZ.man && S.tmp.length && !(e.free && !e.alt)) MZ.prev = mzCalc(S.tmp.map(function (p) { return p.e; }).concat([e]));
    updateMeasPanel(); dirty = true;
    return e && !(e.free && !e.alt) ? e : null;
  }
  function mzClick(px, py, alt) {
    const asked = !!MZ.ask; mzAskClose();
    const e = mzEnt(px, py, alt);
    if (!e) {
      if (asked) return;
      if (S.tmp.length || MZ.pts.length || MZ.last) { mzClear(); updateMeasPanel(); dirty = true; } else flash(L('Không trúng mesh nào', 'No mesh under the cursor'));
      return;
    }
    if (e.wait && featWait(e.body, function () { if (mzOn()) mzClick(px, py, alt); })) return;
    if (MZ.man && MZ.man !== 'fit') { mzManPt(e.p); return; }
    if (e.free && !e.alt) { mzAskOpen(px, py, e); return; }
    if (MZ.man === 'fit') { MZ.man = null; mzKeepGeo(e); }
    mzPick(e);
  }
  function mzPick(e) {
    const t = S.tool, g = mzGeo(e), p = (e.kind === 'point' ? e.p : e.at).slice(); p.g = g; p.e = e;
    MZ.last = null; MZ.prev = null; if (!S.tmp.length) S.lenFirst = undefined;
    if (t === 'angle' && S.tmp.length && (S.tmp[0].g.t === 'point') !== (g.t === 'point')) S.tmp = [];       // points and lines do not mix: start again with this one
    if (S.tmp.some(function (q) { return e.kind === 'point' && q.e.kind === 'point' && V.len(V.sub(q.e.p, e.p)) < 1e-9; })) { flash(L('Điểm này đã chọn rồi', 'This point is picked already')); return; }
    if (t === 'dist' && !S.tmp.length && e.kind === 'edge') {  // an edge alone: its length; a second pick turns it into a distance
      pushMeasure({ type: 'len', pts: e.pts, v: e.len, sub: e.sub, r: e.r, c: e.c, ents: [entLabel(e)], solo: true });
      S.lenFirst = S.measures.length - 1; MZ.lenU = hist.undo[hist.undo.length - 1];
    }
    S.tmp.push(p);
    const E = S.tmp.map(function (q) { return q.e; }), m = mzCalc(E);
    if (m) {
      const s = S.measures[S.lenFirst];
      if (s && s.solo) { S.measures.splice(S.lenFirst, 1); if (MZ.lenU && MZ.lenU === hist.undo[hist.undo.length - 1]) { hist.undo.pop(); updateHistBtns(); } }
      if (t === 'dist' && m.type === 'angle') flash(L('Hai đối tượng cắt nhau (khoảng cách 0): hiện góc giữa chúng', 'The two cross each other (distance 0): showing the angle between them'));
      S.tmp = []; S.lenFirst = undefined; MZ.man = null; MZ.last = E; pushMeasure(m);
    }
    updateMeasPanel(); dirty = true;
  }

  // ---------- made by hand ----------
  function mzMan(k, once) { MZ.man = MZ.man === k && !once ? null : k; MZ.once = !!once || k !== 'point'; MZ.pts = []; MZ.prev = null; mzAskClose(); updateMeasPanel(); dirty = true; }
  function mzManPt(p) {
    const k = MZ.man; MZ.pts.push(p.slice()); dirty = true;
    if (MZ.pts.length < MZ_NEED[k]) { updateMeasPanel(); return; }
    const P = MZ.pts, e = mzMake(k, P); MZ.pts = [];
    if (!e) { flash(k === 'line' ? L('Hai điểm trùng nhau', 'The two points are the same') : L('3 điểm thẳng hàng', 'The 3 points are in a line')); updateMeasPanel(); return; }
    if (MZ.once) MZ.man = null;
    mzKeepGeo(e); mzPick(e);
  }
  function mzMake(k, P) {
    if (k === 'point') return { kind: 'point', p: P[0], at: P[0], text: L('Điểm tự tạo', 'Own point') };
    const d = V.sub(P[1], P[0]); if (V.len(d) < 1e-9) return null;
    if (k === 'line') return { kind: 'edge', sub: 'line', pts: [P[0], P[1]], len: V.len(d), dir: V.norm(d), p: P[0], at: V.mul(V.add(P[0], P[1]), 0.5), lines: [[P[0], P[1]]], text: L('Đường tự tạo', 'Own line') };
    const f = V.sub(P[2], P[0]), n0 = V.cross(d, f); if (V.len(n0) < 1e-6 * V.len(d) * V.len(f) || V.len(f) < 1e-9) return null;
    const n = V.norm(n0);
    if (k === 'plane') {
      const c = V.mul(V.add(V.add(P[0], P[1]), P[2]), 1 / 3), u = V.norm(d), v = V.cross(n, u); let s = 0; for (const q of P) s = Math.max(s, V.len(V.sub(q, c)));
      const sq = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(function (k2) { return V.add(c, V.add(V.mul(u, k2[0] * s), V.mul(v, k2[1] * s))); });
      return { kind: 'plane', n: n, p: c, at: c, size: 2 * s, u: u, lines: [sq], fill: true, text: L('Mặt tự tạo', 'Own plane') };
    }
    const m = measNew('radius', P); if (!m) return null;
    const u = V.norm(V.sub(P[0], m.c)), v = V.cross(m.n, u), pts = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * 2 * Math.PI; pts.push(V.add(m.c, V.add(V.mul(u, m.r * Math.cos(a)), V.mul(v, m.r * Math.sin(a))))); }
    return { kind: 'edge', sub: 'arc', closed: true, c: m.c, n: m.n, r: m.r, pts: pts, len: 2 * Math.PI * m.r, p: pts[0], at: P[0], lines: [pts], text: L('Tròn tự tạo R ', 'Own circle R ') + f2(m.r) };
  }
  function mzKeepGeo(e) {                                    // as a Geometry too, when asked
    if (!$('mzKeep').checked) return;
    if (e.kind === 'point') geoAdd({ type: 'point', p: e.p.slice() });
    else if (e.kind === 'plane') geoAdd({ type: 'plane', p: e.p.slice(), n: e.n.slice(), u: anyPerp(e.n), size: e.size || sceneSize() });
    else if (e.sub === 'line') geoAdd({ type: 'line', p: e.pts[0].slice(), p2: e.pts[1].slice() });
    else { const w = V.mul(e.n, Math.max(e.r, sceneSize() * 0.15)); geoAdd({ type: 'axis', p: V.sub(e.c, w), p2: V.add(e.c, w) }); }
  }
  // nothing recognised where the click fell: make something there
  function mzAskOpen(px, py, e) {
    const el = $('mzAsk'); MZ.ask = e; MZ.askXY = [px, py];
    $('mzAskT').textContent = e.no ? L('Cần cạnh, trục hoặc mặt', 'Needs an edge, axis or plane') : L('Không bắt được, tạo:', 'Nothing caught, make:');
    el.querySelector('[data-mzm=point]').style.display = e.no || mzDirs() ? 'none' : '';
    el.classList.add('on');
    const dk = $('pop_measure').getBoundingClientRect(), right = dk.width ? Math.min(W, dk.left - canvas.getBoundingClientRect().left) : W;      // not over the Measure panel
    el.style.left = Math.max(4, px + 14 + el.offsetWidth > right - 4 ? Math.min(right - 4, px - 14) - el.offsetWidth : px + 14) + 'px'; el.style.top = Math.max(4, Math.min(H - el.offsetHeight - 4, py + 14)) + 'px';
    dirty = true;
  }
  function mzAskClose() { if (MZ.ask) { MZ.ask = null; dirty = true; } $('mzAsk').classList.remove('on'); }
  $('mzAsk').addEventListener('click', function (ev) {
    const b = ev.target.closest('[data-mzm]'); if (!b || !MZ.ask) return;
    const k = b.dataset.mzm, e = MZ.ask, q = MZ.askXY; mzMan(k, true);
    if (k === 'fit') { cam = mainCam; mzClick(q[0], q[1], false); } else mzManPt(e.p);
  });
  $('mzMan').addEventListener('click', function (ev) { const b = ev.target.closest('[data-mzm]'); if (b) mzMan(b.dataset.mzm, false); });

  // ---------- panel ----------
  document.querySelectorAll('#mzChips [data-mzt]').forEach(function (b) {
    b.addEventListener('click', function () { const K = MZ_CHIP[b.dataset.mzt], on = K.some(function (k) { return S.flt[k]; }); K.forEach(function (k) { S.flt[k] = !on; }); showFlt(); });
  });
  const mzKind = function (e) { return !e || (e.free && !e.alt) ? '' : e.kind === 'plane' ? 'plane' : isRound(e) || isArc(e) ? 'radius' : e.kind === 'edge' ? 'edge' : 'point'; };
  function mzShow() {
    const on = mzOn(), hk = on && !MZ.man ? mzKind(MZ.hov) : '';
    $('mzOpt').style.display = $('mzOpt2').style.display = on ? 'block' : 'none';
    document.querySelectorAll('#mzChips [data-mzt]').forEach(function (b) { b.classList.toggle('on', MZ_CHIP[b.dataset.mzt].some(function (k) { return S.flt[k]; })); b.classList.toggle('hit', b.dataset.mzt === hk); });
    document.querySelectorAll('#mzMan [data-mzm]').forEach(function (b) { b.classList.toggle('on', on && b.dataset.mzm === MZ.man); if (b.dataset.mzm === 'point') b.disabled = on && mzDirs(); });
    $('mzFitRow').style.display = MZ.man === 'fit' ? '' : 'none';
    if (!on) return;
    const wait = S.tmp.length > 0, E = wait ? S.tmp.map(function (p) { return p.e; }) : MZ.last || [], n = S.tool === 'angle' && E.length && mzGeo(E[0]).t === 'point' ? 3 : 2, hv = MZ.hov && !MZ.man && (wait || !MZ.last) && mzKind(MZ.hov) ? MZ.hov : null;
    let h = '';
    for (let i = 0; i < n; i++) {
      const e = E[i], act = i === (wait || !MZ.last ? E.length : -1), t = e ? entLabel(e) : act && MZ.man && MZ.pts.length ? MZ.pts.length + ' / ' + MZ_NEED[MZ.man] : act && hv ? entLabel(hv) : '';
      h += '<div class="gslot' + (act ? ' act' : '') + '" data-i="' + i + '"><span class="gn" style="background:' + (e ? MZ_COL[i] : 'transparent') + ';border:2px solid ' + MZ_COL[i] + ';color:' + (e ? '#111' : 'inherit') + '">' + (i + 1) + '</span><span class="gv' + (e ? '' : ' none') + '">' + (t ? t.replace(/</g, '&lt;') : '…') + '</span>' + (e && wait ? '<span class="gx">✕</span>' : '') + '</div>';
    }
    const el = $('mzSlots'); if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
  }
  $('mzSlots').addEventListener('click', function (ev) {
    const x = ev.target.closest('.gx'); if (!x) return;
    S.tmp.splice(+x.parentNode.dataset.i, 1); S.lenFirst = undefined; MZ.prev = null; updateMeasPanel(); dirty = true;
  });
  const mzShown = function () { return mzOn() && MZ.prev ? MZ.prev : S.measures[S.measSel]; };
  // the big number and its choices, over the detail rows
  function mzHead(m) {
    if (m.type === 'dist') {
      const A = measAlts(m), c = A[0], N = { min: L('Nhỏ nhất', 'Min'), cen: L('Tâm', 'Centre'), max: L('Lớn nhất', 'Max') }, d = V.sub(c.seg[1], c.seg[0]);
      return '<div class="mzVal">' + f2(c.v, 3) + '<i>mm</i></div>' + (A.length > 1 ? '<div class="seg mzAlt">' + ['min', 'cen', 'max'].map(function (k) { const a = A.find(function (x) { return x.k === k; }); return a ? '<button data-show="' + k + '"' + (k === c.k ? ' class="on"' : '') + '>' + N[k] + '<b>' + f2(a.v) + '</b></button>' : ''; }).join('') + '</div>' : '') +
        '<div class="mzD">' + d.map(function (v, k) { return '<span><i style="color:' + AXC[k] + '">Δ' + AXN[k] + '</i>' + f2(Math.abs(v), 3) + '</span>'; }).join('') + '</div>';
    }
    if (m.type === 'angle') return '<div class="mzVal">' + f2(m.v, 2) + '<i>°</i></div><div class="seg"><button data-flip="1">' + L('Đổi sang góc bù ', 'Use the supplement ') + f2(180 - m.v, 2) + '°</button></div>';
    if (m.type === 'len' && m.sub === 'arc') return '<div class="mzVal">R ' + f2(m.r, 3) + '<i>mm</i></div>';
    return '<div class="mzVal">' + f2(m.v, 3) + '<i>mm</i></div>';
  }
  $('measPanel').addEventListener('click', function (ev) {
    const b = ev.target.closest('[data-show],[data-flip]'), m = S.measures[S.measSel]; if (!b || !m) return;
    if (b.dataset.show) m.show = b.dataset.show; else { m.pts[2] = V.sub(V.mul(m.pts[1], 2), m.pts[2]); m.v = 180 - m.v; }
    updateMeasList(); dirty = true;
  });

  // ---------- drawing ----------
  function drawMsFaces(only) {
    if (!mzOn()) return;
    const k = mzSet(1) / 100 * 0.75, put = function (e, rgb, slot) { if (e && e.tris && !e.free && mzLive(e) && (!only || only === e.body)) hlTris(e.body, e.tris, [rgb[0], rgb[1], rgb[2], k], slot); };
    (S.tmp.length ? S.tmp.map(function (p) { return p.e; }) : MZ.last || []).forEach(function (e, i) { put(e, MZ_RGB[i], i + 2); });
    put(MZ.hov, [1, 0.88, 0.29], 1);
  }
  function mzGlow(e, col, num) {
    const k = mzSet(1) / 100, line = function (q, w) { ctx.globalAlpha = 0.45 * k; poly2(q, col, w + 9); ctx.globalAlpha = 1; poly2(q, 'rgba(8,10,14,0.7)', w + 2); poly2(q, col, w); };
    const face = e.kind === 'plane' || isRound(e);
    for (const l of e.lines || []) line(l.map(project), face ? 1.8 : e.kind === 'point' ? 1.5 : 3.5);
    if ((e.fill || e.geo) && e.kind === 'plane') { ctx.globalAlpha = 0.45 * k; ctx.fillStyle = col; ctx.beginPath(); e.lines[0].map(project).forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; }
    if (e.kind === 'cyl') {                                  // the axis that is measured from
      const ax = { p: e.c, d: e.dir }, f = footLine(e.at, ax); let a = Infinity, b = -Infinity;
      for (const l of e.lines || []) for (const q of l) { const s = V.dot(V.sub(q, f), e.dir); if (s < a) a = s; if (s > b) b = s; }
      if (!(b > a)) { a = -e.r; b = e.r; } const x = (b - a) * 0.12;
      ctx.setLineDash([12, 4, 2, 4]); line2(project(V.add(f, V.mul(e.dir, a - x))), project(V.add(f, V.mul(e.dir, b + x))), col, 1.8); ctx.setLineDash([]);
    }
    if (isArc(e) || e.kind === 'sphere') { const c = project(e.c); line2([c[0] - 6, c[1]], [c[0] + 6, c[1]], col, 1.6); line2([c[0], c[1] - 6], [c[0], c[1] + 6], col, 1.6); }
    if (e.kind === 'point') { const q = project(e.p); ctx.globalAlpha = 0.45 * k; dot2(q, col, 14); ctx.globalAlpha = 1; dot2(q, '#14181d', 7.5); dot2(q, col, 5.5); }
    if (num) { const q = project(e.kind === 'point' ? e.p : e.at), x = q[0] - (e.kind === 'point' ? 17 : 0), y = q[1] + (e.kind === 'point' ? 15 : 0); dot2([x, y], '#14181d', 10.5); dot2([x, y], col, 9); ctx.font = 'bold 12px "Segoe UI", Arial'; ctx.fillStyle = '#14181d'; ctx.textAlign = 'center'; ctx.fillText(String(num), x, y + 4.2); ctx.textAlign = 'left'; }
  }
  // text on a dark plate beside the cursor, kept off the Measure panel
  function mzPlate(x, y, t, col, px) {
    ctx.font = '600 ' + px + 'px "Segoe UI", Arial, sans-serif';
    const w = ctx.measureText(t).width + 14, h = px * 1.6; if (x + w > W - 6) x -= w + 36;
    ctx.fillStyle = 'rgba(14,18,22,0.93)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = col; ctx.fillRect(x, y, 3, h); ctx.fillStyle = '#ffffff'; ctx.fillText(t, x + 9, y + h * 0.69);
    return h;
  }
  function drawMs() {
    if (!mzOn()) return;
    const n0 = S.tmp.length; S.tmp = S.tmp.filter(function (p) { return !p.e || mzLive(p.e); }); if (S.tmp.length !== n0) S.lenFirst = undefined;
    if (MZ.last && !MZ.last.every(mzLive)) MZ.last = null;
    (S.tmp.length ? S.tmp.map(function (p) { return p.e; }) : MZ.last || []).forEach(function (e, i) { mzGlow(e, MZ_COL[i], i + 1); });
    const e = MZ.hov && mzLive(MZ.hov) ? MZ.hov : null, col = MZ_COL[Math.min(2, S.tmp.length)], fs = mzSet(2);
    const P = MZ.pts.concat(MZ.man && MZ.pts.length && e && !e.free && MZ.man !== 'fit' ? [e.p] : []);
    if (P.length > 1) { const ghost = P.length === MZ_NEED[MZ.man] ? mzMake(MZ.man, P) : null; if (ghost) for (const l of ghost.lines || []) { ctx.setLineDash([7, 4]); poly2(l.map(project), col, 2.2); ctx.setLineDash([]); } else poly2(P.map(project), col, 1.6); }
    MZ.pts.forEach(function (p) { const q = project(p); dot2(q, '#14181d', 7); dot2(q, col, 5); });
    if (MZ.ask) { const q = project(MZ.ask.at); ctx.strokeStyle = MZ_HOT; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 9, 0, 6.2832); ctx.stroke(); dot2(q, MZ_HOT, 3); }
    if (!e || drag) return;
    if (S.tool === 'angle' && S.tmp.length && mzPts() && !e.free) { ctx.setLineDash([6, 4]); line2(project(S.tmp[S.tmp.length - 1]), project(e.p), col, 1.6); ctx.setLineDash([]); }
    if (MZ.prev) measShape(MZ.prev, true, -1, true);
    const c = MZ.at;
    if (e.free && !e.alt) {
      if (MZ.ask) return;
      ctx.setLineDash([3, 3]); ctx.strokeStyle = '#c8d2de'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(c[0], c[1], mzSet(0), 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
      if (e.wait) mzPlate(c[0] + 20, c[1] + 18, L('Đang nhận diện...', 'Recognising...'), '#c8d2de', 12);
      return;
    }
    mzGlow(e, MZ_HOT, 0);
    let y = c[1] + 18;
    if (MZ.prev) y += mzPlate(c[0] + 20, y, MZ.prev.type === 'angle' ? f2(MZ.prev.v, 2) + '°' : f2(measMain(MZ.prev).v) + ' mm', col, Math.round(fs * 1.3)) + 3;
    mzPlate(c[0] + 20, y, e.text || L('Điểm tự do', 'Free point'), MZ_HOT, 12);
  }
  S.mzOK = true; mzShow();
