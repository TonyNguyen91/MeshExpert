
function MeshCore() {
  'use strict';

  // ---------- helpers ----------
  function compact(positions, indices) {
    const nv = positions.length / 3;
    const map = new Int32Array(nv).fill(-1);
    let n = 0;
    for (let i = 0; i < indices.length; i++) { const v = indices[i]; if (map[v] < 0) map[v] = n++; }
    const pos = new Float32Array(n * 3);
    for (let v = 0; v < nv; v++) {
      const m = map[v];
      if (m >= 0) { pos[3 * m] = positions[3 * v]; pos[3 * m + 1] = positions[3 * v + 1]; pos[3 * m + 2] = positions[3 * v + 2]; }
    }
    const idx = new Uint32Array(indices.length);
    for (let i = 0; i < indices.length; i++) idx[i] = map[indices[i]];
    return { positions: pos, indices: idx };
  }

  // Merge vertices with identical coordinates, drop degenerate triangles.
  // prog: told from p0 up to 1
  function weld(positions, indices, prog, p0) {
    const nIn = positions.length / 3;
    const src = new Float32Array(nIn * 3);
    for (let i = 0; i < src.length; i++) src[i] = positions[i] + 0;
    const sb = new Uint32Array(src.buffer);
    let cap = 16; while (cap < nIn * 2) cap *= 2;
    const mask = cap - 1;
    const table = new Int32Array(cap).fill(-1);
    const remap = new Uint32Array(nIn);
    const out = new Float32Array(nIn * 3);
    const ob = new Uint32Array(out.buffer);
    let nv = 0;
    for (let i = 0; i < nIn; i++) {
      if (prog && (i & 262143) === 0) prog(p0 + 0.8 * (1 - p0) * i / nIn);
      const a = sb[3 * i], b = sb[3 * i + 1], c = sb[3 * i + 2];
      let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
      h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h &= mask;
      for (;;) {
        const e = table[h];
        if (e < 0) { table[h] = nv; ob[3 * nv] = a; ob[3 * nv + 1] = b; ob[3 * nv + 2] = c; remap[i] = nv++; break; }
        if (ob[3 * e] === a && ob[3 * e + 1] === b && ob[3 * e + 2] === c) { remap[i] = e; break; }
        h = (h + 1) & mask;
      }
    }
    const nt = indices ? Math.floor(indices.length / 3) : Math.floor(nIn / 3);
    const idx = new Uint32Array(nt * 3);
    let k = 0;
    for (let t = 0; t < nt; t++) {
      const a = remap[indices ? indices[3 * t] : 3 * t];
      const b = remap[indices ? indices[3 * t + 1] : 3 * t + 1];
      const c = remap[indices ? indices[3 * t + 2] : 3 * t + 2];
      if (a === b || b === c || a === c) continue;
      idx[k++] = a; idx[k++] = b; idx[k++] = c;
    }
    return compact(out.subarray(0, nv * 3), idx.subarray(0, k));
  }

  // ---------- parsers ----------
  function parseSTL(buf, prog) {
    const size = buf.byteLength;
    const dv = new DataView(buf);
    let isBin = false, n = 0;
    if (size >= 84) { n = dv.getUint32(80, true); if (84 + 50 * n === size) isBin = true; }
    if (!isBin) {
      const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(size, 4096)));
      if (/^\s*solid/i.test(head) && /facet|endsolid/i.test(head)) {
        const text = new TextDecoder().decode(buf);
        const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
        let arr = new Float32Array(1 << 16), len = 0, m, tick = 0;
        while ((m = re.exec(text)) !== null) {
          if (len + 3 > arr.length) { const a2 = new Float32Array(arr.length * 2); a2.set(arr); arr = a2; }
          arr[len++] = +m[1]; arr[len++] = +m[2]; arr[len++] = +m[3];
          if (prog && (++tick & 262143) === 0) prog(0.6 * re.lastIndex / text.length);
        }
        len -= len % 9;
        return weld(arr.subarray(0, len), null, prog, 0.6);
      }
      if (size < 84) throw new Error('File STL khong hop le');
      n = Math.min(n, Math.floor((size - 84) / 50));
    }
    const pos = new Float32Array(n * 9);
    let o = 84, p = 0;
    for (let t = 0; t < n; t++, o += 50) {
      if (prog && (t & 262143) === 0) prog(0.25 * t / n);
      for (let j = 0; j < 9; j++) pos[p++] = dv.getFloat32(o + 12 + 4 * j, true);
    }
    return weld(pos, null, prog, 0.25);
  }

  function parseOBJ(buf, prog) {
    const text = new TextDecoder().decode(buf);
    let pos = new Float32Array(1 << 16), np = 0;
    let idx = new Uint32Array(1 << 16), ni = 0;
    let start = 0, tick = 0;
    const L = text.length;
    while (start < L) {
      if (prog && (++tick & 262143) === 0) prog(0.7 * start / L);
      let end = text.indexOf('\n', start);
      if (end < 0) end = L;
      const c0 = text.charCodeAt(start), c1 = text.charCodeAt(start + 1);
      if (c0 === 118 && (c1 === 32 || c1 === 9)) { // "v "
        const tk = text.substring(start + 2, end).trim().split(/\s+/);
        if (np + 3 > pos.length) { const a2 = new Float32Array(pos.length * 2); a2.set(pos); pos = a2; }
        pos[np++] = +tk[0]; pos[np++] = +tk[1]; pos[np++] = +tk[2];
      } else if (c0 === 102 && (c1 === 32 || c1 === 9)) { // "f "
        const tk = text.substring(start + 2, end).trim().split(/\s+/);
        const nvNow = np / 3;
        const f = [];
        for (let i = 0; i < tk.length; i++) {
          let v = parseInt(tk[i], 10);
          if (isNaN(v)) continue;
          v = v < 0 ? nvNow + v : v - 1;
          f.push(v);
        }
        for (let i = 1; i + 1 < f.length; i++) {
          if (ni + 3 > idx.length) { const a2 = new Uint32Array(idx.length * 2); a2.set(idx); idx = a2; }
          idx[ni++] = f[0]; idx[ni++] = f[i]; idx[ni++] = f[i + 1];
        }
      }
      start = end + 1;
    }
    const nvAll = np / 3;
    for (let i = 0; i < ni; i++) if (idx[i] >= nvAll) throw new Error('File OBJ co chi so dinh khong hop le');
    return weld(pos.subarray(0, np), idx.subarray(0, ni), prog, 0.7);
  }

  function parse(name, buf, prog) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    const mesh = ext === 'obj' ? parseOBJ(buf, prog) : parseSTL(buf, prog);
    if (mesh.indices.length === 0) throw new Error('Khong doc duoc tam giac nao trong file');
    return mesh;
  }

  // ---------- decimation (quadric error metric, iterative edge collapse) ----------
  function decimate(mesh, opt, progress) {
    const P = mesh.positions, I = mesh.indices;
    const nv = P.length / 3;
    let nt = I.length / 3;
    const startTris = nt;
    const edgeMode = opt.mode === 'edge';

    let mn0 = Infinity, mn1 = Infinity, mn2 = Infinity, mx0 = -Infinity, mx1 = -Infinity, mx2 = -Infinity;
    for (let i = 0; i < nv; i++) {
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
      if (x < mn0) mn0 = x; if (x > mx0) mx0 = x;
      if (y < mn1) mn1 = y; if (y > mx1) mx1 = y;
      if (z < mn2) mn2 = z; if (z > mx2) mx2 = z;
    }
    const scale = Math.max(mx0 - mn0, mx1 - mn1, mx2 - mn2) || 1;
    const c0 = (mn0 + mx0) / 2, c1 = (mn1 + mx1) / 2, c2 = (mn2 + mx2) / 2;

    const vx = new Float64Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      vx[3 * i] = (P[3 * i] - c0) / scale; vx[3 * i + 1] = (P[3 * i + 1] - c1) / scale; vx[3 * i + 2] = (P[3 * i + 2] - c2) / scale;
    }
    const vq = new Float64Array(nv * 10);
    const useFree = !!opt.freeEdge;
    const bq = useFree ? new Float64Array(nv * 10) : null;
    const vts = new Int32Array(nv), vtc = new Int32Array(nv);
    const vb = new Uint8Array(nv);
    const tv = new Int32Array(I);
    const terr = new Float64Array(nt * 4);
    const tdel = new Uint8Array(nt), tdirty = new Uint8Array(nt);
    const tn = new Float64Array(nt * 3);
    let rtid = new Int32Array(nt * 3 + 1024), rtv = new Uint8Array(nt * 3 + 1024), rlen = 0;
    const Q = new Float64Array(10), BQ = new Float64Array(10);
    let px = 0, py = 0, pz = 0, sharedCount = 0, deletedTris = 0;
    let del0 = new Uint8Array(64), del1 = new Uint8Array(64);
    const stamp = new Int32Array(nv); let stampId = 0;
    // Number of vertices adjacent to both i0 and i1 (link condition: must equal the shared triangle count).
    function commonNeighbors(i0, i1) {
      stampId += 2;
      let n = 0;
      let s = vts[i0], e = s + vtc[i0];
      for (let r = s; r < e; r++) {
        const t = rtid[r];
        if (tdel[t]) continue;
        stamp[tv[3 * t]] = stampId; stamp[tv[3 * t + 1]] = stampId; stamp[tv[3 * t + 2]] = stampId;
      }
      stamp[i0] = 0; stamp[i1] = 0;
      s = vts[i1]; e = s + vtc[i1];
      for (let r = s; r < e; r++) {
        const t = rtid[r];
        if (tdel[t]) continue;
        for (let c = 0; c < 3; c++) {
          const v = tv[3 * t + c];
          if (stamp[v] === stampId) { stamp[v] = stampId + 1; n++; }
        }
      }
      return n;
    }
    const BORDER_W = 10;

    function det(m, a11, a12, a13, a21, a22, a23, a31, a32, a33) {
      return m[a11] * m[a22] * m[a33] + m[a13] * m[a21] * m[a32] + m[a12] * m[a23] * m[a31]
           - m[a13] * m[a22] * m[a31] - m[a11] * m[a23] * m[a32] - m[a12] * m[a21] * m[a33];
    }
    function vErr(m, x, y, z) {
      return m[0] * x * x + 2 * m[1] * x * y + 2 * m[2] * x * z + 2 * m[3] * x + m[4] * y * y
           + 2 * m[5] * y * z + 2 * m[6] * y + m[7] * z * z + 2 * m[8] * z + m[9];
    }
    function addPlane(arr, v, a, b, c, d, w) {
      const o = 10 * v;
      arr[o] += w * a * a; arr[o + 1] += w * a * b; arr[o + 2] += w * a * c; arr[o + 3] += w * a * d;
      arr[o + 4] += w * b * b; arr[o + 5] += w * b * c; arr[o + 6] += w * b * d;
      arr[o + 7] += w * c * c; arr[o + 8] += w * c * d; arr[o + 9] += w * d * d;
    }
    function calcError(i0, i1) {
      const a = 3 * i0, b = 3 * i1;
      const x0 = vx[a], y0 = vx[a + 1], z0 = vx[a + 2], x1 = vx[b], y1 = vx[b + 1], z1 = vx[b + 2];
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      const l2 = dx * dx + dy * dy + dz * dz;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
      if (edgeMode) { px = mx; py = my; pz = mz; return l2; }
      const qa = 10 * i0, qb = 10 * i1;
      for (let k = 0; k < 10; k++) Q[k] = vq[qa + k] + vq[qb + k];
      const border = vb[i0] & vb[i1];
      const d = det(Q, 0, 1, 2, 1, 4, 5, 2, 5, 7);
      if (!border && Math.abs(d) > 1e-10) {
        const inv = 1 / d;
        const x = -inv * det(Q, 1, 2, 3, 4, 5, 6, 5, 7, 8);
        const y = inv * det(Q, 0, 2, 3, 1, 5, 6, 2, 7, 8);
        const z = -inv * det(Q, 0, 1, 3, 1, 4, 6, 2, 5, 8);
        const ex = x - mx, ey = y - my, ez = z - mz;
        if (ex * ex + ey * ey + ez * ez <= 4 * l2) { px = x; py = y; pz = z; return vErr(Q, x, y, z); }
      }
      const e1 = vErr(Q, x0, y0, z0), e2 = vErr(Q, x1, y1, z1), e3 = vErr(Q, mx, my, mz);
      if (e1 <= e2 && e1 <= e3) { px = x0; py = y0; pz = z0; return e1; }
      if (e2 <= e3) { px = x1; py = y1; pz = z1; return e2; }
      px = mx; py = my; pz = mz; return e3;
    }
    function triNormal(t) {
      const a = 3 * tv[3 * t], b = 3 * tv[3 * t + 1], c = 3 * tv[3 * t + 2];
      const ux = vx[b] - vx[a], uy = vx[b + 1] - vx[a + 1], uz = vx[b + 2] - vx[a + 2];
      const wx = vx[c] - vx[a], wy = vx[c + 1] - vx[a + 1], wz = vx[c + 2] - vx[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l > 1e-300) { tn[3 * t] = nx / l; tn[3 * t + 1] = ny / l; tn[3 * t + 2] = nz / l; return true; }
      return false;
    }
    function triErrors(t) {
      const a = tv[3 * t], b = tv[3 * t + 1], c = tv[3 * t + 2];
      const e0 = calcError(a, b), e1 = calcError(b, c), e2 = calcError(c, a);
      terr[4 * t] = e0; terr[4 * t + 1] = e1; terr[4 * t + 2] = e2;
      terr[4 * t + 3] = Math.min(e0, e1, e2);
    }
    function edgeTriCount(a, b) {
      let n = 0;
      const s = vts[a], e = s + vtc[a];
      for (let r = s; r < e; r++) {
        const t = rtid[r];
        if (tdel[t]) continue;
        if (tv[3 * t] === b || tv[3 * t + 1] === b || tv[3 * t + 2] === b) n++;
      }
      return n;
    }
    // Would collapsing i0 -> (px,py,pz) flip any triangle around i0? Also flags triangles shared with i1.
    function flipped(x, y, z, i0, i1, deleted) {
      sharedCount = 0;
      const s = vts[i0], n = vtc[i0];
      for (let k = 0; k < n; k++) {
        const t = rtid[s + k];
        if (tdel[t]) continue;
        const c = rtv[s + k];
        const id1 = tv[3 * t + (c + 1) % 3], id2 = tv[3 * t + (c + 2) % 3];
        if (id1 === i1 || id2 === i1) { deleted[k] = 1; sharedCount++; continue; }
        let ax = vx[3 * id1] - x, ay = vx[3 * id1 + 1] - y, az = vx[3 * id1 + 2] - z;
        let bx = vx[3 * id2] - x, by = vx[3 * id2 + 1] - y, bz = vx[3 * id2 + 2] - z;
        const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz);
        if (la < 1e-300 || lb < 1e-300) return true;
        ax /= la; ay /= la; az /= la; bx /= lb; by /= lb; bz /= lb;
        if (Math.abs(ax * bx + ay * by + az * bz) > 0.999) return true;
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const ln = Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx /= ln; ny /= ln; nz /= ln;
        deleted[k] = 0;
        if (nx * tn[3 * t] + ny * tn[3 * t + 1] + nz * tn[3 * t + 2] < 0.2) return true;
      }
      return false;
    }
    function pushRef(t, c) {
      if (rlen >= rtid.length) {
        const n = Math.floor(rtid.length * 1.5) + 1024;
        const a = new Int32Array(n); a.set(rtid); rtid = a;
        const b = new Uint8Array(n); b.set(rtv); rtv = b;
      }
      rtid[rlen] = t; rtv[rlen] = c; rlen++;
    }
    function updateTriangles(i0, vi, deleted) {
      const s = vts[vi], n = vtc[vi];
      for (let k = 0; k < n; k++) {
        const t = rtid[s + k];
        if (tdel[t]) continue;
        if (deleted[k]) { tdel[t] = 1; deletedTris++; continue; }
        const c = rtv[s + k];
        tv[3 * t + c] = i0;
        tdirty[t] = 1;
        triNormal(t);
        triErrors(t);
        pushRef(t, c);
      }
    }
    function updateMesh(iter) {
      if (iter > 0) {
        let dst = 0;
        for (let i = 0; i < nt; i++) {
          if (tdel[i]) continue;
          if (dst !== i) {
            tv[3 * dst] = tv[3 * i]; tv[3 * dst + 1] = tv[3 * i + 1]; tv[3 * dst + 2] = tv[3 * i + 2];
            terr[4 * dst] = terr[4 * i]; terr[4 * dst + 1] = terr[4 * i + 1]; terr[4 * dst + 2] = terr[4 * i + 2]; terr[4 * dst + 3] = terr[4 * i + 3];
            tn[3 * dst] = tn[3 * i]; tn[3 * dst + 1] = tn[3 * i + 1]; tn[3 * dst + 2] = tn[3 * i + 2];
          }
          dst++;
        }
        nt = dst;
        tdel.fill(0, 0, nt);
      }
      vtc.fill(0);
      for (let i = 0; i < 3 * nt; i++) vtc[tv[i]]++;
      let acc = 0;
      for (let v = 0; v < nv; v++) { vts[v] = acc; acc += vtc[v]; vtc[v] = 0; }
      for (let t = 0; t < nt; t++) {
        for (let c = 0; c < 3; c++) {
          const v = tv[3 * t + c];
          const r = vts[v] + vtc[v]++;
          rtid[r] = t; rtv[r] = c;
        }
      }
      rlen = 3 * nt;
      if (iter !== 0) return;

      for (let t = 0; t < nt; t++) {
        if (!triNormal(t)) continue;
        const a = tv[3 * t];
        const nx = tn[3 * t], ny = tn[3 * t + 1], nz = tn[3 * t + 2];
        const d = -(nx * vx[3 * a] + ny * vx[3 * a + 1] + nz * vx[3 * a + 2]);
        addPlane(vq, a, nx, ny, nz, d, 1); addPlane(vq, tv[3 * t + 1], nx, ny, nz, d, 1); addPlane(vq, tv[3 * t + 2], nx, ny, nz, d, 1);
      }
      const ids = [], cnt = [];
      for (let v = 0; v < nv; v++) {
        ids.length = 0; cnt.length = 0;
        const s = vts[v], n = vtc[v];
        for (let k = 0; k < n; k++) {
          const t = rtid[s + k];
          for (let c = 0; c < 3; c++) {
            const id = tv[3 * t + c];
            let j = 0;
            for (; j < ids.length; j++) if (ids[j] === id) break;
            if (j === ids.length) { ids.push(id); cnt.push(1); } else cnt[j]++;
          }
        }
        for (let j = 0; j < ids.length; j++) if (cnt[j] === 1) vb[ids[j]] = 1;
      }
      for (let t = 0; t < nt; t++) {
        for (let c = 0; c < 3; c++) {
          const a = tv[3 * t + c], b = tv[3 * t + (c + 1) % 3];
          if (!(vb[a] && vb[b]) || edgeTriCount(a, b) !== 1) continue;
          const ex = vx[3 * b] - vx[3 * a], ey = vx[3 * b + 1] - vx[3 * a + 1], ez = vx[3 * b + 2] - vx[3 * a + 2];
          const nx = tn[3 * t], ny = tn[3 * t + 1], nz = tn[3 * t + 2];
          let mx = ey * nz - ez * ny, my = ez * nx - ex * nz, mz = ex * ny - ey * nx;
          const l = Math.sqrt(mx * mx + my * my + mz * mz);
          if (l < 1e-300) continue;
          mx /= l; my /= l; mz /= l;
          const d = -(mx * vx[3 * a] + my * vx[3 * a + 1] + mz * vx[3 * a + 2]);
          addPlane(vq, a, mx, my, mz, d, BORDER_W); addPlane(vq, b, mx, my, mz, d, BORDER_W);
          if (bq) { addPlane(bq, a, mx, my, mz, d, 1); addPlane(bq, b, mx, my, mz, d, 1); }
        }
      }
      for (let t = 0; t < nt; t++) triErrors(t);
    }

    const target = opt.useTarget ? Math.max(0, Math.floor(opt.targetTris)) : 0;
    const limit = opt.useMax ? Math.pow(Math.max(0, opt.maxValue) / scale, 2) : Infinity;
    const feTol2 = useFree ? Math.pow(Math.max(0, opt.freeEdgeTol) / scale, 2) : Infinity;
    const span = Math.max(1, startTris - target);
    let stall = 0;

    for (let iter = 0; iter < 2000; iter++) {
      if (startTris - deletedTris <= target) break;
      if (iter % 5 === 0) updateMesh(iter);
      tdirty.fill(0, 0, nt);
      const threshold = 1e-9 * Math.pow(iter + 3, 7);
      const thr = Math.min(threshold, limit);
      let collapses = 0;
      for (let i = 0; i < nt; i++) {
        if (terr[4 * i + 3] > thr || tdel[i] || tdirty[i]) continue;
        for (let j = 0; j < 3; j++) {
          if (!(terr[4 * i + j] <= thr)) continue;
          const i0 = tv[3 * i + j], i1 = tv[3 * i + (j + 1) % 3];
          if (vb[i0] !== vb[i1]) continue;
          const err = calcError(i0, i1);
          if (err > limit) continue;
          const x = px, y = py, z = pz;
          if (del0.length < vtc[i0]) del0 = new Uint8Array(vtc[i0] * 2);
          if (del1.length < vtc[i1]) del1 = new Uint8Array(vtc[i1] * 2);
          if (flipped(x, y, z, i0, i1, del0)) continue;
          const shared = sharedCount;
          if (flipped(x, y, z, i1, i0, del1)) continue;
          if (shared > 2 || shared < 1) continue;
          if (vb[i0] && shared !== 1) continue;
          if (commonNeighbors(i0, i1) !== shared) continue;
          if (bq && vb[i0]) {
            for (let k = 0; k < 10; k++) BQ[k] = bq[10 * i0 + k] + bq[10 * i1 + k];
            if (vErr(BQ, x, y, z) > feTol2) continue;
            for (let k = 0; k < 10; k++) bq[10 * i0 + k] = BQ[k];
          }
          vx[3 * i0] = x; vx[3 * i0 + 1] = y; vx[3 * i0 + 2] = z;
          for (let k = 0; k < 10; k++) vq[10 * i0 + k] += vq[10 * i1 + k];
          const tstart = rlen;
          updateTriangles(i0, i0, del0);
          updateTriangles(i0, i1, del1);
          const tcount = rlen - tstart;
          if (tcount <= vtc[i0]) {
            if (tcount) { rtid.copyWithin(vts[i0], tstart, tstart + tcount); rtv.copyWithin(vts[i0], tstart, tstart + tcount); }
            rlen = tstart;
          } else vts[i0] = tstart;
          vtc[i0] = tcount;
          collapses++;
          break;
        }
        if (startTris - deletedTris <= target) break;
      }
      if (progress) progress(Math.min(1, deletedTris / span));
      if (collapses === 0) {
        if (threshold >= limit) { stall++; if (stall >= 5) break; }
        else if (threshold > 1e3) { stall++; if (stall >= 10) break; }
      } else stall = 0;
    }

    let k = 0;
    const idx = new Uint32Array((startTris - deletedTris) * 3);
    for (let t = 0; t < nt; t++) {
      if (tdel[t]) continue;
      idx[k++] = tv[3 * t]; idx[k++] = tv[3 * t + 1]; idx[k++] = tv[3 * t + 2];
    }
    const pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      pos[3 * i] = vx[3 * i] * scale + c0; pos[3 * i + 1] = vx[3 * i + 1] * scale + c1; pos[3 * i + 2] = vx[3 * i + 2] * scale + c2;
    }
    const out = compact(pos, idx.subarray(0, k));
    out.before = startTris; out.after = k / 3;
    return out;
  }

  // ---------- split into connected bodies ----------
  function split(mesh, opt) {
    const P = mesh.positions, I = mesh.indices;
    const nv = P.length / 3, nt = I.length / 3;
    const parent = new Int32Array(nv);
    for (let i = 0; i < nv; i++) parent[i] = i;
    function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }
    for (let t = 0; t < nt; t++) {
      const a = find(I[3 * t]), b = find(I[3 * t + 1]), c = find(I[3 * t + 2]);
      if (a !== b) parent[b] = a;
      const a2 = find(a);
      if (a2 !== c) parent[find(c)] = a2;
    }
    const compOfRoot = new Int32Array(nv).fill(-1);
    const counts = [];
    const triComp = new Int32Array(nt);
    for (let t = 0; t < nt; t++) {
      const r = find(I[3 * t]);
      let c = compOfRoot[r];
      if (c < 0) { c = counts.length; compOfRoot[r] = c; counts.push(0); }
      counts[c]++; triComp[t] = c;
    }
    const order = counts.map((n, i) => i).sort((a, b) => counts[b] - counts[a]);
    const minTris = Math.max(1, opt.minTris || 1);
    const groupOfComp = new Int32Array(counts.length).fill(-1);
    let ng = 0, smallComps = 0, smallGroup = -1;
    for (const c of order) if (counts[c] >= minTris) groupOfComp[c] = ng++;
    for (const c of order) if (counts[c] < minTris) {
      smallComps++;
      if (opt.keepSmall) { if (smallGroup < 0) smallGroup = ng++; groupOfComp[c] = smallGroup; }
    }
    const triCount = new Int32Array(ng), vertCount = new Int32Array(ng);
    const vLocal = new Int32Array(nv).fill(-1), vGroup = new Int32Array(nv).fill(-1);
    for (let t = 0; t < nt; t++) {
      const g = groupOfComp[triComp[t]];
      if (g < 0) continue;
      triCount[g]++;
      for (let c = 0; c < 3; c++) { const v = I[3 * t + c]; if (vLocal[v] < 0) { vLocal[v] = vertCount[g]++; vGroup[v] = g; } }
    }
    const bodies = [];
    for (let g = 0; g < ng; g++) bodies.push({ positions: new Float32Array(vertCount[g] * 3), indices: new Uint32Array(triCount[g] * 3), small: g === smallGroup });
    for (let v = 0; v < nv; v++) {
      const g = vGroup[v];
      if (g < 0) continue;
      const p = bodies[g].positions, o = 3 * vLocal[v];
      p[o] = P[3 * v]; p[o + 1] = P[3 * v + 1]; p[o + 2] = P[3 * v + 2];
    }
    const fill = new Int32Array(ng);
    for (let t = 0; t < nt; t++) {
      const g = groupOfComp[triComp[t]];
      if (g < 0) continue;
      const ix = bodies[g].indices; let o = fill[g];
      ix[o++] = vLocal[I[3 * t]]; ix[o++] = vLocal[I[3 * t + 1]]; ix[o++] = vLocal[I[3 * t + 2]];
      fill[g] = o;
    }
    return { bodies: bodies, totalComponents: counts.length, smallComponents: smallComps };
  }

  // ---------- writers ----------
  function writeSTL(mesh, title) {
    const P = mesh.positions, I = mesh.indices, nt = I.length / 3;
    const buf = new ArrayBuffer(84 + 50 * nt);
    const dv = new DataView(buf);
    const head = (title || 'MeshExpert').substring(0, 79);
    for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 0x7f);
    dv.setUint32(80, nt, true);
    let o = 84;
    for (let t = 0; t < nt; t++, o += 50) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true);
      dv.setFloat32(o + 12, P[a], true); dv.setFloat32(o + 16, P[a + 1], true); dv.setFloat32(o + 20, P[a + 2], true);
      dv.setFloat32(o + 24, P[b], true); dv.setFloat32(o + 28, P[b + 1], true); dv.setFloat32(o + 32, P[b + 2], true);
      dv.setFloat32(o + 36, P[c], true); dv.setFloat32(o + 40, P[c + 1], true); dv.setFloat32(o + 44, P[c + 2], true);
    }
    return new Uint8Array(buf);
  }
  function writeOBJ(mesh) {
    const P = mesh.positions, I = mesh.indices;
    const parts = ['# MeshExpert\n'];
    let chunk = [];
    for (let i = 0; i < P.length; i += 3) {
      chunk.push('v ' + P[i] + ' ' + P[i + 1] + ' ' + P[i + 2]);
      if (chunk.length >= 20000) { parts.push(chunk.join('\n') + '\n'); chunk = []; }
    }
    for (let i = 0; i < I.length; i += 3) {
      chunk.push('f ' + (I[i] + 1) + ' ' + (I[i + 1] + 1) + ' ' + (I[i + 2] + 1));
      if (chunk.length >= 20000) { parts.push(chunk.join('\n') + '\n'); chunk = []; }
    }
    if (chunk.length) parts.push(chunk.join('\n') + '\n');
    return new TextEncoder().encode(parts.join(''));
  }

  let crcTable = null;
  function crc32(u8) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  // Uncompressed ZIP. files: [{name, data: Uint8Array}] -> array of Uint8Array parts
  function zipStore(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + size;
    }
    let cdSize = 0;
    for (const c of central) cdSize += c.length;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return parts.concat(central, [new Uint8Array(end.buffer)]);
  }

  // ================= parametric sketch: points shared by entities, constraints, dimensions, solver =================
  // m = { pts: [[u, v]], ents: [], cons: [] }. pts[0] is the sketch origin and never moves.
  // entities: {t:'line', a, b} · {t:'circle', c, r} · {t:'arc', c, a, b} (counter-clockwise from a to b) · {t:'point', p}
  // any entity can carry cons:true (construction geometry: not part of a profile; construction lines are revolve axes)
  const SK_DIMS = { dist: 1, hdist: 1, vdist: 1, pld: 1, ang: 1, lang: 1, rad: 1, diam: 1 };
  function skModel() { return { pts: [[0, 0]], ents: [], cons: [] }; }
  function skScale(m) { let s = 1; for (const p of m.pts) s = Math.max(s, Math.abs(p[0]), Math.abs(p[1])); for (const e of m.ents) if (e.t === 'circle') s = Math.max(s, e.r); return s; }
  // which numbers the solver may change: 2 per point (not the origin) and the radius of every circle
  function skVarMap(m) {
    const pv = new Int32Array(m.pts.length).fill(-1), rv = new Int32Array(m.ents.length).fill(-1);
    let n = 0;
    for (let i = 1; i < m.pts.length; i++) { pv[i] = n; n += 2; }
    m.ents.forEach(function (e, i) { if (e.t === 'circle') rv[i] = n++; });
    return { pv: pv, rv: rv, n: n };
  }
  function skGetX(m, map) {
    const x = new Float64Array(map.n);
    for (let i = 1; i < m.pts.length; i++) { x[map.pv[i]] = m.pts[i][0]; x[map.pv[i] + 1] = m.pts[i][1]; }
    m.ents.forEach(function (e, i) { if (map.rv[i] >= 0) x[map.rv[i]] = e.r; });
    return x;
  }
  function skSetX(m, map, x) {
    for (let i = 1; i < m.pts.length; i++) { m.pts[i][0] = x[map.pv[i]]; m.pts[i][1] = x[map.pv[i] + 1]; }
    m.ents.forEach(function (e, i) { if (map.rv[i] >= 0) e.r = x[map.rv[i]]; });
  }
  // residuals of every constraint (and the hidden "arc ends on its circle" rule), all in millimetres
  function skRes(m, map, x, S, only) {
    const out = [];
    const P = function (i) { return i === 0 ? m.pts[0] : [x[map.pv[i]], x[map.pv[i] + 1]]; };
    const E = function (i) { return m.ents[i]; };
    const R = function (i) { const e = m.ents[i]; if (e.t === 'circle') return x[map.rv[i]]; const c = P(e.c), a = P(e.a); return Math.hypot(a[0] - c[0], a[1] - c[1]); };
    const C = function (i) { return P(m.ents[i].c); };
    const D = function (i) { const e = m.ents[i], a = P(e.a), b = P(e.b); return [b[0] - a[0], b[1] - a[1]]; };
    const lineDist = function (p, i) { const e = E(i), a = P(e.a), d = D(i), l = Math.hypot(d[0], d[1]) || 1e-12; return (d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0])) / l; };
    const pair = function (c) { return c.p ? [P(c.p[0]), P(c.p[1])] : (function () { const e = E(c.e); return [P(e.a), P(e.b)]; })(); };
    if (!only) m.ents.forEach(function (e) { if (e.t === 'arc') { const c = P(e.c), a = P(e.a), b = P(e.b); out.push(Math.hypot(a[0] - c[0], a[1] - c[1]) - Math.hypot(b[0] - c[0], b[1] - c[1])); } });
    const list = only || m.cons;
    for (const c of list) {
      switch (c.t) {
        case 'h': { const q = pair(c); out.push(q[1][1] - q[0][1]); break; }
        case 'v': { const q = pair(c); out.push(q[1][0] - q[0][0]); break; }
        case 'on': { const p = P(c.p), e = E(c.e); if (e.t === 'line') out.push(lineDist(p, c.e)); else { const k = C(c.e); out.push(Math.hypot(p[0] - k[0], p[1] - k[1]) - R(c.e)); } break; }
        case 'mid': { const p = P(c.p), e = E(c.e), a = P(e.a), b = P(e.b); out.push(p[0] - (a[0] + b[0]) / 2, p[1] - (a[1] + b[1]) / 2); break; }
        case 'par': case 'perp': {
          const d1 = D(c.e[0]), d2 = D(c.e[1]), l1 = Math.hypot(d1[0], d1[1]) || 1e-12, l2 = Math.hypot(d2[0], d2[1]) || 1e-12, k = (l1 + l2) / 2;
          out.push((c.t === 'par' ? d1[0] * d2[1] - d1[1] * d2[0] : d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * l2) * k); break;
        }
        case 'tan': {
          const a = E(c.e[0]), b = E(c.e[1]);
          if (a.t === 'line' || b.t === 'line') { const li = a.t === 'line' ? c.e[0] : c.e[1], ci = a.t === 'line' ? c.e[1] : c.e[0]; out.push(Math.abs(lineDist(C(ci), li)) - R(ci)); }
          else { const p = C(c.e[0]), q = C(c.e[1]), d = Math.hypot(p[0] - q[0], p[1] - q[1]); out.push(c.k < 0 ? d - Math.abs(R(c.e[0]) - R(c.e[1])) : d - R(c.e[0]) - R(c.e[1])); }
          break;
        }
        case 'eq': {
          const a = E(c.e[0]);
          if (a.t === 'line') { const d1 = D(c.e[0]), d2 = D(c.e[1]); out.push(Math.hypot(d1[0], d1[1]) - Math.hypot(d2[0], d2[1])); } else out.push(R(c.e[0]) - R(c.e[1]));
          break;
        }
        case 'fix': { const p = P(c.p); out.push(p[0] - c.at[0], p[1] - c.at[1]); break; }
        case 'fixr': out.push(R(c.e) - c.v); break;
        case 'sym': {
          const p = P(c.p[0]), q = P(c.p[1]), mpt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], d = D(c.e), l = Math.hypot(d[0], d[1]) || 1e-12;
          out.push(lineDist(mpt, c.e), ((q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1]) / l); break;
        }
        case 'dist': { const q = pair(c); out.push(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) - c.v); break; }
        case 'hdist': { const q = pair(c); out.push((q[1][0] - q[0][0]) * (c.s || 1) - c.v); break; }
        case 'vdist': { const q = pair(c); out.push((q[1][1] - q[0][1]) * (c.s || 1) - c.v); break; }
        case 'pld': out.push(lineDist(P(c.p), c.e) * (c.s || 1) - c.v); break;
        case 'ang': case 'lang': {
          const d1 = c.t === 'lang' ? [1, 0] : D(c.e[0]), d2 = c.t === 'lang' ? D(c.e) : D(c.e[1]);
          let a = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]) - (c.s || 1) * c.v * Math.PI / 180;
          a = Math.atan2(Math.sin(a), Math.cos(a));
          out.push(a * S); break;
        }
        case 'rad': out.push(R(c.e) - c.v); break;
        case 'diam': out.push(2 * R(c.e) - c.v); break;
        default: break;
      }
    }
    return out;
  }
  function skJac(m, map, x, S, F0, only) {
    const n = map.n, J = [], h = 1e-7 * S;
    for (let j = 0; j < n; j++) {
      const keep = x[j];
      x[j] = keep + h; const Fp = skRes(m, map, x, S, only);
      x[j] = keep - h; const Fm = skRes(m, map, x, S, only);
      x[j] = keep;
      const col = new Float64Array(F0.length);
      for (let i = 0; i < F0.length; i++) col[i] = (Fp[i] - Fm[i]) / (2 * h);
      J.push(col);
    }
    return J;                                                // J[j][i] = dF_i / dx_j (column-major)
  }
  function skLinSolve(A, b) {                                // Gaussian elimination with partial pivoting (A is overwritten)
    const n = b.length;
    for (let k = 0; k < n; k++) {
      let p = k, mx = Math.abs(A[k][k]);
      for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > mx) { mx = Math.abs(A[i][k]); p = i; }
      if (mx < 1e-300) continue;
      if (p !== k) { const t = A[p]; A[p] = A[k]; A[k] = t; const tb = b[p]; b[p] = b[k]; b[k] = tb; }
      for (let i = k + 1; i < n; i++) { const f = A[i][k] / A[k][k]; if (!f) continue; for (let j = k; j < n; j++) A[i][j] -= f * A[k][j]; b[i] -= f * b[k]; }
    }
    const x = new Float64Array(n);
    for (let k = n - 1; k >= 0; k--) { let s = b[k]; for (let j = k + 1; j < n; j++) s -= A[k][j] * x[j]; x[k] = Math.abs(A[k][k]) > 1e-300 ? s / A[k][k] : 0; }
    return x;
  }
  // Moves the sketch as little as possible until every constraint holds. opt.drag = {p: point, to: [u, v]} or
  // {e: entity, by: [du, dv]} pulls that geometry towards the mouse first (it then "sticks" to the cursor where it can).
  function skSolve(m, opt) {
    opt = opt || {};
    const map = skVarMap(m), n = map.n, S = skScale(m);
    if (!n) return { ok: skRes(m, map, new Float64Array(0), S).every(function (r) { return Math.abs(r) < 1e-7 * S; }) };
    const x0 = skGetX(m, map), x = Float64Array.from(x0), Wt = new Float64Array(n).fill(1);
    const heavy = function (i) { if (i > 0) Wt[map.pv[i]] = Wt[map.pv[i] + 1] = 1e4; };
    if (opt.drag) {
      const g = opt.drag;
      if (g.p !== undefined && g.p > 0) { x[map.pv[g.p]] = g.to[0]; x[map.pv[g.p] + 1] = g.to[1]; heavy(g.p); }
      if (g.e !== undefined) {
        const e = m.ents[g.e], ids = e.t === 'line' ? [e.a, e.b] : e.t === 'point' ? [e.p] : e.t === 'arc' ? [e.c, e.a, e.b] : [e.c];
        if (g.r !== undefined && map.rv[g.e] >= 0) { x[map.rv[g.e]] = g.r; Wt[map.rv[g.e]] = 1e4; }
        else for (const i of ids) if (i > 0) { x[map.pv[i]] = g.base[i][0] + g.by[0]; x[map.pv[i] + 1] = g.base[i][1] + g.by[1]; heavy(i); }
      }
    }
    const tol = 1e-9 * S;
    let ok = false;
    for (let it = 0; it < 60; it++) {
      const F = skRes(m, map, x, S);
      let mx = 0; for (const f of F) mx = Math.max(mx, Math.abs(f));
      if (mx < tol) { ok = true; break; }
      const J = skJac(m, map, x, S, F), mm = F.length, A = [];
      let tr = 0;
      for (let i = 0; i < mm; i++) {
        const row = new Float64Array(mm);
        for (let k = 0; k < mm; k++) { let s = 0; for (let j = 0; j < n; j++) { const a = J[j][i]; if (a) s += a * J[j][k] / Wt[j]; } row[k] = s; }
        tr += row[i]; A.push(row);
      }
      const mu = 1e-12 * (tr / Math.max(1, mm)) + 1e-30;
      for (let i = 0; i < mm; i++) A[i][i] += mu;
      const y = skLinSolve(A, Float64Array.from(F));
      let big = 0;
      const dx = new Float64Array(n);
      for (let j = 0; j < n; j++) { let s = 0; for (let i = 0; i < mm; i++) s += J[j][i] * y[i]; dx[j] = -s / Wt[j]; big = Math.max(big, Math.abs(dx[j])); }
      const lim = 0.5 * S, f = big > lim ? lim / big : 1;
      for (let j = 0; j < n; j++) x[j] += f * dx[j];
      for (let j = 0; j < n; j++) if (!isFinite(x[j])) { it = 99; break; }
    }
    if (ok) { for (let i = 0; i < m.ents.length; i++) if (map.rv[i] >= 0 && x[map.rv[i]] < 0) ok = false; }
    if (ok) skSetX(m, map, x); else if (!opt.drag) skSetX(m, map, x0);
    return { ok: ok };
  }
  // degrees of freedom: which point coordinates / radii are still free to move
  function skAnalyse(m) {
    const map = skVarMap(m), n = map.n, S = skScale(m), x = skGetX(m, map), F = skRes(m, map, x, S), mm = F.length;
    const freeV = new Uint8Array(n);
    let rank = 0;
    if (n) {
      const J = skJac(m, map, x, S, F), A = [];
      for (let i = 0; i < mm; i++) { const r = new Float64Array(n); for (let j = 0; j < n; j++) r[j] = J[j][i]; A.push(r); }
      const piv = [], tol = 1e-7;
      let row = 0;
      for (let col = 0; col < n && row < mm; col++) {
        let p = row, mx = Math.abs(A[row][col]);
        for (let i = row + 1; i < mm; i++) if (Math.abs(A[i][col]) > mx) { mx = Math.abs(A[i][col]); p = i; }
        if (mx < tol) continue;
        const t = A[p]; A[p] = A[row]; A[row] = t;
        const inv = 1 / A[row][col];
        for (let j = col; j < n; j++) A[row][j] *= inv;
        for (let i = 0; i < mm; i++) { if (i === row) continue; const f = A[i][col]; if (!f) continue; for (let j = col; j < n; j++) A[i][j] -= f * A[row][j]; }
        piv.push(col); row++;
      }
      rank = piv.length;
      const isPiv = new Uint8Array(n); for (const c of piv) isPiv[c] = 1;
      for (let f = 0; f < n; f++) {                          // one null vector per free column
        if (isPiv[f]) continue;
        freeV[f] = 1;
        piv.forEach(function (c, r) { if (Math.abs(A[r][f]) > 1e-6) freeV[c] = 1; });
      }
    }
    const ptFree = m.pts.map(function (p, i) { return i > 0 && (freeV[map.pv[i]] || freeV[map.pv[i] + 1]) ? 1 : 0; });
    const entFree = m.ents.map(function (e, i) {
      const ids = e.t === 'line' ? [e.a, e.b] : e.t === 'point' ? [e.p] : e.t === 'arc' ? [e.c, e.a, e.b] : [e.c];
      return ids.some(function (k) { return ptFree[k]; }) || (map.rv[i] >= 0 && freeV[map.rv[i]]) ? 1 : 0;
    });
    return { rank: rank, n: n, dof: n - rank, ptFree: ptFree, entFree: entFree };
  }
  function skCurValue(m, c) {                                // the value a dimension would have on the sketch as drawn
    const keep = c.v; c.v = 0;
    const map = skVarMap(m), x = skGetX(m, map), r = skRes(m, map, x, skScale(m), [c]);
    c.v = keep;
    if (c.t === 'ang' || c.t === 'lang') return r[0] / skScale(m) * 180 / Math.PI * (c.s || 1);
    return r[0];
  }
  function skRefs(c) { return { e: c.e === undefined ? [] : [].concat(c.e), p: c.p === undefined ? [] : [].concat(c.p) }; }
  // remove unused points (not the origin) and renumber
  function skCompact(m) {
    const used = new Uint8Array(m.pts.length); used[0] = 1;
    for (const e of m.ents) for (const k of ['a', 'b', 'c', 'p']) if (e[k] !== undefined) used[e[k]] = 1;
    const keepC = m.cons.filter(function (c) { const r = skRefs(c); return r.e.every(function (i) { return i < m.ents.length && m.ents[i]; }) && r.p.every(function (i) { return used[i]; }); });
    const nid = new Int32Array(m.pts.length).fill(-1), pts = [];
    m.pts.forEach(function (p, i) { if (used[i]) { nid[i] = pts.length; pts.push(p); } });
    for (const e of m.ents) for (const k of ['a', 'b', 'c', 'p']) if (e[k] !== undefined) e[k] = nid[e[k]];
    for (const c of keepC) { if (c.p !== undefined) c.p = Array.isArray(c.p) ? c.p.map(function (i) { return nid[i]; }) : nid[c.p]; }
    m.pts = pts; m.cons = keepC;
  }
  // delete entities (by index); constraints that refer to them go too
  function skDeleteEnts(m, ids) {
    const del = new Set(ids), nid = new Int32Array(m.ents.length).fill(-1), ents = [];
    m.ents.forEach(function (e, i) { if (!del.has(i)) { nid[i] = ents.length; ents.push(e); } });
    m.cons = m.cons.filter(function (c) { return skRefs(c).e.every(function (i) { return !del.has(i); }); });
    for (const c of m.cons) if (c.e !== undefined) c.e = Array.isArray(c.e) ? c.e.map(function (i) { return nid[i]; }) : nid[c.e];
    m.ents = ents;
    skCompact(m);
  }
  // merge point q into point p (coincident); p = 0 keeps the origin
  function skMerge(m, p, q) {
    if (p === q) return;
    if (q === 0) { const t = p; p = q; q = t; }
    for (const e of m.ents) for (const k of ['a', 'b', 'c', 'p']) if (e[k] === q) e[k] = p;
    for (const c of m.cons) { if (Array.isArray(c.p)) c.p = c.p.map(function (i) { return i === q ? p : i; }); else if (c.p === q) c.p = p; }
    m.cons = m.cons.filter(function (c) { return !(Array.isArray(c.p) && c.p[0] === c.p[1]) && !(c.t === 'on' && (m.ents[c.e].a === c.p || m.ents[c.e].b === c.p)); });
    skCompact(m);
  }
  const skAng = function (c, p) { return Math.atan2(p[1] - c[1], p[0] - c[0]); };
  const sk2pi = function (a) { a %= 2 * Math.PI; return a < 0 ? a + 2 * Math.PI : a; };
  // the old flat form (lines / circles / arcs with coordinates) used for profiles and solids
  function skFlat(m) {
    const P = function (i) { return m.pts[i]; }, out = [];
    for (const e of m.ents) {
      if (e.t === 'line') out.push({ t: 'line', a: P(e.a).slice(), b: P(e.b).slice(), axis: !!e.cons });
      else if (e.cons || e.t === 'point') continue;
      else if (e.t === 'circle') out.push({ t: 'circle', c: P(e.c).slice(), r: e.r });
      else if (e.t === 'arc') { const c = P(e.c), a0 = skAng(c, P(e.a)); out.push({ t: 'arc', c: c.slice(), r: Math.hypot(P(e.a)[0] - c[0], P(e.a)[1] - c[1]), a0: a0, a1: a0 + sk2pi(skAng(c, P(e.b)) - a0) }); }
    }
    return out;
  }
  // build a model from flat entities (sketches from older files): equal end points become one point
  function skFromFlat(ents) {
    const m = skModel(), tol = 1e-7;
    const pt = function (p) { for (let i = 0; i < m.pts.length; i++) if (Math.abs(m.pts[i][0] - p[0]) < tol && Math.abs(m.pts[i][1] - p[1]) < tol) return i; m.pts.push([p[0], p[1]]); return m.pts.length - 1; };
    for (const e of ents || []) {
      if (e.t === 'line') m.ents.push({ t: 'line', a: pt(e.a), b: pt(e.b), cons: !!e.axis });
      else if (e.t === 'circle') m.ents.push({ t: 'circle', c: pt(e.c), r: e.r });
      else if (e.t === 'arc') m.ents.push({ t: 'arc', c: pt(e.c), a: pt([e.c[0] + e.r * Math.cos(e.a0), e.c[1] + e.r * Math.sin(e.a0)]), b: pt([e.c[0] + e.r * Math.cos(e.a1), e.c[1] + e.r * Math.sin(e.a1)]) });
    }
    return m;
  }

  // ================= tool bodies for solid edits (the booleans run in Manifold) =================
  const v3 = {
    sub: function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }, add: function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    mul: function (a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }, dot: function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross: function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; },
    norm: function (a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  };
  const triN = function (P, I, t) { const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2]; return v3.norm(v3.cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]])); };
  const vtx = function (P, i) { return [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; };
  // A body that, subtracted (convex edges) or added (concave edges), rounds or bevels a run of edges.
  // chains: [{vs: vertex ids along the edge, r1: region on side 1}], reg: region of every triangle (from features)
  // returns {conv: [meshes], conc: [meshes]}
  function edgeTool(mesh, reg, chains, size, kind) {
    const P = mesh.positions, I = mesh.indices, nv = P.length / 3, want = new Map();
    for (const ch of chains) for (let i = 0; i + 1 < ch.vs.length; i++) { const a = ch.vs[i], b = ch.vs[i + 1]; want.set(a < b ? a * nv + b : b * nv + a, []); }
    for (let t = 0; t < I.length / 3; t++) for (let c = 0; c < 3; c++) {
      const a = I[3 * t + c], b = I[3 * t + (c + 1) % 3], l = want.get(a < b ? a * nv + b : b * nv + a);
      if (l) l.push({ t: t, third: I[3 * t + (c + 2) % 3] });
    }
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[3 * i + k]); mx[k] = Math.max(mx[k], P[3 * i + k]); }
    const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1, pad = Math.max(0.15 * size, 2e-3 * diag);
    const T = { conv: [], conc: [] };
    for (const ch of chains) {
      const vs = ch.vs, n = vs.length, closed = n > 2 && vs[0] === vs[n - 1], segs = [];
      for (let i = 0; i + 1 < n; i++) {
        const a = vs[i], b = vs[i + 1], l = want.get(a < b ? a * nv + b : b * nv + a);
        if (!l || l.length !== 2) return null;               // an open border or a non-manifold edge: not an edge to round
        let s1 = l[0], s2 = l[1];
        if (reg[s1.t] !== ch.r1) { const x = s1; s1 = s2; s2 = x; }
        const pa = vtx(P, a), d = v3.norm(v3.sub(vtx(P, b), pa));
        const into = function (s) { const w = v3.sub(vtx(P, s.third), pa); return v3.norm(v3.sub(w, v3.mul(d, v3.dot(w, d)))); };
        segs.push({ d: d, n1: triN(P, I, s1.t), n2: triN(P, I, s2.t), m1: into(s1), m2: into(s2) });
      }
      const cnt = closed ? n - 1 : n, secs = [];
      let convex = 0;
      for (let i = 0; i < cnt; i++) {
        const ss = [];
        if (i > 0 || closed) ss.push(segs[(i - 1 + segs.length) % segs.length]);
        if (i < segs.length) ss.push(segs[i]);
        const avg = function (k) { let s = [0, 0, 0]; for (const q of ss) s = v3.add(s, q[k]); return s; };
        const t = v3.norm(avg('d')), flat = function (k) { const w = avg(k); return v3.norm(v3.sub(w, v3.mul(t, v3.dot(w, t)))); };
        const sec = { p: vtx(P, vs[i]), t: t, n1: flat('n1'), n2: flat('n2'), m1: flat('m1'), m2: flat('m2') };
        convex += v3.dot(sec.m1, sec.n2) < 0 ? 1 : -1;
        secs.push(sec);
      }
      const isConv = convex >= 0, poly = [];
      for (const s of secs) {
        const c = Math.max(-0.999, Math.min(0.999, v3.dot(s.n1, s.n2))), sg = isConv ? 1 : -1, out = [];
        const nn = v3.add(s.n1, s.n2);
        let T1, T2, arc = [];
        if (kind === 'chamfer') { T1 = v3.add(s.p, v3.mul(s.m1, size)); T2 = v3.add(s.p, v3.mul(s.m2, size)); }
        else {
          const C = v3.sub(s.p, v3.mul(nn, sg * size / (1 + c)));
          const th = Math.acos(c), k = Math.max(2, Math.ceil(th / (Math.PI / 48)));
          T1 = v3.add(C, v3.mul(s.n1, sg * size)); T2 = v3.add(C, v3.mul(s.n2, sg * size));
          for (let j = k - 1; j >= 1; j--) {                 // from T2 back towards T1, bulging towards the edge
            const f = j / k, w = v3.norm(v3.add(v3.mul(s.n1, Math.sin((1 - f) * th) / Math.sin(th)), v3.mul(s.n2, Math.sin(f * th) / Math.sin(th))));
            arc.push(v3.add(C, v3.mul(w, sg * size)));
          }
        }
        out.push(T1, v3.add(T1, v3.mul(s.n1, sg * pad)), v3.add(s.p, v3.mul(nn, sg * pad)), v3.add(T2, v3.mul(s.n2, sg * pad)), T2);
        for (const q of arc) out.push(q);
        poly.push(out);
      }
      const K = poly[0].length, dst = [], tri = function (a, b, c) { dst.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
      const last = closed ? poly.length : poly.length - 1;
      for (let i = 0; i < last; i++) {
        const A = poly[i], B = poly[(i + 1) % poly.length];
        for (let k = 0; k < K; k++) { const k2 = (k + 1) % K; tri(A[k], A[k2], B[k2]); tri(A[k], B[k2], B[k]); }
      }
      if (!closed) for (const [idx, s] of [[0, secs[0]], [poly.length - 1, secs[secs.length - 1]]]) {
        const e1 = s.n1, e2 = v3.cross(s.t, e1), ring = poly[idx].map(function (q) { const w = v3.sub(q, s.p); return [v3.dot(w, e1), v3.dot(w, e2)]; });
        let ar = 0; for (let i = 0; i < K; i++) { const p = ring[i], q = ring[(i + 1) % K]; ar += p[0] * q[1] - q[0] * p[1]; }
        const order = ar > 0 ? ring : ring.slice().reverse(), map = ar > 0 ? poly[idx] : poly[idx].slice().reverse(), tr = triangulate([order]);
        for (let j = 0; j < tr.length; j += 3) tri(map[tr[j]], map[tr[j + 1]], map[tr[j + 2]]);
      }
      (isConv ? T.conv : T.conc).push(soupToMesh(dst));      // one closed tool per edge run (they may overlap each other)
    }
    return T;
  }
  // the triangles tris (one flat face) swept along n from offset `from` to offset `to`: a closed prism
  function facePrism(mesh, tris, n, from, to) {
    const P = mesh.positions, I = mesh.indices, set = Array.from(new Set(tris)), nv = P.length / 3, cnt = new Map(), map = new Map(), X = [], T = [];
    const vid = function (v) {                               // bottom copy = 2k, top copy = 2k + 1
      let k = map.get(v);
      if (k === undefined) { k = X.length / 6; map.set(v, k); for (const s of [from, to]) X.push(P[3 * v] + n[0] * s, P[3 * v + 1] + n[1] * s, P[3 * v + 2] + n[2] * s); }
      return k;
    };
    for (const t of set) for (let c = 0; c < 3; c++) { const x = I[3 * t + c], y = I[3 * t + (c + 1) % 3], k = x < y ? x * nv + y : y * nv + x; cnt.set(k, (cnt.get(k) || 0) + 1); }
    for (const t of set) {
      const a = vid(I[3 * t]), b = vid(I[3 * t + 1]), c = vid(I[3 * t + 2]);
      T.push(2 * a + 1, 2 * b + 1, 2 * c + 1, 2 * a, 2 * c, 2 * b);
      const v = [I[3 * t], I[3 * t + 1], I[3 * t + 2]];
      for (let e = 0; e < 3; e++) {
        const x = v[e], y = v[(e + 1) % 3];
        if (cnt.get(x < y ? x * nv + y : y * nv + x) !== 1) continue;
        const X0 = vid(x), Y0 = vid(y);
        T.push(2 * X0, 2 * Y0, 2 * Y0 + 1, 2 * X0, 2 * Y0 + 1, 2 * X0 + 1);
      }
    }
    const out = { positions: new Float32Array(X), indices: new Uint32Array(T) };
    if (to < from) for (let t = 0; t < T.length; t += 3) { const x = out.indices[t + 1]; out.indices[t + 1] = out.indices[t + 2]; out.indices[t + 2] = x; }
    return out;
  }
  // hollow out a closed mesh: walls of thickness t inwards, the triangles in `open` removed (those faces become openings)
  function shellMesh(mesh, open, t) {
    const P = mesh.positions, I = mesh.indices, nv = P.length / 3, nt = I.length / 3, keep = [];
    for (let i = 0; i < nt; i++) if (!open.has(i)) keep.push(i);
    const N = [];
    for (let i = 0; i < nt; i++) N.push(triN(P, I, i));
    const vn = [];
    for (let i = 0; i < nv; i++) vn.push([]);
    for (const i of keep) for (let c = 0; c < 3; c++) vn[I[3 * i + c]].push(N[i]);
    const Q = new Float32Array(P.length);
    for (let v = 0; v < nv; v++) {
      const reps = [];
      for (const n of vn[v]) { if (!reps.some(function (r) { return v3.dot(r, n) > 0.9995; })) reps.push(n); }
      const p = vtx(P, v);
      if (!reps.length) { Q[3 * v] = p[0]; Q[3 * v + 1] = p[1]; Q[3 * v + 2] = p[2]; continue; }
      // least squares: the point that is t behind every face plane around it (pseudo-inverse keeps free directions still)
      const A = [0, 0, 0, 0, 0, 0], b = [0, 0, 0];
      for (const n of reps) { A[0] += n[0] * n[0]; A[1] += n[0] * n[1]; A[2] += n[0] * n[2]; A[3] += n[1] * n[1]; A[4] += n[1] * n[2]; A[5] += n[2] * n[2]; b[0] -= n[0] * t; b[1] -= n[1] * t; b[2] -= n[2] * t; }
      const E = eig3(A), d = [0, 0, 0], top = Math.max(E.val[0], E.val[1], E.val[2]);
      for (let k = 0; k < 3; k++) { if (E.val[k] < 1e-6 * top) continue; const e = E.vec[k], s = (e[0] * b[0] + e[1] * b[1] + e[2] * b[2]) / E.val[k]; d[0] += e[0] * s; d[1] += e[1] * s; d[2] += e[2] * s; }
      Q[3 * v] = p[0] + d[0]; Q[3 * v + 1] = p[1] + d[1]; Q[3 * v + 2] = p[2] + d[2];
    }
    // outer vertices keep their numbers, inner copies are nv + v: the result is closed exactly where the input was
    const X = new Float32Array(2 * P.length); X.set(P); X.set(Q, P.length);
    const T = [], cnt = new Map();
    for (const i of keep) {
      const a = I[3 * i], b = I[3 * i + 1], c = I[3 * i + 2];
      T.push(a, b, c, nv + a, nv + c, nv + b);
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = x < y ? x * nv + y : y * nv + x; cnt.set(k, (cnt.get(k) || 0) + 1); }
    }
    for (const i of keep) {
      const v = [I[3 * i], I[3 * i + 1], I[3 * i + 2]];
      for (let c = 0; c < 3; c++) {
        const x = v[c], y = v[(c + 1) % 3];
        if (cnt.get(x < y ? x * nv + y : y * nv + x) !== 1) continue;
        T.push(y, x, nv + x, y, nv + x, nv + y);
      }
    }
    return { positions: X, indices: new Uint32Array(T) };
  }
  // Put flat faces onto the plane (nT, dT) by moving their vertices: the faces next to them stretch along their own
  // planes (so side walls stay flat, drafted or not), and rounds that run tangentially off the faces travel with them.
  // f = features(mesh); sel = region numbers. Throws if a triangle would turn over (moved too far).
  function replaceFaceVerts(mesh, f, sel, nT, dT) {
    const P = mesh.positions, I = mesh.indices, nt = I.length / 3, nv = P.length / 3, R = f.regions, reg = f.reg;
    const S = new Set(sel), adj = edgeAdjacency(P, I, nv, null).adj, cosT = Math.cos(12 * Math.PI / 180), N = [];
    for (let t = 0; t < nt; t++) N.push(triN(P, I, t));
    for (let grow = true; grow;) {                            // rounds joined smoothly to the moving faces come along
      grow = false;
      for (let h = 0; h < 3 * nt; h++) {
        const o = adj[h]; if (o < 0) continue;
        const r1 = reg[(h / 3) | 0], r2 = reg[(o / 3) | 0];
        if (S.has(r1) && !S.has(r2) && R[r2].type !== 'plane' && v3.dot(N[(h / 3) | 0], N[(o / 3) | 0]) > cosT) { S.add(r2); grow = true; }
      }
    }
    const nF = R[sel[0]].n, dF = R[sel[0]].d, inS = new Uint8Array(nv), around = [], minA = 0.02 * R[sel[0]].area;   // tiny flat bits count as curved
    for (let v = 0; v < nv; v++) around.push(null);
    for (let t = 0; t < nt; t++) { const r = reg[t]; for (let c = 0; c < 3; c++) { const v = I[3 * t + c]; if (S.has(r)) inS[v] = 1; else { if (!around[v]) around[v] = new Set(); around[v].add(r); } } }
    const Q = Float32Array.from(P);
    for (let v = 0; v < nv; v++) {
      if (!inS[v]) continue;
      const planes = [];
      let curved = false;
      if (around[v]) around[v].forEach(function (r) { if (R[r].type === 'plane' && R[r].area >= minA) { if (!planes.some(function (q) { return Math.abs(v3.dot(q, R[r].n)) > 0.999; })) planes.push(R[r].n); } else curved = true; });
      let dir = nF;
      if (planes.length === 1 && !curved) { const A = planes[0]; dir = v3.sub(nF, v3.mul(A, v3.dot(nF, A))); }
      else if (planes.length >= 2) dir = v3.cross(planes[0], planes[1]);
      const p = vtx(P, v), den = v3.dot(nT, dir), p0 = v3.sub(p, v3.mul(nF, v3.dot(nF, p) - dF));   // rounds move as the face spot below them does
      if (Math.hypot(dir[0], dir[1], dir[2]) < 1e-9 || Math.abs(den) < 1e-9) throw new Error('stuck');
      const t = (dT - v3.dot(nT, p0)) / den;
      Q[3 * v] = p[0] + dir[0] * t; Q[3 * v + 1] = p[1] + dir[1] * t; Q[3 * v + 2] = p[2] + dir[2] * t;
    }
    for (let t = 0; t < nt; t++) {                            // nothing may turn over
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const n2 = v3.cross([Q[b] - Q[a], Q[b + 1] - Q[a + 1], Q[b + 2] - Q[a + 2]], [Q[c] - Q[a], Q[c + 1] - Q[a + 1], Q[c + 2] - Q[a + 2]]);
      if (v3.dot(n2, N[t]) < 0) throw new Error('flip');
    }
    return { positions: Q, indices: Uint32Array.from(I) };
  }
  // Put a curved face (chamfer, fillet, any rounded patch) onto the plane (nT, dT) by moving its vertices: a vertex on a
  // flat neighbour slides inside that plane, one on a cylinder slides along its axis, the rest go straight to the plane.
  // The face flattens into the target plane and its neighbours stretch to meet it. Throws 'flip' / 'stuck'.
  function replaceCurvedVerts(mesh, f, r, nT, dT) {
    const P = mesh.positions, I = mesh.indices, nt = I.length / 3, nv = P.length / 3, R = f.regions, reg = f.reg;
    const inS = new Uint8Array(nv), around = [], N = [];
    let bb = 0;
    for (let i = 0; i < P.length; i++) bb = Math.max(bb, Math.abs(P[i]));
    const tol = 1e-6 * (1 + bb);
    for (let v = 0; v < nv; v++) around.push(null);
    for (let t = 0; t < nt; t++) {
      N.push(triN(P, I, t));
      for (let c = 0; c < 3; c++) { const v = I[3 * t + c]; if (reg[t] === r) inS[v] = 1; else { if (!around[v]) around[v] = new Set(); around[v].add(reg[t]); } }
    }
    const Q = Float32Array.from(P);
    for (let v = 0; v < nv; v++) {
      if (!inS[v]) continue;
      const p = vtx(P, v), off = dT - v3.dot(nT, p);
      if (Math.abs(off) < tol) continue;                       // already on the target plane
      const planes = [], axes = [];
      if (around[v]) around[v].forEach(function (q) {
        const Rq = R[q];
        if (Rq.type === 'plane') { if (!planes.some(function (n) { return Math.abs(v3.dot(n, Rq.n)) > 0.999; })) planes.push(Rq.n); }
        else if (Rq.type === 'cyl' && Rq.axis) axes.push(v3.norm(Rq.axis));
      });
      let dir = nT;
      if (planes.length >= 2) dir = v3.cross(planes[0], planes[1]);
      else if (planes.length === 1 && axes.length) { const A = planes[0]; dir = v3.sub(axes[0], v3.mul(A, v3.dot(axes[0], A))); }
      else if (planes.length === 1) { const A = planes[0]; dir = v3.sub(nT, v3.mul(A, v3.dot(nT, A))); }
      else if (axes.length) dir = axes[0];
      let den = v3.dot(nT, dir);
      if (Math.hypot(dir[0], dir[1], dir[2]) < 1e-9 || Math.abs(den) < 1e-6 * Math.hypot(dir[0], dir[1], dir[2])) { dir = nT; den = 1; }
      const t = off / den;
      Q[3 * v] = p[0] + dir[0] * t; Q[3 * v + 1] = p[1] + dir[1] * t; Q[3 * v + 2] = p[2] + dir[2] * t;
    }
    for (let t = 0; t < nt; t++) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const n2 = v3.cross([Q[b] - Q[a], Q[b + 1] - Q[a + 1], Q[b + 2] - Q[a + 2]], [Q[c] - Q[a], Q[c + 1] - Q[a + 1], Q[c + 2] - Q[a + 2]]);
      if (reg[t] === r) continue;                              // the face itself may fold flat
      if (v3.dot(n2, N[t]) < 0) throw new Error('flip');
    }
    // the face may lie flat now, but must not face the other way
    const keep = [];
    for (let t = 0; t < nt; t++) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      if (reg[t] === r) {
        const n2 = v3.cross([Q[b] - Q[a], Q[b + 1] - Q[a + 1], Q[b + 2] - Q[a + 2]], [Q[c] - Q[a], Q[c + 1] - Q[a + 1], Q[c + 2] - Q[a + 2]]);
        if (v3.dot(n2, nT) * Math.sign(v3.dot(N[t], nT) || 1) < 0) throw new Error('flip');
      }
      keep.push(I[3 * t], I[3 * t + 1], I[3 * t + 2]);
    }
    return { positions: Q, indices: Uint32Array.from(keep) };
  }
  // move every vertex of a cylindrical face radially by d (+ = outwards from the axis)
  function moveCylFace(mesh, tris, axis, c, d) {
    const P = Float32Array.from(mesh.positions), I = mesh.indices, done = new Set();
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const v = I[3 * t + k]; if (done.has(v)) continue; done.add(v);
      const w = [P[3 * v] - c[0], P[3 * v + 1] - c[1], P[3 * v + 2] - c[2]], h = v3.dot(w, axis), r = v3.sub(w, v3.mul(axis, h)), rl = Math.hypot(r[0], r[1], r[2]);
      if (rl < 1e-12) continue;
      if (rl + d <= 0) throw new Error('radius');
      for (let k2 = 0; k2 < 3; k2++) P[3 * v + k2] += r[k2] / rl * d;
    }
    return { positions: P, indices: Uint32Array.from(I) };
  }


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

  // ---------- BVH + ray casting ----------
  function buildBVH(P, I) {
    const nt = I.length / 3;
    const tb = new Float32Array(nt * 6), cen = new Float32Array(nt * 3);
    for (let t = 0; t < nt; t++) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      for (let k = 0; k < 3; k++) {
        const x = P[a + k], y = P[b + k], z = P[c + k];
        const mn = Math.min(x, y, z), mx = Math.max(x, y, z);
        tb[6 * t + k] = mn; tb[6 * t + 3 + k] = mx; cen[3 * t + k] = (mn + mx) / 2;
      }
    }
    const order = new Uint32Array(nt);
    for (let i = 0; i < nt; i++) order[i] = i;
    let cap = Math.max(64, nt >> 1);
    let nb = new Float32Array(cap * 6), nl = new Int32Array(cap * 2);
    let count = 1;
    const stack = [0, 0, nt];
    const bmn = [0, 0, 0], bmx = [0, 0, 0], cmn = [0, 0, 0], cmx = [0, 0, 0];
    while (stack.length) {
      const end = stack.pop(), start = stack.pop(), node = stack.pop();
      for (let k = 0; k < 3; k++) { bmn[k] = cmn[k] = Infinity; bmx[k] = cmx[k] = -Infinity; }
      for (let i = start; i < end; i++) {
        const t = order[i];
        for (let k = 0; k < 3; k++) {
          const lo = tb[6 * t + k], hi = tb[6 * t + 3 + k], c = cen[3 * t + k];
          if (lo < bmn[k]) bmn[k] = lo; if (hi > bmx[k]) bmx[k] = hi;
          if (c < cmn[k]) cmn[k] = c; if (c > cmx[k]) cmx[k] = c;
        }
      }
      for (let k = 0; k < 3; k++) { nb[6 * node + k] = bmn[k]; nb[6 * node + 3 + k] = bmx[k]; }
      const n = end - start;
      let axis = 0;
      if (cmx[1] - cmn[1] > cmx[axis] - cmn[axis]) axis = 1;
      if (cmx[2] - cmn[2] > cmx[axis] - cmn[axis]) axis = 2;
      if (n <= 4 || !(cmx[axis] - cmn[axis] > 0)) { nl[2 * node] = -(start + 1); nl[2 * node + 1] = n; continue; }
      const mid = (cmn[axis] + cmx[axis]) / 2;
      let i = start, j = end - 1;
      while (i <= j) {
        if (cen[3 * order[i] + axis] < mid) i++;
        else { const tmp = order[i]; order[i] = order[j]; order[j] = tmp; j--; }
      }
      let m = i;
      if (m === start || m === end) m = (start + end) >> 1;
      if (count + 2 > cap) {
        cap *= 2;
        const nb2 = new Float32Array(cap * 6); nb2.set(nb); nb = nb2;
        const nl2 = new Int32Array(cap * 2); nl2.set(nl); nl = nl2;
      }
      const l = count++, r = count++;
      nl[2 * node] = l; nl[2 * node + 1] = r;
      stack.push(l, start, m, r, m, end);
    }
    return { nb: nb, nl: nl, order: order, P: P, I: I };
  }

  let hitT = 0, hitTri = -1;
  const rstack = [];
  // Closest (or any) hit with tmin < t < tmax. Result in hitT / hitTri.
  function rayCast(bvh, ox, oy, oz, dx, dy, dz, tmin, tmax, skip, any) {
    const nb = bvh.nb, nl = bvh.nl, order = bvh.order, P = bvh.P, I = bvh.I;
    const ix = 1 / (dx === 0 ? 1e-300 : dx), iy = 1 / (dy === 0 ? 1e-300 : dy), iz = 1 / (dz === 0 ? 1e-300 : dz);
    hitTri = -1;
    let best = tmax;
    rstack.length = 0; rstack.push(0);
    while (rstack.length) {
      const node = rstack.pop(), o6 = 6 * node;
      let t0 = (nb[o6] - ox) * ix, t1 = (nb[o6 + 3] - ox) * ix, tn, tf;
      if (t0 > t1) { tn = t1; tf = t0; } else { tn = t0; tf = t1; }
      t0 = (nb[o6 + 1] - oy) * iy; t1 = (nb[o6 + 4] - oy) * iy;
      if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
      if (t0 > tn) tn = t0; if (t1 < tf) tf = t1;
      t0 = (nb[o6 + 2] - oz) * iz; t1 = (nb[o6 + 5] - oz) * iz;
      if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
      if (t0 > tn) tn = t0; if (t1 < tf) tf = t1;
      if (!(tn <= tf) || tf < tmin || tn > best) continue;
      const l = nl[2 * node];
      if (l >= 0) { rstack.push(l, nl[2 * node + 1]); continue; }
      const s = -l - 1, e = s + nl[2 * node + 1];
      for (let i = s; i < e; i++) {
        const tri = order[i];
        if (tri === skip) continue;
        const a = 3 * I[3 * tri], b = 3 * I[3 * tri + 1], c = 3 * I[3 * tri + 2];
        const ax = P[a], ay = P[a + 1], az = P[a + 2];
        const e1x = P[b] - ax, e1y = P[b + 1] - ay, e1z = P[b + 2] - az;
        const e2x = P[c] - ax, e2y = P[c + 1] - ay, e2z = P[c + 2] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det === 0) continue;
        const inv = 1 / det;
        const tx = ox - ax, ty = oy - ay, tz = oz - az;
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (!(u >= 0 && u <= 1)) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (!(v >= 0 && u + v <= 1)) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t > tmin && t < best) {
          best = t; hitTri = tri;
          if (any) { hitT = t; return true; }
        }
      }
    }
    hitT = best;
    return hitTri >= 0;
  }
  function raycast(bvh, o, d, tmin, tmax, skip) {
    if (rayCast(bvh, o[0], o[1], o[2], d[0], d[1], d[2], tmin, tmax, skip === undefined ? -1 : skip, false)) return { t: hitT, tri: hitTri };
    return null;
  }
  // Is the point inside a closed mesh? (majority vote over 3 ray directions)
  function inside(bvh, x, y, z) {
    const dirs = [[0.577, 0.613, 0.539], [-0.71, 0.33, 0.62], [0.21, -0.87, -0.44]];
    let votes = 0;
    for (const d of dirs) {
      let n = 0, t = 0;
      for (let k = 0; k < 10000; k++) {
        if (!rayCast(bvh, x, y, z, d[0], d[1], d[2], t, Infinity, -1, false)) break;
        n++; t = hitT * (1 + 1e-9) + 1e-9;
      }
      if (n & 1) votes++;
    }
    return votes >= 2;
  }

  // ---------- tooling analysis: draft / undercut along a pull direction ----------
  // classes: 0 = released by the +dir half, 1 = released by the -dir half, 2 = draft below minimum, 3 = undercut
  // r = [t0, t1): only that range of triangles (one part of a job split over several workers, see undercutMerge)
  function undercut(mesh, dir, minDraftDeg, progress, r) {
    const P = mesh.positions, I = mesh.indices, nt = I.length / 3;
    const bvh = buildBVH(P, I), t0 = r ? r[0] : 0, t1 = r ? r[1] : nt;
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
    const nb = bvh.nb;
    const diag = Math.hypot(nb[3] - nb[0], nb[4] - nb[1], nb[5] - nb[2]) || 1;
    const eps = diag * 1e-6;
    const sinMin = Math.sin(Math.max(0, minDraftDeg) * Math.PI / 180);
    const classes = new Uint8Array(r ? t1 - t0 : nt), half = r ? new Float64Array(t1 - t0) : null;
    const area = [0, 0, 0, 0];
    for (let t = t0; t < t1; t++) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!(l > 0)) continue;
      nx /= l; ny /= l; nz /= l;
      const nd = nx * dx + ny * dy + nz * dz;
      const s = nd >= 0 ? 1 : -1;
      const cx = (P[a] + P[b] + P[c]) / 3 + nx * eps, cy = (P[a + 1] + P[b + 1] + P[c + 1]) / 3 + ny * eps, cz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3 + nz * eps;
      let cls;
      if (rayCast(bvh, cx, cy, cz, s * dx, s * dy, s * dz, 0, Infinity, t, true)) cls = 3;
      else if (Math.abs(nd) < sinMin) cls = 2;
      else cls = s > 0 ? 0 : 1;
      classes[t - t0] = cls; area[cls] += l / 2;
      if (half) half[t - t0] = l / 2;
      if (progress && (t & 32767) === 0) progress((t - t0) / (t1 - t0));
    }
    return r ? { classes: classes, half: half, r: r } : { classes: classes, area: area };
  }
  // parts (in any order) -> the same result as one undercut() over all triangles (areas added in triangle order)
  function undercutMerge(parts, nt) {
    const classes = new Uint8Array(nt), area = [0, 0, 0, 0];
    parts = parts.slice().sort(function (p, q) { return p.r[0] - q.r[0]; });
    for (const p of parts) {
      classes.set(p.classes, p.r[0]);
      for (let i = 0; i < p.classes.length; i++) if (p.half[i] > 0) area[p.classes[i]] += p.half[i];
    }
    return { classes: classes, area: area };
  }

  // ---------- collision between two meshes ----------
  function segTri(P, p, q, T, a, b, c) {
    const dx = P[q] - P[p], dy = P[q + 1] - P[p + 1], dz = P[q + 2] - P[p + 2];
    const e1x = T[b] - T[a], e1y = T[b + 1] - T[a + 1], e1z = T[b + 2] - T[a + 2];
    const e2x = T[c] - T[a], e2y = T[c + 1] - T[a + 1], e2z = T[c + 2] - T[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    const sc = (e1x * e1x + e1y * e1y + e1z * e1z) * (e2x * e2x + e2y * e2y + e2z * e2z) * (dx * dx + dy * dy + dz * dz);
    if (det * det <= 1e-18 * sc) return false;
    const inv = 1 / det, E = 1e-7;
    const tx = P[p] - T[a], ty = P[p + 1] - T[a + 1], tz = P[p + 2] - T[a + 2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (!(u >= -E && u <= 1 + E)) return false;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (!(v >= -E && u + v <= 1 + E)) return false;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t > E && t < 1 - E;
  }
  // r = [t0, t1): only that range of A's triangles, and no containment test (see collideMerge / collideContain)
  function collide(A, B, r, prog) {
    const PA = A.positions, IA = A.indices, PB = B.positions, IB = B.indices;
    const ntA = IA.length / 3, ntB = IB.length / 3, t0 = r ? r[0] : 0, t1 = r ? r[1] : ntA;
    const bvh = buildBVH(PB, IB);
    const nb = bvh.nb, nl = bvh.nl, order = bvh.order;
    const flagsA = new Uint8Array(ntA), flagsB = new Uint8Array(ntB);
    let pairs = 0;
    const st = [];
    for (let t = t0; t < t1; t++) {
      if (prog && (t & 16383) === 0) prog(0.2 + 0.8 * (t - t0) / (t1 - t0));
      const a0 = 3 * IA[3 * t], a1 = 3 * IA[3 * t + 1], a2 = 3 * IA[3 * t + 2];
      const x0 = Math.min(PA[a0], PA[a1], PA[a2]), x1 = Math.max(PA[a0], PA[a1], PA[a2]);
      const y0 = Math.min(PA[a0 + 1], PA[a1 + 1], PA[a2 + 1]), y1 = Math.max(PA[a0 + 1], PA[a1 + 1], PA[a2 + 1]);
      const z0 = Math.min(PA[a0 + 2], PA[a1 + 2], PA[a2 + 2]), z1 = Math.max(PA[a0 + 2], PA[a1 + 2], PA[a2 + 2]);
      st.length = 0; st.push(0);
      while (st.length) {
        const node = st.pop(), o = 6 * node;
        if (x1 < nb[o] || x0 > nb[o + 3] || y1 < nb[o + 1] || y0 > nb[o + 4] || z1 < nb[o + 2] || z0 > nb[o + 5]) continue;
        const l = nl[2 * node];
        if (l >= 0) { st.push(l, nl[2 * node + 1]); continue; }
        const s = -l - 1, e = s + nl[2 * node + 1];
        for (let i = s; i < e; i++) {
          const tb = order[i];
          const b0 = 3 * IB[3 * tb], b1 = 3 * IB[3 * tb + 1], b2 = 3 * IB[3 * tb + 2];
          if (segTri(PA, a0, a1, PB, b0, b1, b2) || segTri(PA, a1, a2, PB, b0, b1, b2) || segTri(PA, a2, a0, PB, b0, b1, b2) ||
              segTri(PB, b0, b1, PA, a0, a1, a2) || segTri(PB, b1, b2, PA, a0, a1, a2) || segTri(PB, b2, b0, PA, a0, a1, a2)) {
            flagsA[t] = 1; flagsB[tb] = 1; pairs++;
          }
        }
      }
    }
    if (r) return { flagsA: flagsA, flagsB: flagsB, pairs: pairs, r: r };
    return { flagsA: flagsA, flagsB: flagsB, pairs: pairs, contain: pairs === 0 ? collideContain(A, B, bvh) : 0 };
  }
  // 1: A inside B, 2: B inside A (only asked when no triangles cross)
  function collideContain(A, B, bvhB) {
    const PA = A.positions, IA = A.indices, PB = B.positions, IB = B.indices;
    if (!IA.length || !IB.length) return 0;
    const va = 3 * IA[0], vb = 3 * IB[0];
    if (inside(bvhB || buildBVH(PB, IB), PA[va], PA[va + 1], PA[va + 2])) return 1;
    if (inside(buildBVH(PA, IA), PB[vb], PB[vb + 1], PB[vb + 2])) return 2;
    return 0;
  }
  function collideMerge(parts) {
    const fa = parts[0].flagsA, fb = parts[0].flagsB;
    let pairs = 0;
    for (const p of parts) {
      pairs += p.pairs;
      if (p.flagsA !== fa) for (let i = p.r[0]; i < p.r[1]; i++) if (p.flagsA[i]) fa[i] = 1;
      if (p.flagsB !== fb) for (let i = 0; i < fb.length; i++) if (p.flagsB[i]) fb[i] = 1;
    }
    return { flagsA: fa, flagsB: fb, pairs: pairs, contain: 0 };
  }

  // ---------- mesh statistics ----------
  function stats(P, I) {
    let area = 0, vol = 0, sx = 0, sy = 0, sz = 0, px = 0, py = 0, pz = 0;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    const ox = (mn[0] + mx[0]) / 2, oy = (mn[1] + mx[1]) / 2, oz = (mn[2] + mx[2]) / 2;
    for (let t = 0; t < I.length; t += 3) {
      const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
      const ax = P[a] - ox, ay = P[a + 1] - oy, az = P[a + 2] - oz;
      const bx = P[b] - ox, by = P[b + 1] - oy, bz = P[b + 2] - oz;
      const cx = P[c] - ox, cy = P[c + 1] - oy, cz = P[c + 2] - oz;
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const at = Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
      const v = (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
      area += at; vol += v;
      // centroid of the tetrahedron (box centre, a, b, c), and of the triangle
      sx += v * (ax + bx + cx) / 4; sy += v * (ay + by + cy) / 4; sz += v * (az + bz + cz) / 4;
      px += at * (ax + bx + cx) / 3; py += at * (ay + by + cy) / 3; pz += at * (az + bz + cz) / 3;
    }
    // centre of mass of the enclosed volume; a surface that encloses (almost) nothing falls back to the centre of its area
    let cen = [ox, oy, oz], solid = area > 0 && Math.abs(vol) > 1e-9 * Math.pow(area, 1.5);
    if (solid) {
      cen = [ox + sx / vol, oy + sy / vol, oz + sz / vol];
      for (let k = 0; k < 3; k++) if (!(cen[k] >= mn[k] && cen[k] <= mx[k])) solid = false;
    }
    if (!solid && area > 0) cen = [ox + px / area, oy + py / area, oz + pz / area];
    return { area: area, volume: Math.abs(vol), min: mn, max: mx, centroid: cen, solid: solid };
  }
  function topology(I, nv) {
    const n = I.length, keys = new Float64Array(n);
    for (let t = 0; t < n; t += 3) {
      for (let c = 0; c < 3; c++) {
        const a = I[t + c], b = I[t + (c + 1) % 3];
        keys[t + c] = a < b ? a * nv + b : b * nv + a;
      }
    }
    keys.sort();
    let border = 0, nonManifold = 0, i = 0;
    while (i < n) {
      let j = i + 1;
      while (j < n && keys[j] === keys[i]) j++;
      if (j - i === 1) border++; else if (j - i > 2) nonManifold++;
      i = j;
    }
    return { border: border, nonManifold: nonManifold };
  }


  // ---------- closest point on a mesh ----------
  let cpD2 = 0, cpX = 0, cpY = 0, cpZ = 0, cpTri = -1;
  const cstack = [];
  function closest(bvh, x, y, z, maxD2) {
    const nb = bvh.nb, nl = bvh.nl, order = bvh.order, P = bvh.P, I = bvh.I;
    let best = maxD2; cpTri = -1;
    cstack.length = 0; cstack.push(0);
    while (cstack.length) {
      const node = cstack.pop(), o = 6 * node;
      const ex = x < nb[o] ? nb[o] - x : x > nb[o + 3] ? x - nb[o + 3] : 0;
      const ey = y < nb[o + 1] ? nb[o + 1] - y : y > nb[o + 4] ? y - nb[o + 4] : 0;
      const ez = z < nb[o + 2] ? nb[o + 2] - z : z > nb[o + 5] ? z - nb[o + 5] : 0;
      if (ex * ex + ey * ey + ez * ez >= best) continue;
      const l = nl[2 * node];
      if (l >= 0) {
        // visit the child whose box centre is nearer last-pushed (popped first)
        const r = nl[2 * node + 1], a = 6 * l, b = 6 * r;
        const da = Math.abs((nb[a] + nb[a + 3]) / 2 - x) + Math.abs((nb[a + 1] + nb[a + 4]) / 2 - y) + Math.abs((nb[a + 2] + nb[a + 5]) / 2 - z);
        const db = Math.abs((nb[b] + nb[b + 3]) / 2 - x) + Math.abs((nb[b + 1] + nb[b + 4]) / 2 - y) + Math.abs((nb[b + 2] + nb[b + 5]) / 2 - z);
        if (da < db) cstack.push(r, l); else cstack.push(l, r);
        continue;
      }
      const s = -l - 1, e = s + nl[2 * node + 1];
      for (let i = s; i < e; i++) {
        const tri = order[i];
        const a = 3 * I[3 * tri], b = 3 * I[3 * tri + 1], c = 3 * I[3 * tri + 2];
        const ax = P[a], ay = P[a + 1], az = P[a + 2];
        const abx = P[b] - ax, aby = P[b + 1] - ay, abz = P[b + 2] - az;
        const acx = P[c] - ax, acy = P[c + 1] - ay, acz = P[c + 2] - az;
        const apx = x - ax, apy = y - ay, apz = z - az;
        const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
        let v, w;
        if (d1 <= 0 && d2 <= 0) { v = 0; w = 0; }
        else {
          const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz;
          const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
          if (d3 >= 0 && d4 <= d3) { v = 1; w = 0; }
          else {
            const vc = d1 * d4 - d3 * d2;
            if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); w = 0; }
            else {
              const cx = apx - acx, cy = apy - acy, cz = apz - acz;
              const d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz;
              if (d6 >= 0 && d5 <= d6) { v = 0; w = 1; }
              else {
                const vb = d5 * d2 - d1 * d6;
                if (vb <= 0 && d2 >= 0 && d6 <= 0) { v = 0; w = d2 / (d2 - d6); }
                else {
                  const va = d3 * d6 - d5 * d4;
                  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); v = 1 - w; }
                  else { const den = 1 / (va + vb + vc); v = vb * den; w = vc * den; }
                }
              }
            }
          }
        }
        const qx = ax + abx * v + acx * w, qy = ay + aby * v + acy * w, qz = az + abz * v + acz * w;
        const dd = (x - qx) * (x - qx) + (y - qy) * (y - qy) + (z - qz) * (z - qz);
        if (dd < best) { best = dd; cpTri = tri; cpX = qx; cpY = qy; cpZ = qz; }
      }
    }
    cpD2 = best;
    return cpTri >= 0;
  }

  // Signed distance from every vertex of B to the surface of A (+ = outside A).
  // r = [v0, v1): only that range of B's vertices (returns {dist, r}; deviationMerge makes the full result)
  function deviation(B, A, progress, r) {
    const PB = B.positions, nv = PB.length / 3, PA = A.positions, IA = A.indices;
    const bvh = buildBVH(PA, IA), v0 = r ? r[0] : 0, v1 = r ? r[1] : nv;
    const dist = r ? new Float64Array(v1 - v0) : new Float32Array(nv);
    let mn = Infinity, mx = -Infinity, sumAbs = 0, sum2 = 0;
    for (let i = v0; i < v1; i++) {
      const x = PB[3 * i], y = PB[3 * i + 1], z = PB[3 * i + 2];
      closest(bvh, x, y, z, Infinity);
      let d = Math.sqrt(cpD2);
      const a = 3 * IA[3 * cpTri], b = 3 * IA[3 * cpTri + 1], c = 3 * IA[3 * cpTri + 2];
      const ux = PA[b] - PA[a], uy = PA[b + 1] - PA[a + 1], uz = PA[b + 2] - PA[a + 2];
      const wx = PA[c] - PA[a], wy = PA[c + 1] - PA[a + 1], wz = PA[c + 2] - PA[a + 2];
      if ((uy * wz - uz * wy) * (x - cpX) + (uz * wx - ux * wz) * (y - cpY) + (ux * wy - uy * wx) * (z - cpZ) < 0) d = -d;
      dist[i - v0] = d;
      if (r) { if (progress && (i & 16383) === 0) progress((i - v0) / (v1 - v0)); continue; }
      if (d < mn) mn = d; if (d > mx) mx = d;
      sumAbs += Math.abs(d); sum2 += d * d;
      if (progress && (i & 16383) === 0) progress(i / nv);
    }
    if (r) return { dist: dist, r: r };
    return { dist: dist, min: mn, max: mx, meanAbs: sumAbs / (nv || 1), rms: Math.sqrt(sum2 / (nv || 1)) };
  }
  // parts (full precision distances) -> the same numbers as one deviation() over all vertices (sums in vertex order)
  function deviationMerge(parts, nv) {
    const dist = new Float32Array(nv);
    let mn = Infinity, mx = -Infinity, sumAbs = 0, sum2 = 0;
    parts = parts.slice().sort(function (p, q) { return p.r[0] - q.r[0]; });
    for (const p of parts) {
      const D = p.dist, o = p.r[0];
      for (let i = 0; i < D.length; i++) { const d = D[i]; dist[o + i] = d; if (d < mn) mn = d; if (d > mx) mx = d; sumAbs += Math.abs(d); sum2 += d * d; }
    }
    return { dist: dist, min: mn, max: mx, meanAbs: sumAbs / (nv || 1), rms: Math.sqrt(sum2 / (nv || 1)) };
  }

  // Best rigid transform (rotation + translation) taking src points onto dst points (Horn's quaternion method).
  function rigidFit(src, dst) {
    const n = Math.min(src.length, dst.length);
    const cs = [0, 0, 0], cd = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { cs[k] += src[i][k] / n; cd[k] += dst[i][k] / n; }
    const S = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r * 3 + c] += (src[i][r] - cs[r]) * (dst[i][c] - cd[c]);
    const Sxx = S[0], Sxy = S[1], Sxz = S[2], Syx = S[3], Syy = S[4], Syz = S[5], Szx = S[6], Szy = S[7], Szz = S[8];
    const A = [[Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx], [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
      [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy], [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz]];
    const Vv = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    for (let sweep = 0; sweep < 60; sweep++) {
      let off = 0;
      for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += A[p][q] * A[p][q];
      if (off < 1e-30) break;
      for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 4; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
        for (let k = 0; k < 4; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
        for (let k = 0; k < 4; k++) { const vkp = Vv[k][p], vkq = Vv[k][q]; Vv[k][p] = c * vkp - s * vkq; Vv[k][q] = s * vkp + c * vkq; }
      }
    }
    let bi = 0;
    for (let k = 1; k < 4; k++) if (A[k][k] > A[bi][bi]) bi = k;
    let w = Vv[0][bi], x = Vv[1][bi], y = Vv[2][bi], z = Vv[3][bi];
    const ql = Math.hypot(w, x, y, z) || 1; w /= ql; x /= ql; y /= ql; z /= ql;
    const R = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
    const t = [cd[0] - (R[0] * cs[0] + R[1] * cs[1] + R[2] * cs[2]), cd[1] - (R[3] * cs[0] + R[4] * cs[1] + R[5] * cs[2]), cd[2] - (R[6] * cs[0] + R[7] * cs[1] + R[8] * cs[2])];
    return [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, t[0], t[1], t[2], 1];
  }
  function mat4mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  // Iterative closest point in three stages (coarse to fine, trimming outliers harder each time).
  // Starts from the current pose of B, so a rough manual alignment is expected first. Returns the extra transform for B.
  function icp(B, A, iters, progress) {
    const PB = B.positions, nv = PB.length / 3;
    const bvh = buildBVH(A.positions, A.indices);
    const stages = [{ n: 1500, k: 3.0, it: 30 }, { n: 6000, k: 2.5, it: 40 }, { n: 12000, k: 2.0, it: 40 }];
    let T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rms = 0, done = 0, total = 0;
    for (const st of stages) total += st.it;
    for (const st of stages) {
      const step = Math.max(1, Math.floor(nv / st.n));
      let prev = Infinity;
      for (let it = 0; it < st.it; it++) {
        const src = [], dst = [], ds = [];
        for (let i = 0; i < nv; i += step) {
          const x0 = PB[3 * i], y0 = PB[3 * i + 1], z0 = PB[3 * i + 2];
          const x = T[0] * x0 + T[4] * y0 + T[8] * z0 + T[12], y = T[1] * x0 + T[5] * y0 + T[9] * z0 + T[13], z = T[2] * x0 + T[6] * y0 + T[10] * z0 + T[14];
          closest(bvh, x, y, z, Infinity);
          src.push([x, y, z]); dst.push([cpX, cpY, cpZ]); ds.push(Math.sqrt(cpD2));
        }
        const sorted = ds.slice().sort(function (a, b) { return a - b; });
        const lim = Math.max(sorted[Math.floor(sorted.length / 2)] * st.k, 1e-12);
        const s2 = [], d2 = [];
        let sum = 0;
        for (let k = 0; k < ds.length; k++) if (ds[k] <= lim) { s2.push(src[k]); d2.push(dst[k]); sum += ds[k] * ds[k]; }
        rms = Math.sqrt(sum / (s2.length || 1));
        if (s2.length < 3) break;
        T = mat4mul(rigidFit(s2, d2), T);
        if (progress) progress((done + it + 1) / total);
        if (Math.abs(prev - rms) < 1e-6 * (1e-9 + rms)) break;
        prev = rms;
      }
      done += st.it;
    }
    // final polish: point-to-plane steps (they do not stall when surfaces slide along each other)
    const PA = A.positions, IA = A.indices, step = Math.max(1, Math.floor(nv / 12000));
    let prevP = Infinity;
    for (let it = 0; it < 30; it++) {
      const rows = [], ds = [];
      let cx = 0, cy = 0, cz = 0, cnt = 0;
      for (let i = 0; i < nv; i += step) {
        const x0 = PB[3 * i], y0 = PB[3 * i + 1], z0 = PB[3 * i + 2];
        const x = T[0] * x0 + T[4] * y0 + T[8] * z0 + T[12], y = T[1] * x0 + T[5] * y0 + T[9] * z0 + T[13], z = T[2] * x0 + T[6] * y0 + T[10] * z0 + T[14];
        closest(bvh, x, y, z, Infinity);
        const a = 3 * IA[3 * cpTri], b = 3 * IA[3 * cpTri + 1], c = 3 * IA[3 * cpTri + 2];
        const ux = PA[b] - PA[a], uy = PA[b + 1] - PA[a + 1], uz = PA[b + 2] - PA[a + 2];
        const wx = PA[c] - PA[a], wy = PA[c + 1] - PA[a + 1], wz = PA[c + 2] - PA[a + 2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(nl > 0)) continue;
        nx /= nl; ny /= nl; nz /= nl;
        rows.push([x, y, z, nx, ny, nz, (cpX - x) * nx + (cpY - y) * ny + (cpZ - z) * nz]);
        ds.push(Math.sqrt(cpD2)); cx += x; cy += y; cz += z; cnt++;
      }
      if (cnt < 6) break;
      cx /= cnt; cy /= cnt; cz /= cnt;
      const sorted = ds.slice().sort(function (p, q) { return p - q; });
      const lim = Math.max(sorted[Math.floor(sorted.length / 2)] * 2.5, 1e-12);
      const N = [], rhs = [0, 0, 0, 0, 0, 0];
      for (let r = 0; r < 6; r++) N.push([0, 0, 0, 0, 0, 0]);
      let sum = 0, used = 0;
      for (let k = 0; k < rows.length; k++) {
        if (ds[k] > lim) continue;
        const q = rows[k], px = q[0] - cx, py = q[1] - cy, pz = q[2] - cz;
        const j = [py * q[5] - pz * q[4], pz * q[3] - px * q[5], px * q[4] - py * q[3], q[3], q[4], q[5]];
        for (let r = 0; r < 6; r++) { rhs[r] += j[r] * q[6]; for (let c = 0; c < 6; c++) N[r][c] += j[r] * j[c]; }
        sum += q[6] * q[6]; used++;
      }
      rms = Math.sqrt(sum / (used || 1));
      // solve N x = rhs (Gaussian elimination with pivoting, lightly damped)
      for (let r = 0; r < 6; r++) N[r][r] += 1e-9 * (1 + N[r][r]);
      let ok = true;
      for (let c = 0; c < 6 && ok; c++) {
        let piv = c;
        for (let r = c + 1; r < 6; r++) if (Math.abs(N[r][c]) > Math.abs(N[piv][c])) piv = r;
        if (Math.abs(N[piv][c]) < 1e-300) { ok = false; break; }
        const tmp = N[c]; N[c] = N[piv]; N[piv] = tmp; const tr = rhs[c]; rhs[c] = rhs[piv]; rhs[piv] = tr;
        for (let r = c + 1; r < 6; r++) { const f = N[r][c] / N[c][c]; for (let k = c; k < 6; k++) N[r][k] -= f * N[c][k]; rhs[r] -= f * rhs[c]; }
      }
      if (!ok) break;
      const xs = [0, 0, 0, 0, 0, 0];
      for (let r = 5; r >= 0; r--) { let v = rhs[r]; for (let k = r + 1; k < 6; k++) v -= N[r][k] * xs[k]; xs[r] = v / N[r][r]; }
      const ang = Math.sqrt(xs[0] * xs[0] + xs[1] * xs[1] + xs[2] * xs[2]);
      let Rm = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      if (ang > 1e-15) {
        const ax = xs[0] / ang, ay = xs[1] / ang, az = xs[2] / ang, c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
        Rm = [t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay, t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax, t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c];
      }
      // x' = R (x - c) + c + t
      const tx = cx + xs[3] - (Rm[0] * cx + Rm[1] * cy + Rm[2] * cz), ty = cy + xs[4] - (Rm[3] * cx + Rm[4] * cy + Rm[5] * cz), tz = cz + xs[5] - (Rm[6] * cx + Rm[7] * cy + Rm[8] * cz);
      T = mat4mul([Rm[0], Rm[3], Rm[6], 0, Rm[1], Rm[4], Rm[7], 0, Rm[2], Rm[5], Rm[8], 0, tx, ty, tz, 1], T);
      if (Math.abs(prevP - rms) < 1e-9 * (1e-9 + rms) || rms < 1e-12) break;
      prevP = rms;
    }
    return { matrix: T, rms: rms };
  }


  // ---------- advanced split ----------
  // opt.mode: 'vertex' (pieces sharing a vertex stay together), 'edge' (must share an edge),
  //           'shell' (closed shells that only touch are separated), 'concave' / 'crease' (also cut where the
  //           surface folds by opt.angle degrees or more; 'concave' cuts inward folds only).
  function labelsToBodies(P, I, label, ncomp, opt) {
    const nv = P.length / 3, nt = I.length / 3;
    const counts = new Int32Array(ncomp);
    for (let t = 0; t < nt; t++) counts[label[t]]++;
    const order = new Array(ncomp);
    for (let i = 0; i < ncomp; i++) order[i] = i;
    order.sort(function (a, b) { return counts[b] - counts[a] || a - b; });
    const minTris = Math.max(1, opt.minTris || 1);
    const groupOf = new Int32Array(ncomp).fill(-1);
    let ng = 0, small = 0, smallGroup = -1;
    for (const c of order) if (counts[c] >= minTris) groupOf[c] = ng++;
    for (const c of order) if (counts[c] < minTris) { small++; if (opt.keepSmall) { if (smallGroup < 0) smallGroup = ng++; groupOf[c] = smallGroup; } }
    // triangles bucketed by group
    const gStart = new Int32Array(ng + 1);
    for (let t = 0; t < nt; t++) { const g = groupOf[label[t]]; if (g >= 0) gStart[g + 1]++; }
    for (let g = 0; g < ng; g++) gStart[g + 1] += gStart[g];
    const gTris = new Int32Array(gStart[ng]), cur = gStart.slice(0, ng);
    for (let t = 0; t < nt; t++) { const g = groupOf[label[t]]; if (g >= 0) gTris[cur[g]++] = t; }
    const seen = new Int32Array(nv).fill(-1), local = new Int32Array(nv);
    const bodies = [];
    for (let g = 0; g < ng; g++) {
      let n = 0;
      for (let k = gStart[g]; k < gStart[g + 1]; k++) {
        const t = 3 * gTris[k];
        for (let c = 0; c < 3; c++) { const v = I[t + c]; if (seen[v] !== g) { seen[v] = g; local[v] = n++; } }
      }
      const pos = new Float32Array(3 * n), idx = new Uint32Array(3 * (gStart[g + 1] - gStart[g]));
      let o = 0;
      for (let k = gStart[g]; k < gStart[g + 1]; k++) {
        const t = 3 * gTris[k];
        for (let c = 0; c < 3; c++) {
          const v = I[t + c], l = local[v];
          pos[3 * l] = P[3 * v]; pos[3 * l + 1] = P[3 * v + 1]; pos[3 * l + 2] = P[3 * v + 2];
          idx[o++] = l;
        }
      }
      bodies.push({ positions: pos, indices: idx, small: g === smallGroup });
    }
    return { bodies: bodies, totalComponents: ncomp, smallComponents: small };
  }

  // half-edge h = 3 * t + c runs from I[h] to the next corner of triangle t.
  // Returns adj[h] = the half-edge on the other side of that edge (-1 on a border), pairing the faces of each
  // shell correctly where more than two triangles meet on one edge.
  function edgeAdjacency(P, I, nv, onGroup, multiOut) {
    const nh = I.length;
    const nxt = function (h) { return h % 3 === 2 ? h - 2 : h + 1; };
    const start = new Uint32Array(nv + 1);
    for (let h = 0; h < nh; h++) { const a = I[h], b = I[nxt(h)]; if (a !== b) start[(a < b ? a : b) + 1]++; }
    for (let v = 0; v < nv; v++) start[v + 1] += start[v];
    const arr = new Uint32Array(start[nv]), cur = start.slice(0, nv);
    for (let h = 0; h < nh; h++) { const a = I[h], b = I[nxt(h)]; if (a !== b) arr[cur[a < b ? a : b]++] = h; }
    const hiOf = function (h) { const a = I[h], b = I[nxt(h)]; return a > b ? a : b; };
    const adj = new Int32Array(nh).fill(-1);
    let border = 0, multi = 0;
    const pair = function (h1, h2) { adj[h1] = h2; adj[h2] = h1; };
    function radial(s, e) {
      const h0 = arr[s], lo = Math.min(I[h0], I[nxt(h0)]), hi = hiOf(h0);
      const ax = P[3 * lo], ay = P[3 * lo + 1], az = P[3 * lo + 2];
      let dx = P[3 * hi] - ax, dy = P[3 * hi + 1] - ay, dz = P[3 * hi + 2] - az;
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      let ux = 0, uy = 0, uz = 0, vx = 0, vy = 0, vz = 0, have = false;
      const items = [];
      for (let k = s; k < e; k++) {
        const h = arr[k], t = h - h % 3, p = I[t + (h % 3 + 2) % 3];
        let wx = P[3 * p] - ax, wy = P[3 * p + 1] - ay, wz = P[3 * p + 2] - az;
        const along = wx * dx + wy * dy + wz * dz;
        wx -= along * dx; wy -= along * dy; wz -= along * dz;
        const wl = Math.sqrt(wx * wx + wy * wy + wz * wz);
        let th = 1e9;                                   // flat (zero-area) triangles go last
        if (wl > 1e-12 * dl) {
          if (!have) { have = true; ux = wx / wl; uy = wy / wl; uz = wz / wl; vx = dy * uz - dz * uy; vy = dz * ux - dx * uz; vz = dx * uy - dy * ux; }
          th = Math.atan2(wx * vx + wy * vy + wz * vz, wx * ux + wy * uy + wz * uz);
          if (th < 0) th += 2 * Math.PI;
          if (th > 2 * Math.PI - 1e-3) th -= 2 * Math.PI;
        }
        // a triangle that runs lo -> hi has its solid side towards smaller angles (-1); the reverse, larger (+1)
        items.push({ h: h, th: th, s: I[h] === lo ? -1 : 1 });
      }
      items.sort(function (x, y) { return x.th - y.th; });
      const n = items.length;
      for (let i = 0; i < n;) {                          // faces lying on top of each other: solid side decides the order
        let j = i + 1;
        while (j < n && items[j].th - items[i].th < 1e-3) j++;
        if (j - i > 1) { const part = items.slice(i, j).sort(function (x, y) { return x.s - y.s; }); for (let k = i; k < j; k++) items[k] = part[k - i]; }
        i = j;
      }
      const used = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (used[i] || items[i].s !== 1) continue;
        const j = (i + 1) % n;
        if (j !== i && !used[j] && items[j].s === -1) { pair(items[i].h, items[j].h); used[i] = used[j] = 1; }
      }
      let prev = -1;
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        if (prev < 0) prev = i; else { pair(items[prev].h, items[i].h); prev = -1; }
      }
    }
    for (let v = 0; v < nv; v++) {
      const s = start[v], e = start[v + 1], len = e - s;
      if (len < 1) continue;
      if (len > 48) arr.subarray(s, e).sort(function (x, y) { return hiOf(x) - hiOf(y); });
      else for (let i = s + 1; i < e; i++) { const x = arr[i], kx = hiOf(x); let j = i - 1; while (j >= s && hiOf(arr[j]) > kx) { arr[j + 1] = arr[j]; j--; } arr[j + 1] = x; }
      for (let i = s; i < e;) {
        const k = hiOf(arr[i]);
        let j = i + 1;
        while (j < e && hiOf(arr[j]) === k) j++;
        if (j - i === 1) border++;
        else if (j - i === 2) pair(arr[i], arr[i + 1]);
        else { multi++; if (onGroup) onGroup(arr, i, j); else { radial(i, j); if (multiOut) multiOut.push(arr.slice(i, j)); } }
        i = j;
      }
    }
    return { adj: adj, border: border, multi: multi };
  }

  // Closed shells, the way slicer software (Voxeldance, Magics) separates them. Triangles are joined across every
  // edge that has exactly two faces. Where more faces meet on one edge, a closed shell uses that edge as often in one
  // direction as in the other: if every piece found so far is already in balance there, the pieces only cross or
  // touch each other on that edge and nothing is joined (two bodies pushed into each other, whose faces lie at
  // almost the same angle, stay apart). Otherwise the faces are paired by angle around the edge. Pieces still out of
  // balance afterwards join the largest piece out of balance the other way, smallest first.
  // A closed piece is never cut open: where two bodies share a single wall (three faces on an edge), taking them
  // apart would leave a hole in one of them, so they stay together.
  // Returns { label: Int32Array(nt), count, info }.
  function shellPass(P, I, nv) {
    const nt = I.length / 3, groups = [];
    const info = edgeAdjacency(P, I, nv, null, groups);
    const adj = info.adj, par = new Int32Array(nt), multi = new Uint8Array(3 * nt);
    for (const g of groups) for (let k = 0; k < g.length; k++) multi[g[k]] = 1;
    for (let t = 0; t < nt; t++) par[t] = t;
    const find = function (a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const join = function (a, b) { a = find(a); b = find(b); if (a !== b) par[b] = a; return a !== b; };
    for (let h = 0; h < 3 * nt; h++) if (adj[h] > h && !multi[h]) join((h / 3) | 0, (adj[h] / 3) | 0);
    if (!groups.length) return finish();
    const dir = function (h) { return I[h] < I[h % 3 === 2 ? h - 2 : h + 1] ? 1 : -1; };
    const balance = function (g) {
      const bal = new Map();
      for (let k = 0; k < g.length; k++) { const r = find((g[k] / 3) | 0); bal.set(r, (bal.get(r) || 0) + dir(g[k])); }
      return bal;
    };
    const open = [];
    for (const g of groups) {
      let even = true;
      balance(g).forEach(function (v) { if (v !== 0) even = false; });
      if (!even) open.push(g);
    }
    // angle between the two faces of a pair, around their edge (0: they lie on top of each other)
    const wedge = function (h, o) {
      const a = I[h], b = I[h % 3 === 2 ? h - 2 : h + 1], p = I[h - h % 3 + (h % 3 + 2) % 3], q = I[o - o % 3 + (o % 3 + 2) % 3];
      let dx = P[3 * b] - P[3 * a], dy = P[3 * b + 1] - P[3 * a + 1], dz = P[3 * b + 2] - P[3 * a + 2];
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      const perp = function (v) {
        let x = P[3 * v] - P[3 * a], y = P[3 * v + 1] - P[3 * a + 1], z = P[3 * v + 2] - P[3 * a + 2];
        const t = x * dx + y * dy + z * dz; x -= t * dx; y -= t * dy; z -= t * dz;
        const l = Math.sqrt(x * x + y * y + z * z) || 1; return [x / l, y / l, z / l];
      };
      const u = perp(p), w = perp(q);
      return Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1] + u[2] * w[2])));
    };
    // pairs by angle are trusted unless two different pieces would meet at a sliver of less than about 1 degree (or
    // two faces lying on top of each other): then the surfaces cross there almost flat, the order around the edge is
    // down to rounding, and only the balance below can tell which face goes with which. All edges are judged before
    // anything is joined, so one doubtful edge cannot hide another.
    const NARROW = 0.0175, sure = open.map(function (g) {
      for (let k = 0; k < g.length; k++) {
        const h = g[k], o = adj[h];
        if (o > h && find((h / 3) | 0) !== find((o / 3) | 0) && wedge(h, o) < NARROW) return false;
        // two faces running the same way at the same angle: either could be the partner, the order says nothing
        for (let q = k + 1; q < g.length; q++) if (dir(g[q]) === dir(h) && find((g[q] / 3) | 0) !== find((h / 3) | 0) && wedge(h, g[q]) < NARROW) return false;
      }
      return true;
    });
    open.forEach(function (g, i) { if (sure[i]) for (let k = 0; k < g.length; k++) { const h = g[k]; if (adj[h] > h) join((h / 3) | 0, (adj[h] / 3) | 0); } });
    const size = new Int32Array(nt);
    for (let t = 0; t < nt; t++) size[find(t)]++;
    let changed = true, rounds = 0;
    while (changed && rounds++ < 64) {
      changed = false;
      for (const g of groups) {
        for (;;) {
          const bal = balance(g);
          let sm = -1, smPos = false, big = -1;
          bal.forEach(function (v, r) { if (v !== 0 && (sm < 0 || size[r] < size[sm] || (size[r] === size[sm] && r < sm))) { sm = r; smPos = v > 0; } });
          if (sm < 0) break;
          bal.forEach(function (v, r) { if (r !== sm && v !== 0 && (v > 0) !== smPos && (big < 0 || size[r] > size[big] || (size[r] === size[big] && r < big))) big = r; });
          if (big < 0) break;
          par[sm] = big; size[big] += size[sm]; changed = true;
        }
      }
    }
    // pieces that had no open border of their own but would get one here (an odd number of faces on a shared edge)
    const openPiece = new Uint8Array(nt);
    for (let h = 0; h < 3 * nt; h++) if (adj[h] < 0 && !multi[h] && I[h] !== I[h % 3 === 2 ? h - 2 : h + 1]) openPiece[find((h / 3) | 0)] = 1;
    changed = true; rounds = 0;
    while (changed && rounds++ < 64) {
      changed = false;
      for (const g of groups) {
        const cnt = new Map();
        for (let k = 0; k < g.length; k++) { const r = find((g[k] / 3) | 0); cnt.set(r, (cnt.get(r) || 0) + 1); }
        if (cnt.size < 2) continue;
        let odd = -1, big = -1, bigOdd = false;
        cnt.forEach(function (n, r) { if (n % 2 && !openPiece[r] && (odd < 0 || size[r] < size[odd] || (size[r] === size[odd] && r < odd))) odd = r; });
        if (odd < 0) continue;
        cnt.forEach(function (n, r) {                      // rather a piece that is odd here too, then the largest
          if (r === odd) return;
          const o = n % 2 === 1;
          if (big < 0 || (o && !bigOdd) || (o === bigOdd && (size[r] > size[big] || (size[r] === size[big] && r < big)))) { big = r; bigOdd = o; }
        });
        par[odd] = big; size[big] += size[odd]; changed = true;
      }
    }
    return finish();
    function finish() {
      const label = new Int32Array(nt), idOf = new Int32Array(nt).fill(-1);
      let n = 0;
      for (let t = 0; t < nt; t++) { const r = find(t); if (idOf[r] < 0) idOf[r] = n++; label[t] = idOf[r]; }
      return { label: label, count: n, info: info };
    }
  }

  // shellPass until nothing more comes apart: once other shells are out of the way, an edge that looked doubtful can turn
  // out to be a plain crossing. Each pass gives every shell its own vertices, so shells no longer see each other; the
  // triangles keep their order. One split therefore gives everything that splitting the pieces again would give.
  function shellLabels(P, I, nv, prog) {
    const first = shellPass(P, I, nv);
    if (prog) prog(0.35);
    let sh = first;
    if (first.info.multi) for (let round = 0; round < 16 && sh.count > 1 && sh.info.multi; round++) {
      const nt = I.length / 3, start = new Int32Array(sh.count + 1), order = new Int32Array(nt);
      for (let t = 0; t < nt; t++) start[sh.label[t] + 1]++;
      for (let c = 0; c < sh.count; c++) start[c + 1] += start[c];
      const cur = start.slice(0, sh.count);
      for (let t = 0; t < nt; t++) order[cur[sh.label[t]]++] = t;
      const seen = new Int32Array(nv).fill(-1), id = new Int32Array(nv), I2 = new Uint32Array(3 * nt), from = new Uint32Array(3 * nt);
      let n = 0;
      for (let k = 0; k < nt; k++) {
        const t = order[k], c = sh.label[t];
        for (let j = 3 * t; j < 3 * t + 3; j++) { const v = I[j]; if (seen[v] !== c) { seen[v] = c; id[v] = n; from[n++] = v; } I2[j] = id[v]; }
      }
      const P2 = new P.constructor(3 * n);
      for (let v = 0; v < n; v++) { const a = 3 * from[v]; P2[3 * v] = P[a]; P2[3 * v + 1] = P[a + 1]; P2[3 * v + 2] = P[a + 2]; }
      const next = shellPass(P2, I2, n), done = next.count === sh.count;
      sh = next;
      if (prog) prog(0.35 + 0.35 * (1 - Math.pow(0.6, round + 1)));
      if (done) break;
    }
    return { label: sh.label, count: sh.count, info: { adj: sh.info.adj, border: first.info.border, multi: first.info.multi } };
  }

  function splitAdv(mesh, opt, prog) {
    const P = mesh.positions, I = mesh.indices, nv = P.length / 3, nt = I.length / 3;
    const mode = opt.mode || 'vertex';
    const par = new Int32Array(nt);
    for (let t = 0; t < nt; t++) par[t] = t;
    const find = function (a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const union = function (a, b) { a = find(a); b = find(b); if (a !== b) par[b] = a; };
    let adj = null, info = null;
    const cuts = [];
    if (mode === 'vertex') {
      const first = new Int32Array(nv).fill(-1);
      for (let h = 0; h < 3 * nt; h++) { const v = I[h], t = (h / 3) | 0; if (first[v] < 0) first[v] = t; else union(first[v], t); }
    } else if (mode === 'edge') {
      info = edgeAdjacency(P, I, nv, function (arr, i, j) { for (let k = i + 1; k < j; k++) union((arr[i] / 3) | 0, (arr[k] / 3) | 0); });
      adj = info.adj;
      for (let h = 0; h < 3 * nt; h++) if (adj[h] > h) union((h / 3) | 0, (adj[h] / 3) | 0);
    } else {
      const sh = shellLabels(P, I, nv, prog), shell = sh.label;
      info = sh.info;
      adj = info.adj;
      if (mode === 'shell') {
        const first = new Int32Array(sh.count).fill(-1);
        for (let t = 0; t < nt; t++) { const c = shell[t]; if (first[c] < 0) first[c] = t; else union(first[c], t); }
      } else {
        // unit normals; a zero-area triangle borrows the normal of the neighbour on its longest edge
        const N = new Float32Array(3 * nt), flat = [];
        let vol6 = 0;
        for (let t = 0; t < nt; t++) {
          const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
          const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
          const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
          vol6 += P[a] * nx + P[a + 1] * ny + P[a + 2] * nz;
          const e2 = Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz);
          if (l > 1e-7 * e2 && l > 0) { N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; } else flat.push(t);
        }
        for (const t of flat) {
          let best = -1, bl = -1;
          for (let c = 0; c < 3; c++) {
            const a = 3 * I[3 * t + c], b = 3 * I[3 * t + (c + 1) % 3], l = (P[a] - P[b]) * (P[a] - P[b]) + (P[a + 1] - P[b + 1]) * (P[a + 1] - P[b + 1]) + (P[a + 2] - P[b + 2]) * (P[a + 2] - P[b + 2]);
            if (l > bl) { bl = l; best = c; }
          }
          const o = adj[3 * t + best];
          if (o >= 0) { const u = 3 * ((o / 3) | 0), sg = I[o] !== I[3 * t + best] ? 1 : -1; N[3 * t] = sg * N[u]; N[3 * t + 1] = sg * N[u + 1]; N[3 * t + 2] = sg * N[u + 2]; }
        }
        // a closed mesh whose volume comes out negative is inside out: "concave" then means the opposite fold
        const sense = info.border === 0 && vol6 < 0 ? -1 : 1;
        const cosT = Math.cos((opt.angle || 60) * Math.PI / 180), concave = mode === 'concave';
        for (let h = 0; h < 3 * nt; h++) {
          const o = adj[h];
          if (o <= h) continue;
          const t1 = (h / 3) | 0, t2 = (o / 3) | 0;
          if (t1 === t2 || shell[t1] !== shell[t2]) continue;      // never join two different shells
          const a = 3 * t1, b = 3 * t2, sg = I[h] !== I[o] ? 1 : -1;
          const n1x = N[a], n1y = N[a + 1], n1z = N[a + 2], n2x = sg * N[b], n2y = sg * N[b + 1], n2z = sg * N[b + 2];
          let cut = false;
          if ((n1x || n1y || n1z) && (n2x || n2y || n2z)) {
            cut = n1x * n2x + n1y * n2y + n1z * n2z <= cosT;
            if (cut && concave) {
              const e = 3 * I[h], p = 3 * I[b + (o % 3 + 2) % 3], q = 3 * I[a + (h % 3 + 2) % 3];
              const d = (P[p] - P[e]) * n1x + (P[p + 1] - P[e + 1]) * n1y + (P[p + 2] - P[e + 2]) * n1z +
                (P[q] - P[e]) * n2x + (P[q + 1] - P[e + 1]) * n2y + (P[q + 2] - P[e + 2]) * n2z;
              cut = sense * d > 0;
            }
          }
          if (cut) cuts.push(h); else union(t1, t2);
        }
      }
    }
    if (prog) prog(0.75);
    // region ids
    const label = new Int32Array(nt), idOf = new Int32Array(nt).fill(-1);
    let nc = 0;
    for (let t = 0; t < nt; t++) { const r = find(t); if (idOf[r] < 0) idOf[r] = nc++; label[t] = idOf[r]; }
    let merged = 0, capped = false;
    if (cuts.length && nc > 1) {
      // per region: area, triangle count, and how long a border it shares with each neighbour
      const area = new Float64Array(nc), tris = new Int32Array(nc);
      const triArea = function (t) {
        const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        return 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
      };
      let total = 0;
      for (let t = 0; t < nt; t++) { const a = triArea(t); area[label[t]] += a; tris[label[t]]++; total += a; }
      const shared = new Map();
      for (const h of cuts) {
        const c1 = label[(h / 3) | 0], c2 = label[(adj[h] / 3) | 0];
        if (c1 === c2) continue;
        const a = 3 * I[h], b = 3 * I[h % 3 === 2 ? h - 2 : h + 1];
        const len = Math.sqrt((P[a] - P[b]) * (P[a] - P[b]) + (P[a + 1] - P[b + 1]) * (P[a + 1] - P[b + 1]) + (P[a + 2] - P[b + 2]) * (P[a + 2] - P[b + 2]));
        const key = c1 < c2 ? c1 * nc + c2 : c2 * nc + c1;
        shared.set(key, (shared.get(key) || 0) + len);
      }
      const nb = new Array(nc);
      shared.forEach(function (len, key) {
        const c2 = key % nc, c1 = (key - c2) / nc;
        (nb[c1] || (nb[c1] = [])).push(c2, len); (nb[c2] || (nb[c2] = [])).push(c1, len);
      });
      const cp = new Int32Array(nc);
      for (let c = 0; c < nc; c++) cp[c] = c;
      const cfind = function (a) { while (cp[a] !== a) { cp[a] = cp[cp[a]]; a = cp[a]; } return a; };
      const bestNeighbour = function (c, r) {
        const list = nb[c];
        if (!list) return -1;
        const acc = new Map();
        let best = -1, bl = 0;
        for (let k = 0; k < list.length; k += 2) {
          const ro = cfind(list[k]);
          if (ro === r) continue;
          const l = (acc.get(ro) || 0) + list[k + 1];
          acc.set(ro, l);
          if (l > bl) { bl = l; best = ro; }
        }
        return best;
      };
      const join = function (r, into) { cp[r] = into; area[into] += area[r]; tris[into] += tris[r]; merged++; };
      const order = new Array(nc);
      for (let c = 0; c < nc; c++) order[c] = c;
      order.sort(function (x, y) { return area[x] - area[y]; });
      // 1) specks: regions too small to be a part go to the neighbour they share the longest border with
      const aMin = total * (opt.minAreaFrac === undefined ? 1e-4 : opt.minAreaFrac), tMin = Math.max(1, opt.minTris || 1);
      for (let pass = 0; pass < 8; pass++) {
        let changed = false;
        for (const c of order) {
          const r = cfind(c);
          if (area[r] >= aMin && tris[r] >= tMin) continue;
          const to = bestNeighbour(c, r);
          if (to >= 0) { join(r, to); changed = true; }
        }
        if (!changed) break;
      }
      // 2) floors: a region that encloses no material once its open rim is closed (the bottom of a pocket, a dimple)
      //    is not a part of its own; it goes back to its neighbour
      if (mode === 'concave') {
        let cx = 0, cy = 0, cz = 0;
        for (let v = 0; v < nv; v++) { cx += P[3 * v]; cy += P[3 * v + 1]; cz += P[3 * v + 2]; }
        cx /= nv || 1; cy /= nv || 1; cz /= nv || 1;
        const root = new Int32Array(nt);
        for (let t = 0; t < nt; t++) root[t] = cfind(label[t]);
        const vol = new Float64Array(nc), rim = new Float64Array(4 * nc);
        const sense = info.border === 0 ? (function () { let v6 = 0; for (let t = 0; t < nt; t++) { const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2]; v6 += (P[a] - cx) * ((P[b + 1] - cy) * (P[c + 2] - cz) - (P[b + 2] - cz) * (P[c + 1] - cy)) + (P[a + 1] - cy) * ((P[b + 2] - cz) * (P[c] - cx) - (P[b] - cx) * (P[c + 2] - cz)) + (P[a + 2] - cz) * ((P[b] - cx) * (P[c + 1] - cy) - (P[b + 1] - cy) * (P[c] - cx)); } return v6 < 0 ? -1 : 1; })() : 1;
        const det = function (a, b, c) {
          const ax = P[a] - cx, ay = P[a + 1] - cy, az = P[a + 2] - cz, bx = P[b] - cx, by = P[b + 1] - cy, bz = P[b + 2] - cz;
          return ax * (by * c[2] - bz * c[1]) + ay * (bz * c[0] - bx * c[2]) + az * (bx * c[1] - by * c[0]);
        };
        for (let t = 0; t < nt; t++) {
          const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
          vol[root[t]] += det(a, b, [P[c] - cx, P[c + 1] - cy, P[c + 2] - cz]);
        }
        const onRim = function (h) { const o = adj[h]; return o < 0 || root[(o / 3) | 0] !== root[(h / 3) | 0]; };
        for (let h = 0; h < 3 * nt; h++) {
          if (!onRim(h)) continue;
          const r = 4 * root[(h / 3) | 0], a = 3 * I[h], b = 3 * I[h % 3 === 2 ? h - 2 : h + 1];
          const len = Math.sqrt((P[a] - P[b]) * (P[a] - P[b]) + (P[a + 1] - P[b + 1]) * (P[a + 1] - P[b + 1]) + (P[a + 2] - P[b + 2]) * (P[a + 2] - P[b + 2]));
          rim[r] += len * (P[a] + P[b]) / 2; rim[r + 1] += len * (P[a + 1] + P[b + 1]) / 2; rim[r + 2] += len * (P[a + 2] + P[b + 2]) / 2; rim[r + 3] += len;
        }
        for (let h = 0; h < 3 * nt; h++) {
          if (!onRim(h)) continue;
          const rr = root[(h / 3) | 0], r = 4 * rr, a = 3 * I[h], b = 3 * I[h % 3 === 2 ? h - 2 : h + 1], w = rim[r + 3] || 1;
          vol[rr] += det(b, a, [rim[r] / w - cx, rim[r + 1] / w - cy, rim[r + 2] / w - cz]);   // closing triangle (b, a, rim centre)
        }
        let biggest = -1;
        for (let c = 0; c < nc; c++) if (cp[c] === c && (biggest < 0 || area[c] > area[biggest])) biggest = c;
        const floors = [];
        for (const c of order) {
          const r = cfind(c);
          if (r !== c || r === biggest) continue;
          if (sense * vol[r] / 6 < 1e-3 * Math.pow(area[r], 1.5)) floors.push(r);
        }
        const members = new Array(nc);
        for (let c = 0; c < nc; c++) { const r = cfind(c); (members[r] || (members[r] = [])).push(c); }
        for (const r of floors) {
          if (cfind(r) !== r) continue;
          let best = -1, bl = 0;
          const acc = new Map();
          for (const c of members[r]) {
            const list = nb[c];
            if (!list) continue;
            for (let k = 0; k < list.length; k += 2) {
              const ro = cfind(list[k]);
              if (ro === r) continue;
              const l = (acc.get(ro) || 0) + list[k + 1];
              acc.set(ro, l);
              if (l > bl) { bl = l; best = ro; }
            }
          }
          if (best >= 0) { for (const c of members[r]) members[best].push(c); join(r, best); }
        }
      }
      // 3) never hand back a shattered surface: fold the smallest regions into their neighbours until at most maxParts remain
      if (opt.maxParts) for (let pass = 0; pass < 12; pass++) {
        const roots = [];
        for (let c = 0; c < nc; c++) if (cp[c] === c) roots.push(c);
        if (roots.length <= opt.maxParts) break;
        roots.sort(function (x, y) { return area[x] - area[y]; });
        const thr = area[roots[roots.length - opt.maxParts - 1]];
        let changed = false;
        for (const c of order) {
          const r = cfind(c);
          if (area[r] > thr) continue;
          const to = bestNeighbour(c, r);
          if (to >= 0) { join(r, to); changed = true; capped = true; }
        }
        if (!changed) break;
      }
      if (merged) {
        const re = new Int32Array(nc).fill(-1);
        let n2 = 0;
        for (let t = 0; t < nt; t++) { const r = cfind(label[t]); if (re[r] < 0) re[r] = n2++; label[t] = re[r]; }
        nc = n2;
      }
    }
    const out = labelsToBodies(P, I, label, nc, opt);
    out.border = info ? info.border : -1; out.multi = info ? info.multi : -1; out.cuts = cuts.length; out.merged = merged; out.capped = capped;
    return out;
  }


  // ---------- open boundaries and hole filling ----------
  // loops[k] = vertex ids around one open boundary, in the direction of the triangles that own it
  function boundary(P, I) {
    const nv = P.length / 3, nh = I.length, adj = edgeAdjacency(P, I, nv, null).adj;
    const nxt = function (h) { return h % 3 === 2 ? h - 2 : h + 1; };
    const first = new Int32Array(nv).fill(-1), link = new Int32Array(nh).fill(-1);
    let nb = 0;
    for (let h = 0; h < nh; h++) if (adj[h] < 0 && I[h] !== I[nxt(h)]) { link[h] = first[I[h]]; first[I[h]] = h; nb++; }
    const edges = new Uint32Array(2 * nb), used = new Uint8Array(nh), loops = [];
    let k = 0;
    for (let h = 0; h < nh; h++) {
      if (adj[h] >= 0 || I[h] === I[nxt(h)]) continue;
      edges[k++] = I[h]; edges[k++] = I[nxt(h)];
      if (used[h]) continue;
      const loop = [];
      let cur = h, closed = false;
      for (;;) {
        used[cur] = 1; loop.push(I[cur]);
        const b = I[nxt(cur)];
        let n = first[b];
        while (n >= 0 && used[n]) n = link[n];
        if (n < 0) { closed = b === I[h]; break; }
        cur = n;
      }
      if (closed && loop.length >= 3) loops.push(new Uint32Array(loop));
    }
    return { edges: edges, loops: loops };
  }

  // level 1: flat patch; 2: + patch triangles sized like the surrounding mesh; 3: + relaxed (smooth membrane);
  // 4: + shaped to continue the curvature of the surface around the hole
  function fillHoles(mesh, opt, progress) {
    const P0 = mesh.positions, I0 = mesh.indices, nv0 = P0.length / 3, level = opt.level || 1;
    const bnd = boundary(P0, I0);
    // area-weighted vertex normals, to tell which way a patch has to face
    const VN = new Float32Array(3 * nv0);
    for (let t = 0; t < I0.length; t += 3) {
      const a = 3 * I0[t], b = 3 * I0[t + 1], c = 3 * I0[t + 2];
      const ux = P0[b] - P0[a], uy = P0[b + 1] - P0[a + 1], uz = P0[b + 2] - P0[a + 2], wx = P0[c] - P0[a], wy = P0[c + 1] - P0[a + 1], wz = P0[c + 2] - P0[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const v of [a, b, c]) { VN[v] += nx; VN[v + 1] += ny; VN[v + 2] += nz; }
    }
    const addP = [], addI = [];
    let filled = 0, skipped = 0, newVerts = 0;
    const t0 = Date.now();
    for (let li = 0; li < bnd.loops.length; li++) {
      const loop = bnd.loops[li], m = loop.length;
      if (opt.only !== undefined && opt.only >= 0 && li !== opt.only) continue;
      if (opt.maxEdges > 0 && m > opt.maxEdges) { skipped++; continue; }
      // local copy; the patch runs against the boundary direction so that it faces the same way as the surface
      const L = new Uint32Array(m), X = new Array(3 * m);
      for (let i = 0; i < m; i++) { const v = loop[m - 1 - i]; L[i] = v; X[3 * i] = P0[3 * v]; X[3 * i + 1] = P0[3 * v + 1]; X[3 * i + 2] = P0[3 * v + 2]; }
      const T = earClip(X, L, VN, m);
      let per = 0;
      for (let i = 0; i < m; i++) { const j = (i + 1) % m; per += Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]); }
      const Lt = per / m;
      if (level >= 2) refinePatch(X, T, Lt, 250000);
      if (level >= 3 && X.length / 3 > m) smoothPatch(X, T, m, L, P0, I0, level >= 4, Lt, t0 + (opt.budgetMs || 6000));
      for (let v = m; v < X.length / 3; v++) addP.push(X[3 * v], X[3 * v + 1], X[3 * v + 2]);
      for (let k = 0; k < T.length; k++) addI.push(T[k] < m ? L[T[k]] : nv0 + newVerts + T[k] - m);
      newVerts += X.length / 3 - m; filled++;
      if (progress) progress((li + 1) / bnd.loops.length);
    }
    const pos = new Float32Array(P0.length + addP.length), idx = new Uint32Array(I0.length + addI.length);
    pos.set(P0); pos.set(addP, P0.length); idx.set(I0); idx.set(addI, I0.length);
    return { positions: pos, indices: idx, filled: filled, skipped: skipped, holes: bnd.loops.length, added: addI.length / 3 };
  }
  // close a polygon by repeatedly cutting off the corner with the smallest interior angle
  function earClip(X, L, VN, m) {
    const prev = new Int32Array(m), next = new Int32Array(m), ver = new Int32Array(m), T = [];
    for (let i = 0; i < m; i++) { prev[i] = (i + m - 1) % m; next[i] = (i + 1) % m; }
    const angle = function (i) {
      const p = 3 * prev[i], n = 3 * next[i], c = 3 * i;
      const ax = X[p] - X[c], ay = X[p + 1] - X[c + 1], az = X[p + 2] - X[c + 2], bx = X[n] - X[c], by = X[n + 1] - X[c + 1], bz = X[n + 2] - X[c + 2];
      const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz);
      if (la < 1e-30 || lb < 1e-30) return 0;
      let ang = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb))));
      // (prev, i, next) must face the way the surface does at i; if it does not, the corner is a reflex one
      const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, g = 3 * L[i];
      if (nx * VN[g] + ny * VN[g + 1] + nz * VN[g + 2] < 0) ang = 2 * Math.PI - ang;
      return ang;
    };
    const heap = [];
    const push = function (i) {
      const e = [angle(i), i, ver[i]];
      let k = heap.length; heap.push(e);
      while (k > 0) { const q = (k - 1) >> 1; if (heap[q][0] <= e[0]) break; heap[k] = heap[q]; k = q; }
      heap[k] = e;
    };
    const pop = function () {
      const top = heap[0], e = heap.pop();
      if (heap.length) {
        let k = 0;
        for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[k] = heap[c]; k = c; }
        heap[k] = e;
      }
      return top;
    };
    for (let i = 0; i < m; i++) push(i);
    let left = m;
    while (left > 3 && heap.length) {
      const e = pop(), i = e[1];
      if (ver[i] !== e[2] || next[i] < 0) continue;
      const p = prev[i], n = next[i];
      T.push(p, i, n);
      next[p] = n; prev[n] = p; next[i] = -1; left--;
      ver[p]++; ver[n]++; push(p); push(n);
    }
    for (let i = 0; i < m; i++) if (next[i] >= 0) { T.push(prev[i], i, next[i]); break; }
    return T;
  }
  // split the long inner edges of a patch and flip edges towards well-shaped triangles
  function refinePatch(X, T, Lt, maxTris) {
    const K = 2097152, lim2 = 2.25 * Lt * Lt;
    const edges = function () {
      const em = new Map();
      for (let t = 0; t < T.length; t += 3) for (let c = 0; c < 3; c++) {
        const a = T[t + c], b = T[t + (c + 1) % 3], key = a < b ? a * K + b : b * K + a, e = em.get(key);
        if (e) e[1] = t; else em.set(key, [t, -1]);
      }
      return em;
    };
    const d2 = function (a, b) { const x = X[3 * a] - X[3 * b], y = X[3 * a + 1] - X[3 * b + 1], z = X[3 * a + 2] - X[3 * b + 2]; return x * x + y * y + z * z; };
    const corner = function (t, a, b) { for (let c = 0; c < 3; c++) if (T[t + c] === a && T[t + (c + 1) % 3] === b) return c; return -1; };
    const ang = function (c, a, b) {   // angle at c in triangle (a, b, c)
      const la = d2(c, a), lb = d2(c, b), lc = d2(a, b), den = 2 * Math.sqrt(la * lb);
      return den > 0 ? Math.acos(Math.max(-1, Math.min(1, (la + lb - lc) / den))) : 0;
    };
    for (let pass = 0; pass < 16; pass++) {
      let em = edges(), changed = 0;
      let lock = new Uint8Array(T.length / 3);
      em.forEach(function (e, key) {
        if (e[1] < 0 || lock[e[0] / 3] || lock[e[1] / 3]) return;
        const b = key % K, a = (key - b) / K;
        if (d2(a, b) <= lim2 || X.length / 3 >= K - 2) return;
        const mid = X.length / 3;
        X.push((X[3 * a] + X[3 * b]) / 2, (X[3 * a + 1] + X[3 * b + 1]) / 2, (X[3 * a + 2] + X[3 * b + 2]) / 2);
        for (const t of e) {
          let c = corner(t, a, b), u = a, v = b;
          if (c < 0) { c = corner(t, b, a); u = b; v = a; }
          const w = T[t + (c + 2) % 3];
          T[t] = u; T[t + 1] = mid; T[t + 2] = w; T.push(mid, v, w);
          lock[t / 3] = 1;
        }
        changed++;
      });
      for (let r = 0; r < 2; r++) {
        em = edges(); lock = new Uint8Array(T.length / 3);
        em.forEach(function (e, key) {
          if (e[1] < 0 || lock[e[0] / 3] || lock[e[1] / 3]) return;
          const b0 = key % K, a0 = (key - b0) / K;
          let t1 = e[0], t2 = e[1], a = a0, b = b0, c1 = corner(t1, a, b);
          if (c1 < 0) { a = b0; b = a0; c1 = corner(t1, a, b); }
          const c2 = corner(t2, b, a);
          if (c1 < 0 || c2 < 0) return;
          const c = T[t1 + (c1 + 2) % 3], d = T[t2 + (c2 + 2) % 3];
          if (c === d || em.has(c < d ? c * K + d : d * K + c)) return;
          if (ang(c, a, b) + ang(d, a, b) <= Math.PI + 1e-6) return;
          T[t1] = a; T[t1 + 1] = d; T[t1 + 2] = c; T[t2] = d; T[t2 + 1] = b; T[t2 + 2] = c;
          lock[t1 / 3] = lock[t2 / 3] = 1;
        });
      }
      if (!changed || T.length / 3 > maxTris) break;
    }
  }
  // move the new vertices of a patch: membrane (each vertex to the middle of its neighbours) and, with curv, on to a
  // surface whose bending is spread evenly, which carries the curvature of the surrounding mesh across the hole
  function smoothPatch(X, T, m, L, P0, I0, curv, Lt, deadline) {
    const n = X.length / 3, nbs = new Array(n);
    for (let v = 0; v < n; v++) nbs[v] = [];
    const link = function (a, b) { if (nbs[a].indexOf(b) < 0) nbs[a].push(b); };
    for (let t = 0; t < T.length; t += 3) for (let c = 0; c < 3; c++) { const a = T[t + c], b = T[t + (c + 1) % 3]; link(a, b); link(b, a); }
    const eps2 = 1e-10 * Lt * Lt;
    for (let it = 0; it < 400; it++) {
      let mv = 0;
      for (let v = m; v < n; v++) {
        const nb = nbs[v]; let x = 0, y = 0, z = 0;
        for (const q of nb) { x += X[3 * q]; y += X[3 * q + 1]; z += X[3 * q + 2]; }
        x /= nb.length; y /= nb.length; z /= nb.length;
        const dx = x - X[3 * v], dy = y - X[3 * v + 1], dz = z - X[3 * v + 2];
        mv = Math.max(mv, dx * dx + dy * dy + dz * dz);
        X[3 * v] = x; X[3 * v + 1] = y; X[3 * v + 2] = z;
      }
      if (mv < eps2) break;
    }
    if (!curv) return;
    // rim vertices also see their neighbours in the original mesh: that is where the surrounding curvature comes from
    const local = new Map(), outer = new Array(m);
    for (let i = 0; i < m; i++) { local.set(L[i], i); outer[i] = []; }
    for (let t = 0; t < I0.length; t += 3) for (let c = 0; c < 3; c++) {
      const i = local.get(I0[t + c]);
      if (i === undefined) continue;
      for (let k = 1; k < 3; k++) { const g = I0[t + (c + k) % 3]; if (!local.has(g) && outer[i].indexOf(g) < 0) outer[i].push(g); }
    }
    const U = new Float64Array(3 * n), deg = new Float64Array(n);
    for (let v = 0; v < n; v++) deg[v] = nbs[v].length + (v < m ? outer[v].length : 0);
    const nu = new Float64Array(n);
    for (let v = m; v < n; v++) { let s = 0; for (const q of nbs[v]) s += 1 / deg[q]; nu[v] = 1 + s / deg[v]; }
    const maxIt = Math.min(6000, 200 + 6 * (n - m));
    for (let it = 0; it < maxIt; it++) {
      for (let v = 0; v < n; v++) {
        let x = 0, y = 0, z = 0;
        for (const q of nbs[v]) { x += X[3 * q]; y += X[3 * q + 1]; z += X[3 * q + 2]; }
        if (v < m) for (const g of outer[v]) { x += P0[3 * g]; y += P0[3 * g + 1]; z += P0[3 * g + 2]; }
        U[3 * v] = x / deg[v] - X[3 * v]; U[3 * v + 1] = y / deg[v] - X[3 * v + 1]; U[3 * v + 2] = z / deg[v] - X[3 * v + 2];
      }
      let mv = 0;
      for (let v = m; v < n; v++) {
        let x = 0, y = 0, z = 0;
        for (const q of nbs[v]) { x += U[3 * q]; y += U[3 * q + 1]; z += U[3 * q + 2]; }
        const k = nbs[v].length, dx = (x / k - U[3 * v]) / nu[v], dy = (y / k - U[3 * v + 1]) / nu[v], dz = (z / k - U[3 * v + 2]) / nu[v];
        X[3 * v] -= dx; X[3 * v + 1] -= dy; X[3 * v + 2] -= dz;
        mv = Math.max(mv, dx * dx + dy * dy + dz * dz);
      }
      if (mv < eps2 || ((it & 31) === 31 && Date.now() > deadline)) break;
    }
  }

  // ---------- shape recognition for the measuring tools ----------
  function eig3(m) {      // symmetric 3x3 [xx, xy, xz, yy, yz, zz] -> { val: [3], vec: [[3], [3], [3]] }, largest first
    const a = [[m[0], m[1], m[2]], [m[1], m[3], m[4]], [m[2], m[4], m[5]]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sweep = 0; sweep < 30; sweep++) {
      let off = 0;
      for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += a[p][q] * a[p][q];
      if (off < 1e-30) break;
      for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
        for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
        for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
      }
    }
    const o = [0, 1, 2].sort(function (i, j) { return a[j][j] - a[i][i]; });
    return { val: o.map(function (i) { return a[i][i]; }), vec: o.map(function (i) { return [v[0][i], v[1][i], v[2][i]]; }) };
  }
  // least-squares circle through 2D points -> [cx, cy, r]
  function fitCircle2(pts) {
    let sx = 0, sy = 0; const n = pts.length / 2;
    for (let i = 0; i < n; i++) { sx += pts[2 * i]; sy += pts[2 * i + 1]; }
    sx /= n; sy /= n;
    let suu = 0, suv = 0, svv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
    for (let i = 0; i < n; i++) { const u = pts[2 * i] - sx, v = pts[2 * i + 1] - sy; suu += u * u; suv += u * v; svv += v * v; suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u; }
    const det = suu * svv - suv * suv;
    if (Math.abs(det) < 1e-300) return null;
    const bu = (suuu + suvv) / 2, bv = (svvv + svuu) / 2, uc = (bu * svv - bv * suv) / det, vc = (suu * bv - suv * bu) / det;
    return [uc + sx, vc + sy, Math.sqrt(uc * uc + vc * vc + (suu + svv) / n)];
  }
  // sharp edges (fold of ang degrees or more, or an open border) chained into lines, arcs and free curves
  function featEdges(P, I, ang) {
    const nv = P.length / 3, nt = I.length / 3, nh = I.length, adj = edgeAdjacency(P, I, nv, null).adj;
    const nxt = function (h) { return h % 3 === 2 ? h - 2 : h + 1; };
    const N = new Float32Array(3 * nt), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    let total = 0;
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    for (let t = 0; t < nt; t++) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      total += l / 2;
      if (l > 0) { N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; }
    }
    const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
    const F = { adj: adj, N: N, diag: diag, area: total, sharp: new Uint8Array(nh), chainOf: new Int32Array(nh).fill(-1), corner: new Uint8Array(nv), chains: [], faceOf: new Int32Array(nt).fill(-1), faces: [] };
    const cosA = Math.cos((ang || 30) * Math.PI / 180), deg = new Uint32Array(nv + 1);
    let ns = 0;
    for (let h = 0; h < nh; h++) {
      const o = adj[h];
      if (I[h] === I[nxt(h)]) continue;
      let s = o < 0;
      if (!s) { const a = 3 * ((h / 3) | 0), b = 3 * ((o / 3) | 0), sg = I[h] !== I[o] ? 1 : -1; s = sg * (N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2]) < cosA; }
      if (!s) continue;
      F.sharp[h] = 1;
      if (o < 0 || h < o) { deg[I[h] + 1]++; deg[I[nxt(h)] + 1]++; ns++; }
    }
    if (ns > 400000) return F;                              // a noisy scan: edges would mean nothing
    for (let v = 0; v < nv; v++) deg[v + 1] += deg[v];
    const inc = new Int32Array(2 * ns), cur = deg.slice(0, nv);
    for (let h = 0; h < nh; h++) if (F.sharp[h] && (adj[h] < 0 || h < adj[h])) { inc[cur[I[h]]++] = h; inc[cur[I[nxt(h)]]++] = h; }
    const other = function (h, v) { return I[h] === v ? I[nxt(h)] : I[h]; };
    for (let v = 0; v < nv; v++) {
      const d = deg[v + 1] - deg[v];
      if (!d) continue;
      if (d !== 2) { F.corner[v] = 1; continue; }
      const a = 3 * other(inc[deg[v]], v), b = 3 * other(inc[deg[v] + 1], v), c = 3 * v;
      const ax = P[c] - P[a], ay = P[c + 1] - P[a + 1], az = P[c + 2] - P[a + 2], bx = P[b] - P[c], by = P[b + 1] - P[c + 1], bz = P[b + 2] - P[c + 2];
      const den = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
      if (den > 0 && (ax * bx + ay * by + az * bz) / den < 0.6428) F.corner[v] = 1;      // the edge turns by more than 50 degrees
    }
    const seen = new Uint8Array(nh);
    const walk = function (h0, v0) {
      const vs = [v0], hs = [];
      let h = h0, v = v0;
      for (;;) {
        seen[h] = 1; hs.push(h);
        v = other(h, v); vs.push(v);
        if (F.corner[v] || v === v0) break;
        const a = inc[deg[v]], b = inc[deg[v] + 1];
        h = a === h ? b : a;
        if (seen[h]) break;
      }
      const id = F.chains.length, ch = { v: vs, closed: vs[vs.length - 1] === v0 && !F.corner[v0], type: 'curve', len: 0 };
      for (const q of hs) { F.chainOf[q] = id; if (adj[q] >= 0) F.chainOf[adj[q]] = id; }
      classifyChain(P, ch, diag);
      F.chains.push(ch);
    };
    for (let v = 0; v < nv; v++) if (F.corner[v]) for (let k = deg[v]; k < deg[v + 1]; k++) if (!seen[inc[k]]) walk(inc[k], v);
    for (let k = 0; k < inc.length; k++) if (!seen[inc[k]]) walk(inc[k], I[inc[k]]);
    return F;
  }
  function classifyChain(P, ch, diag) {
    const vs = ch.v, n = vs.length, a = 3 * vs[0], b = 3 * vs[n - 1];
    let len = 0;
    for (let i = 0; i + 1 < n; i++) { const p = 3 * vs[i], q = 3 * vs[i + 1]; len += Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2]); }
    ch.len = len;
    const tol = Math.max(1e-5 * diag, 0.002 * len);
    if (!ch.closed) {
      const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], dl = Math.hypot(dx, dy, dz);
      let dev = 0;
      if (dl > 0) for (let i = 1; i + 1 < n; i++) {
        const p = 3 * vs[i], x = P[p] - P[a], y = P[p + 1] - P[a + 1], z = P[p + 2] - P[a + 2];
        dev = Math.max(dev, Math.hypot(y * dz - z * dy, z * dx - x * dz, x * dy - y * dx) / dl);
      }
      if (dl > 0 && dev <= tol) { ch.type = 'line'; return; }
    }
    const np = ch.closed ? n - 1 : n;
    if (np < (ch.closed ? 6 : 4)) return;
    // plane of the points, then a circle in that plane
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < np; i++) { const p = 3 * vs[i]; cx += P[p]; cy += P[p + 1]; cz += P[p + 2]; }
    cx /= np; cy /= np; cz /= np;
    const m = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < np; i++) { const p = 3 * vs[i], x = P[p] - cx, y = P[p + 1] - cy, z = P[p + 2] - cz; m[0] += x * x; m[1] += x * y; m[2] += x * z; m[3] += y * y; m[4] += y * z; m[5] += z * z; }
    const e = eig3(m), u = e.vec[0], w = e.vec[1], nrm = e.vec[2], pts = new Float64Array(2 * np);
    let flat = 0;
    for (let i = 0; i < np; i++) {
      const p = 3 * vs[i], x = P[p] - cx, y = P[p + 1] - cy, z = P[p + 2] - cz;
      pts[2 * i] = x * u[0] + y * u[1] + z * u[2]; pts[2 * i + 1] = x * w[0] + y * w[1] + z * w[2];
      flat = Math.max(flat, Math.abs(x * nrm[0] + y * nrm[1] + z * nrm[2]));
    }
    const c = fitCircle2(pts);
    if (!c || !(c[2] > 0) || c[2] > 20 * diag) return;
    const tc = Math.max(1e-4 * diag, 0.01 * c[2]);
    if (flat > tc) return;
    for (let i = 0; i < np; i++) if (Math.abs(Math.hypot(pts[2 * i] - c[0], pts[2 * i + 1] - c[1]) - c[2]) > tc) return;
    ch.type = 'arc'; ch.r = c[2]; ch.n = nrm;
    ch.c = [cx + c[0] * u[0] + c[1] * w[0], cy + c[0] * u[1] + c[1] * w[1], cz + c[0] * u[2] + c[1] * w[2]];
  }
  // the plane, cylinder or sphere that triangle tri lies on, with every connected triangle that fits it (null if none)
  function fitFace(P, I, F, tri) {
    if (F.faceOf[tri] >= 0) return F.faces[F.faceOf[tri]];
    if (F.faceOf[tri] === -2) return null;
    const adj = F.adj, N = F.N, nt = I.length / 3, diag = F.diag;
    const n0 = [N[3 * tri], N[3 * tri + 1], N[3 * tri + 2]];
    if (!(n0[0] || n0[1] || n0[2])) { F.faceOf[tri] = -2; return null; }
    const cen = function (t) { const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2]; return [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3]; };
    const areaOf = function (t) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      return 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
    };
    const mark = new Int32Array(nt); let stamp = 0;
    // connected triangles from tri that pass test(t); stops at limit
    const flood = function (test, limit) {
      stamp++;
      const out = [tri]; mark[tri] = stamp;
      for (let k = 0; k < out.length && out.length < limit; k++) {
        const t = out[k];
        for (let c = 0; c < 3; c++) {
          const o = adj[3 * t + c];
          if (o < 0) continue;
          const u = (o / 3) | 0;
          if (mark[u] === stamp) continue;
          mark[u] = stamp;
          if (test(u, t)) out.push(u);
        }
      }
      let a = 0;
      for (const t of out) a += areaOf(t);
      return { tris: out, area: a };
    };
    const p0 = cen(tri), tolP = 5e-4 * diag;
    // plane
    const d0 = n0[0] * p0[0] + n0[1] * p0[1] + n0[2] * p0[2];
    const plane = flood(function (u) {
      if (N[3 * u] * n0[0] + N[3 * u + 1] * n0[1] + N[3 * u + 2] * n0[2] < 0.99939) return false;        // 2 degrees
      for (let c = 0; c < 3; c++) { const v = 3 * I[3 * u + c]; if (Math.abs(P[v] * n0[0] + P[v + 1] * n0[1] + P[v + 2] * n0[2] - d0) > tolP) return false; }
      return true;
    }, 1e9);
    // a sample of the smooth surface around tri
    const sample = flood(function (u, t) {
      const d = N[3 * u] * N[3 * t] + N[3 * u + 1] * N[3 * t + 1] + N[3 * u + 2] * N[3 * t + 2];
      return d > 0.82 && N[3 * u] * n0[0] + N[3 * u + 1] * n0[1] + N[3 * u + 2] * n0[2] > 0.2;
    }, 500).tris;
    const cov = [0, 0, 0, 0, 0, 0];
    for (const t of sample) { const w = areaOf(t), x = N[3 * t], y = N[3 * t + 1], z = N[3 * t + 2]; cov[0] += w * x * x; cov[1] += w * x * y; cov[2] += w * x * z; cov[3] += w * y * y; cov[4] += w * y * z; cov[5] += w * z * z; }
    const e = eig3(cov);
    const median = function (a) { a.sort(function (x, y) { return x - y; }); return a.length ? a[a.length >> 1] : NaN; };
    let best = null;
    const consider = function (f) { if (f && (!best || f.area > best.area)) best = f; };
    // cylinder: the normals lie in one plane; its normal is the axis
    if (e.val[1] > 1e-4 * e.val[0] && e.val[2] < 0.05 * e.val[1]) {
      let ax = e.vec[2];
      for (let round = 0; round < 2; round++) {
        const perp = function (v) { const k = v[0] * ax[0] + v[1] * ax[1] + v[2] * ax[2]; return [v[0] - k * ax[0], v[1] - k * ax[1], v[2] - k * ax[2]]; };
        const np = perp(n0), nl = Math.hypot(np[0], np[1], np[2]);
        if (nl < 0.5) break;
        const rs = [];
        for (const t of sample) {
          const dn = perp([N[3 * t] - n0[0], N[3 * t + 1] - n0[1], N[3 * t + 2] - n0[2]]), l2 = dn[0] * dn[0] + dn[1] * dn[1] + dn[2] * dn[2];
          if (l2 < 0.0025) continue;
          const q = cen(t), dp = perp([q[0] - p0[0], q[1] - p0[1], q[2] - p0[2]]);
          rs.push((dp[0] * dn[0] + dp[1] * dn[1] + dp[2] * dn[2]) / l2);
        }
        let R = median(rs);
        if (!isFinite(R) || Math.abs(R) < 1e-9 * diag || Math.abs(R) > 20 * diag) break;
        let c = [p0[0] - R * np[0] / nl, p0[1] - R * np[1] / nl, p0[2] - R * np[2] / nl];
        let reg = null;
        for (let pass = 0; pass < 2; pass++) {
          const r = Math.abs(R), sg = R > 0 ? 1 : -1, tol = Math.min(tolP * 2, 0.15 * r), cc = c;
          reg = flood(function (u) {
            for (let k = 0; k < 3; k++) { const v = 3 * I[3 * u + k], d = perp([P[v] - cc[0], P[v + 1] - cc[1], P[v + 2] - cc[2]]); if (Math.abs(Math.hypot(d[0], d[1], d[2]) - r) > tol) return false; }
            const q = cen(u), d = perp([q[0] - cc[0], q[1] - cc[1], q[2] - cc[2]]), dl = Math.hypot(d[0], d[1], d[2]) || 1;
            return sg * (N[3 * u] * d[0] + N[3 * u + 1] * d[1] + N[3 * u + 2] * d[2]) / dl > 0.9;
          }, 1e9);
          if (reg.tris.length < 4 || pass) break;
          // refit: axis from the normals of the region, circle from its vertices
          const cv = [0, 0, 0, 0, 0, 0];
          for (const t of reg.tris) { const w = areaOf(t), x = N[3 * t], y = N[3 * t + 1], z = N[3 * t + 2]; cv[0] += w * x * x; cv[1] += w * x * y; cv[2] += w * x * z; cv[3] += w * y * y; cv[4] += w * y * z; cv[5] += w * z * z; }
          const e2 = eig3(cv);
          if (e2.val[1] > 1e-4 * e2.val[0] && e2.val[2] < 0.05 * e2.val[1]) ax = e2.vec[2];
          const u1 = e2.vec[0], pu = perp(u1), pl = Math.hypot(pu[0], pu[1], pu[2]) || 1, bu = [pu[0] / pl, pu[1] / pl, pu[2] / pl];
          const bw = [ax[1] * bu[2] - ax[2] * bu[1], ax[2] * bu[0] - ax[0] * bu[2], ax[0] * bu[1] - ax[1] * bu[0]], pts = [];
          for (const t of reg.tris) for (let k = 0; k < 3; k++) { const v = 3 * I[3 * t + k], x = P[v] - p0[0], y = P[v + 1] - p0[1], z = P[v + 2] - p0[2]; pts.push(x * bu[0] + y * bu[1] + z * bu[2], x * bw[0] + y * bw[1] + z * bw[2]); }
          const fc = fitCircle2(pts);
          if (!fc) break;
          c = [p0[0] + fc[0] * bu[0] + fc[1] * bw[0], p0[1] + fc[0] * bu[1] + fc[1] * bw[1], p0[2] + fc[0] * bu[2] + fc[1] * bw[2]];
          R = sg * fc[2];
        }
        if (reg && reg.tris.length >= 4) {
          // how far round the cylinder the region goes: a facet strip or two is not enough to call it a cylinder
          let lo = 1;
          for (const t of reg.tris) lo = Math.min(lo, N[3 * t] * n0[0] + N[3 * t + 1] * n0[1] + N[3 * t + 2] * n0[2]);
          if (lo < 0.94) consider({ type: 'cyl', tris: reg.tris, area: reg.area, c: c, a: ax, r: Math.abs(R) });
        }
        break;
      }
    }
    // sphere
    if (e.val[2] > 0.004 * e.val[0]) {
      const rs = [];
      for (const t of sample) {
        const dn = [N[3 * t] - n0[0], N[3 * t + 1] - n0[1], N[3 * t + 2] - n0[2]], l2 = dn[0] * dn[0] + dn[1] * dn[1] + dn[2] * dn[2];
        if (l2 < 0.0025) continue;
        const q = cen(t);
        rs.push(((q[0] - p0[0]) * dn[0] + (q[1] - p0[1]) * dn[1] + (q[2] - p0[2]) * dn[2]) / l2);
      }
      let R = median(rs);
      if (isFinite(R) && Math.abs(R) > 1e-9 * diag && Math.abs(R) < 20 * diag) {
        let c = [p0[0] - R * n0[0], p0[1] - R * n0[1], p0[2] - R * n0[2]], reg = null;
        for (let pass = 0; pass < 2; pass++) {
          const r = Math.abs(R), sg = R > 0 ? 1 : -1, tol = Math.min(tolP * 2, 0.15 * r), cc = c;
          reg = flood(function (u) {
            for (let k = 0; k < 3; k++) { const v = 3 * I[3 * u + k]; if (Math.abs(Math.hypot(P[v] - cc[0], P[v + 1] - cc[1], P[v + 2] - cc[2]) - r) > tol) return false; }
            const q = cen(u), d = [q[0] - cc[0], q[1] - cc[1], q[2] - cc[2]], dl = Math.hypot(d[0], d[1], d[2]) || 1;
            return sg * (N[3 * u] * d[0] + N[3 * u + 1] * d[1] + N[3 * u + 2] * d[2]) / dl > 0.9;
          }, 1e9);
          if (reg.tris.length < 8 || pass) break;
          // refit: |x|^2 = 2 c.x + (r^2 - |c|^2), linear in (c, k), relative to p0
          const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], B = [0, 0, 0, 0];
          for (const t of reg.tris) for (let k = 0; k < 3; k++) {
            const v = 3 * I[3 * t + k], row = [2 * (P[v] - p0[0]), 2 * (P[v + 1] - p0[1]), 2 * (P[v + 2] - p0[2]), 1], rhs = (row[0] * row[0] + row[1] * row[1] + row[2] * row[2]) / 4;
            for (let i = 0; i < 4; i++) { B[i] += row[i] * rhs; for (let j = 0; j < 4; j++) A[i][j] += row[i] * row[j]; }
          }
          const x = solveN(A, B);
          if (!x) break;
          const r2 = x[3] + x[0] * x[0] + x[1] * x[1] + x[2] * x[2];
          if (!(r2 > 0)) break;
          c = [p0[0] + x[0], p0[1] + x[1], p0[2] + x[2]]; R = sg * Math.sqrt(r2);
        }
        if (reg && reg.tris.length >= 8) {
          const cv = [0, 0, 0, 0, 0, 0];
          for (const t of reg.tris) { const w = areaOf(t), x = N[3 * t], y = N[3 * t + 1], z = N[3 * t + 2]; cv[0] += w * x * x; cv[1] += w * x * y; cv[2] += w * x * z; cv[3] += w * y * y; cv[4] += w * y * z; cv[5] += w * z * z; }
          const e3 = eig3(cv);
          if (e3.val[2] > 0.004 * e3.val[0]) consider({ type: 'sph', tris: reg.tris, area: reg.area, c: c, r: Math.abs(R) });
        }
      }
    }
    if (plane.tris.length >= 2 && plane.area >= 1e-4 * F.area && (!best || plane.area >= 0.75 * best.area)) best = { type: 'plane', tris: plane.tris, area: plane.area, n: n0, p: p0 };
    if (!best) { F.faceOf[tri] = -2; return null; }
    // outline of the region, for highlighting
    stamp++;
    for (const t of best.tris) mark[t] = stamp;
    const rim = [];
    for (const t of best.tris) for (let c = 0; c < 3 && rim.length < 12000; c++) { const o = adj[3 * t + c]; if (o < 0 || mark[(o / 3) | 0] !== stamp) rim.push(I[3 * t + c], I[3 * t + (c + 1) % 3]); }
    best.rim = rim;
    const id = F.faces.length;
    F.faces.push(best);
    for (const t of best.tris) F.faceOf[t] = id;
    return best;
  }
  function solveN(A, B) {
    const n = B.length, M = A.map(function (r, i) { return r.concat([B[i]]); });
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-14) return null;
      const tmp = M[c]; M[c] = M[p]; M[p] = tmp;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map(function (r, i) { return r[n] / r[i]; });
  }


  // ---------- open borders and hole filling ----------
  function borderEdges(P, I) {
    const nv = P.length / 3, adj = edgeAdjacency(P, I, nv, null).adj, out = [];
    for (let h = 0; h < I.length; h++) { const a = I[h], b = I[h % 3 === 2 ? h - 2 : h + 1]; if (adj[h] < 0 && a !== b) out.push(a, b); }
    return new Uint32Array(out);
  }
  // closed loops of border edges, each in the direction the border runs in its triangles
  function borderLoops(P, I) {
    const E = borderEdges(P, I), ne = E.length / 2, from = new Map(), used = new Uint8Array(ne), loops = [];
    for (let e = 0; e < ne; e++) { const a = E[2 * e]; if (from.has(a)) from.get(a).push(e); else from.set(a, [e]); }
    for (let e0 = 0; e0 < ne; e0++) {
      if (used[e0]) continue;
      const path = [], pos = new Map();
      let e = e0;
      for (;;) {
        used[e] = 1;
        const a = E[2 * e], b = E[2 * e + 1];
        pos.set(a, path.length); path.push(a);
        if (pos.has(b)) {                                   // closed: cut the loop off (a pinched border gives several)
          const k = pos.get(b), loop = path.splice(k);
          for (const v of loop) pos.delete(v);
          if (loop.length >= 3) loops.push(loop);
          if (!path.length) break;
          // continue from b, which stays the end of what is left
          pos.delete(path[path.length - 1]); path.pop();
          const nx = (from.get(b) || []).find(function (x) { return !used[x]; });
          if (nx === undefined) break;
          e = nx; continue;
        }
        const nx = (from.get(b) || []).find(function (x) { return !used[x]; });
        if (nx === undefined) break;                         // dead end: not a closed border
        e = nx;
      }
    }
    return { loops: loops, edges: ne };
  }
  // merge border vertices that lie within tol of each other (closes cracks between patches that were never joined)
  function stitch(mesh, tol) {
    const P = mesh.positions, I = mesh.indices, nv = P.length / 3, E = borderEdges(P, I);
    const isB = new Uint8Array(nv);
    for (let i = 0; i < E.length; i++) isB[E[i]] = 1;
    const par = new Int32Array(nv);
    for (let v = 0; v < nv; v++) par[v] = v;
    const find = function (a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const grid = new Map(), inv = 1 / tol, t2 = tol * tol;
    let merged = 0;
    for (let v = 0; v < nv; v++) {
      if (!isB[v]) continue;
      const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2], cx = Math.floor(x * inv), cy = Math.floor(y * inv), cz = Math.floor(z * inv);
      let hit = -1;
      for (let dx = -1; dx <= 1 && hit < 0; dx++) for (let dy = -1; dy <= 1 && hit < 0; dy++) for (let dz = -1; dz <= 1 && hit < 0; dz++) {
        const list = grid.get((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz));
        if (!list) continue;
        for (const u of list) { const ex = P[3 * u] - x, ey = P[3 * u + 1] - y, ez = P[3 * u + 2] - z; if (ex * ex + ey * ey + ez * ez <= t2) { hit = u; break; } }
      }
      if (hit >= 0) { par[v] = find(hit); merged++; }
      else { const k = cx + ',' + cy + ',' + cz; if (grid.has(k)) grid.get(k).push(v); else grid.set(k, [v]); }
    }
    if (!merged) return { positions: P, indices: I, merged: 0 };
    const out = [];
    for (let t = 0; t < I.length; t += 3) { const a = find(I[t]), b = find(I[t + 1]), c = find(I[t + 2]); if (a !== b && b !== c && a !== c) out.push(a, b, c); }
    const m = compact(P, new Uint32Array(out));
    return { positions: m.positions, indices: m.indices, merged: merged };
  }
  // opt.level: 1 = flat patch, 2 = patch re-meshed to the size of the surrounding triangles, 3 = also bent to continue the
  // surface around the hole. opt.maxPerimeter (0 = every hole), opt.stitch (tolerance, 0 = off), opt.only (loop numbers).
  function fillHoles(mesh, opt, prog) {
    let P = mesh.positions, I = mesh.indices, stitched = 0;
    if (opt.stitch > 0) { const s = stitch(mesh, opt.stitch); P = s.positions; I = s.indices; stitched = s.merged; }
    const nv0 = P.length / 3, level = opt.level || 1, B = borderLoops(P, I), loops = B.loops;
    const X = Array.prototype.slice.call(P), T = [];        // growing vertex list, new triangles
    const sub = function (a, b) { return [X[3 * a] - X[3 * b], X[3 * a + 1] - X[3 * b + 1], X[3 * a + 2] - X[3 * b + 2]]; };
    const crs = function (u, w) { return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
    const dt = function (u, w) { return u[0] * w[0] + u[1] * w[1] + u[2] * w[2]; };
    const ln = function (u) { return Math.sqrt(dt(u, u)); };
    // normal of the existing surface at each border vertex
    const vn = new Map();
    {
      const onB = new Set();
      for (const l of loops) for (const v of l) onB.add(v);
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t], b = I[t + 1], c = I[t + 2];
        if (!onB.has(a) && !onB.has(b) && !onB.has(c)) continue;
        const n = crs(sub(b, a), sub(c, a));
        for (const v of [a, b, c]) if (onB.has(v)) { const q = vn.get(v) || [0, 0, 0]; q[0] += n[0]; q[1] += n[1]; q[2] += n[2]; vn.set(v, q); }
      }
    }
    let filled = 0, skipped = 0, fi = 0;
    const patches = [];
    for (const loop of loops) {
      const n = loop.length;
      let per = 0;
      for (let i = 0; i < n; i++) per += ln(sub(loop[i], loop[(i + 1) % n]));
      const idx = fi++;
      if (prog) prog(0.1 + 0.8 * idx / loops.length);
      if ((opt.maxPerimeter > 0 && per > opt.maxPerimeter) || (opt.only && opt.only.indexOf(idx) < 0)) { skipped++; continue; }
      // 1) close the loop by clipping, each time, the corner with the smallest opening
      const ring = loop.slice(), nr = ring.map(function (v) { const q = vn.get(v) || [0, 0, 1], l = ln(q) || 1; return [q[0] / l, q[1] / l, q[2] / l]; });
      const tri = [];
      const angleAt = function (i) {
        const m = ring.length, p = ring[(i + m - 1) % m], v = ring[i], q = ring[(i + 1) % m];
        const a = sub(p, v), b = sub(q, v), la = ln(a), lb = ln(b);
        if (la === 0 || lb === 0) return 0;
        let ang = Math.acos(Math.max(-1, Math.min(1, dt(a, b) / (la * lb))));
        if (dt(crs(sub(q, p), sub(v, p)), nr[i]) < 0) ang = 2 * Math.PI - ang;   // the corner opens the other way
        return ang;
      };
      while (ring.length > 3) {
        let bi = 0, ba = Infinity;
        for (let i = 0; i < ring.length; i++) { const a = angleAt(i); if (a < ba) { ba = a; bi = i; } }
        const m = ring.length, ip = (bi + m - 1) % m, iq = (bi + 1) % m, p = ring[ip], v = ring[bi], q = ring[iq];
        tri.push([p, q, v]);
        const tn = crs(sub(q, p), sub(v, p)), tl = ln(tn) || 1;
        for (const k of [ip, iq]) { const r = nr[k], w = [r[0] + 0.5 * tn[0] / tl, r[1] + 0.5 * tn[1] / tl, r[2] + 0.5 * tn[2] / tl], wl = ln(w) || 1; nr[k] = [w[0] / wl, w[1] / wl, w[2] / wl]; }
        ring.splice(bi, 1); nr.splice(bi, 1);
      }
      tri.push([ring[0], ring[2], ring[1]]);
      // 2) re-mesh: split the long inner edges, then flip edges towards well-shaped triangles
      const fixed = new Set(loop), target = per / n;
      if (level >= 2 && n > 3) {
        const key = function (a, b) { return a < b ? a + '_' + b : b + '_' + a; };
        for (let round = 0; round < 12; round++) {
          const em = new Map();
          tri.forEach(function (t, ti) { for (let c = 0; c < 3; c++) { const k = key(t[c], t[(c + 1) % 3]); if (em.has(k)) em.get(k).push(ti, c); else em.set(k, [ti, c]); } });
          const cand = [];
          em.forEach(function (e) { if (e.length === 4) { const t = tri[e[0]], a = t[e[1]], b = t[(e[1] + 1) % 3], l = ln(sub(a, b)); if (l > 1.5 * target) cand.push([l, e]); } });
          if (!cand.length) break;
          cand.sort(function (x, y) { return y[0] - x[0]; });
          const busy = new Uint8Array(tri.length);
          for (const cd of cand) {
            const e = cd[1], t1 = e[0], t2 = e[2];
            if (busy[t1] || busy[t2]) continue;
            busy[t1] = busy[t2] = 1;
            const A = tri[t1], a = A[e[1]], b = A[(e[1] + 1) % 3], c = A[(e[1] + 2) % 3], Bt = tri[t2], d = Bt[(e[3] + 2) % 3];
            const m = X.length / 3;
            X.push((X[3 * a] + X[3 * b]) / 2, (X[3 * a + 1] + X[3 * b + 1]) / 2, (X[3 * a + 2] + X[3 * b + 2]) / 2);
            tri[t1] = [a, m, c]; tri[t2] = [m, b, c]; tri.push([b, m, d], [m, a, d]);
          }
          // flips
          for (let pass = 0; pass < 3; pass++) {
            const em2 = new Map();
            tri.forEach(function (t, ti) { for (let c = 0; c < 3; c++) { const k = key(t[c], t[(c + 1) % 3]); if (em2.has(k)) em2.get(k).push(ti, c); else em2.set(k, [ti, c]); } });
            const touched = new Uint8Array(tri.length);
            let flips = 0;
            em2.forEach(function (e) {
              if (e.length !== 4 || touched[e[0]] || touched[e[2]]) return;
              const A = tri[e[0]], a = A[e[1]], b = A[(e[1] + 1) % 3], c = A[(e[1] + 2) % 3], d = tri[e[2]][(e[3] + 2) % 3];
              if (c === d || em2.has(key(c, d))) return;
              const ang = function (o, u, w) { const x = sub(u, o), y = sub(w, o); return Math.acos(Math.max(-1, Math.min(1, dt(x, y) / ((ln(x) * ln(y)) || 1)))); };
              if (ang(c, a, b) + ang(d, a, b) <= Math.PI + 1e-6) return;
              // keep the patch from folding: both new triangles must face the same way as the old ones
              const n0 = crs(sub(b, a), sub(c, a)), n1 = crs(sub(d, a), sub(c, a)), n2 = crs(sub(c, b), sub(d, b));
              if (dt(n0, n1) <= 0 || dt(n0, n2) <= 0) return;
              tri[e[0]] = [a, d, c]; tri[e[2]] = [d, b, c]; touched[e[0]] = touched[e[2]] = 1; flips++;
            });
            if (!flips) break;
          }
        }
      }
      patches.push({ tri: tri, fixed: fixed, first: T.length / 3, target: target });
      for (const t of tri) T.push(t[0], t[1], t[2]);
      filled++;
    }
    // 3) fairing: new vertices settle where the surface around the hole would continue (thin-plate energy)
    const nv1 = X.length / 3;
    if (level >= 3 && nv1 > nv0) {
      const nb = new Map(), add = function (a, b) { let s = nb.get(a); if (!s) { s = new Set(); nb.set(a, s); } s.add(b); };
      const ring1 = new Set();
      for (const p of patches) for (const v of p.fixed) ring1.add(v);
      for (let t = 0; t < I.length; t += 3) for (let c = 0; c < 3; c++) { const a = I[t + c]; if (ring1.has(a)) { add(a, I[t + (c + 1) % 3]); add(a, I[t + (c + 2) % 3]); } }
      for (let t = 0; t < T.length; t += 3) for (let c = 0; c < 3; c++) { add(T[t + c], T[t + (c + 1) % 3]); add(T[t + c], T[t + (c + 2) % 3]); }
      // unknowns: the new vertices. Equations: at every new vertex and every rim vertex the vertex should sit at the
      // average of its neighbours ("umbrella" = 0). Least squares over all of them, solved by conjugate gradients.
      const rows = [], id = new Map();
      nb.forEach(function (st, v) { id.set(v, rows.length); rows.push(v); });
      const nrw = rows.length, deg = new Float64Array(nrw), free = new Uint8Array(nrw), lists = new Array(nrw);
      for (let i = 0; i < nrw; i++) { const l = Array.from(nb.get(rows[i])); deg[i] = l.length; free[i] = rows[i] >= nv0 ? 1 : 0; lists[i] = l; }
      const loc = lists.map(function (l) { return l.map(function (q) { return id.has(q) ? id.get(q) : -1; }); });
      const mulB = function (x, out) {                       // out = B x   (x is zero on fixed vertices)
        for (let i = 0; i < nrw; i++) { let sm = 0; const l = loc[i]; for (let k = 0; k < l.length; k++) { const j = l[k]; if (j >= 0 && free[j]) sm += x[j]; } out[i] = sm / deg[i] - (free[i] ? x[i] : 0); }
      };
      const mulBt = function (r, out) {                      // out = B' r, on the free vertices
        for (let i = 0; i < nrw; i++) { if (!free[i]) { out[i] = 0; continue; } let sm = 0; const l = loc[i]; for (let k = 0; k < l.length; k++) { const j = l[k]; if (j >= 0) sm += r[j] / deg[j]; } out[i] = sm - r[i]; }
      };
      const nfree = nv1 - nv0, maxIt = opt.maxIter || Math.min(20000, 6 * nfree + 200);
      for (let ax = 0; ax < 3; ax++) {
        const x = new Float64Array(nrw), r = new Float64Array(nrw), sv = new Float64Array(nrw), pv = new Float64Array(nrw), q = new Float64Array(nrw);
        for (let i = 0; i < nrw; i++) {                       // start from the flat patch: r = -(umbrella)
          const l = lists[i]; let sm = 0;
          for (const u of l) sm += X[3 * u + ax];
          r[i] = -(sm / deg[i] - X[3 * rows[i] + ax]);
        }
        mulBt(r, sv);
        let g = 0;
        for (let i = 0; i < nrw; i++) { pv[i] = sv[i]; g += sv[i] * sv[i]; }
        const g0 = g;
        for (let it = 0; it < maxIt && g > 1e-18 * g0 && g > 0; it++) {
          mulB(pv, q);
          let qq = 0;
          for (let i = 0; i < nrw; i++) qq += q[i] * q[i];
          if (qq === 0) break;
          const al = g / qq;
          for (let i = 0; i < nrw; i++) { x[i] += al * pv[i]; r[i] -= al * q[i]; }
          mulBt(r, sv);
          let gn = 0;
          for (let i = 0; i < nrw; i++) gn += sv[i] * sv[i];
          const be = gn / g; g = gn;
          for (let i = 0; i < nrw; i++) pv[i] = sv[i] + be * pv[i];
        }
        for (let i = 0; i < nrw; i++) if (free[i]) X[3 * rows[i] + ax] += x[i];
      }
    }
    const I2 = new Uint32Array(I.length + T.length);
    I2.set(I); I2.set(T, I.length);
    return { positions: new Float32Array(X), indices: I2, holes: loops.length, filled: filled, skipped: skipped, added: T.length / 3, stitched: stitched, openEdges: B.edges };
  }

  // ---------- feature recognition: planes, cylinders, spheres, edges, corners ----------
  function solveLin(A, b) {                                  // Gaussian elimination with pivoting; returns null when singular
    const n = b.length;
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      if (Math.abs(A[p][i]) < 1e-14) return null;
      const tr = A[i]; A[i] = A[p]; A[p] = tr; const tb = b[i]; b[i] = b[p]; b[p] = tb;
      for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; }
    return x;
  }
  function eig3(m) {                                         // symmetric 3x3 [xx,xy,xz,yy,yz,zz] -> values ascending + vectors
    const a = [[m[0], m[1], m[2]], [m[1], m[3], m[4]], [m[2], m[4], m[5]]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sweep = 0; sweep < 30; sweep++) {
      let off = 0;
      for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += a[p][q] * a[p][q];
      if (off < 1e-30) break;
      for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
        for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
        for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
      }
    }
    const o = [0, 1, 2].sort(function (i, j) { return a[i][i] - a[j][j]; });
    return { val: o.map(function (i) { return a[i][i]; }), vec: o.map(function (i) { return [v[0][i], v[1][i], v[2][i]]; }) };
  }
  function fitCircle2(xs, ys) {                              // algebraic circle through 2D points
    const n = xs.length; let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; }
    sx /= n; sy /= n;
    let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0;
    for (let i = 0; i < n; i++) { const x = xs[i] - sx, y = ys[i] - sy, r = x * x + y * y; a += x * x; b += x * y; c += y * y; d += x * r; e += y * r; f += r; }
    const s = solveLin([[a, b, 0], [b, c, 0], [0, 0, 1]], [d / 2, e / 2, 0]);
    if (!s) return null;
    const r = Math.sqrt(s[0] * s[0] + s[1] * s[1] + f / n);
    let rms = 0;
    for (let i = 0; i < n; i++) { const q = Math.hypot(xs[i] - sx - s[0], ys[i] - sy - s[1]) - r; rms += q * q; }
    return { cx: sx + s[0], cy: sy + s[1], r: r, rms: Math.sqrt(rms / n) };
  }
  // features() is asked again and again for the same mesh (each step of a feature, hover in the measuring tools):
  // the last results are kept, found by the mesh content (hash of the positions and indices) and the options
  const featC = [];
  function meshKey(P, I) {
    const pu = new Uint32Array(P.buffer, P.byteOffset, P.length), n = pu.length, m = I.length;
    let h1 = 0x811c9dc5 ^ n, h2 = 0x9747b28c ^ m;
    for (let i = 0; i < n; i++) { h1 = Math.imul(h1 ^ pu[i], 16777619); }
    for (let i = 0; i < m; i++) { h2 = Math.imul(h2 ^ I[i], 2246822519); }
    return n + ':' + m + ':' + (h1 >>> 0) + ':' + (h2 >>> 0);
  }
  function features(mesh, opt) {
    const P = mesh.positions, I = mesh.indices;
    if (!(P instanceof Float32Array) || !I || !I.length) return featuresNow(mesh, opt);
    const key = meshKey(P, I) + '|' + JSON.stringify(opt || {});
    for (let i = 0; i < featC.length; i++) if (featC[i].key === key) { const e = featC.splice(i, 1)[0]; featC.unshift(e); return e.f; }
    const f = featuresNow(mesh, opt);
    featC.unshift({ key: key, f: f }); if (featC.length > 6) featC.pop();
    return f;
  }
  // a result computed elsewhere (a worker) for this mesh
  function featuresPut(mesh, opt, f) {
    const key = meshKey(mesh.positions, mesh.indices) + '|' + JSON.stringify(opt || {});
    if (featC.some(function (e) { return e.key === key; })) return;
    featC.unshift({ key: key, f: f }); if (featC.length > 6) featC.pop();
  }
  function featuresNow(mesh, opt) {
    opt = opt || {};
    const P = mesh.positions, I = mesh.indices, nv = P.length / 3, nt = I.length / 3;
    const adj = edgeAdjacency(P, I, nv, null).adj;
    const N = new Float32Array(3 * nt), A = new Float32Array(nt);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
    for (let t = 0; t < nt; t++) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      A[t] = l / 2;
      if (l > 0) { N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; }
    }
    const cosFlat = Math.cos(0.8 * Math.PI / 180), cosSmooth = Math.cos((opt.smooth || 22) * Math.PI / 180), tolD = 1e-4 * diag;
    // 1) flat patches, grown from the largest triangles outwards
    const label = new Int32Array(nt).fill(-1), order = new Uint32Array(nt);
    for (let t = 0; t < nt; t++) order[t] = t;
    order.sort(function (x, y) { return A[y] - A[x]; });
    const rArea = [], rN = [], rD = [], stack = [];
    for (let oi = 0; oi < nt; oi++) {
      const s = order[oi];
      if (label[s] >= 0 || A[s] === 0) continue;
      const id = rArea.length, nx = N[3 * s], ny = N[3 * s + 1], nz = N[3 * s + 2], a0 = 3 * I[3 * s], d = nx * P[a0] + ny * P[a0 + 1] + nz * P[a0 + 2];
      let area = 0;
      label[s] = id; stack.push(s);
      while (stack.length) {
        const t = stack.pop();
        area += A[t];
        for (let c = 0; c < 3; c++) {
          const o = adj[3 * t + c];
          if (o < 0) continue;
          const u = (o / 3) | 0;
          if (label[u] >= 0 || A[u] === 0) continue;
          const sg = I[o] !== I[3 * t + c] ? 1 : -1;
          if (sg * (nx * N[3 * u] + ny * N[3 * u + 1] + nz * N[3 * u + 2]) < cosFlat) continue;
          const p = 3 * I[3 * u + (o % 3 + 2) % 3];
          if (Math.abs(nx * P[p] + ny * P[p + 1] + nz * P[p + 2] - d) > tolD) continue;
          label[u] = id; stack.push(u);
        }
      }
      rArea.push(area); rN.push([nx, ny, nz]); rD.push(d);
    }
    for (let t = 0; t < nt; t++) if (label[t] < 0) { label[t] = rArea.length; rArea.push(0); rN.push([0, 0, 1]); rD.push(0); }
    // a flat patch is a real plane unless it is one facet of a rounded surface: then a neighbour it meets at a
    // shallow angle is about as large as itself
    const nr0 = rArea.length, rival = new Float64Array(nr0);
    for (let h = 0; h < 3 * nt; h++) {
      const o = adj[h];
      if (o <= h) continue;
      const t = (h / 3) | 0, u = (o / 3) | 0, r1 = label[t], r2 = label[u];
      if (r1 === r2) continue;
      const sg = I[o] !== I[h] ? 1 : -1, dp = sg * (N[3 * t] * N[3 * u] + N[3 * t + 1] * N[3 * u + 1] + N[3 * t + 2] * N[3 * u + 2]);
      if (dp < cosSmooth) continue;
      if (rArea[r2] > rival[r1]) rival[r1] = rArea[r2];
      if (rArea[r1] > rival[r2]) rival[r2] = rArea[r1];
    }
    const isPlane = new Uint8Array(nr0);
    let totalArea = 0;
    for (let t = 0; t < nt; t++) totalArea += A[t];
    for (let r = 0; r < nr0; r++) isPlane[r] = rArea[r] > 2e-5 * totalArea && rival[r] < 0.35 * rArea[r] ? 1 : 0;
    // 2) everything else: rounded regions grown across shallow edges
    const reg = new Int32Array(nt).fill(-1), regs = [], remap = new Int32Array(nr0).fill(-1);
    for (let t = 0; t < nt; t++) {
      const r = label[t];
      if (!isPlane[r]) continue;
      if (remap[r] < 0) { remap[r] = regs.length; regs.push({ type: 'plane', n: rN[r], d: rD[r], area: rArea[r], tris: 0 }); }
      reg[t] = remap[r]; regs[remap[r]].tris++;
    }
    for (let s = 0; s < nt; s++) {
      if (reg[s] >= 0) continue;
      const id = regs.length, list = [];
      reg[s] = id; stack.push(s);
      while (stack.length) {
        const t = stack.pop();
        list.push(t);
        for (let c = 0; c < 3; c++) {
          const o = adj[3 * t + c];
          if (o < 0) continue;
          const u = (o / 3) | 0;
          if (reg[u] >= 0) continue;
          const sg = I[o] !== I[3 * t + c] ? 1 : -1;
          if (A[u] > 0 && A[t] > 0 && sg * (N[3 * t] * N[3 * u] + N[3 * t + 1] * N[3 * u + 1] + N[3 * t + 2] * N[3 * u + 2]) < cosSmooth) continue;
          reg[u] = id; stack.push(u);
        }
      }
      const R = { type: 'free', tris: list.length, area: 0 };
      regs.push(R);
      if (list.length < 6) continue;
      // fit a cylinder or a sphere to the region
      const seen = new Set(); let c0 = 0, c1 = 0, c2 = 0, c3 = 0, c4 = 0, c5 = 0;
      for (const t of list) {
        const w = A[t], x = N[3 * t], y = N[3 * t + 1], z = N[3 * t + 2];
        R.area += w; c0 += w * x * x; c1 += w * x * y; c2 += w * x * z; c3 += w * y * y; c4 += w * y * z; c5 += w * z * z;
        seen.add(I[3 * t]); seen.add(I[3 * t + 1]); seen.add(I[3 * t + 2]);
      }
      const vs = Array.from(seen), m = vs.length, E = eig3([c0, c1, c2, c3, c4, c5]), tot = E.val[0] + E.val[1] + E.val[2];
      if (tot <= 0 || E.val[1] < 0.004 * tot) continue;                    // (almost) flat: nothing to fit
      if (E.val[0] < 2e-4 * tot) {                             // all normals square to one direction: a cylinder about it
        const ax = E.vec[0], u = E.vec[1], w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]];
        const xs = new Float64Array(m), ys = new Float64Array(m); let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < m; i++) { const p = 3 * vs[i], x = P[p], y = P[p + 1], z = P[p + 2]; xs[i] = x * u[0] + y * u[1] + z * u[2]; ys[i] = x * w[0] + y * w[1] + z * w[2]; const h = x * ax[0] + y * ax[1] + z * ax[2]; if (h < lo) lo = h; if (h > hi) hi = h; }
        const f = fitCircle2(xs, ys);
        if (f && f.r < 50 * diag && f.rms < 0.01 * f.r + 1e-5 * diag) {
          const mid = (lo + hi) / 2;
          R.type = 'cyl'; R.axis = ax; R.r = f.r; R.h = hi - lo;
          R.c = [f.cx * u[0] + f.cy * w[0] + mid * ax[0], f.cx * u[1] + f.cy * w[1] + mid * ax[1], f.cx * u[2] + f.cy * w[2] + mid * ax[2]];
        }
      } else {
        let sx = 0, sy = 0, sz = 0;
        for (const v of vs) { sx += P[3 * v]; sy += P[3 * v + 1]; sz += P[3 * v + 2]; }
        sx /= m; sy /= m; sz /= m;
        const M4 = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], bb = [0, 0, 0, 0];
        for (const v of vs) {
          const x = P[3 * v] - sx, y = P[3 * v + 1] - sy, z = P[3 * v + 2] - sz, q = [2 * x, 2 * y, 2 * z, 1], rr = x * x + y * y + z * z;
          for (let i = 0; i < 4; i++) { bb[i] += q[i] * rr; for (let j = 0; j < 4; j++) M4[i][j] += q[i] * q[j]; }
        }
        const s = solveLin(M4, bb);
        if (s) {
          const r = Math.sqrt(Math.max(0, s[3] + s[0] * s[0] + s[1] * s[1] + s[2] * s[2]));
          let rms = 0;
          for (const v of vs) { const q = Math.hypot(P[3 * v] - sx - s[0], P[3 * v + 1] - sy - s[1], P[3 * v + 2] - sz - s[2]) - r; rms += q * q; }
          rms = Math.sqrt(rms / m);
          if (r > 0 && r < 50 * diag && rms < 0.01 * r + 1e-5 * diag) { R.type = 'sphere'; R.c = [sx + s[0], sy + s[1], sz + s[2]]; R.r = r; }
        }
      }
    }
    // 3) edges: runs of mesh edges between the same two regions (or on an open border), cut at corners
    const eA = [], eB = [], eR1 = [], eR2 = [], inc = new Map();
    let nEdge = 0;                                          // a surface this broken up is a scan: no usable edges on it
    for (let h = 0; h < 3 * nt; h++) { const o = adj[h]; if (o < 0 || (o > h && reg[(o / 3) | 0] !== reg[(h / 3) | 0])) nEdge++; }
    const noisy = nEdge > 60000 && nEdge > 0.1 * nt;
    for (let h = 0; h < 3 * nt && !noisy; h++) {
      const o = adj[h], a = I[h], b = I[h % 3 === 2 ? h - 2 : h + 1];
      if (a === b) continue;
      const r1 = reg[(h / 3) | 0], r2 = o < 0 ? -1 : reg[(o / 3) | 0];
      if (o >= 0 && (o < h || r1 === r2)) continue;
      const e = eA.length;
      eA.push(a); eB.push(b); eR1.push(Math.min(r1, r2)); eR2.push(Math.max(r1, r2));
      for (const v of [a, b]) { if (inc.has(v)) inc.get(v).push(e); else inc.set(v, [e]); }
    }
    const ne = eA.length, corner = new Set();
    inc.forEach(function (l, v) { if (l.length !== 2 || eR1[l[0]] !== eR1[l[1]] || eR2[l[0]] !== eR2[l[1]]) corner.add(v); });
    const usedE = new Uint8Array(ne), chains = [];
    const walk = function (e0, v0) {                         // follow the run from v0 through e0 until a corner or back home
      const vs = [v0]; let e = e0, v = v0;
      for (;;) {
        usedE[e] = 1;
        v = eA[e] === v ? eB[e] : eA[e];
        vs.push(v);
        if (corner.has(v) || v === v0) break;
        const l = inc.get(v), nx = l[0] === e ? l[1] : l[0];
        if (usedE[nx]) break;
        e = nx;
      }
      return vs;
    };
    const mkChain = function (vs, e0) {
      const pts = vs.map(function (v) { return [P[3 * v], P[3 * v + 1], P[3 * v + 2]]; }), n = pts.length, closed = n > 2 && vs[0] === vs[n - 1];
      let len = 0;
      for (let i = 0; i + 1 < n; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]);
      const ch = { pts: pts, vs: vs, closed: closed, len: len, r1: eR1[e0], r2: eR2[e0], type: 'curve' };
      const tol = 2e-4 * diag + 1e-3 * len;
      if (!closed) {                                          // straight?
        const a = pts[0], b = pts[n - 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], dl = Math.hypot(dx, dy, dz);
        let dev = 0;
        if (dl > 0) for (let i = 1; i + 1 < n; i++) { const x = pts[i][0] - a[0], y = pts[i][1] - a[1], z = pts[i][2] - a[2], t = (x * dx + y * dy + z * dz) / dl; dev = Math.max(dev, Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t))); }
        if (dl > 0 && dev <= tol) { ch.type = 'line'; ch.p = a; ch.dir = [dx / dl, dy / dl, dz / dl]; return ch; }
      }
      const k = closed ? n - 1 : n;
      if (k >= 4) {                                           // arc or circle?
        let sx = 0, sy = 0, sz = 0;
        for (let i = 0; i < k; i++) { sx += pts[i][0]; sy += pts[i][1]; sz += pts[i][2]; }
        sx /= k; sy /= k; sz /= k;
        let c0 = 0, c1 = 0, c2 = 0, c3 = 0, c4 = 0, c5 = 0;
        for (let i = 0; i < k; i++) { const x = pts[i][0] - sx, y = pts[i][1] - sy, z = pts[i][2] - sz; c0 += x * x; c1 += x * y; c2 += x * z; c3 += y * y; c4 += y * z; c5 += z * z; }
        const E = eig3([c0, c1, c2, c3, c4, c5]), nrm = E.vec[0], u = E.vec[2], w = E.vec[1];
        if (Math.sqrt(Math.max(0, E.val[0]) / k) <= tol) {
          const xs = new Float64Array(k), ys = new Float64Array(k);
          for (let i = 0; i < k; i++) { const x = pts[i][0] - sx, y = pts[i][1] - sy, z = pts[i][2] - sz; xs[i] = x * u[0] + y * u[1] + z * u[2]; ys[i] = x * w[0] + y * w[1] + z * w[2]; }
          const f = fitCircle2(xs, ys);
          if (f && f.rms <= tol && f.r < 50 * diag) { ch.type = 'arc'; ch.r = f.r; ch.n = nrm; ch.c = [sx + f.cx * u[0] + f.cy * w[0], sy + f.cx * u[1] + f.cy * w[1], sz + f.cx * u[2] + f.cy * w[2]]; }
        }
      }
      return ch;
    };
    corner.forEach(function (v) { for (const e of inc.get(v)) if (!usedE[e]) chains.push(mkChain(walk(e, v), e)); });
    for (let e = 0; e < ne; e++) if (!usedE[e]) chains.push(mkChain(walk(e, eA[e]), e));
    for (const r of regs) r.chains = [];
    chains.forEach(function (c, i) { if (c.r1 >= 0) regs[c.r1].chains.push(i); if (c.r2 >= 0 && c.r2 !== c.r1) regs[c.r2].chains.push(i); });
    return { reg: reg, regions: regs, chains: chains, corners: corner.size, noisy: noisy };
  }


  // ---------- 2D profiles: triangulation, offset; solids from profiles ----------
  const area2 = function (l) { let a = 0; for (let i = 0, n = l.length; i < n; i++) { const p = l[i], q = l[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const segX = function (a, b, c, d) {                      // do the open segments ab and cd properly cross?
    const o = function (p, q, r) { return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); };
    const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  };
  // triangles (index triples into the concatenated loops) of a region: loops[0] outer (counter-clockwise), the rest holes
  function triangulate(loops) {
    const pts = [], rings = [];
    for (const l of loops) { const r = []; for (const p of l) { r.push(pts.length); pts.push(p); } rings.push(r); }
    let poly = rings[0].slice();
    const holes = rings.slice(1).map(function (r) { let m = 0; for (let i = 1; i < r.length; i++) if (pts[r[i]][0] > pts[r[m]][0]) m = i; return { r: r, m: m }; });
    holes.sort(function (a, b) { return pts[b.r[b.m]][0] - pts[a.r[a.m]][0]; });
    for (const h of holes) {                                  // bridge each hole to a vertex of the outline that it can see
      const hp = pts[h.r[h.m]];
      let best = -1, bd = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const q = pts[poly[i]], d = (q[0] - hp[0]) * (q[0] - hp[0]) + (q[1] - hp[1]) * (q[1] - hp[1]);
        if (d >= bd) continue;
        let clear = true;
        for (let k = 0; k < poly.length && clear; k++) { const a = pts[poly[k]], b = pts[poly[(k + 1) % poly.length]]; if (segX(hp, q, a, b)) clear = false; }
        for (const g of holes) for (let k = 0; k < g.r.length && clear; k++) { const a = pts[g.r[k]], b = pts[g.r[(k + 1) % g.r.length]]; if (segX(hp, q, a, b)) clear = false; }
        if (clear) { bd = d; best = i; }
      }
      if (best < 0) best = 0;
      const ins = [];
      for (let k = 0; k <= h.r.length; k++) ins.push(h.r[(h.m + k) % h.r.length]);
      ins.push(poly[best]);
      poly = poly.slice(0, best + 1).concat(ins, poly.slice(best + 1));
    }
    const tri = [], cr = function (a, b, c) { return (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]); };
    let guard = 0;
    while (poly.length > 3 && guard++ < 100000) {
      const n = poly.length;
      let cut = -1, fallback = -1;
      for (let i = 0; i < n && cut < 0; i++) {
        const a = poly[(i + n - 1) % n], b = poly[i], c = poly[(i + 1) % n], ar = cr(a, b, c);
        if (ar <= 1e-14) { if (ar > -1e-14 && fallback < 0) fallback = i; continue; }
        let ear = true;
        for (let k = 0; k < n && ear; k++) {
          const v = poly[k];
          if (v === a || v === b || v === c) continue;
          const p = pts[v];
          if ((p[0] === pts[a][0] && p[1] === pts[a][1]) || (p[0] === pts[b][0] && p[1] === pts[b][1]) || (p[0] === pts[c][0] && p[1] === pts[c][1])) continue;
          if (cr(a, b, v) >= 0 && cr(b, c, v) >= 0 && cr(c, a, v) >= 0) ear = false;
        }
        if (ear) cut = i;
      }
      if (cut < 0) cut = fallback >= 0 ? fallback : 0;
      const a = poly[(cut + n - 1) % n], b = poly[cut], c = poly[(cut + 1) % n];
      if (cr(a, b, c) > 1e-14) tri.push(a, b, c);
      poly.splice(cut, 1);
    }
    if (poly.length === 3 && cr(poly[0], poly[1], poly[2]) > 1e-14) tri.push(poly[0], poly[1], poly[2]);
    return tri;
  }
  // move a closed loop sideways by d towards its left (into the material, for outlines and holes alike); null if it collapses
  function offsetLoop(l, d) {
    const n = l.length, out = [];
    if (d === 0) return l.map(function (p) { return [p[0], p[1]]; });
    for (let i = 0; i < n; i++) {
      const p = l[(i + n - 1) % n], q = l[i], r = l[(i + 1) % n];
      let ax = q[0] - p[0], ay = q[1] - p[1], bx = r[0] - q[0], by = r[1] - q[1];
      const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
      ax /= la; ay /= la; bx /= lb; by /= lb;
      const k = 1 + (-ay) * (-by) + ax * bx, f = d / Math.max(k, 0.25);
      out.push([q[0] + (-ay - by) * f, q[1] + (ax + bx) * f]);
    }
    const a0 = area2(l), a1 = area2(out);
    if (a0 * a1 <= 0) return null;
    for (let i = 0; i < n; i++) {                              // an edge that turned round means the loop pinched off
      const p = l[i], q = l[(i + 1) % n], P = out[i], Q = out[(i + 1) % n];
      if ((q[0] - p[0]) * (Q[0] - P[0]) + (q[1] - p[1]) * (Q[1] - P[1]) < 0) return null;
    }
    if (n <= 400) for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (segX(out[i], out[(i + 1) % n], out[j], out[(j + 1) % n])) return null; }
    return out;
  }
  function soupToMesh(tris) {                                 // weld, drop slivers, wind every triangle like its neighbours, volume positive
    const m = weld(new Float32Array(tris), null);
    let v = 0; const P = m.positions, I = m.indices;
    {
      const nv = P.length / 3, nt = I.length / 3, em = new Map(), seen = new Uint8Array(nt), stack = [];
      for (let h = 0; h < I.length; h++) { const a = I[h], b = I[h % 3 === 2 ? h - 2 : h + 1], k = a < b ? a * nv + b : b * nv + a; if (em.has(k)) em.get(k).push(h); else em.set(k, [h]); }
      for (let s0 = 0; s0 < nt; s0++) {
        if (seen[s0]) continue;
        seen[s0] = 1; stack.push(s0);
        while (stack.length) {
          const t = stack.pop();
          for (let c = 0; c < 3; c++) {
            const h = 3 * t + c, a = I[h], b = I[c === 2 ? h - 2 : h + 1], l = em.get(a < b ? a * nv + b : b * nv + a);
            if (l.length !== 2) continue;
            const o = l[0] === h ? l[1] : l[0], u = (o / 3) | 0;
            if (seen[u]) continue;
            if (I[o] === a) { const x = I[3 * u + 1]; I[3 * u + 1] = I[3 * u + 2]; I[3 * u + 2] = x; }   // same direction on both sides: turn the neighbour over
            seen[u] = 1; stack.push(u);
          }
        }
      }
    }
    for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2]; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
    if (v < 0) for (let t = 0; t < I.length; t += 3) { const x = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = x; }
    return m;
  }
  // regions: [{loops}] with loops[0] the outline (ccw) and the rest holes (cw). frame: {o, u, v, n}.
  // opt: z0, z1, draft (rad, + = narrower towards z1), edge 'none'|'chamfer'|'fillet', edgeSize, edgeBoth, shell (wall, open at z1)
  function extrudeSolid(regions, frame, opt) {
    const z0 = Math.min(opt.z0, opt.z1), z1 = Math.max(opt.z0, opt.z1), H = z1 - z0, td = Math.tan(opt.draft || 0), es = opt.edge && opt.edge !== 'none' ? (opt.edgeSize || 0) : 0, sh = opt.shell || 0;
    if (!(H > 0)) throw new Error('depth');
    if (es * (opt.edgeBoth ? 2 : 1) >= H || (sh > 0 && sh >= H)) throw new Error('size');
    const sec = [], round = opt.edge === 'fillet', m = round ? 6 : 1;
    if (es > 0 && opt.edgeBoth && !sh) for (let k = 0; k < m; k++) { const f = k / m * Math.PI / 2; sec.push(round ? [z0 + es * (1 - Math.cos(f)), es * (1 - Math.sin(f))] : [z0, es]); }
    sec.push([z0 + (es > 0 && opt.edgeBoth && !sh ? es : 0), 0]);
    if (es > 0) { sec.push([z1 - es, 0]); for (let k = 1; k <= m; k++) { const f = k / m * Math.PI / 2; sec.push(round ? [z1 - es + es * Math.sin(f), es * (1 - Math.cos(f))] : [z1, es]); } } else sec.push([z1, 0]);
    for (const q of sec) q[1] += (q[0] - z0) * td;
    const P3 = function (p, z) { const o = frame.o, u = frame.u, v = frame.v, n = frame.n; return [o[0] + p[0] * u[0] + p[1] * v[0] + z * n[0], o[1] + p[0] * u[1] + p[1] * v[1] + z * n[1], o[2] + p[0] * u[2] + p[1] * v[2] + z * n[2]]; };
    const T = [], tri3 = function (a, b, c) { T.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
    for (const rg of regions) {
      const ring = function (off) { return rg.loops.map(function (l) { const r = offsetLoop(l, off); if (!r) throw new Error('offset'); return r; }); };
      const wall = function (A, za, B, zb, flip) {
        for (let li = 0; li < A.length; li++) for (let i = 0, n = A[li].length; i < n; i++) {
          const j = (i + 1) % n, a = P3(A[li][i], za), b = P3(A[li][j], za), c = P3(B[li][j], zb), d = P3(B[li][i], zb);
          if (flip) { tri3(a, c, b); tri3(a, d, c); } else { tri3(a, b, c); tri3(a, c, d); }
        }
      };
      const cap = function (R, z, up) {
        const tr = triangulate(R), all = []; for (const l of R) for (const p of l) all.push(p);
        for (let t = 0; t < tr.length; t += 3) { const a = P3(all[tr[t]], z), b = P3(all[tr[t + 1]], z), c = P3(all[tr[t + 2]], z); if (up) tri3(a, b, c); else tri3(a, c, b); }
      };
      const rings = sec.map(function (q) { return ring(q[1]); });
      cap(rings[0], sec[0][0], false);
      for (let k = 0; k + 1 < sec.length; k++) wall(rings[k], sec[k][0], rings[k + 1], sec[k + 1][0], false);
      if (!sh) { cap(rings[rings.length - 1], z1, true); continue; }
      // hollow: the same sections moved in by the wall thickness, from a floor at z0 + shell up to the open top
      const zf = z0 + sh, inner = [[zf, (zf - z0) * td + sh]];
      for (const q of sec) if (q[0] > zf + 1e-9) inner.push([q[0], q[1] + sh]);
      const ir = inner.map(function (q) { return ring(q[1]); });
      cap(ir[0], zf, true);
      for (let k = 0; k + 1 < inner.length; k++) wall(ir[k], inner[k][0], ir[k + 1], inner[k + 1][0], true);
      wall(rings[rings.length - 1], z1, ir[ir.length - 1], z1, false);
    }
    return soupToMesh(T);
  }
  // axis: {p: [x, y], d: [dx, dy]} in the sketch plane; angle in radians (2*PI = full turn)
  function revolveSolid(regions, frame, axis, angle) {
    const full = angle >= 2 * Math.PI - 1e-9, steps = Math.max(8, Math.ceil(angle / (Math.PI / 36))), dl = Math.hypot(axis.d[0], axis.d[1]), dx = axis.d[0] / dl, dy = axis.d[1] / dl;
    let side = 0;
    for (const rg of regions) for (const l of rg.loops) for (const p of l) { const s = (p[0] - axis.p[0]) * -dy + (p[1] - axis.p[1]) * dx; if (Math.abs(s) > 1e-7) { if (side && s * side < 0) throw new Error('axis'); side = s; } }
    if (!side) throw new Error('axis');
    const o = frame.o, u = frame.u, v = frame.v, n = frame.n;
    const P3 = function (p, th) {                             // rotate about the axis: the distance from the axis swings out of the plane
      const t = (p[0] - axis.p[0]) * dx + (p[1] - axis.p[1]) * dy, r = (p[0] - axis.p[0]) * -dy + (p[1] - axis.p[1]) * dx;
      const x = axis.p[0] + t * dx + r * Math.cos(th) * -dy, y = axis.p[1] + t * dy + r * Math.cos(th) * dx, z = r * Math.sin(th);
      return [o[0] + x * u[0] + y * v[0] + z * n[0], o[1] + x * u[1] + y * v[1] + z * n[1], o[2] + x * u[2] + y * v[2] + z * n[2]];
    };
    const T = [], tri3 = function (a, b, c) { T.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
    for (const rg of regions) {
      for (const l of rg.loops) for (let i = 0, m = l.length; i < m; i++) {
        const j = (i + 1) % m;
        for (let k = 0; k < steps; k++) {
          const t0 = angle * k / steps, t1 = full && k === steps - 1 ? 0 : angle * (k + 1) / steps;
          const a = P3(l[i], t0), b = P3(l[j], t0), c = P3(l[j], t1), d = P3(l[i], t1);
          tri3(a, b, c); tri3(a, c, d);
        }
      }
      if (!full) {
        const tr = triangulate(rg.loops), all = []; for (const l of rg.loops) for (const p of l) all.push(p);
        for (let t = 0; t < tr.length; t += 3) { tri3(P3(all[tr[t]], 0), P3(all[tr[t + 1]], 0), P3(all[tr[t + 2]], 0)); tri3(P3(all[tr[t]], angle), P3(all[tr[t + 2]], angle), P3(all[tr[t + 1]], angle)); }
      }
    }
    // walls and caps were wound for one side of the axis; on the other side everything is mirrored, which soupToMesh undoes
    return soupToMesh(T);
  }

  // ---------- boolean of two closed meshes ----------
  // op: 'union' | 'subtract' (A minus B) | 'intersect'
  function boolean(A, B, op, prog) {
    const PA = A.positions, IA = A.indices, PB = B.positions, IB = B.indices, ntA = IA.length / 3, ntB = IB.length / 3;
    const bvA = buildBVH(PA, IA), bvB = buildBVH(PB, IB);
    let mnx = Infinity, mxx = -Infinity;
    for (let i = 0; i < PA.length; i++) { if (PA[i] < mnx) mnx = PA[i]; if (PA[i] > mxx) mxx = PA[i]; }
    for (let i = 0; i < PB.length; i++) { if (PB[i] < mnx) mnx = PB[i]; if (PB[i] > mxx) mxx = PB[i]; }
    const diag = (mxx - mnx) || 1, eps = 1e-11 * diag;
    // 1) which triangles cut which
    const cutA = new Map(), cutB = new Map(), st = [], nb = bvB.nb, nl = bvB.nl, order = bvB.order;
    for (let t = 0; t < ntA; t++) {
      const a0 = 3 * IA[3 * t], a1 = 3 * IA[3 * t + 1], a2 = 3 * IA[3 * t + 2];
      const x0 = Math.min(PA[a0], PA[a1], PA[a2]) - eps, x1 = Math.max(PA[a0], PA[a1], PA[a2]) + eps, y0 = Math.min(PA[a0 + 1], PA[a1 + 1], PA[a2 + 1]) - eps, y1 = Math.max(PA[a0 + 1], PA[a1 + 1], PA[a2 + 1]) + eps, z0 = Math.min(PA[a0 + 2], PA[a1 + 2], PA[a2 + 2]) - eps, z1 = Math.max(PA[a0 + 2], PA[a1 + 2], PA[a2 + 2]) + eps;
      st.length = 0; st.push(0);
      while (st.length) {
        const node = st.pop(), o = 6 * node;
        if (x1 < nb[o] || x0 > nb[o + 3] || y1 < nb[o + 1] || y0 > nb[o + 4] || z1 < nb[o + 2] || z0 > nb[o + 5]) continue;
        const l = nl[2 * node];
        if (l >= 0) { st.push(l, nl[2 * node + 1]); continue; }
        const s = -l - 1, e = s + nl[2 * node + 1];
        for (let i = s; i < e; i++) {
          const tb = order[i], b0 = 3 * IB[3 * tb], b1 = 3 * IB[3 * tb + 1], b2 = 3 * IB[3 * tb + 2];
          if (segTri(PA, a0, a1, PB, b0, b1, b2) || segTri(PA, a1, a2, PB, b0, b1, b2) || segTri(PA, a2, a0, PB, b0, b1, b2) ||
              segTri(PB, b0, b1, PA, a0, a1, a2) || segTri(PB, b1, b2, PA, a0, a1, a2) || segTri(PB, b2, b0, PA, a0, a1, a2)) {
            if (cutA.has(t)) cutA.get(t).push(tb); else cutA.set(t, [tb]);
            if (cutB.has(tb)) cutB.get(tb).push(t); else cutB.set(tb, [t]);
          }
        }
      }
    }
    if (prog) prog(0.2);
    const out = [], ids = [];                                 // triangle soup of the result; ids: source vertex (or -1) per corner
    const edgePts = new Map();                                // per source edge / cut line: the points that landed on it
    const emit = function (pts, vid, flip, base, tags) {       // fan a convex polygon
      if (tags) {
        // a cut may have put a point on an edge that the triangle next door shares: take every such point in, so both match
        let np = null, ni = null;
        for (let k = 0, n = pts.length; k < n; k++) {
          const l = tags[k] >= 0 ? edgePts.get(tags[k]) : null;
          if (np) { np.push(pts[k]); ni.push(vid[k]); }
          if (!l) continue;
          const a = pts[k], b = pts[(k + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz;
          if (l2 === 0) continue;
          const ins = [];
          for (const q of l) { const sp = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy + (q[2] - a[2]) * dz) / l2; if (sp > 1e-9 && sp < 1 - 1e-9) ins.push([sp, q]); }
          if (!ins.length) continue;
          if (!np) { np = pts.slice(0, k + 1); ni = vid.slice(0, k + 1); }
          ins.sort(function (x, y) { return x[0] - y[0]; });
          for (const q of ins) { np.push(q[1]); ni.push(-1); }
        }
        if (np) {
          let cx = 0, cy = 0, cz = 0;
          for (const q of pts) { cx += q[0]; cy += q[1]; cz += q[2]; }
          const c = [cx / pts.length, cy / pts.length, cz / pts.length];
          for (let k = 0, n = np.length; k < n; k++) {
            const b = np[flip ? (k + 1) % n : k], d = np[flip ? k : (k + 1) % n], ib = ni[flip ? (k + 1) % n : k], id = ni[flip ? k : (k + 1) % n];
            out.push(c[0], c[1], c[2], b[0], b[1], b[2], d[0], d[1], d[2]);
            ids.push(-1, ib < 0 ? -1 : base + ib, id < 0 ? -1 : base + id);
          }
          return;
        }
      }
      for (let k = 1; k + 1 < pts.length; k++) {
        const a = pts[0], b = pts[flip ? k + 1 : k], c = pts[flip ? k : k + 1];
        out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        ids.push(vid[0] < 0 ? -1 : base + vid[0], vid[flip ? k + 1 : k] < 0 ? -1 : base + vid[flip ? k + 1 : k], vid[flip ? k : k + 1] < 0 ? -1 : base + vid[flip ? k : k + 1]);
      }
    };
    const TAGB = (PA.length / 3) * (PA.length / 3), TAGP = TAGB + (PB.length / 3) * (PB.length / 3);
    // triangles lying in one flat face share a number, so the line where two faces meet has one name however they are triangulated
    const faces = function (P, I, nt) {
      const adj = edgeAdjacency(P, I, P.length / 3, null).adj, par = new Int32Array(nt), N = new Float64Array(4 * nt);
      for (let t = 0; t < nt; t++) {
        par[t] = t;
        const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        N[4 * t] = nx; N[4 * t + 1] = ny; N[4 * t + 2] = nz; N[4 * t + 3] = nx * P[a] + ny * P[a + 1] + nz * P[a + 2];
      }
      const find = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      for (let h = 0; h < 3 * nt; h++) {
        const o = adj[h];
        if (o <= h) continue;
        const t = (h / 3) | 0, u = (o / 3) | 0;
        if (N[4 * t] * N[4 * u] + N[4 * t + 1] * N[4 * u + 1] + N[4 * t + 2] * N[4 * u + 2] < 1 - 1e-10) continue;
        const v = 3 * I[3 * u + (o % 3 + 2) % 3];
        if (Math.abs(N[4 * t] * P[v] + N[4 * t + 1] * P[v + 1] + N[4 * t + 2] * P[v + 2] - N[4 * t + 3]) > eps) continue;
        const ra = find(t), rb = find(u); if (ra !== rb) par[rb] = ra;
      }
      const id = new Int32Array(nt);
      for (let t = 0; t < nt; t++) id[t] = find(t);
      return { adj: adj, id: id };
    };
    const fA = faces(PA, IA, ntA), fB = faces(PB, IB, ntB);
    const side = function (P, I, nt, cuts, Po, Io, bvO, keepInside, flip, base, tagBase, isA, adj) {
      // triangles that are not cut: one inside/outside test per connected patch
      const nvS = P.length / 3, ekey = function (a, b) { return tagBase + (a < b ? a * nvS + b : b * nvS + a); };
      const kept = [];
      const state = new Int8Array(nt), stack = [];
      for (let s = 0; s < nt; s++) {
        if (state[s] || cuts.has(s)) continue;
        const a = 3 * I[3 * s], b = 3 * I[3 * s + 1], c = 3 * I[3 * s + 2];
        const ins = inside(bvO, (P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3) ? 1 : 2;
        state[s] = ins; stack.push(s);
        while (stack.length) {
          const t = stack.pop();
          for (let k = 0; k < 3; k++) { const o = adj[3 * t + k]; if (o < 0) continue; const u = (o / 3) | 0; if (!state[u] && !cuts.has(u)) { state[u] = ins; stack.push(u); } }
        }
      }
      // cut triangles: split along the planes of the triangles that cross them, then test every piece
      cuts.forEach(function (list, t) {
        let frags = [{ p: [], id: [], et: [] }];
        for (let k = 0; k < 3; k++) { const v = I[3 * t + k]; frags[0].p.push([P[3 * v], P[3 * v + 1], P[3 * v + 2]]); frags[0].id.push(v); frags[0].et.push(ekey(v, I[3 * t + (k + 1) % 3])); }
        for (const ot of list) {
          const pairTag = TAGP + (isA ? fA.id[t] * ntB + fB.id[ot] : fA.id[ot] * ntB + fB.id[t]);   // the line where the two faces meet: same name on both meshes
          const a = 3 * Io[3 * ot], b = 3 * Io[3 * ot + 1], c = 3 * Io[3 * ot + 2];
          const A0 = [Po[a], Po[a + 1], Po[a + 2]], e1 = [Po[b] - A0[0], Po[b + 1] - A0[1], Po[b + 2] - A0[2]], e2 = [Po[c] - A0[0], Po[c + 1] - A0[1], Po[c + 2] - A0[2]];
          let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
          const nl2 = Math.hypot(nx, ny, nz);
          if (nl2 === 0) continue;
          nx /= nl2; ny /= nl2; nz /= nl2;
          const d0 = nx * A0[0] + ny * A0[1] + nz * A0[2], next = [];
          const d11 = e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2], d12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2], d22 = e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2], den = d11 * d22 - d12 * d12;
          const bary = function (q) { const w = [q[0] - A0[0], q[1] - A0[1], q[2] - A0[2]], w1 = w[0] * e1[0] + w[1] * e1[1] + w[2] * e1[2], w2 = w[0] * e2[0] + w[1] * e2[1] + w[2] * e2[2]; const v = (d22 * w1 - d12 * w2) / den, ww = (d11 * w2 - d12 * w1) / den; return [1 - v - ww, v, ww]; };
          for (const f of frags) {
            const n = f.p.length, ds = new Array(n);
            let pos = 0, neg = 0;
            for (let k = 0; k < n; k++) { let d = nx * f.p[k][0] + ny * f.p[k][1] + nz * f.p[k][2] - d0; if (Math.abs(d) <= eps) d = 0; ds[k] = d; if (d > 0) pos++; else if (d < 0) neg++; }
            if (!pos || !neg) { next.push(f); continue; }
            // the two points where the plane crosses the outline of this piece
            const X = [];
            for (let k = 0; k < n; k++) {
              const j = (k + 1) % n;
              if (ds[k] === 0) X.push(f.p[k]);
              else if (ds[k] * ds[j] < 0) { const s = ds[k] / (ds[k] - ds[j]); X.push([f.p[k][0] + s * (f.p[j][0] - f.p[k][0]), f.p[k][1] + s * (f.p[j][1] - f.p[k][1]), f.p[k][2] + s * (f.p[j][2] - f.p[k][2])]); }
            }
            // does that crossing line really run through the other triangle? (otherwise its plane is of no concern here)
            let hit = false;
            if (X.length >= 2) {
              const b0 = bary(X[0]), b1 = bary(X[1]);
              let lo = 0, hi = 1;
              for (let k = 0; k < 3; k++) { const u0 = b0[k] + 1e-6, u1 = b1[k] + 1e-6; if (u0 < 0 && u1 < 0) { lo = 2; break; } if (u0 < 0) lo = Math.max(lo, u0 / (u0 - u1)); else if (u1 < 0) hi = Math.min(hi, u0 / (u0 - u1)); }
              hit = hi - lo > -1e-6;
            }
            if (!hit) { next.push(f); continue; }
            { const l = edgePts.get(pairTag); if (l) l.push(X[0], X[1]); else edgePts.set(pairTag, [X[0], X[1]]); }
            const P1 = { p: [], id: [], et: [] }, P2 = { p: [], id: [], et: [] };
            const add = function (G, p, id, tag) { G.p.push(p); G.id.push(id); G.et.push(tag); };
            for (let k = 0; k < n; k++) {
              const j = (k + 1) % n, dk = ds[k], dj = ds[j], tg = f.et[k];
              // et[k] names the source edge that the side k -> k+1 lies on (-1: a cut)
              if (dk >= 0) add(P1, f.p[k], f.id[k], dk === 0 && dj < 0 ? pairTag : tg);
              if (dk <= 0) add(P2, f.p[k], f.id[k], dk === 0 && dj > 0 ? pairTag : tg);
              if (dk * dj < 0) {
                const s = dk / (dk - dj), q = [f.p[k][0] + s * (f.p[j][0] - f.p[k][0]), f.p[k][1] + s * (f.p[j][1] - f.p[k][1]), f.p[k][2] + s * (f.p[j][2] - f.p[k][2])];
                if (tg >= 0) { const l = edgePts.get(tg); if (l) l.push(q); else edgePts.set(tg, [q]); }
                add(P1, q, -1, dk > 0 ? pairTag : tg); add(P2, q, -1, dk < 0 ? pairTag : tg);
              }
            }
            if (P1.p.length >= 3) next.push(P1);
            if (P2.p.length >= 3) next.push(P2);
          }
          frags = next;
        }
        for (const f of frags) {
          let cx = 0, cy = 0, cz = 0;
          for (const q of f.p) { cx += q[0]; cy += q[1]; cz += q[2]; }
          const n = f.p.length;
          if (inside(bvO, cx / n, cy / n, cz / n) === keepInside) kept.push(f);
        }
      });
      return function () {                                    // emit once both meshes have been cut
        for (const f of kept) emit(f.p, f.id, flip, base, f.et);
        const tg3 = [0, 0, 0];
        for (let t = 0; t < nt; t++) {
          if (cuts.has(t) || (state[t] === 1) !== keepInside) continue;
          const pts = [], vid = [];
          for (let k = 0; k < 3; k++) { const v = I[3 * t + k]; pts.push([P[3 * v], P[3 * v + 1], P[3 * v + 2]]); vid.push(v); tg3[k] = ekey(v, I[3 * t + (k + 1) % 3]); }
          emit(pts, vid, flip, base, edgePts.size ? tg3 : null);
        }
      };
    };
    const nvA = PA.length / 3;
    const emA = side(PA, IA, ntA, cutA, PB, IB, bvB, op === 'intersect', false, 0, 0, true, fA.adj);
    if (prog) prog(0.6);
    const emB = side(PB, IB, ntB, cutB, PA, IA, bvA, op !== 'union', op === 'subtract', nvA, TAGB, false, fB.adj);
    emA(); emB();
    if (prog) prog(0.85);
    // 2) join: original vertices by number, new ones by position
    const X = [], grid = new Map(), tol = 1e-10 * diag, inv = 1 / tol, t2 = tol * tol, srcMap = new Map(), I2 = new Uint32Array(ids.length);
    const addNew = function (x, y, z) {
      const cx = Math.floor(x * inv), cy = Math.floor(y * inv), cz = Math.floor(z * inv);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const l = grid.get((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz));
        if (l) for (const u of l) { const ex = X[3 * u] - x, ey = X[3 * u + 1] - y, ez = X[3 * u + 2] - z; if (ex * ex + ey * ey + ez * ez <= t2) return u; }
      }
      const id = X.length / 3, k = cx + ',' + cy + ',' + cz;
      X.push(x, y, z);
      if (grid.has(k)) grid.get(k).push(id); else grid.set(k, [id]);
      return id;
    };
    for (let i = 0; i < ids.length; i++) {
      const s = ids[i], x = out[3 * i], y = out[3 * i + 1], z = out[3 * i + 2];
      if (s >= 0) { let v = srcMap.get(s); if (v === undefined) { v = X.length / 3; X.push(x, y, z); srcMap.set(s, v); } I2[i] = v; }
      else if (s === -2) { I2[i] = X.length / 3; X.push(x, y, z); }
      else I2[i] = addNew(x, y, z);
    }
    const T = [];
    for (let t = 0; t < I2.length; t += 3) if (I2[t] !== I2[t + 1] && I2[t + 1] !== I2[t + 2] && I2[t] !== I2[t + 2]) T.push(I2[t], I2[t + 1], I2[t + 2]);
    const m = compact(new Float32Array(X), new Uint32Array(T));
    return { positions: m.positions, indices: m.indices, cut: cutA.size + cutB.size };
  }

  // ---------- Drawing (6 views / exploded view): one body prepared in world space ----------
  // m = display matrix (column-major 4x4), E = B-rep edge pairs or null, ang = edge angle (deg), smooth = studio light.
  // Returns W (world positions), N (face normals), NN (corner normals), fixed (edge pairs always drawn), sil (va, vb, t1, t2:
  // drawn where the view sees one triangle from the front and the other from the back), lo / hi (world box).
  // Runs in a worker; the result is the same as the old preparation on the page.
  function drawWeld(W, nv, q) {
    const id = new Int32Array(nv), H = new Map(), S2 = new Map();
    const same = function (v, ix, iy, iz) { return Math.round(W[3 * v] / q) === ix && Math.round(W[3 * v + 1] / q) === iy && Math.round(W[3 * v + 2] / q) === iz; };
    for (let i = 0; i < nv; i++) {
      const ix = Math.round(W[3 * i] / q), iy = Math.round(W[3 * i + 1] / q), iz = Math.round(W[3 * i + 2] / q);
      const h = Math.imul(ix | 0, 73856093) ^ Math.imul(iy | 0, 19349663) ^ Math.imul(iz | 0, 83492791);
      const v = H.get(h);
      if (v === undefined) { H.set(h, i); id[i] = i; }
      else if (same(v, ix, iy, iz)) id[i] = v;
      else { const k = ix + ',' + iy + ',' + iz; let w = S2.get(k); if (w === undefined) { w = i; S2.set(k, i); } id[i] = w; }
    }
    return id;
  }
  function drawPrep(P, I, E, m, ang, smooth) {
    const nv = P.length / 3, nt = I.length / 3;
    const W = new Float64Array(P.length);
    for (let i = 0; i < nv; i++) {
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
      W[3 * i] = m[0] * x + m[4] * y + m[8] * z + m[12]; W[3 * i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; W[3 * i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) { const v = W[3 * i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    // weld by position so that edges between separately stored faces still find both triangles
    const q = 1e-5 * (1 + Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])), id = drawWeld(W, nv, q);
    const N = new Float64Array(nt * 3), A = new Float64Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = 3 * I[3 * t], c = 3 * I[3 * t + 1], d = 3 * I[3 * t + 2];
      const ux = W[c] - W[a], uy = W[c + 1] - W[a + 1], uz = W[c + 2] - W[a + 2], vx = W[d] - W[a], vy = W[d + 1] - W[a + 1], vz = W[d + 2] - W[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; A[t] = l;
    }
    // edges in flat arrays: va, vb, t1, t2 (-1 when only one triangle), count
    const em = new Map(), cap = 3 * nt, eA = new Int32Array(cap), eB = new Int32Array(cap), eT1 = new Int32Array(cap), eT2 = new Int32Array(cap), eN = new Int32Array(cap);
    let ne = 0;
    for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) {
      const a = id[I[3 * t + c]], bb = id[I[3 * t + (c + 1) % 3]]; if (a === bb) continue;
      const k = a < bb ? a * nv + bb : bb * nv + a, e = em.get(k);
      if (e === undefined) { em.set(k, ne); eA[ne] = a; eB[ne] = bb; eT1[ne] = t; eT2[ne] = -1; eN[ne] = 1; ne++; }
      else { if (eT2[e] < 0) eT2[e] = t; eN[e]++; }
    }
    const brep = !!(E && E.length), cosA = Math.cos(ang * Math.PI / 180);
    const fixed = new Int32Array((brep ? E.length : 0) + 2 * ne), sil = new Int32Array(4 * ne);
    let nf = 0, ns = 0;
    if (brep) for (let i = 0; i < E.length; i += 2) { fixed[nf++] = E[i]; fixed[nf++] = E[i + 1]; }
    for (let e = 0; e < ne; e++) {
      if (eT2[e] < 0 || eN[e] > 2) { if (!brep) { fixed[nf++] = eA[e]; fixed[nf++] = eB[e]; } continue; }
      const t1 = eT1[e], t2 = eT2[e], c = N[3 * t1] * N[3 * t2] + N[3 * t1 + 1] * N[3 * t2 + 1] + N[3 * t1 + 2] * N[3 * t2 + 2];
      if (!brep && c < cosA) { fixed[nf++] = eA[e]; fixed[nf++] = eB[e]; } else { sil[ns++] = eA[e]; sil[ns++] = eB[e]; sil[ns++] = t1; sil[ns++] = t2; }
    }
    // per-corner normals: flat (as the 3D view) or smooth inside the edge angle (studio light)
    const NN = new Float32Array(nt * 9), cosS = Math.cos(Math.max(ang, 20) * Math.PI / 180);
    let off = null, inc = null;
    if (smooth) {   // triangles around each welded vertex, in flat arrays
      off = new Int32Array(nv + 1); inc = new Int32Array(3 * nt);
      for (let k = 0; k < 3 * nt; k++) off[id[I[k]] + 1]++;
      for (let v = 0; v < nv; v++) off[v + 1] += off[v];
      const at = off.slice(0, nv);
      for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) inc[at[id[I[3 * t + c]]]++] = t;
    }
    for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) {
      let nx = N[3 * t], ny = N[3 * t + 1], nz = N[3 * t + 2];
      if (smooth) {
        nx = ny = nz = 0;
        const v0 = id[I[3 * t + c]];
        for (let j = off[v0], je = off[v0 + 1]; j < je; j++) { const u = inc[j];
          if (N[3 * t] * N[3 * u] + N[3 * t + 1] * N[3 * u + 1] + N[3 * t + 2] * N[3 * u + 2] < cosS) continue;
          nx += N[3 * u] * A[u]; ny += N[3 * u + 1] * A[u]; nz += N[3 * u + 2] * A[u];
        }
      }
      NN[9 * t + 3 * c] = nx; NN[9 * t + 3 * c + 1] = ny; NN[9 * t + 3 * c + 2] = nz;
    }
    return { W: W, N: N, NN: NN, fixed: fixed.slice(0, nf), sil: sil.slice(0, ns), lo: lo, hi: hi };
  }

  return { replaceFaceVerts: replaceFaceVerts, replaceCurvedVerts: replaceCurvedVerts, edgeTool: edgeTool, facePrism: facePrism, shellMesh: shellMesh, moveCylFace: moveCylFace, skModel: skModel, skSolve: skSolve, skAnalyse: skAnalyse, skCurValue: skCurValue, skCompact: skCompact, skDeleteEnts: skDeleteEnts, skMerge: skMerge, skFlat: skFlat, skFromFlat: skFromFlat, skRes: skRes, skVarMap: skVarMap, skGetX: skGetX, skScale: skScale, SK_DIMS: SK_DIMS,
    parse: parse, weld: weld, decimate: decimate, split: split, triangulate: triangulate, offsetLoop: offsetLoop, extrudeSolid: extrudeSolid, revolveSolid: revolveSolid, boolean: boolean, borderEdges: borderEdges, borderLoops: borderLoops, stitch: stitch, fillHoles: fillHoles, features: features, boundary: boundary, fillHoles: fillHoles, featEdges: featEdges, fitFace: fitFace, splitAdv: splitAdv, edgeAdjacency: edgeAdjacency, writeSTL: writeSTL, writeOBJ: writeOBJ, zipStore: zipStore,
    buildBVH: buildBVH, raycast: raycast, undercut: undercut, collide: collide, stats: stats, topology: topology, deviation: deviation, rigidFit: rigidFit, icp: icp,
    undercutMerge: undercutMerge, collideMerge: collideMerge, collideContain: collideContain, deviationMerge: deviationMerge, featuresPut: featuresPut, featuresFresh: featuresNow, meshKey: meshKey, drawPrep: drawPrep, segment: segment, segFit: segFit, segNeighbours: segNeighbours, dynamesh: dynamesh, smooth: smooth, smPrep: smPrep, smDab: smDab, scDab: scDab, scMask: scMask, scGrab: scGrab, scPull: scPull, msBrush: msBrush, msFlood: msFlood, msGrow: msGrow, msOffset: msOffset, msSmooth: msSmooth, msSplit: msSplit, qcArea: qcArea, qcSimplify: qcSimplify, qcSmooth: qcSmooth, qcSpline: qcSpline, qcStroke: qcStroke, qcKnife: qcKnife, qcTrim: qcTrim, curvAt: curvAt, refitBVH: refitBVH, extrudePlane: extrudePlane };
}
