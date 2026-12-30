  // ================= Extrude to plane: the solid a body sweeps on its way down to a plane =================
  // The mesh comes in the plane's own frame: the plane is z = 0 and the body is above it. Every point of the body goes
  // straight down to the plane; with a draft angle it opens out on the way as a cone of that half angle. The result is a
  // height field: the parts of the surface less steep than the draft stay as they are, and from their border (the
  // contour, where the surface is exactly as steep as the draft) walls run down to the plane at the draft angle.
  // extrudePlane gives closed solids that overlap each other; their union (Manifold) is the result. In one solid no
  // two triangles overlap or touch seen from above, unless they share the edge / corner.
  //   opt: {draft (radians)} -> {solids: [{positions, indices}], levels: [z of the contours], flat, tris}
  function extrudePlane(mesh, opt, prog) {
    prog = prog || function () {};
    const src = weld(mesh.positions, mesh.indices), P0 = src.positions, nv0 = P0.length / 3;
    let I0 = src.indices;
    const nt0 = I0.length / 3, a = Math.max(0, Math.min(80 * Math.PI / 180, opt.draft || 0)), T = Math.tan(a), SN = Math.sin(a) + 2e-4;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P0.length; i++) { const k = i % 3, v = P0[i]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    const size = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2], mx[2], 1e-9), tiny = size * 1e-7;
    if (!(mx[2] > tiny)) throw new Error('nothing above the plane');
    // ---------- which way the triangles face
    const key = function (u, v) { return u < v ? u * nv0 + v : v * nv0 + u; };
    const E = new Map();                                       // edge -> its triangles
    for (let t = 0; t < nt0; t++) for (let k = 0; k < 3; k++) { const q = key(I0[3 * t + k], I0[3 * t + (k + 1) % 3]), l = E.get(q); if (l) l.push(t); else E.set(q, [t]); }
    let open = false; for (const l of E.values()) if (l.length === 1) { open = true; break; }
    const FN = new Float64Array(3 * nt0), AR = new Float64Array(nt0);
    let vol = 0;
    const facet = function (t) {
      const A = 3 * I0[3 * t], B = 3 * I0[3 * t + 1], C = 3 * I0[3 * t + 2];
      const ux = P0[B] - P0[A], uy = P0[B + 1] - P0[A + 1], uz = P0[B + 2] - P0[A + 2], vx = P0[C] - P0[A], vy = P0[C + 1] - P0[A + 1], vz = P0[C + 2] - P0[A + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
      AR[t] = l; FN[3 * t] = l ? x / l : 0; FN[3 * t + 1] = l ? y / l : 0; FN[3 * t + 2] = l ? z / l : 0;
      return P0[A] * x + P0[A + 1] * y + P0[A + 2] * z;
    };
    for (let t = 0; t < nt0; t++) vol += facet(t);
    if (open || vol < 0) {                                     // an open mesh has no inside: both sides count; inside out: turned
      I0 = I0.slice();
      for (let t = 0; t < nt0; t++) if (open ? FN[3 * t + 2] < 0 : true) { const v = I0[3 * t + 1]; I0[3 * t + 1] = I0[3 * t + 2]; I0[3 * t + 2] = v; facet(t); }
    }
    // ---------- steepness at the corners: the mean normal of the smooth fan around the corner (Max's weights: exact on a ball; edges sharper than 35 degrees split it)
    const par = new Int32Array(3 * nt0); for (let i = 0; i < par.length; i++) par[i] = i;
    const find = function (p, x) { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; };
    const cornerOf = function (t, v) { return I0[3 * t] === v ? 3 * t : I0[3 * t + 1] === v ? 3 * t + 1 : 3 * t + 2; };
    const smooth = function (l) { return l.length === 2 && FN[3 * l[0]] * FN[3 * l[1]] + FN[3 * l[0] + 1] * FN[3 * l[1] + 1] + FN[3 * l[0] + 2] * FN[3 * l[1] + 2] > 0.819; };
    for (const q of E) if (smooth(q[1])) {
      const u = Math.floor(q[0] / nv0), v = q[0] - u * nv0, s = q[1][0], t = q[1][1];
      par[find(par, cornerOf(s, u))] = find(par, cornerOf(t, u)); par[find(par, cornerOf(s, v))] = find(par, cornerOf(t, v));
    }
    const CN = new Float64Array(9 * nt0), CV = new Float64Array(3 * nt0);
    for (let t = 0; t < nt0; t++) for (let k = 0; k < 3; k++) {
      const A = 3 * I0[3 * t + k], B = 3 * I0[3 * t + (k + 1) % 3], C = 3 * I0[3 * t + (k + 2) % 3];
      const ux = P0[B] - P0[A], uy = P0[B + 1] - P0[A + 1], uz = P0[B + 2] - P0[A + 2], vx = P0[C] - P0[A], vy = P0[C + 1] - P0[A + 1], vz = P0[C + 2] - P0[A + 2];
      const w = AR[t] / Math.max(1e-300, (ux * ux + uy * uy + uz * uz) * (vx * vx + vy * vy + vz * vz)), r = 3 * find(par, 3 * t + k);
      CN[r] += w * FN[3 * t]; CN[r + 1] += w * FN[3 * t + 1]; CN[r + 2] += w * FN[3 * t + 2];
    }
    let UN = new Float64Array(9 * nt0);                        // unit normals of the fans (at their root corner)
    const RT = new Int32Array(3 * nt0); for (let i = 0; i < RT.length; i++) RT[i] = find(par, i);
    const unit = function (N) { for (let r = 0; r < N.length; r += 3) { const l = Math.hypot(N[r], N[r + 1], N[r + 2]); if (l) { N[r] /= l; N[r + 1] /= l; N[r + 2] /= l; } } return N; };
    for (let i = 0; i < CN.length; i++) UN[i] = CN[i];
    unit(UN);
    const relax = function () {                                // a rough mesh: the normals are evened out over the neighbours (not over sharp edges)
      const N = UN.slice();
      for (let t = 0; t < nt0; t++) for (let k = 0; k < 3; k++) { const r = 3 * RT[3 * t + k], u = 3 * RT[3 * t + (k + 1) % 3], v = 3 * RT[3 * t + (k + 2) % 3]; for (let c = 0; c < 3; c++) N[r + c] += 0.5 * (UN[u + c] + UN[v + c]); }
      UN = unit(N);
    };
    const values = function () {
      for (let t = 0; t < nt0; t++) for (let k = 0; k < 3; k++) {
        const r = 3 * RT[3 * t + k], f = 3 * t;                // a fan that is no surface there (the tip of a needle): the triangle's own normal
        CV[f + k] = (UN[r] * FN[f] + UN[r + 1] * FN[f + 1] + UN[r + 2] * FN[f + 2] > 0.7 ? UN[r + 2] : FN[f + 2]) - SN;
      }
    };
    prog(0.08);
    // ---------- the part of the surface that stays: cut along the contour, then at the plane
    const X = Array.from(P0), src0 = new Map(), NB = 67108864;  // vertices: the mesh's own, then the cut points; NB: more than their number
    const cutPt = function (u, v, t) {                         // on edge u-v at t from u, the same point for both triangles
      if (u > v) { const w = u; u = v; v = w; t = 1 - t; }
      if (t < 1e-4) return u; if (t > 0.9999) return v;
      const q = u * nv0 + v; let i = src0.get(q);
      if (i === undefined) { i = X.length / 3; src0.set(q, i); for (let k = 0; k < 3; k++) X.push(X[3 * u + k] + (X[3 * v + k] - X[3 * u + k]) * t); }
      return i;
    };
    const plane0 = new Map();
    const planePt = function (u, v) {                          // where edge u-v goes through the plane
      if (u > v) { const w = u; u = v; v = w; }
      const q = u * 4294967296 + v; let i = plane0.get(q);
      if (i === undefined) { const t = X[3 * u + 2] / (X[3 * u + 2] - X[3 * v + 2]); i = X.length / 3; plane0.set(q, i); X.push(X[3 * u] + (X[3 * v] - X[3 * u]) * t, X[3 * u + 1] + (X[3 * v + 1] - X[3 * u + 1]) * t, 0); }
      return i;
    };
    for (let v = 0; v < nv0; v++) if (Math.abs(X[3 * v + 2]) <= tiny) X[3 * v + 2] = 0;
    const F = [];                                              // the footprint triangles, counter-clockwise from above
    const flatArea = function (u, v, w) { return (X[3 * v] - X[3 * u]) * (X[3 * w + 1] - X[3 * u + 1]) - (X[3 * v + 1] - X[3 * u + 1]) * (X[3 * w] - X[3 * u]); };
    const thin = tiny * tiny;
    const poly = function (l) {
      const q = l.filter(function (v, i) { return v !== l[(i + 1) % l.length]; });
      if (q.length < 3 || q.every(function (v) { return X[3 * v + 2] <= 0; })) return;
      for (let i = 1; i + 1 < q.length; i++) if (flatArea(q[0], q[i], q[i + 1]) > thin) F.push(q[0], q[i], q[i + 1]);
    };
    const halfEdges = function (F1) { const H = new Map(); for (let i = 0; i < F1.length; i++) { const k = i % 3; H.set(F1[i] * NB + F1[i - k + (k + 1) % 3], i); } return H; };
    let H = null;
    const good = new Uint8Array(nt0);                          // some of the triangle stays
    const cutAll = function () {                               // returns the number of closed borders (contours, rims of steep spots)
      X.length = 3 * nv0; src0.clear(); plane0.clear(); F.length = 0; good.fill(0); values();
      for (let t = 0; t < nt0; t++) {
        if (FN[3 * t + 2] < 1e-5) continue;
        let l = [];
        for (let k = 0; k < 3; k++) {
          const i = 3 * t + k, j = 3 * t + (k + 1) % 3;
          if (CV[i] >= 0) l.push(I0[i]);
          if ((CV[i] >= 0) !== (CV[j] >= 0)) l.push(cutPt(I0[i], I0[j], CV[i] / (CV[i] - CV[j])));
        }
        if (l.length < 3) continue;
        good[t] = 1;
        if (l.some(function (v) { return X[3 * v + 2] < 0; })) {
          const o = [];
          for (let i = 0; i < l.length; i++) { const u = l[i], v = l[(i + 1) % l.length], zu = X[3 * u + 2], zv = X[3 * v + 2]; if (zu >= 0) o.push(u); if ((zu > 0 && zv < 0) || (zu < 0 && zv > 0)) o.push(planePt(u, v)); }
          l = o;
        }
        if (l.length > 2) poly(l);
      }
      H = halfEdges(F);
      const up = new Map(), fd = function (x) { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; }; let n = 0;
      for (const h of H.keys()) { const u = Math.floor(h / NB), v = h - u * NB; if (H.has(v * NB + u)) continue; for (const q of [u, v]) if (!up.has(q)) { up.set(q, q); n++; } const x = fd(u), y = fd(v); if (x !== y) { up.set(x, y); n--; } }
      return n;
    };
    // many contours: a rough mesh (scan) or a part with many features? Evening out the normals tells them apart
    let nc = cutAll();
    if (nc > 12) {
      const U0 = UN, n0 = nc; let done0 = 0;
      for (const n of [4, 16, 48]) { while (done0 < n) { relax(); done0++; } nc = cutAll(); prog(0.08 + 0.02 * done0 / 16); if (nc <= 12 || nc < 0.05 * n0) break; }
      if (nc > 0.5 * n0) { UN = U0; cutAll(); }
    }
    prog(0.15);
    // ---------- walls
    const levels = []; let flat = true;
    const addWalls = function (B, next) {                      // B: [u, v] with the body on the left; next[i]: the border edge after i
      const m = B.map(function (e) {
        const x = X[3 * e[1]] - X[3 * e[0]], y = X[3 * e[1] + 1] - X[3 * e[0] + 1], z = X[3 * e[1] + 2] - X[3 * e[0] + 2], l = Math.hypot(x, y) || 1e-300;
        const b = Math.max(-0.95, Math.min(0.95, -T * z / l)), c = Math.sqrt(1 - b * b);
        return [c * y / l + b * x / l, -c * x / l + b * y / l, x / l, y / l, l];
      });
      const pt = function (v, d) { const z = X[3 * v + 2]; if (z <= 0) return v; X.push(X[3 * v] + z * T * d[0], X[3 * v + 1] + z * T * d[1], 0); return X.length / 3 - 1; };
      const D0 = [], D1 = [], in0 = [], in1 = [], fans = [];   // the wall's direction at the start / end of each edge; is that corner hollow?
      B.forEach(function (e, i) { D0[i] = { d: m[i] }; D1[i] = { d: m[i] }; in0[i] = in1[i] = false; });
      B.forEach(function (e, i) {
        const j = next[i]; if (j < 0) return;                  // the border stops at the plane there
        const p = m[i], q = m[j], dot = p[0] * q[0] + p[1] * q[1], cr = p[0] * q[1] - p[1] * q[0];
        if (dot > -0.17) { const s = [(p[0] + q[0]) / (1 + dot), (p[1] + q[1]) / (1 + dot)]; D1[i] = D0[j] = { d: s }; in1[i] = in0[j] = cr < 0; }
        else {
          D1[i] = { d: p }; D0[j] = { d: q }; in1[i] = in0[j] = false;
          if (cr > 0 || dot < -0.999999) {                     // a sharp point: the wall goes round it
            const g = cr > 0 ? Math.atan2(cr, dot) : Math.PI, n = Math.max(2, Math.ceil(g / 0.0873)), l = [D1[i]];
            for (let k = 1; k < n; k++) { const c = Math.cos(g * k / n), s = Math.sin(g * k / n); l.push({ d: [p[0] * c - p[1] * s, p[0] * s + p[1] * c] }); }
            l.push(D0[j]); fans.push([e[1], l]);
          }
        }
      });
      const at = function (v, o) { return o.i === undefined ? (o.i = pt(v, o.d)) : o.i; };
      B.forEach(function (e, i) {
        let s = D0[i], t = D1[i];
        const run = function (s1, t1) { return m[i][4] + T * (X[3 * e[1] + 2] * (t1.d[0] * m[i][2] + t1.d[1] * m[i][3]) - X[3 * e[0] + 2] * (s1.d[0] * m[i][2] + s1.d[1] * m[i][3])); };
        if (run(s, t) < 1e-3 * m[i][4]) { if (in0[i]) s = { d: m[i] }; if (in1[i]) t = { d: m[i] }; }   // the walls of a hollow meet above the plane: they cross, the union sorts it out
        poly([e[1], e[0], at(e[0], s), at(e[1], t)]);
      });
      for (const f of fans) { const l = f[1].map(function (o) { return at(f[0], o); }); for (let k = 0; k + 1 < l.length; k++) poly([f[0], l[k], l[k + 1]]); }
    };
    // a point (x, y, z) lies in the swept cone of a point p higher up: the best p for a place, from a coarse grid
    let G0 = null;
    const domGrid = function () {
      const n = 200, x0 = mn[0] - 1e-6 * size, y0 = mn[1] - 1e-6 * size, s = Math.max(mx[0] - mn[0], mx[1] - mn[1], tiny) * 1.00001 / n, B = new Int32Array(n * n).fill(-1);
      const val = function (v, i, j) { return X[3 * v + 2] - Math.hypot(X[3 * v] - x0 - (i + 0.5) * s, X[3 * v + 1] - y0 - (j + 0.5) * s) / T; };
      const put = function (v, i, j) { const o = B[j * n + i]; if (o < 0 || val(v, i, j) > val(o, i, j)) B[j * n + i] = v; };
      for (let v = 0; v < nv0; v++) if (X[3 * v + 2] > 0) put(v, Math.max(0, Math.min(n - 1, Math.floor((X[3 * v] - x0) / s))), Math.max(0, Math.min(n - 1, Math.floor((X[3 * v + 1] - y0) / s))));
      for (let r = 0; r < 4; r++) for (let jj = 0; jj < n; jj++) for (let ii = 0; ii < n; ii++) {
        const i = r & 1 ? n - 1 - ii : ii, j = r & 2 ? n - 1 - jj : jj;
        for (let y = Math.max(0, j - 1); y <= Math.min(n - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(n - 1, i + 1); x++) if (B[y * n + x] >= 0) put(B[y * n + x], i, j);
      }
      return { n: n, x0: x0, y0: y0, s: s, B: B };
    };
    const inCone = function (p, v) { return X[3 * p + 2] >= X[3 * v + 2] && Math.hypot(X[3 * p] - X[3 * v], X[3 * p + 1] - X[3 * v + 1]) <= (X[3 * p + 2] - X[3 * v + 2]) * T + 1e-5 * size; };
    const hidden = function (vs) {                             // all these points in the cone of one other point
      if (!T) return false;
      if (!G0) G0 = domGrid();
      const own = new Set(vs), g = G0; let top = vs[0]; for (const v of vs) if (X[3 * v + 2] > X[3 * top + 2]) top = v;
      const ci = Math.floor((X[3 * top] - g.x0) / g.s), cj = Math.floor((X[3 * top + 1] - g.y0) / g.s);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        if (i < 0 || j < 0 || i >= g.n || j >= g.n) continue;
        const p = g.B[j * g.n + i];
        if (p >= 0 && !own.has(p) && X[3 * p + 2] > X[3 * top + 2] + tiny && vs.every(function (v) { return inCone(p, v); })) return true;
      }
      return false;
    };
    // small islands of surface that lie inside what falls from higher up add nothing (a rough scan has thousands)
    if (T && F.length) {
      const up = new Int32Array(F.length / 3); for (let i = 0; i < up.length; i++) up[i] = i;
      for (const h of H) { const u = Math.floor(h[0] / NB), o = H.get((h[0] - u * NB) * NB + u); if (o !== undefined) up[find(up, Math.floor(h[1] / 3))] = find(up, Math.floor(o / 3)); }
      const isl = new Map(); for (let t = 0; t < up.length; t++) { const r = find(up, t), l = isl.get(r); if (l) l.push(t); else isl.set(r, [t]); }
      let cut = false; const keepT = new Uint8Array(up.length).fill(1);
      if (isl.size > 1) for (const l of isl.values()) if (l.length <= 400 && hidden(Array.from(new Set(l.flatMap(function (t) { return [F[3 * t], F[3 * t + 1], F[3 * t + 2]]; }))))) { cut = true; for (const t of l) keepT[t] = 0; }
      if (cut) { const o = F.filter(function (v, i) { return keepT[Math.floor(i / 3)]; }); F.length = 0; for (const v of o) F.push(v); H = halfEdges(F); }
    }
    {
      const B = [], idx = new Map(), next = [];
      for (const h of H) { const u = Math.floor(h[0] / NB), v = h[0] - u * NB; if (H.has(v * NB + u)) continue; if (X[3 * u + 2] <= 0 && X[3 * v + 2] <= 0) continue; idx.set(h[0], B.length); B.push([u, v, h[1]]); }
      B.forEach(function (e, i) {                              // walk round the end corner, inside the surface, to the next border edge
        let c = e[2], n = 0, r = i;
        for (; n < 1e5; n++) {
          const t = c - c % 3, w = F[t + (c % 3 + 2) % 3], k = e[1] * NB + w, o = H.get(w * NB + e[1]);
          if (o === undefined) { const j = idx.get(k); if (j !== undefined) r = j; else r = -1; break; }
          c = o;
        }
        next[i] = r;
      });
      const seen = new Uint8Array(B.length);                   // each contour: level (up to what the mesh's own facets do to it)?
      for (let i = 0; i < B.length; i++) {
        let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
        for (let j = i; j >= 0 && !seen[j]; j = next[j]) { seen[j] = 1; const z = X[3 * B[j][0] + 2]; sum += z; n++; if (z < lo) lo = z; if (z > hi) hi = z; }
        if (n) { if (hi - lo > 0.015 * size) { flat = false; levels.push(lo); } else levels.push(sum / n); }
      }
      if (T) {
        addWalls(B, next);
      }
    }
    // ridges and points sharper than the draft on both sides: nothing of the surface stays there, but the walls start from them
    if (T) {
      const used = new Uint8Array(nv0); for (const v of F) if (v < nv0) used[v] = 1;
      for (const q of E) {
        const l = q[1]; if (l.length !== 2 || smooth(l) || good[l[0]] || good[l[1]]) continue;
        const u = Math.floor(q[0] / nv0), v = q[0] - u * nv0, dx = X[3 * v] - X[3 * u], dy = X[3 * v + 1] - X[3 * u + 1], dz = X[3 * v + 2] - X[3 * u + 2];
        if (X[3 * u + 2] <= 0 || X[3 * v + 2] <= 0 || Math.abs(dz) * T >= Math.hypot(dx, dy) * 0.999) continue;
        const dd = dx * dx + dy * dy + dz * dz;
        const under = l.some(function (t) {                    // the face goes on upwards from the edge
          const z = FN[3 * t + 2]; if (z < 0) return true;
          let w = I0[3 * t]; if (w === u || w === v) w = I0[3 * t + 1]; if (w === u || w === v) w = I0[3 * t + 2];
          const x = [X[3 * w] - X[3 * u], X[3 * w + 1] - X[3 * u + 1], X[3 * w + 2] - X[3 * u + 2]], k = (x[0] * dx + x[1] * dy + x[2] * dz) / dd;
          x[0] -= k * dx; x[1] -= k * dy; x[2] -= k * dz;
          return -z * FN[3 * t] * x[0] - z * FN[3 * t + 1] * x[1] + (1 - z * z) * x[2] > 0;
        });
        if (under || hidden([u, v])) continue;
        used[u] = used[v] = 1; flat = false;
        addWalls([[u, v], [v, u]], [1, 0]);
      }
      const low = new Uint8Array(nv0);                         // not a peak: a neighbour is higher (or a ridge runs on, seen to above)
      for (const q of E) { const u = Math.floor(q[0] / nv0), v = q[0] - u * nv0, dz = X[3 * v + 2] - X[3 * u + 2]; if (dz > 0) low[u] = 1; else if (dz < 0) low[v] = 1; }
      for (let t = 0; t < nt0; t++) if (good[t] || FN[3 * t + 2] < 0) for (let k = 0; k < 3; k++) used[I0[3 * t + k]] = 1;
      for (let v = 0; v < nv0; v++) if (!used[v] && !low[v] && X[3 * v + 2] > 0 && !hidden([v])) {
        flat = false; const l = [], z = X[3 * v + 2] * T; for (let k = 0; k < 72; k++) { l.push(X.length / 3); X.push(X[3 * v] + z * Math.cos(k * Math.PI / 36), X[3 * v + 1] + z * Math.sin(k * Math.PI / 36), 0); }
        for (let k = 0; k < 72; k++) poly([v, l[k], l[(k + 1) % 72]]);
      }
    }
    if (!F.length) throw new Error('nothing above the plane');
    prog(0.3);
    // ---------- share the triangles out over solids: no overlap and no touching inside one of them
    const nt = F.length / 3; H = halfEdges(F);
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const v of F) { const x = X[3 * v], y = X[3 * v + 1]; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    const gap = Math.max(bx1 - bx0, by1 - by0) * 1e-6, gn = Math.max(8, Math.min(512, Math.round(Math.sqrt(nt)))), cs = Math.max(bx1 - bx0, by1 - by0, tiny) * 1.0001 / gn;
    const cells = new Array(gn * gn), piece = new Int32Array(nt).fill(-1), stamp = new Int32Array(nt).fill(-1);
    const cellsOf = function (t, fn) {
      const p = [0, 1, 2].map(function (k) { return [X[3 * F[3 * t + k]] - bx0, X[3 * F[3 * t + k] + 1] - by0]; });
      const lim = function (v) { return Math.max(0, Math.min(gn - 1, Math.floor(v / cs))); }, xs = p.map(function (q) { return q[0]; }), ys = p.map(function (q) { return q[1]; });
      const i0 = lim(Math.min.apply(null, xs) - gap), i1 = lim(Math.max.apply(null, xs) + gap), j0 = lim(Math.min.apply(null, ys) - gap), j1 = lim(Math.max.apply(null, ys) + gap), small = (i1 - i0) * (j1 - j0) < 2;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (!small) {                                          // the cell lies outside one side of the triangle
          let out = false;
          for (let k = 0; k < 3 && !out; k++) { const A = p[k], B = p[(k + 1) % 3], nx = A[1] - B[1], ny = B[0] - A[0], x = (nx > 0 ? i + 1 : i) * cs, y = (ny > 0 ? j + 1 : j) * cs; out = nx * (x - A[0]) + ny * (y - A[1]) < -2 * gap * (Math.abs(nx) + Math.abs(ny)); }
          if (out) continue;
        }
        fn(j * gn + i);
      }
    };
    const apart = function (s, t) {                            // seen from above, a gap between s and t along a side of s
      for (let k = 0; k < 3; k++) {
        const A = 3 * F[3 * s + k], B = 3 * F[3 * s + (k + 1) % 3], nx = X[B + 1] - X[A + 1], ny = X[A] - X[B], l = Math.hypot(nx, ny);
        let least = Infinity; for (let j = 0; j < 3; j++) { const C = 3 * F[3 * t + j]; least = Math.min(least, nx * (X[C] - X[A]) + ny * (X[C + 1] - X[A + 1])); }
        if (least > gap * l) return true;
      }
      return false;
    };
    const cross = function (o, p, q) { return (X[3 * p] - X[3 * o]) * (X[3 * q + 1] - X[3 * o + 1]) - (X[3 * p + 1] - X[3 * o + 1]) * (X[3 * q] - X[3 * o]); };
    const clash = function (s, t) {
      let n = 0, si = 0, ti = 0;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (F[3 * s + i] === F[3 * t + j]) { n++; si = i; ti = j; }
      if (n === 0) return !apart(s, t) && !apart(t, s);
      if (n === 1) {                                           // one shared corner: do the two wedges overlap or touch?
        const o = F[3 * s + si], a1 = F[3 * s + (si + 1) % 3], a2 = F[3 * s + (si + 2) % 3], b1 = F[3 * t + (ti + 1) % 3], b2 = F[3 * t + (ti + 2) % 3];
        const L1 = function (p) { return Math.hypot(X[3 * p] - X[3 * o], X[3 * p + 1] - X[3 * o + 1]); };
        const within = function (p, c, d) { const l = L1(p); return cross(o, c, p) >= -1e-7 * l * L1(c) && cross(o, p, d) >= -1e-7 * l * L1(d); };
        return within(b1, a1, a2) || within(b2, a1, a2) || within(a1, b1, b2) || within(a2, b1, b2);
      }
      if (n === 2) { for (let i = 0; i < 3; i++) { const u = F[3 * s + i], v = F[3 * s + (i + 1) % 3]; for (let j = 0; j < 3; j++) if (F[3 * t + j] === v && F[3 * t + (j + 1) % 3] === u) return false; } }
      return true;
    };
    let np = 0, done = 0;
    for (let s0 = 0; s0 < nt; s0++) {
      if (piece[s0] >= 0 || stamp[s0] === -2) continue;
      const Q = [s0, 0]; stamp[s0] = -2;                       // queue of triangle, wished solid
      for (let qi = 0; qi < Q.length; qi += 2) {
        const t = Q[qi], bad = new Set(), my = [];
        cellsOf(t, function (c) {
          my.push(c);
          const l = cells[c]; if (l) for (const s of l) if (stamp[s] !== t) { stamp[s] = t; if (!bad.has(piece[s]) && clash(s, t)) bad.add(piece[s]); }
        });
        let p = Q[qi + 1]; if (bad.has(p)) { p = 0; while (bad.has(p)) p++; }
        if (p > 4000) throw new Error('too rough');
        piece[t] = p; if (p >= np) np = p + 1;
        for (const c of my) if (cells[c]) cells[c].push(t); else cells[c] = [t];
        for (let k = 0; k < 3; k++) { const o = H.get(F[3 * t + (k + 1) % 3] * NB + F[3 * t + k]); if (o !== undefined) { const s = Math.floor(o / 3); if (piece[s] < 0 && stamp[s] !== -2) { stamp[s] = -2; Q.push(s, p); } } }
        if (!(++done & 8191)) prog(0.3 + 0.6 * done / nt);
      }
    }
    // ---------- each group of triangles down to the plane: a closed solid
    const byP = []; for (let p = 0; p < np; p++) byP.push([]);
    for (let t = 0; t < nt; t++) byP[piece[t]].push(t);
    const solids = byP.filter(function (l) { return l.length; }).map(function (l) {
      const F1 = []; for (const t of l) F1.push(F[3 * t], F[3 * t + 1], F[3 * t + 2]);
      const H1 = halfEdges(F1), cp = new Int32Array(F1.length); for (let i = 0; i < cp.length; i++) cp[i] = i;
      const nxt = function (i) { return i - i % 3 + (i + 1) % 3; };
      for (const h of H1) { const u = Math.floor(h[0] / NB), o = H1.get((h[0] - u * NB) * NB + u); if (o !== undefined) { cp[find(cp, h[1])] = find(cp, nxt(o)); cp[find(cp, nxt(h[1]))] = find(cp, o); } }
      const P = [], top = new Map(), I = [], id = function (i) {      // corners joined round a shared edge are one vertex; places that only meet in a point stay two
        const r = find(cp, i); let q = top.get(r);
        if (!q) { const v = 3 * F1[i], n = P.length / 3; P.push(X[v], X[v + 1], X[v + 2]); if (X[v + 2] > 0) { P.push(X[v], X[v + 1], 0); q = [n, n + 1]; } else q = [n, n]; top.set(r, q); }
        return q;
      };
      for (let i = 0; i < F1.length; i += 3) { const A = id(i), B = id(i + 1), C = id(i + 2); I.push(A[0], B[0], C[0], A[1], C[1], B[1]); }
      for (const h of H1) {
        const u = Math.floor(h[0] / NB), v = h[0] - u * NB; if (H1.has(v * NB + u)) continue;
        const A = id(h[1]), B = id(nxt(h[1]));
        if (A[0] !== A[1]) I.push(B[0], A[0], A[1]);
        if (B[0] !== B[1]) I.push(B[0], A[1], B[1]);
      }
      return { positions: new Float32Array(P), indices: new Uint32Array(I) };
    });
    prog(1);
    levels.sort(function (x, y) { return y - x; });
    const lv = []; for (const z of levels) if (!lv.length || lv[lv.length - 1] - z > 2e-3 * size) lv.push(z);
    return { solids: solids, levels: lv, flat: flat, tris: nt };
  }

