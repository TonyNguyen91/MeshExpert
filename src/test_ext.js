// Tests for Extrude to plane (core.extrudePlane + the Manifold union). Run: node src/test_ext.js  (after python3 src/build.py)
const fs = require('fs'), path = require('path');
const rd = function (f) { return fs.readFileSync(path.join(__dirname, f), 'utf8'); };
const core = (new Function(rd('core.js') + ';return MeshCore();'))();
global.location = { href: 'file:///x/' };
const mf = new Function(rd('manifold_embed.js').replace('createRequire("")', 'createRequire(' + JSON.stringify(__filename) + ')') + ';return {M: ManifoldModule, b: MANIFOLD_WASM_B64};')();
let fails = 0;
function ok(name, cond, extra) { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!cond) fails++; }
const D = Math.PI / 180, mesh = function (P, I) { return { positions: new Float32Array(P), indices: new Uint32Array(I) }; };
function lathe(prof, n, c) {                                    // [r, z] from the bottom up, closed on the axis
  const P = [], I = [], row = prof.map(function (q) { const a = []; for (let i = 0; i < (q[0] ? n : 1); i++) { a.push(P.length / 3); P.push(c[0] + q[0] * Math.cos(2 * Math.PI * i / n), c[1] + q[0] * Math.sin(2 * Math.PI * i / n), c[2] + q[1]); } return a; });
  for (let j = 0; j + 1 < row.length; j++) for (let i = 0; i < n; i++) { const a = row[j], b = row[j + 1], g = function (r, k) { return r[k % r.length]; }; if (a.length > 1) I.push(g(a, i), g(a, i + 1), g(b, i)); if (b.length > 1) I.push(g(a, i + 1), g(b, i + 1), g(b, i)); }
  return mesh(P, I);
}
const ball = function (r, z, n) { const p = []; for (let i = 0; i <= n / 2; i++) { const a = -Math.PI / 2 + Math.PI * i / (n / 2); p.push([i && i < n / 2 ? r * Math.cos(a) : 0, r * Math.sin(a)]); } return lathe(p, n, [0, 0, z]); };
const turn = function (m, f) { const P = Array.from(m.positions); for (let i = 0; i < P.length; i += 3) { const q = f(P[i], P[i + 1], P[i + 2]); P[i] = q[0]; P[i + 1] = q[1]; P[i + 2] = q[2]; } return mesh(P, m.indices); };
const ico = function (r, z, n) {                                // even triangles, as a scan has
  const g = (1 + Math.sqrt(5)) / 2; let P = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]], I = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  const un = function (p) { const l = Math.hypot(p[0], p[1], p[2]); return p.map(function (v) { return v / l; }); }; P = P.map(un);
  for (; n; n--) { const M = new Map(), J = [], mid = function (a, b) { const k = Math.min(a, b) * 1e7 + Math.max(a, b); if (!M.has(k)) { M.set(k, P.length); P.push(un(P[a].map(function (v, i) { return v + P[b][i]; }))); } return M.get(k); };
    for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2], x = mid(a, b), y = mid(b, c), q = mid(c, a); J.push(a, x, q, b, y, x, c, q, y, x, y, q); } I = J; }
  return mesh(P.flatMap(function (p) { return [p[0] * r, p[1] * r, p[2] * r + z]; }), I);
};
const box = function (x0, y0, z0, x1, y1, z1) { return mesh([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]); };
const join = function (l) { const P = [], I = []; for (const m of l) { const n = P.length / 3; for (const v of m.positions) P.push(v); for (const v of m.indices) I.push(v + n); } return mesh(P, I); };
(async function () {
  const w = await mf.M({ wasmBinary: Buffer.from(mf.b, 'base64') }); w.setup();
  const near = function (a, b, rel) { return Math.abs(a - b) <= rel * Math.abs(b); };
  function go(m, deg) {
    const t0 = performance.now(), r = core.extrudePlane(m, { draft: deg * D }), t1 = performance.now();
    const l = r.solids.map(function (s) { const q = new w.Mesh({ numProp: 3, vertProperties: s.positions, triVerts: s.indices }); q.merge(); return new w.Manifold(q); });
    const u = w.Manifold.union(l), o = u.getMesh(), t2 = performance.now(), bb = u.boundingBox();
    const top = core.topology(o.triVerts, o.vertProperties.length / 3);
    return { v: u.volume(), n: r.solids.length, tri: o.triVerts.length / 3, bb: bb, levels: r.levels, flat: r.flat, closed: top.border === 0 && top.nonManifold === 0, parts: u.decompose().length, genus: u.genus(), u: u, P: o.vertProperties, I: o.triVerts, s: (t1 - t0).toFixed(0) + '+' + (t2 - t1).toFixed(0) + 'ms' };
  }
  const say = function (r) { return 'V ' + r.v.toFixed(1) + ', ' + r.n + ' solids, ' + r.tri + ' tris, parts ' + r.parts + ', genus ' + r.genus + ', ' + r.s; };
  // the user's own case: R 32.8224583315638, plane 100 mm from the centre (Onshape's result as reference)
  const R = 32.8224583315638, S = ball(R, 100, 256);
  let r = go(S, 0), V = 2 / 3 * Math.PI * R ** 3 + Math.PI * R * R * 100;
  ok('Sphere 0 deg: volume, closed', near(r.v, V, 1e-3) && r.closed && r.parts === 1, say(r) + ' ref ' + V.toFixed(1));
  ok('Sphere 0 deg: radius on the plane', near(r.bb.max[0], R, 1e-3), r.bb.max[0]);
  r = go(S, 5); { const r1 = 32.6975589682411, h1 = 102.8606657346915, r2 = 41.696701142756, cap = R - 2.8606657346915; V = Math.PI * h1 / 3 * (r1 * r1 + r1 * r2 + r2 * r2) + Math.PI * cap * cap * (R - cap / 3); }
  ok('Sphere 5 deg: volume, closed', near(r.v, V, 1e-3) && r.closed && r.parts === 1, say(r) + ' ref ' + V.toFixed(1));
  ok('Sphere 5 deg: radius on the plane 41.6967', Math.abs(r.bb.max[0] - 41.696701142756) < 0.02, r.bb.max[0]);
  ok('Sphere 5 deg: contour 2.8607 above the centre', r.flat && r.levels.length === 1 && Math.abs(r.levels[0] - 102.8606657) < 0.02, r.levels);
  { const c = ball(R, 0, 72), q = go(turn(c, function (x, y, z) { return [z, x * 0.8 - y * 0.6, x * 0.6 + y * 0.8 + 100]; }), 5); ok('The same ball lying on its side: one clean level wall', q.n === 1 && q.flat && q.closed && near(q.v, 513695, 4e-3), say(q)); }
  const T5 = Math.tan(5 * D);
  r = go(box(0, 0, 30, 20, 10, 40), 0); ok('Box 0 deg', near(r.v, 8000, 1e-6) && r.closed && r.tri === 12, say(r));
  r = go(box(0, 0, 30, 20, 10, 40), 5); { const f = function (z) { return (20 + 2 * z * T5) * (10 + 2 * z * T5); }; V = 40 / 6 * (f(0) + 4 * f(20) + f(40)); }
  ok('Box 5 deg: flat walls, sharp corners', near(r.v, V, 1e-5) && r.closed && r.tri <= 20, say(r) + ' ref ' + V.toFixed(2));
  // steps: a wide plate with a boss on it, and a mushroom (wide on top)
  const step = lathe([[0, 0], [20, 0], [20, 5], [8, 5], [8, 15], [0, 15]], 96, [0, 0, 10]), A = 48 * Math.sin(2 * Math.PI / 96);
  r = go(step, 0); ok('Plate with a boss 0 deg', near(r.v, A * (400 * 15 + 64 * 10), 1e-5) && r.closed && r.parts === 1 && r.levels.length === 2, say(r));
  r = go(lathe([[0, 0], [5, 0], [5, 20], [18, 20], [18, 24], [0, 24]], 96, [0, 0, 10]), 0); ok('Mushroom 0 deg', near(r.v, A * 324 * 34, 1e-5) && r.closed, say(r));
  // a plate with a round hole: 0 deg keeps the hole; 5 deg closes it where the walls meet
  const ring = function (n) { const P = [], I = [], pr = [[5, 0], [30, 0], [30, 10], [5, 10]]; for (const q of pr) for (let i = 0; i < n; i++) P.push(q[0] * Math.cos(2 * Math.PI * i / n), q[0] * Math.sin(2 * Math.PI * i / n), 90 + q[1]); for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n, c = ((j + 1) % 4) * n + i, d = ((j + 1) % 4) * n + (i + 1) % n; I.push(a, b, c, b, d, c); } return mesh(P, I); };
  r = go(ring(96), 0); ok('Plate with a hole 0 deg', near(r.v, A * (900 - 25) * 100, 1e-5) && r.closed && r.genus === 1, say(r));
  r = go(ring(96), 5); { const r2 = 30 + 100 * T5, hh = 5 / T5; V = A * (100 / 3 * (900 + 30 * r2 + r2 * r2) - 25 * hh / 3); }
  ok('Plate with a hole 5 deg: the hole closes', near(r.v, V, 2e-4) && r.closed && r.genus === 0 && r.parts === 1, say(r) + ' ref ' + V.toFixed(0));
  // a lying cylinder: the contour is not level
  const lie = turn(lathe([[0, -20], [10, -20], [10, 20], [0, 20]], 128, [0, 0, 0]), function (x, y, z) { return [z, y, -x + 50]; });
  r = go(lie, 0); ok('Lying cylinder 0 deg', near(r.v, 40 * (20 * 50 + Math.PI * 50), 1e-3) && r.closed, say(r));
  r = go(lie, 5); ok('Lying cylinder 5 deg', r.closed && r.parts === 1 && Math.abs(r.bb.max[1] - (10 / Math.cos(5 * D) + 50 * T5)) < 0.02 && Math.abs(r.bb.max[0] - (20 + 60 * T5)) < 0.02, say(r) + ' ' + r.bb.max);
  // a needle steeper than the draft: only its tip counts
  r = go(lathe([[0, 0], [1, 0], [0, 30]], 48, [0, 0, 10]), 5); V = Math.PI / 3 * (40 * T5) ** 2 * 40; ok('Needle 5 deg: a cone from its tip', near(r.v, V, 0.01) && r.closed, say(r) + ' ref ' + V.toFixed(1));
  // knife edge
  r = go(mesh([0, -0.5, 20, 30, -0.5, 20, 30, 0.5, 20, 0, 0.5, 20, 0, 0, 40, 30, 0, 40], [0, 3, 2, 0, 2, 1, 0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 3, 0, 4, 1, 2, 5]), 5);
  V = 30 * 40 * 40 * T5 + Math.PI / 3 * (40 * T5) ** 2 * 40; ok('Knife edge 5 deg', near(r.v, V, 0.01) && r.closed, say(r) + ' ref ' + V.toFixed(1));
  // the plane goes through the body
  r = go(ball(10, 0, 128), 0); ok('Plane through the middle', near(r.v, 2 / 3 * Math.PI * 1000, 2e-3) && r.closed, say(r));
  r = go(ball(10, 4, 128), 5); ok('Plane through, 5 deg', r.closed && r.parts === 1 && Math.abs(r.bb.max[0] - (10 / Math.cos(5 * D) + 4 * T5)) < 0.02, say(r) + ' ' + r.bb.max[0]);
  r = go(ball(10, -4, 128), 5); ok('Plane above the middle', r.closed && near(r.v, Math.PI * 36 * (10 - 2), 3e-3), say(r));
  // several bodies in one mesh, an open sheet, an inside-out mesh
  r = go(join([ball(5, 20, 64), turn(ball(5, 20, 64), function (x, y, z) { return [x + 30, y, z]; })]), 3); ok('Two balls', r.closed && r.parts === 2, say(r));
  r = go(join([ball(5, 20, 64), turn(ball(5, 40, 64), function (x, y, z) { return [x + 6, y, z]; })]), 3); ok('Two balls, one falls on the other', r.closed && r.parts === 1, say(r));
  r = go(mesh([0, 0, 10, 10, 0, 10, 10, 10, 12, 0, 10, 12], [0, 2, 1, 0, 3, 2]), 0); ok('Open sheet facing down', near(r.v, 1100, 1e-5) && r.closed, say(r));
  { const m = ball(R, 100, 64), I = m.indices.slice(); for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } const q = go({ positions: m.positions, indices: I }, 5), p = go(m, 5); ok('Inside out gives the same', near(q.v, p.v, 1e-6)); }
  // a spiral ramp over itself (as a screw thread), a rough scan, a dense mesh
  { const P = [], I = [], n = 60 * 3; for (let i = 0; i <= n; i++) { const g = i / 60 * 2 * Math.PI, z = 10 + i / 60 * 5; for (const q of [[8, 0], [12, 0], [12, 2], [8, 2]]) P.push(q[0] * Math.cos(g), q[0] * Math.sin(g), z + q[1]); }
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = 4 * i + k, b = 4 * i + (k + 1) % 4; I.push(a, a + 4, b, b, a + 4, b + 4); } I.push(0, 1, 2, 0, 2, 3); const e = 4 * n; I.push(e, e + 2, e + 1, e, e + 3, e + 2);
    const m = mesh(P, I); r = go(m, 0); ok('Spiral ramp 0 deg', r.closed && r.n >= 3 && near(r.bb.max[2], 27, 1e-5), say(r)); r = go(m, 5); ok('Spiral ramp 5 deg', r.closed && r.parts === 1, say(r)); }
  let seed = 3; const rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
  const rough = function (m, e) { const w0 = core.weld(m.positions, m.indices); return turn(w0, function (x, y, z) { return [x + e * rnd(), y + e * rnd(), z + e * rnd()]; }); };
  const can = lathe([[0, 0]].concat(Array.from({ length: 41 }, function (_, i) { return [20, i]; }), [[0, 40]]), 160, [0, 0, 50]);
  for (const d of [0, 1, 5]) { r = go(rough(can, 0.02), d); ok('Rough upright cylinder ' + d + ' deg', r.closed && Math.abs(r.bb.max[0] - (20 + 90 * Math.tan(d * D))) < 0.15, say(r)); }
  for (const d of [0, 5]) { r = go(rough(ico(R, 100, 6), 0.03), d); ok('Rough ball ' + d + ' deg', r.closed && Math.abs(r.bb.max[0] - (d ? 41.6967 : R)) < 0.2, say(r)); }
  r = go(ball(R, 100, 600), 5); ok('Dense ball (360 000 triangles)', r.closed && near(r.v, go(S, 5).v, 1e-3), say(r));
  console.log(fails ? 'FAILS ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
