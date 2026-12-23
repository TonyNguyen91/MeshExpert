  // ---------- principal curvatures of a mesh at one point ----------
  // curvAt(S, P, m, tri, pt, n, opt) -> { p, n, k1, k2, d1, d2, rms, rad, cnt } or null when the mesh is too coarse there
  // S: smPrep(P, I); m: 4x4 matrix (column-major) to the space of pt and n (null: none); n: unit normal on the side looked at.
  // opt: rings (triangles around the point, 1..), ang (deg: an edge bent more than this ends the surface),
  //      reg (region of every triangle: stay in the one of tri)
  // k1 has the larger size; k > 0: hollow (the centre p + n / k is on the side of n), k < 0: bulging. d1, d2: unit directions.
  // The vertices around the point lie on the true surface (the inside of a triangle does not), so a surface is fitted to
  // them: a general surface of revolution with a round profile, which is exact for planes, cylinders, cones, spheres and
  // tori, coarse or fine, and touches any other surface to second order at the point.
  function curvAt(S, P, m, tri, pt, n, opt) {
    const J = S.J, vs = S.vs, vt = S.vt, rings = Math.max(1, opt.rings || 4), reg = opt.reg || null, MAXV = 700;
    const cosE = Math.cos((opt.ang || 35) * Math.PI / 180), cosN = Math.cos(55 * Math.PI / 180), W = new Map(), NT = new Map();
    const wp = function (v) {
      let q = W.get(v);
      if (!q) { const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2]; q = m ? [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]] : [x, y, z]; W.set(v, q); }
      return q;
    };
    const flip = (function () { const q = nrm0(tri); return q && q[0] * n[0] + q[1] * n[1] + q[2] * n[2] < 0 ? -1 : 1; })();
    function nrm0(t) {
      const a = wp(J[3 * t]), b = wp(J[3 * t + 1]), c = wp(J[3 * t + 2]), ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z);
      return l > 0 ? [x / l, y / l, z / l, l / 2] : null;
    }
    const nrm = function (t) { let q = NT.get(t); if (q === undefined) { q = nrm0(t); if (q) { q[0] *= flip; q[1] *= flip; q[2] *= flip; } NT.set(t, q); } return q; };
    // triangles ring by ring across gentle edges; vR = ring in which a vertex came in
    const seen = new Set([tri]), vR = new Map(), nt0 = nrm(tri) || n;
    // Long thin triangles (a cylinder or a cone from CAD): their vertices alone also fit a sphere through the two end
    // circles. The middles of the long sides, with a very small weight, say that the surface is straight that way.
    // (the diagonal between two triangles of one flat facet runs below the surface: not used)
    const mid = [], len = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
    const long = function (t, u, v, r) {
      const a = wp(u), b = wp(v), w = wp(J[3 * t] + J[3 * t + 1] + J[3 * t + 2] - u - v), l = len(a, b);
      if (l > 3 * Math.min(len(a, w), len(b, w))) mid.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r]);
    };
    let front = [tri], top = 0;
    for (let k = 0; k < 3; k++) vR.set(J[3 * tri + k], 0);
    for (let r = 1; r <= rings && front.length && vR.size < MAXV; r++) {
      const next = [];
      // one ring = everything reached over the vertices of the front, but only from triangle to triangle across an edge
      const touch = new Set(); for (const t of front) for (let k = 0; k < 3; k++) touch.add(J[3 * t + k]);
      const st = front.slice();
      while (st.length) {
        const t = st.pop(), a = nrm(t);
        for (let k = 0; k < 3; k++) {
          const u = J[3 * t + k], v = J[3 * t + (k + 1) % 3];
          for (let j = vs[u]; j < vs[u + 1]; j++) {
            const o = vt[j]; if (seen.has(o)) continue;
            const x = J[3 * o], y = J[3 * o + 1], z = J[3 * o + 2];
            if (x !== v && y !== v && z !== v) continue;
            if (!touch.has(x) && !touch.has(y) && !touch.has(z)) continue;
            if (reg && reg[o] !== reg[tri]) continue;
            const b = nrm(o);
            if (b && ((a && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < cosE) || b[0] * nt0[0] + b[1] * nt0[1] + b[2] * nt0[2] < cosN)) continue;
            seen.add(o); next.push(o); st.push(o);
            if (a && b && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0.99999) long(t, u, v, r);
            if (!vR.has(x)) vR.set(x, r); if (!vR.has(y)) vR.set(y, r); if (!vR.has(z)) vR.set(z, r);
          }
        }
      }
      front = next; if (next.length) top = r;
    }
    // a clean (CAD) mesh: the largest patch that is one such surface; a scan never fits exactly: all the rings
    let best = null;
    for (let r = top; r >= 1; r--) {
      const f = curvFit(vR, mid, r, wp, pt, n);
      if (!f) break;
      if (!best) best = f;
      if (f.rms <= 2e-4 * f.rad && (f.cnt >= 10 || r === top)) { best = f; break; }
    }
    return best;
  }
  function curvFit(vR, mid, ring, wp, pt, n) {
    const e1 = Math.abs(n[0]) < 0.8 ? [0, n[2], -n[1]] : [-n[2], 0, n[0]], l1 = Math.hypot(e1[0], e1[1], e1[2]); for (let k = 0; k < 3; k++) e1[k] /= l1;
    const e2 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]];
    const Q = []; let s = 0;
    const put = function (q, r) {
      if (r > ring) return;
      const x = q[0] - pt[0], y = q[1] - pt[1], z = q[2] - pt[2];
      const o = [x * e1[0] + y * e1[1] + z * e1[2], x * e2[0] + y * e2[1] + z * e2[2], x * n[0] + y * n[1] + z * n[2], 1];
      s = Math.max(s, Math.hypot(o[0], o[1])); Q.push(o);
    };
    vR.forEach(function (r, v) { put(wp(v), r); });
    const N = Q.length;
    for (const q of mid) put(q, q[3]);
    if (N < 6 || !(s > 0)) return null;
    Q.forEach(function (q, i) { q[0] /= s; q[1] /= s; q[2] /= s; q[3] = Math.exp(-1.5 * (q[0] * q[0] + q[1] * q[1])) * (i < N ? 1 : 1e-3); });
    // start: z = c + d x + e y + (a x² + 2 b x y + c y²) / 2
    const A = [], B = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 6; i++) { A.push([0, 0, 0, 0, 0, 0]); A[i][i] = i > 2 ? 1e-8 * N : 1e-10 * N; }
    for (const q of Q) { const f = [1, q[0], q[1], q[0] * q[0] / 2, q[0] * q[1], q[1] * q[1] / 2]; for (let i = 0; i < 6; i++) { B[i] += q[3] * f[i] * q[2]; for (let j = 0; j < 6; j++) A[i][j] += q[3] * f[i] * f[j]; } }
    const g = solveLin(A, B);
    if (!g) return null;
    const ph = 0.5 * Math.atan2(2 * g[4], g[3] - g[5]), co = Math.cos(ph), si = Math.sin(ph), ka = g[3] * co * co + 2 * g[4] * co * si + g[5] * si * si, kb = g[3] * si * si - 2 * g[4] * co * si + g[5] * co * co;
    let best = null;
    // either principal direction can be the one that turns about the axis
    for (const p0 of [[g[0], g[1], g[2], ph, ka, kb, 0], [g[0], g[1], g[2], ph + Math.PI / 2, kb, ka, 0]]) {
      const f = curvLM(Q, p0);
      if (f && (!best || f.e < best.e * 0.999)) best = f;
    }
    if (!best) return null;
    const p = best.p, F = curvFrame(p);
    const wd = function (a) { return [0, 1, 2].map(function (k) { return a[0] * e1[k] + a[1] * e2[k] + a[2] * n[k]; }); };
    let k1 = p[4] / s, k2 = p[5] / s, d1 = wd(F.x), d2 = wd(F.y); const nn = wd(F.z), z = p[0] * s;
    if (Math.abs(k2) > Math.abs(k1)) { let t = k1; k1 = k2; k2 = t; t = d1; d1 = d2; d2 = t; }
    let e = 0; for (let i = 0; i < N; i++) { const d = curvDist(p, F, Q[i]); e += d * d; }
    return { p: [pt[0] + n[0] * z, pt[1] + n[1] * z, pt[2] + n[2] * z], n: nn, k1: k1, k2: k2, d1: d1, d2: d2, rms: Math.sqrt(e / N) * s, rad: s, cnt: N };
  }
  // axes of the fitted surface at the point: x turns about the axis, y runs along the profile, z is the normal
  function curvFrame(p) {
    let x = -p[1], y = -p[2], z = 1; const l = Math.hypot(x, y, 1); x /= l; y /= l; z /= l;
    const c = Math.cos(p[3]), s = Math.sin(p[3]), d = c * x + s * y;
    let a = [c - d * x, s - d * y, -d * z]; const la = Math.hypot(a[0], a[1], a[2]); a = [a[0] / la, a[1] / la, a[2] / la];
    return { x: a, y: [y * a[2] - z * a[1], z * a[0] - x * a[2], x * a[1] - y * a[0]], z: [x, y, z] };
  }
  // distance of (a, b) to the circle of curvature k that touches the a axis at 0 (k = 0: the axis itself)
  function curvSag(a, b, k) { const r = a * a + b * b, q = 1 - 2 * k * b + k * k * r; return (k * r - 2 * b) / (Math.sqrt(q > 0 ? q : 0) + 1); }
  // p: height, two slopes, turn, curvature about the axis, curvature of the profile, tilt of the axis
  function curvDist(p, F, q) {
    const u = q[0], v = q[1], w = q[2] - p[0], X = F.x, Y = F.y, Z = F.z;
    const x = u * X[0] + v * X[1] + w * X[2], y = u * Y[0] + v * Y[1] + w * Y[2], z = u * Z[0] + v * Z[1] + w * Z[2];
    const c = Math.cos(p[6]), s = Math.sin(p[6]), g = y * c + z * s, h = curvSag(x, z * c - y * s, p[4] / c);
    return curvSag(g * c + s * h, g * s - c * h, p[5]);
  }
  function curvLM(Q, p0) {
    const N = Q.length, n = 7, RIDGE = [0, 0, 0, 0, 1e-13, 1e-13, 1e-9];
    const cost = function (p, r) {
      const F = curvFrame(p); let e = 0;
      for (let i = 0; i < N; i++) { const d = curvDist(p, F, Q[i]) * Math.sqrt(Q[i][3]); if (r) r[i] = d; e += d * d; }
      for (let j = 4; j < n; j++) e += RIDGE[j] * N * p[j] * p[j];
      return e;
    };
    let p = p0.slice(), r = new Float64Array(N), e = cost(p, r), lam = 1e-3;
    const D = []; for (let j = 0; j < n; j++) D.push(new Float64Array(N));
    if (!isFinite(e)) return null;
    for (let it = 0; it < 40; it++) {
      for (let j = 0; j < n; j++) { const q = p.slice(), h = 1e-5; q[j] += h; cost(q, D[j]); q[j] -= 2 * h; const t = new Float64Array(N); cost(q, t); for (let i = 0; i < N; i++) D[j][i] = (D[j][i] - t[i]) / (2 * h); }
      const A = [], B = [];
      for (let a = 0; a < n; a++) { A.push(new Array(n)); let b = -RIDGE[a] * N * p[a]; for (let i = 0; i < N; i++) b -= D[a][i] * r[i]; B.push(b); for (let c = 0; c < n; c++) { let v = a === c ? RIDGE[a] * N : 0; for (let i = 0; i < N; i++) v += D[a][i] * D[c][i]; A[a][c] = v; } }
      let ok = false, done = false;
      for (let tr = 0; tr < 8 && !ok; tr++) {
        const st = solveLin(A.map(function (row, i) { const o = row.slice(); o[i] += lam * (o[i] + 1e-9 * N); return o; }), B.slice());
        if (st) {
          const q = p.map(function (v, j) { return v + st[j]; }); q[6] = Math.max(-1.4, Math.min(1.4, q[6]));
          const e2 = cost(q, null);
          if (e2 < e) { done = e - e2 < 1e-9 * e; p = q; e = cost(p, r); lam = Math.max(1e-10, lam / 8); ok = true; }
        }
        if (!ok) lam = Math.max(lam, 1e-9) * 6;
      }
      if (!ok || done || e < 1e-22 * N) break;
    }
    return { p: p, e: e };
  }
