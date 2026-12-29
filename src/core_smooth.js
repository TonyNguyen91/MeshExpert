  // ---------- Smooth / Polish: move the vertices of a mesh, the triangles stay the same ----------
  // smooth(mesh, opt, prog) -> { positions, max, mean, moved, locked, vol0, vol1 }        (the whole mesh)
  // smPrep(P, I) -> S, smDab(S, P, O, c, R, tri, vd, opt) -> { verts, n }                  (one touch of the brush, in place)
  // opt: mode 'smooth' | 'polish', strength 0..1, iter (passes), sharp (keep sharp edges), ang (deg: edges bent more than
  //      this are sharp), vol (keep the volume), fix (open borders stay where they are), maxDev (furthest a vertex may go
  //      from where it was; 0 = no limit)
  // Smooth: each vertex goes towards the mean of its neighbours; with vol a second step back out (Taubin) undoes the
  // shrinking. Vertices on a sharp edge only slide along it, corners do not move.
  // Polish: the triangle normals are averaged with those of the triangles around them (bilateral: triangles across a
  // sharp edge do not count), then the vertices are moved so the triangles match the new normals: surfaces get flatter,
  // edges stay crisp.
  function smPrep(P, I) {
    const nv = P.length / 3, ni = I.length, nt = ni / 3;
    // equal positions count as one vertex (an STL soup, a seam): map = the first of them
    const fb = P instanceof Float32Array ? P : Float32Array.from(P), pb = new Uint32Array(fb.buffer, fb.byteOffset, fb.length);
    let cap = 16; while (cap < nv * 2) cap *= 2;
    const table = new Int32Array(cap).fill(-1), map = new Uint32Array(nv), dup = [];
    for (let i = 0; i < nv; i++) {
      const a = pb[3 * i], b = pb[3 * i + 1], c = pb[3 * i + 2];
      let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
      h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h &= cap - 1;
      for (;;) {
        const e = table[h];
        if (e < 0) { table[h] = i; map[i] = i; break; }
        if (pb[3 * e] === a && pb[3 * e + 1] === b && pb[3 * e + 2] === c) { map[i] = e; dup.push(i); break; }
        h = (h + 1) & (cap - 1);
      }
    }
    const J = new Uint32Array(ni);
    for (let i = 0; i < ni; i++) J[i] = map[I[i]];
    // triangles around each vertex
    const vs = new Uint32Array(nv + 1);
    for (let i = 0; i < ni; i++) vs[J[i] + 1]++;
    for (let i = 0; i < nv; i++) vs[i + 1] += vs[i];
    const vt = new Uint32Array(ni), f = vs.slice(0, nv);
    for (let i = 0; i < ni; i++) vt[f[J[i]]++] = (i / 3) | 0;
    // neighbours of each vertex, and how many triangles use the edge to each (1 = open border)
    const ns = new Uint32Array(nv + 1); let nb = new Uint32Array(ni * 2), nc = new Uint8Array(ni * 2), k = 0;
    for (let v = 0; v < nv; v++) {
      const s = k;
      for (let j = vs[v]; j < vs[v + 1]; j++) for (let q = 3 * vt[j], e = q + 3; q < e; q++) {
        const u = J[q]; if (u === v) continue;
        let x = s; while (x < k && nb[x] !== u) x++;
        if (x === k) { nb[k] = u; nc[k++] = 1; } else if (nc[x] < 255) nc[x]++;
      }
      ns[v + 1] = k;
    }
    return { nv: nv, nt: nt, map: map, dup: dup, J: J, vs: vs, vt: vt, ns: ns, nb: nb.slice(0, k), nc: nc.slice(0, k),
      N: new Float32Array(nt * 3), A: new Float32Array(nt), kind: new Uint8Array(nv), l0: new Uint32Array(nv), l1: new Uint32Array(nv),
      mv: new Int32Array(nv), mt: new Int32Array(nt), stamp: 0, buf: new Float64Array(0) };
  }
  function smBuf(S, n) { if (S.buf.length < n) S.buf = new Float64Array(n); return S.buf; }
  // unit normals and areas of the triangles in list (null: all)
  function smNormals(S, P, list) {
    const J = S.J, N = S.N, A = S.A, n = list ? list.length : S.nt;
    for (let i = 0; i < n; i++) {
      const t = list ? list[i] : i, a = 3 * J[3 * t], b = 3 * J[3 * t + 1], c = 3 * J[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z);
      A[t] = l / 2; if (l > 0) { N[3 * t] = x / l; N[3 * t + 1] = y / l; N[3 * t + 2] = z / l; } else N[3 * t] = N[3 * t + 1] = N[3 * t + 2] = 0;
    }
  }
  // one bilateral pass over the normals; cosA = where the weight of a neighbour reaches 0; s = how far towards the mean
  function smFilter(S, list, cosA, s) {
    const J = S.J, N = S.N, A = S.A, vs = S.vs, vt = S.vt, n = list ? list.length : S.nt, B = smBuf(S, 3 * n), k = 1 / Math.max(1e-6, 1 - cosA);
    for (let i = 0; i < n; i++) {
      const t = list ? list[i] : i, nx = N[3 * t], ny = N[3 * t + 1], nz = N[3 * t + 2];
      let x = 0, y = 0, z = 0;
      for (let q = 3 * t; q < 3 * t + 3; q++) for (let v = J[q], j = vs[v], e = vs[v + 1]; j < e; j++) {
        const o = vt[j], ox = N[3 * o], oy = N[3 * o + 1], oz = N[3 * o + 2];
        let w = 1 - (1 - (nx * ox + ny * oy + nz * oz)) * k;
        if (w <= 0) continue;
        w *= w * A[o]; x += w * ox; y += w * oy; z += w * oz;
      }
      const l = Math.sqrt(x * x + y * y + z * z);
      if (l > 0) { x = nx + s * (x / l - nx); y = ny + s * (y / l - ny); z = nz + s * (z / l - nz); const m = Math.sqrt(x * x + y * y + z * z) || 1; B[3 * i] = x / m; B[3 * i + 1] = y / m; B[3 * i + 2] = z / m; }
      else { B[3 * i] = nx; B[3 * i + 1] = ny; B[3 * i + 2] = nz; }
    }
    for (let i = 0; i < n; i++) { const t = 3 * (list ? list[i] : i); N[t] = B[3 * i]; N[t + 1] = B[3 * i + 1]; N[t + 2] = B[3 * i + 2]; }
  }
  // what each vertex may do: 0 = move freely, 1 = slide along an edge (between l0 and l1), 2 = stay. Reads the normals S.N.
  function smKinds(S, P, verts, opt) {
    const J = S.J, N = S.N, n = verts ? verts.length : S.nv, cosA = Math.cos((opt.ang || 40) * Math.PI / 180), sharp = opt.sharp && opt.mode !== 'polish';
    let locked = 0;
    for (let i = 0; i < n; i++) {
      const v = verts ? verts[i] : i;
      let nf = 0, border = false, odd = false, a = 0, b = 0;
      for (let k = S.ns[v]; k < S.ns[v + 1]; k++) {
        const u = S.nb[k], c = S.nc[k]; let feat = false;
        if (c === 1) { border = true; feat = true; }
        else if (c > 2) odd = true;
        else if (sharp) {
          let t0 = -1, d0 = 0;
          for (let j = S.vs[v]; j < S.vs[v + 1]; j++) {
            const t = S.vt[j], q = J[3 * t] === v ? 0 : J[3 * t + 1] === v ? 1 : 2, nx = J[3 * t + (q + 1) % 3], pv = J[3 * t + (q + 2) % 3];
            if (nx !== u && pv !== u) continue;
            const d = nx === u ? 1 : -1;
            if (t0 < 0) { t0 = t; d0 = d; continue; }
            // two triangles running the same way along their edge are turned against each other: compare with one flipped
            feat = (N[3 * t] * N[3 * t0] + N[3 * t + 1] * N[3 * t0 + 1] + N[3 * t + 2] * N[3 * t0 + 2]) * (d === d0 ? -1 : 1) < cosA;
            break;
          }
        }
        if (feat) { if (nf === 0) a = u; else if (nf === 1) b = u; nf++; }
      }
      let kind = 0;
      if (odd || (border && opt.fix)) kind = 2;
      else if (nf > 2 || (border && nf < 2)) kind = 2;
      else if (nf === 2) {
        kind = 1; S.l0[v] = a; S.l1[v] = b;
        const x = P[3 * v] - P[3 * a], y = P[3 * v + 1] - P[3 * a + 1], z = P[3 * v + 2] - P[3 * a + 2], p = P[3 * b] - P[3 * v], q = P[3 * b + 1] - P[3 * v + 1], r = P[3 * b + 2] - P[3 * v + 2];
        if ((x * p + y * q + z * r) < cosA * Math.sqrt((x * x + y * y + z * z) * (p * p + q * q + r * r))) kind = 2;     // the edge itself turns a corner here
      }
      S.kind[v] = kind; if (kind === 2) locked++;
    }
    return locked;
  }
  // every vertex by k (times its own weight) towards the mean of its neighbours
  function smLaplace(S, P, verts, W, k) {
    const n = verts ? verts.length : S.nv, B = smBuf(S, 3 * n), ns = S.ns, nb = S.nb;
    for (let i = 0; i < n; i++) {
      const v = verts ? verts[i] : i, o = 3 * v, kd = S.kind[v], s = ns[v], e = ns[v + 1]; let x = P[o], y = P[o + 1], z = P[o + 2];
      if (kd < 2 && e > s) {
        let mx = 0, my = 0, mz = 0, c = e - s;
        if (kd === 1) { const a = 3 * S.l0[v], b = 3 * S.l1[v]; mx = P[a] + P[b]; my = P[a + 1] + P[b + 1]; mz = P[a + 2] + P[b + 2]; c = 2; }
        else for (let j = s; j < e; j++) { const m = 3 * nb[j]; mx += P[m]; my += P[m + 1]; mz += P[m + 2]; }
        const w = W ? k * W[i] : k;
        x += w * (mx / c - x); y += w * (my / c - y); z += w * (mz / c - z);
      }
      B[3 * i] = x; B[3 * i + 1] = y; B[3 * i + 2] = z;
    }
    smPut(S, P, verts, n);
  }
  function smPut(S, P, verts, n) { const B = S.buf; for (let i = 0; i < n; i++) { const o = 3 * (verts ? verts[i] : i); P[o] = B[3 * i]; P[o + 1] = B[3 * i + 1]; P[o + 2] = B[3 * i + 2]; } }
  // every vertex towards the planes through the middle of its triangles, square to the filtered normals
  function smToNormals(S, P, verts, W) {
    const n = verts ? verts.length : S.nv, B = smBuf(S, 3 * n), J = S.J, N = S.N;
    for (let i = 0; i < n; i++) {
      const v = verts ? verts[i] : i, o = 3 * v, x = P[o], y = P[o + 1], z = P[o + 2]; let dx = 0, dy = 0, dz = 0, c = 0;
      if (S.kind[v] < 2) for (let j = S.vs[v]; j < S.vs[v + 1]; j++) {
        const t = S.vt[j], p = 3 * J[3 * t], q = 3 * J[3 * t + 1], r = 3 * J[3 * t + 2], nx = N[3 * t], ny = N[3 * t + 1], nz = N[3 * t + 2];
        const d = nx * ((P[p] + P[q] + P[r]) / 3 - x) + ny * ((P[p + 1] + P[q + 1] + P[r + 1]) / 3 - y) + nz * ((P[p + 2] + P[q + 2] + P[r + 2]) / 3 - z);
        dx += nx * d; dy += ny * d; dz += nz * d; c++;
      }
      const w = c ? (W ? W[i] : 1) / c : 0;
      B[3 * i] = x + w * dx; B[3 * i + 1] = y + w * dy; B[3 * i + 2] = z + w * dz;
    }
    smPut(S, P, verts, n);
  }
  // no vertex further than lim from its place in O
  function smClamp(S, P, O, verts, lim) {
    const n = verts ? verts.length : S.nv;
    for (let i = 0; i < n; i++) {
      const o = 3 * (verts ? verts[i] : i), x = P[o] - O[o], y = P[o + 1] - O[o + 1], z = P[o + 2] - O[o + 2], d = Math.sqrt(x * x + y * y + z * z);
      if (d > lim) { const k = lim * 0.999999 / d; P[o] = O[o] + x * k; P[o + 1] = O[o + 1] + y * k; P[o + 2] = O[o + 2] + z * k; }
    }
  }
  function smLambda(s) { return 0.63 * Math.max(0, Math.min(1, s)); }
  const smMu = function (l) { return l / (0.02 * l - 1); };             // the step back of Taubin (pass band 0.02: broad shapes keep their size)
  function smVolume(P, I) {
    let v = 0; const x = P[0], y = P[1], z = P[2];
    for (let t = 0; t < I.length; t += 3) {
      const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2], ax = P[a] - x, ay = P[a + 1] - y, az = P[a + 2] - z, bx = P[b] - x, by = P[b + 1] - y, bz = P[b + 2] - z, cx = P[c] - x, cy = P[c + 1] - y, cz = P[c + 2] - z;
      v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    }
    return v / 6;
  }
  function smooth(mesh, opt, prog) {
    const O = mesh.positions, P = Float32Array.from(O), S = smPrep(O, mesh.indices), it = Math.max(1, Math.min(500, Math.round(opt.iter || 1)));
    const s = Math.max(0, Math.min(1, opt.strength)), lim = opt.maxDev > 0 ? opt.maxDev : 0, cosA = Math.cos((opt.ang || 40) * Math.PI / 180);
    let locked = 0;
    if (prog) prog(0.1);
    if (opt.mode === 'polish') {
      const up = Math.min(40, 10 + Math.round(it / 2)), all = it + up;
      smNormals(S, P, null); locked = smKinds(S, P, null, opt);
      for (let i = 0; i < it; i++) { smFilter(S, null, cosA, s); if (prog) prog(0.1 + 0.9 * (i + 1) / all); }
      for (let i = 0; i < up; i++) { smToNormals(S, P, null, null); if (lim) smClamp(S, P, O, null, lim); if (prog) prog(0.1 + 0.9 * (it + i + 1) / all); }
    } else {
      const l = smLambda(s), mu = smMu(l);
      for (let i = 0; i < it; i++) {
        if (i % 5 === 0) {      // sharp edges read from filtered normals, so the grain of a scan is not taken for edges
          if (opt.sharp) { smNormals(S, P, null); for (let k = 0; k < 3; k++) smFilter(S, null, cosA, 1); }
          if (opt.sharp || !i) locked = smKinds(S, P, null, opt);
        }
        smLaplace(S, P, null, null, l); if (opt.vol) smLaplace(S, P, null, null, mu);
        if (lim) smClamp(S, P, O, null, lim);
        if (prog) prog(0.1 + 0.9 * (i + 1) / it);
      }
    }
    for (const v of S.dup) { const a = 3 * v, b = 3 * S.map[v]; P[a] = P[b]; P[a + 1] = P[b + 1]; P[a + 2] = P[b + 2]; }
    let mx = 0, sum = 0, moved = 0;
    for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] - O[i], P[i + 1] - O[i + 1], P[i + 2] - O[i + 2]); if (d > 0) { moved++; sum += d; if (d > mx) mx = d; } }
    return { positions: P, max: mx, mean: sum / Math.max(1, S.nv), moved: moved, locked: locked / Math.max(1, S.nv - S.dup.length), vol0: smVolume(O, mesh.indices), vol1: smVolume(P, mesh.indices) };
  }
  // The vertices joined to triangle tri within R of c -> { verts, W, turn }; W = wf(distance / R). vd: only the side seen
  // along it (null: every side). mask: weight of each vertex (null: 1). turn: -1 / 1 = the triangles' normals point to the eye / away.
  function smTouch(S, P, c, R, tri, vd, wf, mask) {
    const st = ++S.stamp, J = S.J, R2 = R * R, verts = [], W = []; let turn = -1;
    if (vd) { smNormals(S, P, [tri]); turn = S.N[3 * tri] * vd[0] + S.N[3 * tri + 1] * vd[1] + S.N[3 * tri + 2] * vd[2] > 0 ? 1 : -1; }
    const seen = function (v) {
      for (let j = S.vs[v]; j < S.vs[v + 1]; j++) {
        const t = S.vt[j], a = 3 * J[3 * t], b = 3 * J[3 * t + 1], q = 3 * J[3 * t + 2];
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], x = P[q] - P[a], y = P[q + 1] - P[a + 1], z = P[q + 2] - P[a + 2];
        if (((uy * z - uz * y) * vd[0] + (uz * x - ux * z) * vd[1] + (ux * y - uy * x) * vd[2]) * turn > 0) return true;
      }
      return false;
    };
    const add = function (v) {
      if (S.mv[v] === st) return; S.mv[v] = st;
      const x = P[3 * v] - c[0], y = P[3 * v + 1] - c[1], z = P[3 * v + 2] - c[2], d2 = (x * x + y * y + z * z) / R2;
      if (d2 < 1 && (!vd || seen(v))) { verts.push(v); W.push(wf(Math.sqrt(d2)) * (mask ? mask[v] : 1)); }
    };
    for (let k = 0; k < 3; k++) add(J[3 * tri + k]);
    for (let i = 0; i < verts.length; i++) for (let j = S.ns[verts[i]]; j < S.ns[verts[i] + 1]; j++) add(S.nb[j]);
    return { verts: verts, W: W, turn: turn };
  }
  // One touch of the brush: the vertices joined to triangle tri within R of c, on the side seen along vd, less and less
  // towards the rim. P is changed in place (O = the places before the stroke, for maxDev). list = the changed vertices.
  // opt.mask: weight of each vertex (optional).
  function smDab(S, P, O, c, R, tri, vd, opt) {
    const J = S.J, q = smTouch(S, P, c, R, tri, vd, function (d) { return (1 - d * d) * (1 - d * d); }, opt.mask), verts = q.verts, W = q.W, st = S.stamp;
    if (!verts.length) return verts;
    const s = Math.max(0, Math.min(1, opt.strength)), cosA = Math.cos((opt.ang || 40) * Math.PI / 180), pol = opt.mode === 'polish', lim = opt.maxDev > 0 ? opt.maxDev : 0;
    // the triangles around those vertices, and one ring more (their normals are read, not filtered)
    const T = [], ring = [];
    for (const v of verts) for (let j = S.vs[v]; j < S.vs[v + 1]; j++) { const t = S.vt[j]; if (S.mt[t] !== st) { S.mt[t] = st; T.push(t); } }
    if (pol || opt.sharp) {
      for (const t of T) for (let q = 3 * t; q < 3 * t + 3; q++) for (let v = J[q], j = S.vs[v]; j < S.vs[v + 1]; j++) { const o = S.vt[j]; if (S.mt[o] !== st) { S.mt[o] = st; ring.push(o); } }
      smNormals(S, P, T); smNormals(S, P, ring);
      for (let k = 0; k < 3; k++) smFilter(S, T, cosA, pol ? s : 1);
    }
    smKinds(S, P, verts, opt);
    if (pol) for (let k = 0; k < 4; k++) smToNormals(S, P, verts, W);
    else { const l = smLambda(s), mu = smMu(l); for (let k = 0; k < 2; k++) { smLaplace(S, P, verts, W, l); if (opt.vol) smLaplace(S, P, verts, W, mu); } }
    if (lim) smClamp(S, P, O, verts, lim);
    return verts;
  }
  // a BVH of the same triangles after their vertices moved: same tree, new boxes
  function refitBVH(old, P) {
    const nl = old.nl, order = old.order, I = old.I, nb = new Float32Array(old.nb.length);
    let n = 1; for (let i = 0; i < n; i++) if (nl[2 * i] > 0) n = Math.max(n, nl[2 * i + 1] + 1, nl[2 * i] + 1);
    for (let i = n - 1; i >= 0; i--) {
      const o = 6 * i, l = nl[2 * i];
      if (l > 0) { const a = 6 * l, b = 6 * nl[2 * i + 1]; for (let k = 0; k < 3; k++) { nb[o + k] = Math.min(nb[a + k], nb[b + k]); nb[o + 3 + k] = Math.max(nb[a + 3 + k], nb[b + 3 + k]); } continue; }
      for (let k = 0; k < 3; k++) { nb[o + k] = Infinity; nb[o + 3 + k] = -Infinity; }
      for (let j = -l - 1, e = j + nl[2 * i + 1]; j < e; j++) for (let q = 3 * order[j], z = q + 3; q < z; q++) for (let k = 0; k < 3; k++) { const x = P[3 * I[q] + k]; if (x < nb[o + k]) nb[o + k] = x; if (x > nb[o + 3 + k]) nb[o + 3 + k] = x; }
    }
    return { nb: nb, nl: nl, order: order, P: P, I: I };
  }
