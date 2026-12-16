// Tests for Dynamesh (core.dynamesh). Run: node src/test_dyna.js  (after python3 src/build.py)
const fs = require('fs'), path = require('path');
const core = (new Function(fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8') + ';return MeshCore();'))();
let fails = 0;
function ok(name, cond, extra) { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!cond) fails++; }
function box(x0, y0, z0, x1, y1, z1) {
  const P = new Float32Array([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]);
  const I = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  return { positions: P, indices: I };
}
function sphere(r, cx, cy, cz, nu, nv) {
  const P = [], I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { const th = Math.PI * j / nv, ph = 2 * Math.PI * i / nu; P.push(cx + r * Math.sin(th) * Math.cos(ph), cy + r * Math.sin(th) * Math.sin(ph), cz + r * Math.cos(th)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + (i + 1) % nu, c = a + nu, d = b + nu; if (j) I.push(a, d, b); if (j < nv - 1) I.push(a, c, d); }
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}
function volume(m) {
  const P = m.positions, I = m.indices; let v = 0;
  for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2]; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
  return v / 6;
}
function closed(m) {                       // every directed edge has its reverse, and only once
  const I = m.indices, E = new Map(); let bad = 0;
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3], key = a * 4294967296 + b; E.set(key, (E.get(key) || 0) + 1); }
  for (const [key, c] of E) { const a = Math.floor(key / 4294967296), b = key % 4294967296; if (c !== 1 || E.get(b * 4294967296 + a) !== 1) bad++; }
  return bad;
}
function maxDist(m, f) { let d = 0; const P = m.positions; for (let i = 0; i < P.length; i += 3) d = Math.max(d, Math.abs(f(P[i], P[i + 1], P[i + 2]))); return d; }

// a sphere R10: closed, right volume, vertices on the sphere
let t0 = Date.now();
const s = core.dynamesh([sphere(10, 0, 0, 0, 48, 24)], { res: 64, smooth: 0 });
ok('sphere: closed, outward', closed(s) === 0 && volume(s) > 0, closed(s) + ' bad edges, ' + (s.indices.length / 3) + ' tris, ' + (Date.now() - t0) + ' ms');
ok('sphere: volume within 3%', Math.abs(volume(s) / volume(sphere(10, 0, 0, 0, 48, 24)) - 1) < 0.03, volume(s).toFixed(1));
ok('sphere: on the surface (< h/2)', maxDist(s, function (x, y, z) { return Math.hypot(x, y, z) - 10; }) < s.h * 0.5 + 0.05, maxDist(s, function (x, y, z) { return Math.hypot(x, y, z) - 10; }).toFixed(3) + ' h ' + s.h.toFixed(3));
// two crossing boxes in one body join into one closed shell (the union)
const A = box(0, 0, 0, 20, 10, 10), B = box(10, 5, 5, 30, 15, 15);
const two = { positions: new Float32Array([...A.positions, ...B.positions]), indices: new Uint32Array([...A.indices, ...Array.from(B.indices, function (i) { return i + 8; })]) };
const u = core.dynamesh([two], { res: 120, sharp: true });
ok('two boxes: closed union', closed(u) === 0, closed(u));
ok('two boxes: union volume 3750 (±2%)', Math.abs(volume(u) / 3750 - 1) < 0.02, volume(u).toFixed(1));
const edge = maxDist(u, function (x, y, z) {   // distance to the union of the boxes' surfaces
  const db = function (p0, p1, x, y, z) { const dx = Math.max(p0[0] - x, x - p1[0]), dy = Math.max(p0[1] - y, y - p1[1]), dz = Math.max(p0[2] - z, z - p1[2]); return Math.max(dx, dy, dz); };
  return Math.min(db([0, 0, 0], [20, 10, 10], x, y, z), db([10, 5, 5], [30, 15, 15], x, y, z));
});
ok('sharp edges kept (vertices within h/10 of the boxes)', edge < u.h * 0.1, edge.toFixed(4) + ' h ' + u.h.toFixed(3));
const soft = core.dynamesh([two], { res: 120, sharp: false });
ok('without sharp: corners rounded', volume(soft) < volume(u));
// subtract and intersect (two groups)
const sub = core.dynamesh([{ positions: A.positions, indices: A.indices, g: 0 }, { positions: B.positions, indices: B.indices, g: 1 }], { res: 100, op: 'sub', sharp: true });
ok('subtract: 2000 - 250 = 1750', closed(sub) === 0 && Math.abs(volume(sub) / 1750 - 1) < 0.02, volume(sub).toFixed(1));
const and = core.dynamesh([{ positions: A.positions, indices: A.indices, g: 0 }, { positions: B.positions, indices: B.indices, g: 1 }], { res: 100, op: 'and', sharp: true });
ok('intersect: 250', closed(and) === 0 && Math.abs(volume(and) / 250 - 1) < 0.03, volume(and).toFixed(1));
// two walls closer than a cell (two sheets in one cell): each sheet keeps its own vertices, the result stays closed
const C = box(0, 0, 0, 10, 10, 10), D = box(10.25, 0.3, 0.3, 20, 9.7, 9.7);
const gap = core.dynamesh([{ positions: new Float32Array([...C.positions, ...D.positions]), indices: new Uint32Array([...C.indices, ...Array.from(D.indices, function (i) { return i + 8; })]) }], { h: 0.5, sharp: true });
ok('thin gap between two blocks: closed', closed(gap) === 0, closed(gap));
// smoothing keeps the volume (Taubin) and the result stays closed
const sm = core.dynamesh([sphere(10, 0, 0, 0, 48, 24)], { res: 64, smooth: 10 });
ok('smoothing: closed, volume within 3%', closed(sm) === 0 && Math.abs(volume(sm) / volume(s) - 1) < 0.03, volume(sm).toFixed(1));
// a mesh with its triangles facing inwards gives the same result
const inv = sphere(10, 0, 0, 0, 48, 24); for (let t = 0; t < inv.indices.length; t += 3) { const x = inv.indices[t + 1]; inv.indices[t + 1] = inv.indices[t + 2]; inv.indices[t + 2] = x; }
const si = core.dynamesh([inv], { res: 64 });
ok('inward-facing mesh: same result', si.indices.length === s.indices.length && volume(si) > 0);
// resolution sets the triangle count; cell size wins over it
const lo = core.dynamesh([sphere(10, 0, 0, 0, 48, 24)], { res: 32 }), hs = core.dynamesh([sphere(10, 0, 0, 0, 48, 24)], { h: 0.5, res: 32 });
ok('resolution: more cells, more triangles', lo.indices.length < s.indices.length && Math.abs(hs.h - 0.5) < 1e-9);
// speed: a 200k-triangle sphere at resolution 400
const big = sphere(20, 0, 0, 0, 632, 316);
t0 = Date.now(); const bg = core.dynamesh([big], { res: 400, sharp: true, smooth: 2 }); const ms = Date.now() - t0;
ok('200k triangles at 400: under 8 s, closed', ms < 8000 && closed(bg) === 0, ms + ' ms, ' + (bg.indices.length / 3) + ' tris');
console.log(fails ? 'FAILS ' + fails : 'ALL OK');
process.exitCode = fails ? 1 : 0;
