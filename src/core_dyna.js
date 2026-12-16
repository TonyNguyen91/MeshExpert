  // ---------- Dynamesh: rebuild a mesh as one even skin on a voxel grid (as ZBrush Dynamesh) ----------
  // dynamesh(meshes, opt, prog) -> { positions, indices, h, quads }
  // meshes: [{ positions, indices, g }]   g = 0: the main group, g = 1: the second group (for subtract / intersect)
  // opt: res (cells along the longest side), h (cell size; wins over res), op 'union' | 'sub' | 'and',
  //      sharp (keep sharp edges: each vertex is put where the planes of the crossed triangles meet), smooth (passes)
  // How: rays along the grid lines in x, y and z meet the triangles; walking each ray with a winding count (+1 going in,
  // -1 going out, per group) says where the ray goes from outside to inside, so overlapping shells join into one, open
  // or crossing shells in one body are merged, and the inside of the result is the same along every ray. Each grid edge
  // that goes from outside to inside gives one quad (dual surface: one vertex per grid cell the surface goes through,
  // the mean of the crossings on the cell's edges, or the point nearest to all their planes for sharp edges). The quads
  // are split in two triangles along the shorter diagonal; a few smoothing passes (Taubin, no shrinking) are optional.
  function dynamesh(meshes, opt, prog) {
    opt = opt || {};
    const op = opt.op || 'union';
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const m of meshes) {
      if (op === 'sub' && m.g) continue;
      const P = m.positions;
      for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    }
    if (!(mx[0] >= mn[0])) throw new Error('empty');
    const side = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
    const h = opt.h > 0 ? opt.h : side / Math.max(4, Math.min(4096, opt.res || 128));
    // grid points: o + i·h; the origin is moved by an odd fraction of h so no grid line runs exactly through a vertex
    // or an edge of an axis-aligned mesh
    const JIT = [0.1234567, 0.2718281, 0.3141593];
    const o = [0, 1, 2].map(function (k) { return mn[k] - (1.5 + JIT[k]) * h; });
    const n = [0, 1, 2].map(function (k) { return Math.ceil((mx[k] - o[k]) / h) + 2; });
    if (n[0] * n[1] + n[1] * n[2] + n[2] * n[0] > 60e6) throw new Error('resolution');
    const inside = op === 'sub' ? function (a, b) { return a > 0 && b <= 0; } : op === 'and' ? function (a, b) { return a > 0 && b > 0; } : function (a, b) { return a + b > 0; };

    // all triangles with their unit normals, one list over every mesh
    let nt = 0;
    for (const m of meshes) nt += m.indices.length / 3;
    const TN = new Float64Array(nt * 3), TG = new Uint8Array(nt), TP = new Array(meshes.length), TB = new Int32Array(meshes.length + 1);
    for (let mi = 0, t0 = 0; mi < meshes.length; mi++) {
      const m = meshes[mi], P = m.positions, I = m.indices;
      TB[mi] = t0; TP[mi] = m;
      // a mesh whose triangles face inwards (negative volume) is read turned the right way
      let vol = 0;
      for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2]; vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
      const fl = vol < 0 ? -1 : 1;
      for (let t = 0; t < I.length / 3; t++) {
        const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1;
        TN[3 * (t0 + t)] = fl * x / l; TN[3 * (t0 + t) + 1] = fl * y / l; TN[3 * (t0 + t) + 2] = fl * z / l; TG[t0 + t] = m.g ? 1 : 0;
      }
      t0 += I.length / 3; TB[mi + 1] = t0;
    }

    // growable lists
    function grow(A, need, Ctor) { if (need <= A.length) return A; const B = new Ctor(Math.max(need, A.length * 2)); B.set(A); return B; }
    // the grid edges where the surface goes through: axis, grid point (i, j, k) at the low end, direction, crossing, triangle
    let eN = 0, eA = new Uint8Array(1 << 16), eI = new Int32Array(3 << 16), eD = new Int8Array(1 << 16), eT = new Float64Array(1 << 16), eTri = new Int32Array(1 << 16);
    function addEdge(a, i, j, k, d, t, tri) {
      if (eN >= eA.length) { const c = eA.length * 2; eA = grow(eA, c, Uint8Array); eI = grow(eI, 3 * c, Int32Array); eD = grow(eD, c, Int8Array); eT = grow(eT, c, Float64Array); eTri = grow(eTri, c, Int32Array); }
      eA[eN] = a; eI[3 * eN] = i; eI[3 * eN + 1] = j; eI[3 * eN + 2] = k; eD[eN] = d; eT[eN] = t; eTri[eN] = tri; eN++;
    }

    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3, nu = n[u], nv = n[v];
      // 1. where the lines along a (one per grid point (iu, iv) of the u-v plane) meet the triangles
      let cN = 0, cL = new Int32Array(1 << 16), cT = new Float64Array(1 << 16), cTri = new Int32Array(1 << 16);
      for (let mi = 0; mi < meshes.length; mi++) {
        const P = TP[mi].positions, I = TP[mi].indices, t0 = TB[mi];
        for (let t = 0; t < I.length / 3; t++) {
          const ia = 3 * I[3 * t], ib = 3 * I[3 * t + 1], ic = 3 * I[3 * t + 2];
          const au = (P[ia + u] - o[u]) / h, av = (P[ia + v] - o[v]) / h, bu = (P[ib + u] - o[u]) / h, bv = (P[ib + v] - o[v]) / h, cu = (P[ic + u] - o[u]) / h, cv = (P[ic + v] - o[v]) / h;
          const area = (bu - au) * (cv - av) - (bv - av) * (cu - au);
          if (area === 0) continue;
          const u0 = Math.max(0, Math.ceil(Math.min(au, bu, cu))), u1 = Math.min(nu - 1, Math.floor(Math.max(au, bu, cu)));
          const v0 = Math.max(0, Math.ceil(Math.min(av, bv, cv))), v1 = Math.min(nv - 1, Math.floor(Math.max(av, bv, cv)));
          if (u0 > u1 || v0 > v1) continue;
          const za = P[ia + a], zb = P[ib + a], zc = P[ic + a], s = area > 0 ? 1 : -1;
          for (let iv = v0; iv <= v1; iv++) for (let iu = u0; iu <= u1; iu++) {
            const w0 = ((cu - bu) * (iv - bv) - (cv - bv) * (iu - bu)) * s, w1 = ((au - cu) * (iv - cv) - (av - cv) * (iu - cu)) * s, w2 = ((bu - au) * (iv - av) - (bv - av) * (iu - au)) * s;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            const W = w0 + w1 + w2;
            if (cN >= cL.length) { const c = cL.length * 2; cL = grow(cL, c, Int32Array); cT = grow(cT, c, Float64Array); cTri = grow(cTri, c, Int32Array); }
            cL[cN] = iu + nu * iv; cT[cN] = (w0 * za + w1 * zb + w2 * zc) / W; cTri[cN] = t0 + t; cN++;
          }
        }
        if (prog) prog((a + 0.6 * (mi + 1) / meshes.length) / 3.4);
      }
      // 2. the crossings of each line in order along it
      const nl = nu * nv, start = new Int32Array(nl + 1);
      for (let i = 0; i < cN; i++) start[cL[i] + 1]++;
      for (let i = 0; i < nl; i++) start[i + 1] += start[i];
      const fill = start.slice(0, nl), ord = new Int32Array(cN);
      for (let i = 0; i < cN; i++) ord[fill[cL[i]]++] = i;
      cL = null;
      // 3. walk each line: the winding count of each group; where the line goes in or out of the result, its grid edge.
      // Two such changes on one grid edge cancel out (a thin wall within one cell).
      const stK = [], stD = [], stT = [], stTri = [];
      for (let l = 0; l < nl; l++) {
        const s0 = start[l], s1 = start[l + 1];
        if (s1 - s0 < 2) continue;
        for (let i = s0 + 1; i < s1; i++) { const x = ord[i], tx = cT[x]; let j = i - 1; while (j >= s0 && cT[ord[j]] > tx) { ord[j + 1] = ord[j]; j--; } ord[j + 1] = x; }
        let wA = 0, wB = 0, inn = false; stK.length = 0; stD.length = 0; stT.length = 0; stTri.length = 0;
        for (let i = s0; i < s1; i++) {
          const x = ord[i], tri = cTri[x], d = TN[3 * tri + a] > 0 ? -1 : 1;    // normal along +a: going out
          if (TG[tri]) wB += d; else wA += d;
          const now = inside(wA, wB);
          if (now === inn) continue;
          inn = now;
          const k = Math.floor((cT[x] - o[a]) / h);
          if (stK.length && stK[stK.length - 1] === k) { stK.pop(); stD.pop(); stT.pop(); stTri.pop(); }
          else { stK.push(k); stD.push(now ? 1 : -1); stT.push(cT[x]); stTri.push(tri); }
        }
        const iu = l % nu, iv = (l - iu) / nu;
        for (let q = 0; q < stK.length; q++) {
          const g = [0, 0, 0]; g[a] = stK[q]; g[u] = iu; g[v] = iv;
          addEdge(a, g[0], g[1], g[2], stD[q], stT[q], stTri[q]);
        }
      }
      if (prog) prog((a + 1) / 3.4);
    }

    // 4. the cells the surface goes through (cell (i, j, k) spans grid points i..i+1, j..j+1, k..k+1) and, in each, its
    // 12 edges: slot 4a + bu + 2bv for the edge along a that starts at the cell corner with bits bu (along u), bv (along v)
    const cx = n[0] - 1, cy = n[1] - 1, key = function (i, j, k) { return i + cx * (j + cy * k); };
    const cell = new Map();
    let nc = 0, slot = new Int32Array(12 << 12).fill(-1), cellOf = new Int32Array(3 << 12);
    const ADJ = [[-1, -1], [0, -1], [0, 0], [-1, 0]];                // the 4 cells around an edge, in turn about its axis
    const EC = new Int32Array(eN * 4);                                // cell of each of the 4 quad corners
    for (let e = 0; e < eN; e++) {
      const a = eA[e], u = (a + 1) % 3, v = (a + 2) % 3;
      for (let q = 0; q < 4; q++) {
        const c = [eI[3 * e], eI[3 * e + 1], eI[3 * e + 2]]; c[u] += ADJ[q][0]; c[v] += ADJ[q][1];
        const kk = key(c[0], c[1], c[2]);
        let id = cell.get(kk);
        if (id === undefined) {
          id = nc++; cell.set(kk, id);
          if (12 * nc > slot.length) { const o2 = slot.length; slot = grow(slot, 24 * nc, Int32Array); slot.fill(-1, o2); cellOf = grow(cellOf, 6 * nc, Int32Array); }
          cellOf[3 * id] = c[0]; cellOf[3 * id + 1] = c[1]; cellOf[3 * id + 2] = c[2];
        }
        slot[12 * id + 4 * a - ADJ[q][0] - 2 * ADJ[q][1]] = e;
        EC[4 * e + q] = id;
      }
    }
    cell.clear();
    if (prog) prog(3.05 / 3.4);
    // 5. in each cell, one vertex per group of inside corners joined by cube edges (so where two sheets of the surface
    // pass through one cell they get a vertex each and the result stays manifold). The corners' inside / outside comes
    // from the cell's crossed edges (their direction says which end is inside), then spreads over the uncrossed edges.
    const CE = [];                                                     // cube edges: [slot, corner at start, corner at end]
    for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3; for (let bv = 0; bv < 2; bv++) for (let bu = 0; bu < 2; bu++) { const c0 = (bu << u) | (bv << v); CE.push([4 * a + bu + 2 * bv, c0, c0 | (1 << a)]); } }
    const vOf = new Int32Array(nc * 8).fill(-1);                       // vertex of each inside corner of each cell
    const st = new Int8Array(8), par = new Int8Array(8);
    const find = function (x) { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
    let nvx = 0;
    for (let id = 0; id < nc; id++) {
      st.fill(-1);
      for (const ce of CE) { const e = slot[12 * id + ce[0]]; if (e < 0) continue; const inEnd = eD[e] > 0; st[ce[2]] = inEnd ? 1 : 0; st[ce[1]] = inEnd ? 0 : 1; }
      for (let pass = 0, ch = true; ch && pass < 8; pass++) {
        ch = false;
        for (const ce of CE) {
          if (slot[12 * id + ce[0]] >= 0) continue;
          if (st[ce[1]] < 0 && st[ce[2]] >= 0) { st[ce[1]] = st[ce[2]]; ch = true; } else if (st[ce[2]] < 0 && st[ce[1]] >= 0) { st[ce[2]] = st[ce[1]]; ch = true; }
        }
      }
      for (let c = 0; c < 8; c++) par[c] = c;
      for (const ce of CE) if (st[ce[1]] === 1 && st[ce[2]] === 1 && slot[12 * id + ce[0]] < 0) { const x = find(ce[1]), y = find(ce[2]); if (x !== y) par[x] = y; }
      for (let c = 0; c < 8; c++) if (st[c] === 1) { const r = find(c); if (vOf[8 * id + r] < 0) vOf[8 * id + r] = nvx++; vOf[8 * id + c] = vOf[8 * id + r]; }
    }
    // the corner of each quad: the vertex of the edge's inside end in that cell
    const Q = new Int32Array(eN * 4);
    for (let e = 0; e < eN; e++) {
      const a = eA[e], u = (a + 1) % 3, v = (a + 2) % 3;
      for (let q = 0; q < 4; q++) {
        const id = EC[4 * e + q], c0 = ((-ADJ[q][0]) << u) | ((-ADJ[q][1]) << v), c = eD[e] > 0 ? c0 | (1 << a) : c0;
        let vx = vOf[8 * id + c];
        if (vx < 0) { vx = nvx++; vOf[8 * id + c] = vx; }               // (only for broken input: an unreadable cell)
        Q[4 * e + (eD[e] > 0 ? 3 - q : q)] = vx;                        // going in along +a: the surface faces -a
      }
    }
    // position: sums over the crossings around each vertex (mean point; planes nnᵀ, Σ n (n·p) for sharp edges)
    const acc = new Float64Array(nvx * 13), vc = new Int32Array(nvx);
    for (let e = 0; e < eN; e++) {
      const a = eA[e];
      const p = [o[0] + eI[3 * e] * h, o[1] + eI[3 * e + 1] * h, o[2] + eI[3 * e + 2] * h]; p[a] = eT[e];
      const tr = eTri[e], nx = TN[3 * tr], ny = TN[3 * tr + 1], nz = TN[3 * tr + 2], np = nx * p[0] + ny * p[1] + nz * p[2];
      for (let q = 0; q < 4; q++) {
        const vx = Q[4 * e + q];
        vc[vx] = EC[4 * e + (eD[e] > 0 ? 3 - q : q)];
        const A = 13 * vx;
        acc[A] += p[0]; acc[A + 1] += p[1]; acc[A + 2] += p[2]; acc[A + 3]++;
        acc[A + 4] += nx * nx; acc[A + 5] += nx * ny; acc[A + 6] += nx * nz; acc[A + 7] += ny * ny; acc[A + 8] += ny * nz; acc[A + 9] += nz * nz;
        acc[A + 10] += nx * np; acc[A + 11] += ny * np; acc[A + 12] += nz * np;
      }
    }
    if (prog) prog(3.1 / 3.4);
    const V = new Float64Array(nvx * 3);
    for (let id = 0; id < nvx; id++) {
      const A = 13 * id, w = acc[A + 3] || 1, m0 = acc[A] / w, m1 = acc[A + 1] / w, m2 = acc[A + 2] / w;
      let x = m0, y = m1, z = m2;
      if (opt.sharp && acc[A + 3]) {
        // the point nearest to the planes of the crossings, pulled a little to the mean point so it stays put on flat
        // and curved patches: (NᵀN + λI) d = Nᵀb - NᵀN m
        const lam = 0.05 * w;
        const a00 = acc[A + 4] + lam, a01 = acc[A + 5], a02 = acc[A + 6], a11 = acc[A + 7] + lam, a12 = acc[A + 8], a22 = acc[A + 9] + lam;
        const b0 = acc[A + 10] - (acc[A + 4] * m0 + a01 * m1 + a02 * m2), b1 = acc[A + 11] - (a01 * m0 + acc[A + 7] * m1 + a12 * m2), b2 = acc[A + 12] - (a02 * m0 + a12 * m1 + acc[A + 9] * m2);
        const c00 = a11 * a22 - a12 * a12, c01 = a02 * a12 - a01 * a22, c02 = a01 * a12 - a02 * a11;
        const det = a00 * c00 + a01 * c01 + a02 * c02;
        if (Math.abs(det) > 1e-12) {
          const c11 = a00 * a22 - a02 * a02, c12 = a01 * a02 - a00 * a12, c22 = a00 * a11 - a01 * a01;
          x = m0 + (c00 * b0 + c01 * b1 + c02 * b2) / det; y = m1 + (c01 * b0 + c11 * b1 + c12 * b2) / det; z = m2 + (c02 * b0 + c12 * b1 + c22 * b2) / det;
          // stay in the cell
          const cl = vc[id], lo0 = o[0] + cellOf[3 * cl] * h, lo1 = o[1] + cellOf[3 * cl + 1] * h, lo2 = o[2] + cellOf[3 * cl + 2] * h;
          x = Math.min(lo0 + h, Math.max(lo0, x)); y = Math.min(lo1 + h, Math.max(lo1, y)); z = Math.min(lo2 + h, Math.max(lo2, z));
        }
      }
      V[3 * id] = x; V[3 * id + 1] = y; V[3 * id + 2] = z;
    }
    // 6. quads → two triangles each, cut along the shorter diagonal
    const T = new Uint32Array(eN * 6);
    const d2 = function (i, j) { const x = V[3 * i] - V[3 * j], y = V[3 * i + 1] - V[3 * j + 1], z = V[3 * i + 2] - V[3 * j + 2]; return x * x + y * y + z * z; };
    for (let e = 0; e < eN; e++) {
      const q0 = Q[4 * e], q1 = Q[4 * e + 1], q2 = Q[4 * e + 2], q3 = Q[4 * e + 3], b = 6 * e;
      if (d2(q0, q2) <= d2(q1, q3)) { T[b] = q0; T[b + 1] = q1; T[b + 2] = q2; T[b + 3] = q0; T[b + 4] = q2; T[b + 5] = q3; }
      else { T[b] = q0; T[b + 1] = q1; T[b + 2] = q3; T[b + 3] = q1; T[b + 4] = q2; T[b + 5] = q3; }
    }
    // 7. smoothing (Taubin λ/μ: smooths without shrinking)
    const passes = Math.max(0, Math.min(50, Math.round(opt.smooth || 0)));
    if (passes) {
      const deg = new Int32Array(nvx + 1);
      for (let e = 0; e < eN; e++) for (let q = 0; q < 4; q++) deg[Q[4 * e + q] + 1] += 2;
      for (let i = 0; i < nvx; i++) deg[i + 1] += deg[i];
      const nb = new Int32Array(deg[nvx]), f = deg.slice(0, nvx);
      for (let e = 0; e < eN; e++) for (let q = 0; q < 4; q++) { const i = Q[4 * e + q]; nb[f[i]++] = Q[4 * e + ((q + 1) & 3)]; nb[f[i]++] = Q[4 * e + ((q + 3) & 3)]; }
      const W = new Float64Array(nvx * 3);
      const step = function (k) {
        for (let i = 0; i < nvx; i++) {
          const s = deg[i], e = deg[i + 1]; let x = 0, y = 0, z = 0;
          for (let j = s; j < e; j++) { const m = 3 * nb[j]; x += V[m]; y += V[m + 1]; z += V[m + 2]; }
          const c = e - s || 1;
          W[3 * i] = V[3 * i] + k * (x / c - V[3 * i]); W[3 * i + 1] = V[3 * i + 1] + k * (y / c - V[3 * i + 1]); W[3 * i + 2] = V[3 * i + 2] + k * (z / c - V[3 * i + 2]);
        }
        V.set(W);
      };
      for (let p = 0; p < passes; p++) { step(0.5); step(-0.53); }
    }
    if (prog) prog(1);
    return { positions: Float32Array.from(V), indices: T, h: h, quads: eN };
  }

