  // ================= Quick cut: outlines drawn on the screen, and the cut through a mesh that is not a closed solid =================
  // All outlines are lists of [u, v] in the plane of the view (mm). Closed solids are cut by Manifold (qcSolid in qcut.js);
  // qcTrim cuts any triangle list along the same outline, without closing it: exact borders, no cracks between triangles.
  function qcArea(P) { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return a / 2; }
  // fewer points, none of the dropped ones further than tol from the line
  function qcSimplify(P, tol) {
    if (P.length < 3) return P.slice();
    const keep = new Uint8Array(P.length), st = [[0, P.length - 1]]; keep[0] = keep[P.length - 1] = 1;
    while (st.length) {
      const q = st.pop(), a = P[q[0]], b = P[q[1]], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; let m = tol, k = -1;
      for (let i = q[0] + 1; i < q[1]; i++) {
        const t = l > 0 ? Math.max(0, Math.min(1, ((P[i][0] - a[0]) * dx + (P[i][1] - a[1]) * dy) / l)) : 0, d = Math.hypot(P[i][0] - a[0] - t * dx, P[i][1] - a[1] - t * dy);
        if (d > m) { m = d; k = i; }
      }
      if (k > 0) { keep[k] = 1; st.push([q[0], k], [k, q[1]]); }
    }
    return P.filter(function (p, i) { return keep[i]; });
  }
  // the shake of the hand taken out of a closed outline: even steps, then `amount` 0..1 of smoothing
  function qcSmooth(P, amount, step) {
    if (!(amount > 0) || P.length < 4) return P.slice();
    let Q = []; const n0 = P.length; let len = 0; for (let i = 0; i < n0; i++) { const a = P[i], b = P[(i + 1) % n0]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const n = Math.max(8, Math.min(2000, Math.round(len / step))), s = len / n; let left = 0;
    for (let i = 0; i < n0; i++) {
      const a = P[i], b = P[(i + 1) % n0], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let d = left;
      for (; d < l && Q.length < n; d += s) Q.push([a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]);
      left = d - l;
    }
    const it = 3 + Math.round(60 * amount), blur = function (A) {
      for (let k = 0; k < it; k++) A = A.map(function (p, i) { const a = A[(i + A.length - 1) % A.length], b = A[(i + 1) % A.length]; return [(a[0] + b[0] + 2 * p[0]) / 4, (a[1] + b[1] + 2 * p[1]) / 4]; });
      return A;
    };
    const B = blur(Q); Q = blur(Q.map(function (p, i) { return [2 * p[0] - B[i][0], 2 * p[1] - B[i][1]]; }));     // what the first pass shrinks is given back
    return Q;
  }
  // a smooth curve through the points (centripetal Catmull-Rom: no loops, no overshoot), seg pieces between two points
  function qcSpline(P, closed, seg) {
    P = P.filter(function (p, i) { const q = P[i - 1]; return !i || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9; });
    const n = P.length; if (n < 3) return P.slice();
    const at = function (i) {
      if (closed) return P[(i + n) % n];
      if (i < 0) return [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]];
      if (i >= n) return [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]];
      return P[i];
    };
    const O = [], m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const p = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = [0]; for (let k = 1; k < 4; k++) t[k] = t[k - 1] + Math.sqrt(Math.max(1e-12, Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])));
      for (let j = 0; j < seg; j++) {
        const x = t[1] + (t[2] - t[1]) * j / seg, mix = function (a, b, ta, tb) { const w = (x - ta) / (tb - ta); return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]; };
        const a1 = mix(p[0], p[1], t[0], t[1]), a2 = mix(p[1], p[2], t[1], t[2]), a3 = mix(p[2], p[3], t[2], t[3]);
        O.push(mix(mix(a1, a2, t[0], t[2]), mix(a2, a3, t[1], t[3]), t[1], t[2]));
      }
    }
    if (!closed) O.push(P[n - 1].slice());
    return O;
  }
  // what a round brush of radius r went over: closed outlines that overlap (their union is the stroke)
  function qcStroke(P, r) {
    const O = [], N = 24, cap = function (c, a0, a1, L) { for (let k = 0; k <= N / 2; k++) { const w = a0 + (a1 - a0) * k / (N / 2); L.push([c[0] + r * Math.cos(w), c[1] + r * Math.sin(w)]); } };
    if (P.length < 2) { const L = []; for (let k = 0; k < 2 * N; k++) L.push([P[0][0] + r * Math.cos(Math.PI * k / N), P[0][1] + r * Math.sin(Math.PI * k / N)]); return [L]; }
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], w = Math.atan2(b[1] - a[1], b[0] - a[0]), L = [];
      cap(b, w - Math.PI / 2, w + Math.PI / 2, L); cap(a, w + Math.PI / 2, w + 1.5 * Math.PI, L); O.push(L);
    }
    return O;
  }
  // an open profile runs on straight at both ends and becomes the outline of everything on one side of it.
  // c, R: a circle around all that is to be cut
  function qcKnife(P, c, R, flip) {
    for (const p of P) R = Math.max(R, 1.05 * Math.hypot(p[0] - c[0], p[1] - c[1]));
    const out = function (p, q) {                            // from p away from q to the circle
      const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, d = [(p[0] - q[0]) / l, (p[1] - q[1]) / l], x = p[0] - c[0], y = p[1] - c[1], b = x * d[0] + y * d[1], s = -b + Math.sqrt(Math.max(0, b * b - (x * x + y * y - R * R)));
      return [p[0] + s * d[0], p[1] + s * d[1]];
    };
    const n = P.length, A = out(P[0], P[1]), B = out(P[n - 1], P[n - 2]), O = [A].concat(P, [B]), a = Math.atan2(A[1] - c[1], A[0] - c[0]), b = Math.atan2(B[1] - c[1], B[0] - c[0]);
    let w = a - b; if (flip) { while (w <= 0) w += 2 * Math.PI; } else while (w >= 0) w -= 2 * Math.PI;
    const m = Math.max(4, Math.ceil(Math.abs(w) / 0.1)), R2 = 1.02 * R;  // a little outside, so that the chords stay clear of the bodies
    for (let k = 1; k < m; k++) O.push([c[0] + R2 * Math.cos(b + w * k / m), c[1] + R2 * Math.sin(b + w * k / m)]);
    return O;
  }
  // mesh: { positions, indices }; F: its coordinates -> the view (u, v, towards the eye); depth: 0 = right through, else only so
  // deep, from the nearest place inside the outline. Gives { in, out, top }: the two parts as meshes
  function qcTrim(mesh, contours, F, depth, prog) {
    const P = mesh.positions, W = smPrep(P, mesh.indices), J = W.J, nt = W.nt, nv = P.length / 3, V = new Float64Array(3 * nv);
    let ext = 0; const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (let i = 0; i < 3 * nv; i += 3) for (let k = 0; k < 3; k++) { V[i + k] = F[k] * P[i] + F[4 + k] * P[i + 1] + F[8 + k] * P[i + 2] + F[12 + k]; ext = Math.max(ext, Math.abs(V[i + k])); }
    const S = [];
    for (const c of contours) for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
      const a = c[j], b = c[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(l > 0)) continue;
      S.push({ a: a, b: b, l: l, dx: (b[0] - a[0]) / l, dy: (b[1] - a[1]) / l });
      for (const p of [a, b]) for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    }
    const eps = 1e-7 * (1 + ext);
    // the pieces of the outline by rows of v
    const nr = Math.max(1, Math.min(2000, S.length)), rh = (hi[1] - lo[1]) / nr || 1, rows = Array.from({ length: nr }, function () { return []; }), rowOf = function (y) { return Math.max(0, Math.min(nr - 1, Math.floor((y - lo[1]) / rh))); };
    S.forEach(function (s, i) { for (let r = rowOf(Math.min(s.a[1], s.b[1]) - eps), e = rowOf(Math.max(s.a[1], s.b[1]) + eps); r <= e; r++) rows[r].push(i); });
    const inside = function (x, y) {
      if (!(x > lo[0] && x < hi[0] && y > lo[1] && y < hi[1])) return false;
      let w = 0;
      for (const i of rows[rowOf(y)]) { const a = S[i].a, b = S[i].b; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) w += b[1] > a[1] ? 1 : -1; }
      return w !== 0;
    };
    // a triangle that is cut: L = its points as weights of its corners, f = its pieces (convex, lists of points), i = which side
    const cut = new Map(), side = new Uint8Array(nt), seen = new Int32Array(S.length).fill(-1);
    const xyz = function (t, w) { const o = [0, 0, 0]; for (let k = 0; k < 3; k++) if (w[k]) { const v = 3 * J[3 * t + k]; for (let c = 0; c < 3; c++) o[c] += w[k] * V[v + c]; } return o; };
    // the piece q parted where d changes sign; ok(p1, p2): is the cut line inside the piece one to keep?
    const part = function (T, t, q, d, ok) {
      let p = false, m = false; for (const x of d) { if (x > 0) p = true; if (x < 0) m = true; } if (!p || !m) return null;
      const A = [], B = [], on = [], mk = [];
      for (let i = 0; i < q.length; i++) {
        const j = (i + 1) % q.length;
        if (d[i] >= 0) A.push(q[i]); if (d[i] <= 0) B.push(q[i]); if (d[i] === 0) on.push(T.X[q[i]]);
        if (d[i] * d[j] < 0) {
          const s = d[i] / (d[i] - d[j]), a = T.L[q[i]], b = T.L[q[j]], w = [0, 1, 2].map(function (k) { return a[k] === 0 && b[k] === 0 ? 0 : a[k] + (b[k] - a[k]) * s; }), x = xyz(t, w);
          const id = T.L.length + mk.length; mk.push([w, x]); on.push(x); A.push(id); B.push(id);
        }
      }
      if (on.length < 2 || !ok(on[0], on[on.length - 1])) return null;
      for (const x of mk) { T.L.push(x[0]); T.X.push(x[1]); }
      return [A, B];
    };
    const start = function (t) { const L = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; return { L: L, X: L.map(function (w) { return xyz(t, w); }), f: [[0, 1, 2]], i: [0] }; };
    const mid = function (T, q) { const o = [0, 0, 0]; for (const i of q) for (let c = 0; c < 3; c++) o[c] += T.X[i][c] / q.length; return o; };
    let top = -Infinity;
    for (let t = 0; t < nt; t++) {
      if (prog && !(t & 65535)) prog(0.7 * t / nt);
      const a = 3 * J[3 * t], b = 3 * J[3 * t + 1], c = 3 * J[3 * t + 2], x0 = Math.min(V[a], V[b], V[c]), x1 = Math.max(V[a], V[b], V[c]), y0 = Math.min(V[a + 1], V[b + 1], V[c + 1]), y1 = Math.max(V[a + 1], V[b + 1], V[c + 1]);
      if (x0 >= hi[0] || x1 <= lo[0] || y0 >= hi[1] || y1 <= lo[1]) continue;
      let T = null;
      for (let r = rowOf(y0), e = rowOf(y1); r <= e; r++) for (const i of rows[r]) {
        if (seen[i] === t) continue; seen[i] = t; const s = S[i];
        if (Math.max(s.a[0], s.b[0]) < x0 || Math.min(s.a[0], s.b[0]) > x1 || Math.max(s.a[1], s.b[1]) < y0 || Math.min(s.a[1], s.b[1]) > y1) continue;
        const far = function (x, y) { const d = (y - s.a[1]) * s.dx - (x - s.a[0]) * s.dy; return Math.abs(d) < eps ? 0 : d; };
        const da = far(V[a], V[a + 1]), db = far(V[b], V[b + 1]), dc = far(V[c], V[c + 1]); if ((da >= 0 && db >= 0 && dc >= 0) || (da <= 0 && db <= 0 && dc <= 0)) continue;
        if (!T) T = start(t);
        const along = function (p) { return (p[0] - s.a[0]) * s.dx + (p[1] - s.a[1]) * s.dy; };
        const ok = function (p, q) { const u = along(p), v = along(q); return Math.max(u, v) > -eps && Math.min(u, v) < s.l + eps; };
        const f = []; for (const q of T.f) { const h = part(T, t, q, q.map(function (k) { return far(T.X[k][0], T.X[k][1]); }), ok); if (h) f.push(h[0], h[1]); else f.push(q); }
        T.f = f;
      }
      if (T && T.f.length > 1) {
        T.i = T.f.map(function (q) { const m = mid(T, q); const r = inside(m[0], m[1]) ? 1 : 0; if (r) for (const k of q) top = Math.max(top, T.X[k][2]); return r; });
        if (T.i.every(function (x) { return x === T.i[0]; })) side[t] = T.i[0]; else cut.set(t, T);
      } else if ((side[t] = inside((V[a] + V[b] + V[c]) / 3, (V[a + 1] + V[b + 1] + V[c + 1]) / 3) ? 1 : 0)) top = Math.max(top, V[a + 2], V[b + 2], V[c + 2]);
    }
    if (depth > 0 && top > -Infinity) {                      // not right through: the floor of the cut parts the pieces again
      const z = top - depth, dz = function (v) { const d = v - z; return Math.abs(d) < eps ? 0 : d; }, yes = function () { return true; };
      for (let t = 0; t < nt; t++) {
        let T = cut.get(t); if (!T && !side[t]) continue;
        const d = [0, 1, 2].map(function (k) { return dz(V[3 * J[3 * t + k] + 2]); });
        if (d.every(function (x) { return x >= 0; })) continue;
        if (!T) { side[t] = 0; if (d.every(function (x) { return x <= 0; })) continue; T = start(t); T.i = [1]; cut.set(t, T); }
        const f = [], s = [];
        T.f.forEach(function (q, k) {
          if (!T.i[k]) { f.push(q); s.push(0); return; }
          const e = q.map(function (i) { return dz(T.X[i][2]); }), h = part(T, t, q, e, yes);
          if (h) { f.push(h[0], h[1]); s.push(1, 0); } else { f.push(q); s.push(e.some(function (x) { return x < 0; }) ? 0 : 1); }
        });
        T.f = f; T.i = s;
      }
    }
    // points on the edges of the mesh: the same ones for both triangles of an edge
    const X = [], E = new Map(), ekey = function (a, b) { return a < b ? a * nv + b : b * nv + a; }, pos = function (v) { return [P[3 * v], P[3 * v + 1], P[3 * v + 2]]; };
    const lerp = function (a, b, s) { return [0, 1, 2].map(function (k) { return a[k] + (b[k] - a[k]) * s; }); }, dist = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
    const sc = Math.cbrt(Math.abs(F[0] * (F[5] * F[10] - F[6] * F[9]) - F[4] * (F[1] * F[10] - F[2] * F[9]) + F[8] * (F[1] * F[6] - F[2] * F[5]))) || 1, tol = 20 * eps / sc;
    const add = function (p) { X.push(p[0], p[1], p[2]); return nv + X.length / 3 - 1; };
    for (const [t, T] of cut) {
      const c = [0, 1, 2].map(function (k) { return J[3 * t + k]; }), Q = c.map(pos);
      T.id = T.L.map(function (w) {
        const z = [0, 1, 2].filter(function (k) { return w[k] !== 0; });
        if (z.length === 1) return c[z[0]];
        if (z.length === 3) { const p = [0, 1, 2].map(function (k) { return w[0] * Q[0][k] + w[1] * Q[1][k] + w[2] * Q[2][k]; }); for (const o of T.own || []) if (dist(o.p, p) < tol) return o.i; const i = add(p); (T.own = T.own || []).push({ p: p, i: i }); return i; }
        let a = z[0], b = z[1]; if (c[a] > c[b]) { a = z[1]; b = z[0]; }
        const s = w[b] / (w[a] + w[b]), p = lerp(Q[a], Q[b], s), l = dist(Q[a], Q[b]);
        if (s * l < tol) return c[a]; if ((1 - s) * l < tol) return c[b];
        const k = ekey(c[a], c[b]); let e = E.get(k); if (!e) E.set(k, e = []);
        for (const o of e) if (Math.abs(o.s - s) * l < tol) return o.i;
        const i = add(p); e.push({ s: s, i: i, p: p }); return i;
      });
    }
    const at = function (i) { return i < nv ? pos(i) : [X[3 * (i - nv)], X[3 * (i - nv) + 1], X[3 * (i - nv) + 2]]; };
    // triangles of a convex piece; points that lie on its edges belong to its outline
    const I = [], sel = [];
    const emit = function (ids, near, s) {
      let q = ids.filter(function (v, i) { return v !== ids[(i + ids.length - 1) % ids.length]; }); if (q.length < 3) return;
      const o = [], corner = [];
      for (let i = 0; i < q.length; i++) {
        const a = at(q[i]), b = at(q[(i + 1) % q.length]), l = dist(a, b), on = []; o.push(q[i]); corner.push(1);
        for (const v of near) { if (q.indexOf(v) >= 0) continue; const p = at(v), u = l > 0 ? ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]) + (p[2] - a[2]) * (b[2] - a[2])) / l : 0; if (u > 0 && u < l && dist(lerp(a, b, u / l), p) < 2 * tol) on.push([u, v]); }
        on.sort(function (x, y) { return x[0] - y[0]; }); for (const x of on) { o.push(x[1]); corner.push(0); }
      }
      if (o.length === 3) { I.push(o[0], o[1], o[2]); sel.push(s); return; }
      const c = [0, 0, 0]; for (const v of o) { const p = at(v); for (let k = 0; k < 3; k++) c[k] += p[k] / o.length; }
      if (o.length === 4 && corner.every(Boolean)) {         // the shorter diagonal
        const k = dist(at(o[0]), at(o[2])) <= dist(at(o[1]), at(o[3])) ? 0 : 1; I.push(o[k], o[k + 1], o[k + 2], o[k], o[k + 2], o[(k + 3) % 4]); sel.push(s, s); return;
      }
      const m = add(c); for (let i = 0; i < o.length; i++) { I.push(m, o[i], o[(i + 1) % o.length]); sel.push(s); }
    };
    for (let t = 0; t < nt; t++) {
      if (prog && !(t & 65535)) prog(0.7 + 0.3 * t / nt);
      const c = [J[3 * t], J[3 * t + 1], J[3 * t + 2]], T = cut.get(t); if (c[0] === c[1] || c[1] === c[2] || c[0] === c[2]) continue;
      let near = null; if (E.size) for (let k = 0; k < 3; k++) { const e = E.get(ekey(c[k], c[(k + 1) % 3])); if (e) for (const o of e) (near = near || []).push(o.i); }
      if (!T) { if (near) emit(c, near, side[t]); else { I.push(c[0], c[1], c[2]); sel.push(side[t]); } continue; }
      const all = Array.from(new Set(T.id.concat(near || [])));
      T.f.forEach(function (q, k) { emit(q.map(function (i) { return T.id[i]; }), all, T.i[k]); });
    }
    const PP = new Float32Array(P.length + X.length); PP.set(P); PP.set(X, P.length);
    const r = msSplit({ positions: PP, indices: Uint32Array.from(I) }, sel);
    return { in: r[0], out: r[1], top: top };
  }
