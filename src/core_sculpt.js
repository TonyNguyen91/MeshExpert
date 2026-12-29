  // ---------- Sculpt brushes and triangle selection ----------
  // S = smPrep(P, I). The triangles stay the same, only places change (in place, in P).
  // scDab(S, P, c, R, tri, vd, opt) -> list of changed vertices       (one touch of a brush)
  //   opt: brush, strength 0..1, inv (push in instead of out), soft 0..1 (0 = flat brush with a hard rim), mask
  // scGrab(S, P, c, R, tri, opt) -> { verts, W, B }, scPull(P, grabs) (the Move brush: take hold once, then pull)
  // msBrush / msFlood / msGrow: triangles for the selection, sel = one byte per triangle
  function scFall(soft) {
    const h = 1 - Math.max(0.05, Math.min(1, soft));
    return function (d) { if (d <= h) return 1; const u = (d - h) / (1 - h); return (1 - u * u) * (1 - u * u); };
  }
  // how much each vertex may move: sel = the selected triangles, only true = just inside the selection, false = just outside
  function scMask(S, sel, only) {
    const m = new Uint8Array(S.nv).fill(1);
    for (let t = 0; t < S.nt; t++) if (!sel[t] === !!only) for (let q = 3 * t; q < 3 * t + 3; q++) m[S.J[q]] = 0;
    return m;
  }
  // area-weighted normal of a vertex, not normalised
  function scVN(S, P, v, o) {
    const J = S.J; o[0] = o[1] = o[2] = 0;
    for (let j = S.vs[v]; j < S.vs[v + 1]; j++) {
      const t = S.vt[j], a = 3 * J[3 * t], b = 3 * J[3 * t + 1], c = 3 * J[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], x = P[c] - P[a], y = P[c + 1] - P[a + 1], z = P[c + 2] - P[a + 2];
      o[0] += uy * z - uz * y; o[1] += uz * x - ux * z; o[2] += ux * y - uy * x;
    }
    return o;
  }
  function scDab(S, P, c, R, tri, vd, opt) {
    const s = Math.max(0, Math.min(1, opt.strength)), k = opt.brush, sg = opt.inv ? -1 : 1;
    if (k === 'smooth') return smDab(S, P, P, c, R, tri, vd, { mode: 'smooth', strength: s, sharp: false, vol: false, fix: true, maxDev: 0, ang: 40, mask: opt.mask });
    const q = smTouch(S, P, c, R, tri, vd, scFall(opt.soft), opt.mask), vs = q.verts, W = q.W, n = vs.length; if (!n) return vs;
    // the plane under the brush: mean normal (towards the eye) and mean place, each vertex by its weight
    const VN = new Float64Array(3 * n), o = [0, 0, 0]; let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0, ws = 0;
    for (let i = 0; i < n; i++) {
      scVN(S, P, vs[i], o); const l = Math.hypot(o[0], o[1], o[2]) || 1, v = 3 * vs[i], g = -q.turn / l, w = W[i];
      const x = VN[3 * i] = o[0] * g, y = VN[3 * i + 1] = o[1] * g, z = VN[3 * i + 2] = o[2] * g;
      nx += w * x; ny += w * y; nz += w * z; cx += w * P[v]; cy += w * P[v + 1]; cz += w * P[v + 2]; ws += w;
    }
    if (!(ws > 0)) return [];
    cx /= ws; cy /= ws; cz /= ws; { const l = Math.hypot(nx, ny, nz); if (!(l > 1e-9 * ws)) return []; nx /= l; ny /= l; nz /= l; }
    const amp = 0.09 * R * s * sg, out = [];
    for (let i = 0; i < n; i++) {
      const w = W[i], v = 3 * vs[i]; if (!w) continue;
      let dx = 0, dy = 0, dz = 0;
      if (k === 'inflate') { dx = VN[3 * i] * amp * w; dy = VN[3 * i + 1] * amp * w; dz = VN[3 * i + 2] * amp * w; }
      else if (k === 'clay' || k === 'flatten') {
        const h = nx * (P[v] - cx) + ny * (P[v + 1] - cy) + nz * (P[v + 2] - cz); let m;
        if (k === 'flatten') m = -h * w * s * 0.6;
        else { const d = (amp - h) * sg; m = d > 0 ? sg * Math.min(d, 1.5 * Math.abs(amp)) * w : 0; }      // Clay fills up to a plane just over the surface
        dx = nx * m; dy = ny * m; dz = nz * m;
      } else if (k === 'pinch' || k === 'crease') {
        const x = c[0] - P[v], y = c[1] - P[v + 1], z = c[2] - P[v + 2], h = nx * x + ny * y + nz * z;
        const p = k === 'pinch' ? 0.18 * s * w * sg : 0.12 * s * w, m = k === 'crease' ? -1.3 * amp * w * w * w : 0;
        dx = (x - nx * h) * p + nx * m; dy = (y - ny * h) * p + ny * m; dz = (z - nz * h) * p + nz * m;
      } else { dx = nx * amp * w; dy = ny * amp * w; dz = nz * amp * w; }
      P[v] += dx; P[v + 1] += dy; P[v + 2] += dz; out.push(vs[i]);
    }
    return out;
  }
  function scGrab(S, P, c, R, tri, opt) {
    const q = smTouch(S, P, c, R, tri, null, scFall(opt.soft), opt.mask), vs = [], W = [], B = [];
    for (let i = 0; i < q.verts.length; i++) if (q.W[i] > 0) { const v = q.verts[i]; vs.push(v); W.push(q.W[i]); B.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); }
    return { verts: vs, W: W, B: B, d: [0, 0, 0] };
  }
  // every hold g pulled by g.d from where it was taken; a vertex in two holds (mirrored brush) gets both
  function scPull(P, grabs) {
    for (const g of grabs) for (let i = 0; i < g.verts.length; i++) { const v = 3 * g.verts[i]; P[v] = g.B[3 * i]; P[v + 1] = g.B[3 * i + 1]; P[v + 2] = g.B[3 * i + 2]; }
    for (const g of grabs) for (let i = 0; i < g.verts.length; i++) { const v = 3 * g.verts[i], w = g.W[i]; P[v] += w * g.d[0]; P[v + 1] += w * g.d[1]; P[v + 2] += w * g.d[2]; }
  }
  // distance squared from p to the triangle a b c (corners as offsets into P)
  function msDist2(P, a, b, c, p) {
    const e0 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e1 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], w = [p[0] - P[a], p[1] - P[a + 1], p[2] - P[a + 2]];
    const dt = function (x, y) { return x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; }, A = dt(e0, e0), B = dt(e0, e1), C = dt(e1, e1), D = dt(w, e0), E = dt(w, e1), den = A * C - B * B;
    const at = function (u, v) { const x = w[0] - u * e0[0] - v * e1[0], y = w[1] - u * e0[1] - v * e1[1], z = w[2] - u * e0[2] - v * e1[2]; return x * x + y * y + z * z; };
    if (den > 0) { const u = (C * D - B * E) / den, v = (A * E - B * D) / den; if (u >= 0 && v >= 0 && u + v <= 1) return at(u, v); }
    const cl = function (x) { return x > 0 ? (x < 1 ? x : 1) : 0; }, L = A - 2 * B + C, k = L > 0 ? cl((A - B - D + E) / L) : 0;
    return Math.min(at(A > 0 ? cl(D / A) : 0, 0), at(0, C > 0 ? cl(E / C) : 0), at(1 - k, k));
  }
  // triangles under the brush: joined to tri, touching the ball R around c, turned to the eye like tri
  function msBrush(S, P, c, R, tri, vd) {
    const st = ++S.stamp, J = S.J, out = [tri], R2 = R * R; S.mt[tri] = st;
    const side = function (t) {
      const a = 3 * J[3 * t], b = 3 * J[3 * t + 1], q = 3 * J[3 * t + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], x = P[q] - P[a], y = P[q + 1] - P[a + 1], z = P[q + 2] - P[a + 2];
      return (uy * z - uz * y) * vd[0] + (uz * x - ux * z) * vd[1] + (ux * y - uy * x) * vd[2];
    };
    const s0 = side(tri) > 0 ? 1 : -1;
    for (let i = 0; i < out.length; i++) for (let q = 3 * out[i], e = q + 3; q < e; q++) for (let v = J[q], j = S.vs[v]; j < S.vs[v + 1]; j++) {
      const t = S.vt[j]; if (S.mt[t] === st) continue; S.mt[t] = st;
      if (side(t) * s0 > 0 && msDist2(P, 3 * J[3 * t], 3 * J[3 * t + 1], 3 * J[3 * t + 2], c) <= R2) out.push(t);
    }
    return out;
  }
  // from tri over every shared edge bent less than ang degrees (180 or more: the whole connected shell)
  function msFlood(S, P, tri, ang) {
    smNormals(S, P, null);
    const st = ++S.stamp, J = S.J, N = S.N, out = [tri], cosA = ang >= 180 ? -2 : Math.cos(ang * Math.PI / 180); S.mt[tri] = st;
    for (let i = 0; i < out.length; i++) for (let t = out[i], k = 0; k < 3; k++) {
      const a = J[3 * t + k], b = J[3 * t + (k + 1) % 3];
      for (let j = S.vs[a]; j < S.vs[a + 1]; j++) {
        const u = S.vt[j]; if (S.mt[u] === st || (J[3 * u] !== b && J[3 * u + 1] !== b && J[3 * u + 2] !== b)) continue;
        // needle triangles without a normal let the flood through
        const f = !(S.A[u] > 0) || !(S.A[t] > 0) || N[3 * t] * N[3 * u] + N[3 * t + 1] * N[3 * u + 1] + N[3 * t + 2] * N[3 * u + 2] >= cosA;
        if (f) { S.mt[u] = st; out.push(u); }
      }
    }
    return out;
  }
  // one row of triangles more (grow) or less -> a new selection
  function msGrow(S, sel, grow) {
    const on = grow ? 1 : 0, at = new Uint8Array(S.nv), out = sel.slice();
    for (let t = 0; t < S.nt; t++) if (sel[t] === on) for (let q = 3 * t; q < 3 * t + 3; q++) at[S.J[q]] = 1;
    for (let t = 0; t < S.nt; t++) if (sel[t] !== on && (at[S.J[3 * t]] || at[S.J[3 * t + 1]] || at[S.J[3 * t + 2]])) out[t] = on;
    return out;
  }
  // weight 0..1 of each vertex of the selection: 0 on its border, 1 from `soft` further in (measured along the edges)
  function msWeights(S, P, sel, soft) {
    const m = scMask(S, sel, true), W = Float32Array.from(m); if (!(soft > 0)) return W;
    const D = new Float32Array(S.nv).fill(Infinity), inq = new Uint8Array(S.nv); let q = [];
    for (let t = 0; t < S.nt; t++) if (sel[t]) for (let k = 3 * t; k < 3 * t + 3; k++) { const v = S.J[k]; if (!m[v] && D[v]) { D[v] = 0; q.push(v); } }
    while (q.length) {
      const nx = [];
      for (const v of q) {
        inq[v] = 0; const d = D[v];
        for (let j = S.ns[v]; j < S.ns[v + 1]; j++) {
          const u = S.nb[j]; if (!m[u]) continue;
          const e = d + Math.hypot(P[3 * u] - P[3 * v], P[3 * u + 1] - P[3 * v + 1], P[3 * u + 2] - P[3 * v + 2]);
          if (e < D[u] - 1e-6 * soft && e < soft) { D[u] = e; if (!inq[u]) { inq[u] = 1; nx.push(u); } }
        }
      }
      q = nx;
    }
    for (let v = 0; v < S.nv; v++) if (m[v] && D[v] < soft) { const x = D[v] / soft; W[v] = x * x * (3 - 2 * x); }
    return W;
  }
  function msFinish(S, P, O) {
    for (const v of S.dup) { const a = 3 * v, b = 3 * S.map[v]; P[a] = P[b]; P[a + 1] = P[b + 1]; P[a + 2] = P[b + 2]; }
    let mx = 0, n = 0; for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] - O[i], P[i + 1] - O[i + 1], P[i + 2] - O[i + 2]); if (d > 0) { n++; if (d > mx) mx = d; } }
    return { positions: P, max: mx, moved: n };
  }
  // the selection pushed out by dist along its normals (negative: in), fading over `soft` towards its border
  function msOffset(mesh, sel, dist, soft) {
    const O = mesh.positions, S = smPrep(O, mesh.indices), P = Float32Array.from(O), W = msWeights(S, O, sel, soft), o = [0, 0, 0], sg = smVolume(O, mesh.indices) < 0 ? -1 : 1;
    for (let v = 0; v < S.nv; v++) { if (!W[v]) continue; scVN(S, O, v, o); const l = Math.hypot(o[0], o[1], o[2]); if (l > 0) for (let k = 0; k < 3; k++) P[3 * v + k] += sg * dist * W[v] * o[k] / l; }
    return msFinish(S, P, O);
  }
  function msSmooth(mesh, sel, strength, iter, soft, prog) {
    const O = mesh.positions, S = smPrep(O, mesh.indices), P = Float32Array.from(O), W = msWeights(S, O, sel, soft), vs = [], w = [], l = smLambda(strength);
    for (let v = 0; v < S.nv; v++) if (W[v] > 0) { vs.push(v); w.push(W[v]); }
    smKinds(S, P, vs, { mode: 'smooth', sharp: false, fix: true, ang: 40 });
    for (let i = 0; i < iter; i++) { smLaplace(S, P, vs, w, l); if (prog) prog((i + 1) / iter); }
    return msFinish(S, P, O);
  }
  // the mesh in two: [selected, the rest], each with only the vertices it uses
  function msSplit(mesh, sel) {
    const P = mesh.positions, I = mesh.indices;
    return [1, 0].map(function (on) {
      const map = new Int32Array(P.length / 3).fill(-1), X = [], J = []; let n = 0;
      for (let t = 0; t < I.length / 3; t++) if (sel[t] === on) for (let q = 3 * t; q < 3 * t + 3; q++) { const v = I[q]; if (map[v] < 0) { map[v] = n++; X.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); } J.push(map[v]); }
      return { positions: Float32Array.from(X), indices: Uint32Array.from(J) };
    });
  }
