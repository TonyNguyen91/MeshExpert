
  // ---------- Segment: split a mesh into regions and tell what each one is (plane, cylinder, cone, sphere, freeform) ----------
  // segment(mesh, opt) -> { labels: Int32Array (region of each triangle, -1 = not segmented), regions: [{ type, tris, area, fit, rms }] }
  // opt: sens 1..100 (higher = more, finer regions), rough 0..100 (noise of the mesh: higher = smoother reading),
  //      minPct (smallest region, % of the area), planes (join coplanar planes even apart), mask (Uint8Array: only these triangles)
  // Steps: normals smoothed across gentle edges only, a curvature value per triangle, regions grown from the flattest triangles
  // while the surface stays smooth and the curvature stays alike, then a best-fit surface for each region, regions of one same
  // surface joined, primitives grown into the freeform scraps around them, tiny regions handed to their neighbours.
  function segIds(P) {                                       // vertices with equal coordinates share one id
    const nv = P.length / 3, F = new Float32Array(P.length);
    for (let i = 0; i < P.length; i++) F[i] = P[i] + 0;
    const u = new Uint32Array(F.buffer);
    let cap = 16; while (cap < nv * 2) cap *= 2;
    const mask = cap - 1, table = new Int32Array(cap).fill(-1), id = new Int32Array(nv);
    for (let v = 0; v < nv; v++) {
      const a = u[3 * v], b = u[3 * v + 1], c = u[3 * v + 2];
      let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & mask;
      for (;;) {
        const j = table[h];
        if (j < 0) { table[h] = v; id[v] = v; break; }
        if (u[3 * j] === a && u[3 * j + 1] === b && u[3 * j + 2] === c) { id[v] = id[j]; break; }
        h = (h + 1) & mask;
      }
    }
    return id;
  }
  // triangle across each edge (3 per triangle, -1 = open edge or a triangle left out by the mask)
  function segAdj(I, id, nv, mask) {
    const nt = I.length / 3, nh = I.length, start = new Uint32Array(nv + 1);
    const on = function (h) { return !mask || mask[(h / 3) | 0]; };
    const ends = function (h) { const a = id[I[h]], b = id[I[h % 3 === 2 ? h - 2 : h + 1]]; return [a, b]; };
    for (let h = 0; h < nh; h++) { if (!on(h)) continue; const e = ends(h); if (e[0] !== e[1]) start[Math.min(e[0], e[1]) + 1]++; }
    for (let v = 0; v < nv; v++) start[v + 1] += start[v];
    const arr = new Uint32Array(start[nv]), cur = start.slice(0, nv), hi = new Int32Array(nh);
    for (let h = 0; h < nh; h++) { if (!on(h)) continue; const e = ends(h); if (e[0] === e[1]) continue; hi[h] = Math.max(e[0], e[1]); arr[cur[Math.min(e[0], e[1])]++] = h; }
    const adj = new Int32Array(nh).fill(-1);
    for (let v = 0; v < nv; v++) {
      for (let i = start[v]; i < start[v + 1]; i++) {
        const h = arr[i]; if (adj[h] >= 0) continue;
        for (let j = i + 1; j < start[v + 1]; j++) {
          const g = arr[j]; if (adj[g] >= 0 || hi[g] !== hi[h]) continue;
          if (((g / 3) | 0) === ((h / 3) | 0)) continue;
          adj[h] = (g / 3) | 0; adj[g] = (h / 3) | 0; break;
        }
      }
    }
    void nt;
    return adj;
  }
  // ---- fitting a surface to a set of triangles ----
  function segSample(P, I, tris, N, A) {                     // corners (at most ~1500 triangles), normals, areas
    const step = Math.max(1, Math.ceil(tris.length / 1500)), pts = [], ns = [], ws = [], cs = [];
    let sx = 0, sy = 0, sz = 0, W = 0;
    for (let i = 0; i < tris.length; i += step) {
      const t = tris[i], w = A[t] || 1e-12;
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 3; k++) { const p = 3 * I[3 * t + k]; pts.push(P[p], P[p + 1], P[p + 2]); cx += P[p]; cy += P[p + 1]; cz += P[p + 2]; }
      cs.push(cx / 3, cy / 3, cz / 3); ns.push(N[3 * t], N[3 * t + 1], N[3 * t + 2]); ws.push(w);
      sx += w * cx / 3; sy += w * cy / 3; sz += w * cz / 3; W += w;
    }
    return { p: pts, n: ns, w: ws, c: cs, m: [sx / W, sy / W, sz / W], W: W };
  }
  function segDist(f, x, y, z) {                             // signed distance of a point to a fitted surface
    if (f.type === 'plane') return f.n[0] * x + f.n[1] * y + f.n[2] * z - f.d;
    if (f.type === 'sphere') return Math.hypot(x - f.c[0], y - f.c[1], z - f.c[2]) - f.r;
    const wx = x - f.o[0], wy = y - f.o[1], wz = z - f.o[2], t = wx * f.a[0] + wy * f.a[1] + wz * f.a[2];
    const rad = Math.hypot(wx - t * f.a[0], wy - t * f.a[1], wz - t * f.a[2]);
    if (f.type === 'cyl') return rad - f.r;
    if (f.type === 'cone') return (rad - (f.r0 + f.k * t)) / Math.sqrt(1 + f.k * f.k);
    return 0;
  }
  function segNorm(f, x, y, z) {                             // surface normal at (near) a point (sign does not matter)
    if (f.type === 'plane') return f.n;
    if (f.type === 'sphere') { const l = Math.hypot(x - f.c[0], y - f.c[1], z - f.c[2]) || 1; return [(x - f.c[0]) / l, (y - f.c[1]) / l, (z - f.c[2]) / l]; }
    const wx = x - f.o[0], wy = y - f.o[1], wz = z - f.o[2], t = wx * f.a[0] + wy * f.a[1] + wz * f.a[2];
    let rx = wx - t * f.a[0], ry = wy - t * f.a[1], rz = wz - t * f.a[2]; const l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
    if (f.type === 'cyl') return [rx, ry, rz];
    const q = Math.sqrt(1 + f.k * f.k);
    return [(rx - f.k * f.a[0]) / q, (ry - f.k * f.a[1]) / q, (rz - f.k * f.a[2]) / q];
  }
  function segScore(f, s) {                                  // RMS distance, max distance, RMS sine of the normal angle
    let d2 = 0, mx = 0, n2 = 0, W = 0;
    const np = s.p.length / 3, ds = new Float64Array(np);
    for (let i = 0; i < np; i++) { const d = Math.abs(segDist(f, s.p[3 * i], s.p[3 * i + 1], s.p[3 * i + 2])); ds[i] = d; if (d > mx) mx = d; }
    let a2 = 0; for (let i = 0; i < np; i++) a2 += ds[i] * ds[i];
    const cut = 2.5 * Math.sqrt(a2 / Math.max(1, np));           // far points (rounded tips, broken edges, spikes) left out
    let nk = 0; for (let i = 0; i < np; i++) if (ds[i] <= cut) { d2 += ds[i] * ds[i]; nk++; }
    if (!nk) { d2 = a2; nk = np; }
    for (let i = 0; i < s.w.length; i++) {
      const m = segNorm(f, s.c[3 * i], s.c[3 * i + 1], s.c[3 * i + 2]), c = s.n[3 * i] * m[0] + s.n[3 * i + 1] * m[1] + s.n[3 * i + 2] * m[2];
      n2 += s.w[i] * Math.max(0, 1 - c * c); W += s.w[i];
    }
    f.rms = Math.sqrt(d2 / Math.max(1, nk)); f.max = mx; f.nerr = Math.sqrt(n2 / (W || 1));
    return f;
  }
  function segCov(s, useN) {                                 // weighted covariance of the points (or of the normals)
    const C = [0, 0, 0, 0, 0, 0];
    if (useN) {
      for (let i = 0; i < s.w.length; i++) { const w = s.w[i], x = s.n[3 * i], y = s.n[3 * i + 1], z = s.n[3 * i + 2]; C[0] += w * x * x; C[1] += w * x * y; C[2] += w * x * z; C[3] += w * y * y; C[4] += w * y * z; C[5] += w * z * z; }
    } else {
      const np = s.p.length / 3;
      for (let i = 0; i < np; i++) { const x = s.p[3 * i] - s.m[0], y = s.p[3 * i + 1] - s.m[1], z = s.p[3 * i + 2] - s.m[2]; C[0] += x * x; C[1] += x * y; C[2] += x * z; C[3] += y * y; C[4] += y * z; C[5] += z * z; }
    }
    return C;
  }
  function segPlane(s) {
    const n = eig3(segCov(s, false)).vec[0];
    return segScore({ type: 'plane', n: n, d: n[0] * s.m[0] + n[1] * s.m[1] + n[2] * s.m[2], p: s.m.slice() }, s);
  }
  function segSphere(s) {
    const np = s.p.length / 3, M4 = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], bb = [0, 0, 0, 0];
    for (let i = 0; i < np; i++) {
      const x = s.p[3 * i] - s.m[0], y = s.p[3 * i + 1] - s.m[1], z = s.p[3 * i + 2] - s.m[2], q = [2 * x, 2 * y, 2 * z, 1], rr = x * x + y * y + z * z;
      for (let a = 0; a < 4; a++) { bb[a] += q[a] * rr; for (let b = 0; b < 4; b++) M4[a][b] += q[a] * q[b]; }
    }
    const x = solveLin(M4, bb); if (!x) return null;
    const r = Math.sqrt(Math.max(0, x[3] + x[0] * x[0] + x[1] * x[1] + x[2] * x[2])); if (!(r > 0)) return null;
    return segScore({ type: 'sphere', c: [s.m[0] + x[0], s.m[1] + x[1], s.m[2] + x[2]], r: r }, s);
  }
  function segBasis(a) {
    const t = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = [a[1] * t[2] - a[2] * t[1], a[2] * t[0] - a[0] * t[2], a[0] * t[1] - a[1] * t[0]]; const l = Math.hypot(u[0], u[1], u[2]); u = [u[0] / l, u[1] / l, u[2] / l];
    return [u, [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]]];
  }
  function segAxisRange(f, s) {
    let lo = Infinity, hi = -Infinity; const np = s.p.length / 3;
    for (let i = 0; i < np; i++) { const t = (s.p[3 * i] - f.o[0]) * f.a[0] + (s.p[3 * i + 1] - f.o[1]) * f.a[1] + (s.p[3 * i + 2] - f.o[2]) * f.a[2]; if (t < lo) lo = t; if (t > hi) hi = t; }
    f.t0 = lo; f.t1 = hi;
  }
  function segCyl(s) {
    const a = eig3(segCov(s, true)).vec[0], B = segBasis(a), np = s.p.length / 3, xs = new Float64Array(np), ys = new Float64Array(np);
    for (let i = 0; i < np; i++) { const x = s.p[3 * i] - s.m[0], y = s.p[3 * i + 1] - s.m[1], z = s.p[3 * i + 2] - s.m[2]; xs[i] = x * B[0][0] + y * B[0][1] + z * B[0][2]; ys[i] = x * B[1][0] + y * B[1][1] + z * B[1][2]; }
    const c = fitCircle2(xs, ys); if (!c || !(c.r > 0)) return null;
    const o = [s.m[0] + c.cx * B[0][0] + c.cy * B[1][0], s.m[1] + c.cx * B[0][1] + c.cy * B[1][1], s.m[2] + c.cx * B[0][2] + c.cy * B[1][2]];
    const f = segScore({ type: 'cyl', o: o, a: a, r: c.r }, s); segAxisRange(f, s); return f;
  }
  function segCone(s) {
    const nw = s.w.length; let W = 0; const mn = [0, 0, 0];
    for (let i = 0; i < nw; i++) { W += s.w[i]; for (let k = 0; k < 3; k++) mn[k] += s.w[i] * s.n[3 * i + k]; }
    for (let k = 0; k < 3; k++) mn[k] /= W || 1;
    const C = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < nw; i++) { const w = s.w[i], x = s.n[3 * i] - mn[0], y = s.n[3 * i + 1] - mn[1], z = s.n[3 * i + 2] - mn[2]; C[0] += w * x * x; C[1] += w * x * y; C[2] += w * x * z; C[3] += w * y * y; C[4] += w * y * z; C[5] += w * z * z; }
    let a = eig3(C).vec[0]; const B = segBasis(a), M2 = [[0, 0], [0, 0]], rhs = [0, 0];
    for (let i = 0; i < nw; i++) {          // the axis meets every normal line: least-squares point seen along the axis
      const wx = s.c[3 * i] - s.m[0], wy = s.c[3 * i + 1] - s.m[1], wz = s.c[3 * i + 2] - s.m[2];
      const c2 = [wx * B[0][0] + wy * B[0][1] + wz * B[0][2], wx * B[1][0] + wy * B[1][1] + wz * B[1][2]];
      const m = [s.n[3 * i] * B[0][0] + s.n[3 * i + 1] * B[0][1] + s.n[3 * i + 2] * B[0][2], s.n[3 * i] * B[1][0] + s.n[3 * i + 1] * B[1][1] + s.n[3 * i + 2] * B[1][2]], l = Math.hypot(m[0], m[1]);
      if (l < 1e-9) continue;
      const u = [m[0] / l, m[1] / l], q = [[1 - u[0] * u[0], -u[0] * u[1]], [-u[0] * u[1], 1 - u[1] * u[1]]], w = s.w[i];
      for (let r = 0; r < 2; r++) { rhs[r] += w * (q[r][0] * c2[0] + q[r][1] * c2[1]); for (let k = 0; k < 2; k++) M2[r][k] += w * q[r][k]; }
    }
    const x = solveLin(M2, rhs); if (!x) return null;
    const o = [s.m[0] + x[0] * B[0][0] + x[1] * B[1][0], s.m[1] + x[0] * B[0][1] + x[1] * B[1][1], s.m[2] + x[0] * B[0][2] + x[1] * B[1][2]];
    const np = s.p.length / 3; let st = 0, sr = 0, stt = 0, str = 0;
    const tr = new Float64Array(2 * np);
    for (let i = 0; i < np; i++) {
      const wx = s.p[3 * i] - o[0], wy = s.p[3 * i + 1] - o[1], wz = s.p[3 * i + 2] - o[2], t = wx * a[0] + wy * a[1] + wz * a[2], r = Math.hypot(wx - t * a[0], wy - t * a[1], wz - t * a[2]);
      tr[2 * i] = t; tr[2 * i + 1] = r; st += t; sr += r; stt += t * t; str += t * r;
    }
    const den = np * stt - st * st; if (Math.abs(den) < 1e-12) return null;
    let k = (np * str - st * sr) / den, r0 = (sr - k * st) / np;
    if (k < 0) { a = [-a[0], -a[1], -a[2]]; k = -k; r0 = (sr + k * st) / np; }
    const f = segScore({ type: 'cone', o: o, a: a, r0: r0, k: k, half: Math.atan(k) * 180 / Math.PI }, s); segAxisRange(f, s); return f;
  }
  // the best surface for these triangles: the simplest one that fits within tol and follows the normals
  function segClassify(P, I, tris, N, A, tol, nTol, force, sig) {
    sig = sig || 0;
    if (tris.length < 3) return { type: 'free', rms: 0 };
    const s = segSample(P, I, tris, N, A), D = segExtent(s);
    const all = {};
    const tryF = function (k, fn) { try { all[k] = fn(s); } catch (e) { all[k] = null; } };
    tryF('plane', segPlane);
    if (force && force !== 'plane' && force !== 'free') tryF(force, force === 'cyl' ? segCyl : force === 'cone' ? segCone : segSphere);
    if (force) { const f = force === 'free' ? null : all[force]; return f ? f : { type: 'free', rms: all.plane ? all.plane.rms : 0 }; }
    const okF = function (f, k) { return f && f.rms <= tol * k && f.nerr <= nTol; };
    if (okF(all.plane, 0.35)) return all.plane;                // clearly flat
    if (tris.length < 6) return okF(all.plane, 1) ? all.plane : { type: 'free', rms: all.plane ? all.plane.rms : 0 };
    tryF('cyl', segCyl); tryF('sphere', segSphere); tryF('cone', segCone);
    const big = 40 * D, c = [];
    if (all.cyl && all.cyl.r < big && okF(all.cyl, 1)) c.push([all.cyl.rms, all.cyl]);
    if (all.sphere && all.sphere.r < big && okF(all.sphere, 1)) c.push([all.sphere.rms * 1.05, all.sphere]);
    if (all.cone && all.cone.half > 1.5 && all.cone.half < 85 && okF(all.cone, 1)) c.push([all.cone.rms * 1.4, all.cone]);
    c.sort(function (x, y) { return x[0] - y[0]; });
    // a plane that fits too wins, unless a curved surface fits it clearly better
    if (okF(all.plane, 1)) {
      const p = all.plane, b = c.length ? c[0][1] : null;
      const better = b && (c[0][0] < Math.max(0.5 * p.rms, p.rms - 0.5 * sig) || (b.nerr < 0.4 * p.nerr && p.nerr > 0.06 && b.rms <= p.rms));
      if (!better || p.rms < 1.3 * sig && !(b.nerr < 0.4 * p.nerr && p.nerr > 0.06)) return p;
    }
    if (!c.length) return { type: 'free', rms: all.plane ? all.plane.rms : 0 };
    return c[0][1];
  }
  function segExtent(s) {
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < s.p.length; i += 3) for (let k = 0; k < 3; k++) { const v = s.p[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  }
  // two fits that are (nearly) the same surface
  function segSame(f, g, tol) {
    if (!f || !g || f.type !== g.type) return false;
    const dot = function (a, b) { return Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]); };
    if (f.type === 'plane') return dot(f.n, g.n) > Math.cos(2.5 * Math.PI / 180) && Math.abs(segDist(f, g.p[0], g.p[1], g.p[2])) < 2 * tol && Math.abs(segDist(g, f.p[0], f.p[1], f.p[2])) < 2 * tol;
    const lim = function (r) { return Math.max(2 * tol, 0.04 * r); };
    if (f.type === 'sphere') return Math.hypot(f.c[0] - g.c[0], f.c[1] - g.c[1], f.c[2] - g.c[2]) < lim(f.r) && Math.abs(f.r - g.r) < lim(f.r);
    if (dot(f.a, g.a) < Math.cos(3 * Math.PI / 180)) return false;
    const wx = g.o[0] - f.o[0], wy = g.o[1] - f.o[1], wz = g.o[2] - f.o[2], t = wx * f.a[0] + wy * f.a[1] + wz * f.a[2];
    const off = Math.hypot(wx - t * f.a[0], wy - t * f.a[1], wz - t * f.a[2]);
    if (f.type === 'cyl') return off < lim(f.r) && Math.abs(f.r - g.r) < lim(f.r);
    if (f.type === 'cone') {
      if (Math.abs(f.half - g.half) > 2.5 || off > lim(Math.max(f.r0, 1e-3) + 1)) return false;
      const ap = function (h) { return [h.o[0] - h.a[0] * h.r0 / h.k, h.o[1] - h.a[1] * h.r0 / h.k, h.o[2] - h.a[2] * h.r0 / h.k]; }, p = ap(f), q = ap(g);
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < Math.max(4 * tol, 0.05 * Math.abs(f.r0 / f.k));
    }
    return false;
  }
  function segParams(sens, rough, diag, noise) {
    const t = Math.max(0.01, Math.min(1, (sens || 50) / 100)), r = Math.max(0, Math.min(1, (rough === undefined ? 30 : rough) / 100));
    const tol = Math.max(3 * noise, diag * (3e-4 + 1.4e-3 * (1 - t))) * (1 + 1.5 * r);
    return {
      t: t, r: r, tol: tol, sig: noise, nTol: Math.sin((8 + 10 * r + 6 * (1 - t)) * Math.PI / 180),
      cosSharp: Math.cos((48 - 36 * t) * Math.PI / 180),          // an edge sharper than this always splits
      kRel: 0.95 - 0.65 * t,                                       // curvature allowed to vary inside one region (relative)
      cosFF: Math.cos((3 + 14 * (1 - t)) * Math.PI / 180),         // freeform pieces joined across edges smoother than this
      iters: Math.round(1 + 7 * r)                                 // normal smoothing passes
    };
  }
  function segment(mesh, opt, prog) {
    opt = opt || {};
    const pr = function (x) { if (prog) prog(x); };
    const P = mesh.positions, I = mesh.indices, nt = I.length / 3, nv = P.length / 3, mask = opt.mask || null;
    const on = function (t) { return !mask || mask[t]; };
    const id = segIds(P), adj = segAdj(I, id, nv, mask);
    // normals, areas, centres; size of the part
    const N = new Float32Array(3 * nt), A = new Float32Array(nt), C = new Float32Array(3 * nt);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let totA = 0, eSum = 0, eN = 0;
    for (let t = 0; t < nt; t++) {
      if (!on(t)) continue;
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      A[t] = l / 2; totA += l / 2;
      if (l > 0) { N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; }
      for (let k = 0; k < 3; k++) C[3 * t + k] = (P[a + k] + P[b + k] + P[c + k]) / 3;
      for (const p of [a, b, c]) for (let k = 0; k < 3; k++) { if (P[p + k] < lo[k]) lo[k] = P[p + k]; if (P[p + k] > hi[k]) hi[k] = P[p + k]; }
      if (t % 7 === 0) { eSum += Math.sqrt(ux * ux + uy * uy + uz * uz); eN++; }
    }
    const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, h = eN ? eSum / eN : diag / 100;
    let Q = segParams(opt.sens, opt.rough, diag, 0);
    // 1) normals smoothed across gentle edges only (sharp edges stay sharp)
    let Ns = N.slice(), Nn = new Float32Array(3 * nt);
    const cosB = Math.cos(30 * Math.PI / 180);
    for (let it = 0; it < Q.iters; it++) {
      for (let t = 0; t < nt; t++) {
        if (!on(t)) continue;
        let x = A[t] * Ns[3 * t], y = A[t] * Ns[3 * t + 1], z = A[t] * Ns[3 * t + 2];
        for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u < 0) continue; if (Ns[3 * t] * Ns[3 * u] + Ns[3 * t + 1] * Ns[3 * u + 1] + Ns[3 * t + 2] * Ns[3 * u + 2] < cosB) continue; x += A[u] * Ns[3 * u]; y += A[u] * Ns[3 * u + 1]; z += A[u] * Ns[3 * u + 2]; }
        const l = Math.sqrt(x * x + y * y + z * z) || 1; Nn[3 * t] = x / l; Nn[3 * t + 1] = y / l; Nn[3 * t + 2] = z / l;
      }
      const sw = Ns; Ns = Nn; Nn = sw;
    }
    const dotS = function (t, u) { return Ns[3 * t] * Ns[3 * u] + Ns[3 * t + 1] * Ns[3 * u + 1] + Ns[3 * t + 2] * Ns[3 * u + 2]; };
    // 2) curvature of each triangle: how fast the (smoothed) normal turns towards its neighbours; noise level
    let K = new Float32Array(nt), K2 = new Float32Array(nt);
    const devs = [];
    for (let t = 0; t < nt; t++) {
      if (!on(t)) continue;
      let m = 0, dv = 0, nd = 0;
      for (let c = 0; c < 3; c++) {
        const u = adj[3 * t + c]; if (u < 0) continue;
        const dx = C[3 * u] - C[3 * t], dy = C[3 * u + 1] - C[3 * t + 1], dz = C[3 * u + 2] - C[3 * t + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || h;
        if (dotS(t, u) < Q.cosSharp) continue;
        const ex = Ns[3 * u] - Ns[3 * t], ey = Ns[3 * u + 1] - Ns[3 * t + 1], ez = Ns[3 * u + 2] - Ns[3 * t + 2], k = Math.sqrt(ex * ex + ey * ey + ez * ez) / d;
        if (k > m) m = k;
        const ov = 3 * I[3 * u] , o1 = 3 * I[3 * u + 1], o2 = 3 * I[3 * u + 2];   // the far corner of the neighbour, off this smoothed plane
        let far = ov; { const a0 = id[I[3 * t]], a1 = id[I[3 * t + 1]], a2 = id[I[3 * t + 2]]; for (const q of [o1, o2, ov]) { const w = id[q / 3]; if (w !== a0 && w !== a1 && w !== a2) far = q; } }
        dv += Math.abs((P[far] - C[3 * t]) * Ns[3 * t] + (P[far + 1] - C[3 * t + 1]) * Ns[3 * t + 1] + (P[far + 2] - C[3 * t + 2]) * Ns[3 * t + 2]); nd++;
      }
      K[t] = m; if (nd && t % 3 === 0) devs.push(dv / nd);
    }
    for (let it = 0; it < 2; it++) {
      for (let t = 0; t < nt; t++) {
        if (!on(t)) continue;
        let s = K[t] * 2, w = 2;
        for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u < 0 || dotS(t, u) < Q.cosSharp) continue; s += K[u]; w++; }
        K2[t] = s / w;
      }
      const sw = K; K = K2; K2 = sw;
    }
    devs.sort(function (a, b) { return a - b; });
    const noise = devs.length ? devs[(devs.length * 0.3) | 0] : 0;
    Q = segParams(opt.sens, opt.rough, diag, noise);
    const ks = []; for (let t = 0; t < nt; t += 3) if (on(t)) ks.push(K[t]);
    ks.sort(function (a, b) { return a - b; });
    const kFloor = Math.max((ks.length ? ks[(ks.length * 0.15) | 0] : 0) * (2.5 + 2 * Q.r), 1 / (diag * (0.15 + 0.9 * Q.t)));
    pr(0.1);
    // 3) regions grown from the flattest triangles: smooth edges, alike curvature, and a flat region keeps its normal
    const lab = new Int32Array(nt).fill(-1), order = [];
    for (let t = 0; t < nt; t++) if (on(t) && A[t] > 0) order.push(t);
    order.sort(function (a, b) { return K[a] - K[b]; });
    let nr = 0; const stack = [], cosFlat = Math.cos((4 + 8 * Q.r + 6 * (1 - Q.t)) * Math.PI / 180);
    for (const s of order) {
      if (lab[s] >= 0) continue;
      const r = nr++; let kA = K[s] * A[s], wA = A[s], nx = Ns[3 * s] * A[s], ny = Ns[3 * s + 1] * A[s], nz = Ns[3 * s + 2] * A[s];
      lab[s] = r; stack.push(s);
      while (stack.length) {
        const t = stack.pop();
        for (let c = 0; c < 3; c++) {
          const u = adj[3 * t + c]; if (u < 0 || lab[u] >= 0) continue;
          if (dotS(t, u) < Q.cosSharp) continue;
          const km = kA / wA;
          if (Math.abs(K[u] - km) > Q.kRel * Math.max(km, K[u]) + kFloor) continue;
          if (km < kFloor) { const l = Math.hypot(nx, ny, nz) || 1; if ((nx * Ns[3 * u] + ny * Ns[3 * u + 1] + nz * Ns[3 * u + 2]) / l < cosFlat) continue; }
          lab[u] = r; stack.push(u); kA += K[u] * A[u]; wA += A[u]; nx += Ns[3 * u] * A[u]; ny += Ns[3 * u + 1] * A[u]; nz += Ns[3 * u + 2] * A[u];
        }
      }
    }
    for (let t = 0; t < nt; t++) if (on(t) && lab[t] < 0) lab[t] = nr++;    // zero-area triangles: their own (tiny) region
    let allA = totA;                                          // the smallest region is measured on the whole mesh (also when only a part is segmented)
    if (mask) { allA = 0; for (let t = 0; t < nt; t++) { const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2]; allA += Math.hypot((P[b + 1] - P[a + 1]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c + 1] - P[a + 1]), (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]), (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a])) / 2; } }
    const minA = Math.max(allA * (opt.minPct === undefined ? 0.1 : opt.minPct) / 100, 6 * totA / Math.max(1, order.length));
    // helpers working on the current labels
    const listsOf = function () {
      const L = new Map();
      for (let t = 0; t < nt; t++) { const r = lab[t]; if (r < 0) continue; let l = L.get(r); if (!l) { l = []; L.set(r, l); } l.push(t); }
      return L;
    };
    const areaOf = function (l) { let s = 0; for (const t of l) s += A[t]; return s; };
    const fitAll = function (L) {
      const F = new Map();
      L.forEach(function (l, r) { F.set(r, areaOf(l) >= minA * 0.5 ? segClassify(P, I, l, N, A, Q.tol, Q.nTol, null, Q.sig) : { type: 'tiny' }); });
      return F;
    };
    const relabel = function (map) { for (let t = 0; t < nt; t++) if (lab[t] >= 0) { let r = lab[t]; while (map.has(r) && map.get(r) !== r) r = map.get(r); lab[t] = r; } };
    pr(0.2);
    // 4) regions of one same surface joined; freeform pieces joined across smooth edges
    for (let pass = 0; pass < 3; pass++) {
      const L = listsOf(), F = fitAll(L), pairs = new Map();
      for (let t = 0; t < nt; t++) {
        if (lab[t] < 0) continue;
        for (let c = 0; c < 3; c++) {
          const u = adj[3 * t + c]; if (u < t || lab[u] === lab[t] || lab[u] < 0) continue;
          const a = Math.min(lab[t], lab[u]), b = Math.max(lab[t], lab[u]), k = a * 4294967296 + b;
          let e = pairs.get(k); if (!e) { e = { a: a, b: b, n: 0, d: 0 }; pairs.set(k, e); }
          e.n++; e.d += dotS(t, u);
        }
      }
      const par = new Map(), find = function (x) { while (par.has(x) && par.get(x) !== x) x = par.get(x); return x; };
      let merged = 0;
      Array.from(pairs.values()).sort(function (x, y) { return y.n - x.n; }).forEach(function (e) {
        const ra = find(e.a), rb = find(e.b); if (ra === rb) return;
        const fa = F.get(e.a), fb = F.get(e.b);
        let join = false;
        if (fa.type === 'free' && fb.type === 'free') join = e.d / e.n > Q.cosFF;
        else if (fa.type !== 'tiny' && fb.type !== 'tiny') join = segSame(fa, fb, Q.tol);
        if (join) { par.set(rb, ra); merged++; }
      });
      if (!merged) break;
      relabel(par);
    }
    pr(0.3);
    // 4b) freeform regions searched for primitives inside them: a seed patch is fitted, then grown over every
    // neighbour that lies on that surface (refitted as it grows); what is left stays freeform
    {
      const L = listsOf(), F = fitAll(L), avail = new Uint8Array(nt), tried = new Uint8Array(nt), seeds = [];
      L.forEach(function (l, r) { const f = F.get(r); if (f.type === 'free' || f.type === 'tiny') for (const t of l) { avail[t] = 1; if (A[t] > 0) seeds.push(t); } });
      seeds.sort(function (a, b) { return K[a] - K[b]; });
      const seen = new Int32Array(nt).fill(-1), cosG = Math.cos(Math.min(20, Math.asin(Math.min(1, Q.nTol)) * 180 / Math.PI) * Math.PI / 180);
      const onF = function (f, u) {
        for (let k = 0; k < 3; k++) { const p = 3 * I[3 * u + k]; if (Math.abs(segDist(f, P[p], P[p + 1], P[p + 2])) > Q.tol) return false; }
        const m = segNorm(f, C[3 * u], C[3 * u + 1], C[3 * u + 2]);
        return Math.abs(m[0] * N[3 * u] + m[1] * N[3 * u + 1] + m[2] * N[3 * u + 2]) >= cosG;
      };
      let tries = 0, stamp = 0;
      for (const s of seeds) {
        if (!avail[s] || tried[s] || tries > 4000) continue;
        tries++; stamp++;
        // seed patch: a few rings of neighbours
        let patch = [s]; seen[s] = stamp;
        for (let ring = 0; ring < 4 && patch.length < 60; ring++) {
          const add = [];
          for (const t of patch) for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u >= 0 && avail[u] && seen[u] !== stamp && dotS(t, u) >= Q.cosSharp) { seen[u] = stamp; add.push(u); } }
          if (!add.length) break; patch = patch.concat(add);
        }
        tried[s] = 1;
        if (patch.length < 8) continue;
        let f = segClassify(P, I, patch, N, A, Q.tol, Q.nTol, null, Q.sig);
        if (f.type === 'free') { for (const t of patch) if (K[t] >= K[s]) tried[t] = 1; continue; }
        // grow
        stamp++; let reg = [], q = [], fitN = patch.length;
        for (const t of patch) if (onF(f, t)) { seen[t] = stamp; reg.push(t); q.push(t); }
        if (reg.length < patch.length * 0.6) { continue; }
        while (q.length) {
          const t = q.pop();
          for (let c = 0; c < 3; c++) {
            const u = adj[3 * t + c]; if (u < 0 || !avail[u] || seen[u] === stamp) continue;
            seen[u] = stamp; if (!onF(f, u)) continue;
            reg.push(u); q.push(u);
          }
          if (reg.length > 2 * fitN && reg.length > 40) {      // refit on the larger region, same kind of surface
            const g = segClassify(P, I, reg, N, A, Q.tol, Q.nTol, f.type, Q.sig);
            if (g.type === f.type && g.rms <= Q.tol) { f = g; fitN = reg.length; }
            else fitN = reg.length * 4;
          }
        }
        if (areaOf(reg) < minA) { for (const t of reg) tried[t] = 1; continue; }
        const g = segClassify(P, I, reg, N, A, Q.tol, Q.nTol, f.type, Q.sig);
        if (g.type !== f.type || g.rms > Q.tol) { for (const t of reg) tried[t] = 1; continue; }
        const r = nr++;
        for (const t of reg) { lab[t] = r; avail[t] = 0; }
      }
      // what is left of each freeform region: its connected pieces
      const done = new Uint8Array(nt);
      for (let t = 0; t < nt; t++) {
        if (!avail[t] || done[t]) continue;
        const r = nr++, old = lab[t], q = [t]; done[t] = 1; lab[t] = r;
        while (q.length) { const x = q.pop(); for (let c = 0; c < 3; c++) { const u = adj[3 * x + c]; if (u >= 0 && avail[u] && !done[u] && lab[u] === old) { done[u] = 1; lab[u] = r; q.push(u); } } }
      }
    }
    pr(0.6);
    // 4c) neighbours whose union is still one simple surface are joined (a cylinder tiled by thin planes, a fillet in pieces)
    {
      const L = listsOf(), F = fitAll(L);
      for (let pass = 0; pass < 40; pass++) {
        const pairs = new Map();
        for (let t = 0; t < nt; t++) {
          if (lab[t] < 0) continue;
          for (let c = 0; c < 3; c++) {
            const u = adj[3 * t + c]; if (u < t || lab[u] === lab[t] || lab[u] < 0) continue;
            const a = Math.min(lab[t], lab[u]), b = Math.max(lab[t], lab[u]), k = a * 4294967296 + b;
            let e = pairs.get(k); if (!e) { e = { a: a, b: b, n: 0, d: 0 }; pairs.set(k, e); }
            e.n++; e.d += dotS(t, u);
          }
        }
        const used = new Set();
        const list = Array.from(pairs.values()).filter(function (e) { return e.d / e.n > Q.cosSharp; });
        const sc = function (e) { return e.n / Math.min(L.get(e.a).length, L.get(e.b).length); };
        list.sort(function (x, y) { return sc(y) - sc(x); });
        let merged = 0;
        for (const e of list) {
          if (used.has(e.a) || used.has(e.b)) continue;
          const fa = F.get(e.a), fb = F.get(e.b);
          if (fa.type === 'free' && fb.type === 'free') continue;
          const un = L.get(e.a).concat(L.get(e.b)), g = segClassify(P, I, un, N, A, Q.tol, Q.nTol, null, Q.sig);
          if (g.type === 'free') continue;
          // a plane may not swallow a curved piece (it would have been taken as curved for a reason)
          if (g.type === 'plane' && (fa.type !== 'plane' && fa.type !== 'tiny' || fb.type !== 'plane' && fb.type !== 'tiny')) continue;
          used.add(e.a); used.add(e.b); merged++;
          for (const t of L.get(e.b)) lab[t] = e.a;
          L.set(e.a, un); L.delete(e.b); F.set(e.a, g); F.delete(e.b);
        }
        if (!merged) break;
      }
    }
    pr(0.85);
    // 5) primitives grow into freeform / tiny neighbours that lie on their surface
    {
      const L = listsOf(), F = fitAll(L), cosG = Math.cos(15 * Math.PI / 180);
      const prim = Array.from(L.keys()).filter(function (r) { const f = F.get(r); return f.type !== 'free' && f.type !== 'tiny'; });
      prim.sort(function (a, b) { return L.get(b).length - L.get(a).length; });
      const soft = function (r) { const f = F.get(r); return !f || f.type === 'free' || f.type === 'tiny'; };
      for (const r of prim) {
        const f = F.get(r), q = L.get(r).slice();
        while (q.length) {
          const t = q.pop();
          for (let c = 0; c < 3; c++) {
            const u = adj[3 * t + c]; if (u < 0 || lab[u] === r || lab[u] < 0 || !soft(lab[u])) continue;
            let fits = true;
            for (let k = 0; k < 3 && fits; k++) { const p = 3 * I[3 * u + k]; if (Math.abs(segDist(f, P[p], P[p + 1], P[p + 2])) > Q.tol) fits = false; }
            if (!fits) continue;
            const m = segNorm(f, C[3 * u], C[3 * u + 1], C[3 * u + 2]);
            if (Math.abs(m[0] * N[3 * u] + m[1] * N[3 * u + 1] + m[2] * N[3 * u + 2]) < cosG) continue;
            lab[u] = r; q.push(u);
          }
        }
      }
    }
    // 6) coplanar planes joined even when apart (option)
    if (opt.planes) {
      const L = listsOf(), F = fitAll(L), pl = Array.from(L.keys()).filter(function (r) { return F.get(r).type === 'plane'; }), par = new Map();
      const find = function (x) { while (par.has(x) && par.get(x) !== x) x = par.get(x); return x; };
      for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) if (find(pl[i]) !== find(pl[j]) && segSame(F.get(pl[i]), F.get(pl[j]), Q.tol)) par.set(find(pl[j]), find(pl[i]));
      relabel(par);
    }
    // 7) tiny regions handed to their neighbours (grown in from the big regions), then ragged borders evened out
    {
      const L = listsOf();
      L.forEach(function (l) { if (areaOf(l) < minA) for (const t of l) lab[t] = -2; });
      let front = [];
      for (let t = 0; t < nt; t++) if (lab[t] === -2) for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u >= 0 && lab[u] >= 0) { front.push(t); break; } }
      while (front.length) {
        const next = [], took = [];
        for (const t of front) {
          if (lab[t] !== -2) continue;
          let best = -1, bd = -2;
          for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u >= 0 && lab[u] >= 0) { const d = dotS(t, u); if (d > bd) { bd = d; best = lab[u]; } } }
          if (best >= 0) took.push(t, best);
        }
        for (let i = 0; i < took.length; i += 2) lab[took[i]] = took[i + 1];
        for (let i = 0; i < took.length; i += 2) { const t = took[i]; for (let c = 0; c < 3; c++) { const u = adj[3 * t + c]; if (u >= 0 && lab[u] === -2) next.push(u); } }
        front = next;
      }
      // pieces with no labelled neighbour at all: to the region whose surface they lie on, else one region each
      const isl = [];
      for (let t = 0; t < nt; t++) if (lab[t] === -2) {
        const r = nr++; lab[t] = r; const q = [t], l = [t];
        while (q.length) { const x = q.pop(); for (let c = 0; c < 3; c++) { const u = adj[3 * x + c]; if (u >= 0 && lab[u] === -2) { lab[u] = r; q.push(u); l.push(u); } } }
        isl.push(l);
      }
      if (isl.length) {
        const L2 = listsOf(), F2 = new Map();
        L2.forEach(function (l, r) { if (areaOf(l) >= minA) { const f = segClassify(P, I, l, N, A, Q.tol, Q.nTol, null, Q.sig); if (f.type !== 'free') F2.set(r, f); } });
        for (const l of isl) {
          let best = -1, bd = 3 * Q.tol;
          F2.forEach(function (f, r) {
            let d = 0, n = 0;
            for (const t of l) for (let k = 0; k < 3; k++) { const p = 3 * I[3 * t + k]; d += Math.abs(segDist(f, P[p], P[p + 1], P[p + 2])); n++; }
            if (d / n < bd) { bd = d / n; best = r; }
          });
          if (best >= 0) for (const t of l) lab[t] = best;
        }
      }
      for (let pass = 0; pass < 2; pass++) {
        for (let t = 0; t < nt; t++) {
          if (lab[t] < 0) continue;
          const a = adj[3 * t], b = adj[3 * t + 1], c = adj[3 * t + 2];
          const la = a >= 0 ? lab[a] : -9, lb = b >= 0 ? lab[b] : -9, lc = c >= 0 ? lab[c] : -9;
          let o = -1;
          if (la >= 0 && la === lb && la !== lab[t]) o = la; else if (lb >= 0 && lb === lc && lb !== lab[t]) o = lb; else if (la >= 0 && la === lc && la !== lab[t]) o = la;
          if (o >= 0) lab[t] = o;
        }
      }
    }
    pr(0.95);
    // 8) final fit, regions numbered by area (largest first)
    const L = listsOf(), ids = Array.from(L.keys()).sort(function (a, b) { return areaOf(L.get(b)) - areaOf(L.get(a)); }), re = new Map(), regions = [];
    ids.forEach(function (r, i) {
      re.set(r, i);
      const l = L.get(r), f = segClassify(P, I, l, N, A, Q.tol, Q.nTol, null, Q.sig);
      regions.push({ type: f.type, tris: l.length, area: areaOf(l), fit: f.type === 'free' ? null : f, rms: f.rms || 0 });
    });
    for (let t = 0; t < nt; t++) if (lab[t] >= 0) lab[t] = re.get(lab[t]);
    return { labels: lab, regions: regions, tol: Q.tol, nTol: Q.nTol, diag: diag };
  }
  // fit one region again (after a manual edit); force = 'plane' | 'cyl' | 'cone' | 'sphere' | 'free' to pick the kind
  function segFit(mesh, tris, opt) {
    opt = opt || {};
    const P = mesh.positions, I = mesh.indices, nt = I.length / 3;
    const N = new Float32Array(3 * nt), A = new Float32Array(nt);
    for (const t of tris) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      A[t] = l / 2; if (l > 0) { N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; }
    }
    const f = segClassify(P, I, tris, N, A, opt.tol || 0.05, opt.nTol || 0.2, opt.force || null);
    let area = 0; for (const t of tris) area += A[t];
    return { type: f.type, tris: tris.length, area: area, fit: f.type === 'free' ? null : f, rms: f.rms || 0 };
  }
  // triangles across each edge, for the region tools (welded by position)
  function segNeighbours(mesh) { return segAdj(mesh.indices, segIds(mesh.positions), mesh.positions.length / 3, null); }
