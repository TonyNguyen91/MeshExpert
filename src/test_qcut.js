// Tests for Quick cut (src/core_qcut.js + qcSolid of src/qcut.js). Run: node src/test_qcut.js  (after python3 src/build.py)
const fs = require('fs'), path = require('path');
const read = function (f) { return fs.readFileSync(path.join(__dirname, f), 'utf8'); };
const core = (new Function(read('core.js') + ';return MeshCore();'))();
let fails = 0;
function ok(name, cond, extra) { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!cond) fails++; }
const near = function (a, b, t) { return Math.abs(a - b) <= t; };
function box(a, n) {                                         // closed cube a, n x n squares a side, about the origin
  const P = [], I = [], key = new Map(), v = function (p) { const k = p.join(); let i = key.get(k); if (i === undefined) { i = P.length / 3; key.set(k, i); P.push(p[0] * a / n - a / 2, p[1] * a / n - a / 2, p[2] * a / n - a / 2); } return i; };
  for (let ax = 0; ax < 3; ax++) for (const s of [0, n]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(function (q) { const p = [0, 0, 0]; p[ax] = s; p[(ax + 1) % 3] = q[0]; p[(ax + 2) % 3] = q[1]; return v(p); });
    if (s) I.push(c[0], c[1], c[2], c[0], c[2], c[3]); else I.push(c[0], c[2], c[1], c[0], c[3], c[2]);
  }
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}
function ball(r, nu, nv) {
  const P = [0, 0, r], I = []; for (let j = 1; j < nv; j++) for (let i = 0; i < nu; i++) { const a = Math.PI * j / nv, b = 2 * Math.PI * i / nu; P.push(r * Math.sin(a) * Math.cos(b), r * Math.sin(a) * Math.sin(b), r * Math.cos(a)); }
  P.push(0, 0, -r); const L = P.length / 3 - 1, v = function (j, i) { return 1 + (j - 1) * nu + i % nu; };
  for (let i = 0; i < nu; i++) { I.push(0, v(1, i), v(1, i + 1)); for (let j = 1; j < nv - 1; j++) I.push(v(j, i), v(j + 1, i), v(j + 1, i + 1), v(j, i), v(j + 1, i + 1), v(j, i + 1)); I.push(L, v(nv - 1, i + 1), v(nv - 1, i)); }
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}
const area = function (m) { let s = 0; const P = m.positions, I = m.indices; for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2], u = [0, 1, 2].map(function (k) { return P[b + k] - P[a + k]; }), v = [0, 1, 2].map(function (k) { return P[c + k] - P[a + k]; }); s += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return s; };
// open edges, and how many of them are not on the outline (a crack between two triangles)
function cracks(m, on) {
  const E = new Map(), I = m.indices, P = m.positions; for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3], q = a < b ? a + '_' + b : b + '_' + a; E.set(q, (E.get(q) || 0) + 1); }
  let open = 0, bad = 0; for (const [k, n] of E) if (n !== 2) { open++; const q = k.split('_').map(Number); if (n > 2 || !q.every(function (v) { return on([P[3 * v], P[3 * v + 1], P[3 * v + 2]]); })) bad++; }
  return { open: open, bad: bad };
}
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const segD = function (p, C) { let d = Infinity; for (const c of C) for (let i = 0, j = c.length - 1; i < c.length; j = i++) { const a = c[j], b = c[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)); } return d; };
const circle = function (r, n, x, y) { return Array.from({ length: n }, function (_, i) { return [x + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n)]; }); };
// ---------- outlines ----------
{
  const s = core.qcSpline([[0, 0], [10, 5], [20, 0], [30, 5]], false, 10); ok('spline goes through its points', s.length === 31 && [0, 10, 20, 30].every(function (i, k) { return Math.hypot(s[i][0] - 10 * k, s[i][1] - (k % 2 ? 5 : 0)) < 1e-9; }));
  const c = core.qcSpline(circle(10, 8, 0, 0), true, 16); ok('closed spline through 8 points of a circle', c.length === 128 && c.every(function (p) { return near(Math.hypot(p[0], p[1]), 10, 0.12); }));
  const z = circle(10, 400, 0, 0).map(function (p, i) { const k = 1 + 0.02 * (i % 2 ? 1 : -1); return [p[0] * k, p[1] * k]; }), q = core.qcSmooth(z, 0.3, 0.1); let hi = 0, lo = 99; for (const p of q) { const r = Math.hypot(p[0], p[1]); hi = Math.max(hi, r); lo = Math.min(lo, r); }
  ok('smoothing takes the shake out and keeps the size', hi - lo < 0.06 && near((hi + lo) / 2, 10, 0.05), lo.toFixed(3) + '..' + hi.toFixed(3));
  ok('fewer points', core.qcSimplify([[0, 0], [1, 0.001], [2, 0], [2, 2]], 0.01).length === 3);
  const k1 = core.qcKnife([[-1, 0], [1, 0]], [0, 0], 50, false), k2 = core.qcKnife([[-1, 0], [1, 0]], [0, 0], 50, true), half = Math.PI * 1250;
  ok('open line: one half, flipped: the other', near(Math.abs(core.qcArea(k1)), half, half * 0.06) && near(Math.abs(core.qcArea(k2)), half, half * 0.06) && k1[10][1] * k2[10][1] < 0);
}
// ---------- cut without closing ----------
function trim(name, m, C, depth, on2) {
  const r = core.qcTrim(m, C, ID, depth || 0), on = function (p) { return segD(p, C) < 1e-3 || (on2 && on2(p)); }, a = cracks(r.in, on), b = cracks(r.out, on), s = area(r.in) + area(r.out);
  ok(name + ': nothing lost, open only along the outline', near(s, area(m), 1e-4 * s) && !a.bad && !b.bad && a.open > 0 && a.open === b.open, JSON.stringify([a, b, +area(r.in).toFixed(3)])); return r;
}
const B1 = box(20, 1), B8 = box(20, 8), rect = [[-5, -4], [5, -4], [5, 4], [-5, 4]];
{ const r = trim('hole in a coarse cube', B1, [rect]); ok('  its area: 2 x 80', near(area(r.in), 160, 1e-3)); }
{ const r = trim('hole in a fine cube', B8, [rect]); ok('  its area: 2 x 80', near(area(r.in), 160, 1e-3)); }
{ const r = trim('corner of the cube (walls edge-on to the eye)', B8, [[[3.1, 3.3], [30, 3.3], [30, 30], [3.1, 30]]]); ok('  its area', near(area(r.in), 2 * 6.9 * 6.7 + 20 * (6.9 + 6.7), 1e-2), area(r.in)); }
trim('wavy outline, coarse cube', B1, [circle(6, 200, 0.3, 0.2).map(function (p, i) { const k = 1 + 0.2 * Math.sin(i / 200 * 2 * Math.PI * 9); return [p[0] * k, p[1] * k]; })]);
trim('circle through a ball', ball(20, 80, 40), [circle(7, 90, 3, 2)]);
trim('circle larger than the triangles are, off the edge', ball(20, 80, 40), [circle(9, 60, 17, 1)]);
trim('two outlines at once', B8, [rect, circle(2, 30, 7.5, 7)]);
{ const r = trim('only 5 mm deep', B8, [[[3.1, 3.3], [30, 3.3], [30, 30], [3.1, 30]]], 5, function (p) { return near(p[2], 5, 1e-3); }); ok('  its area: top + 5 mm of wall', near(area(r.in), 6.9 * 6.7 + 5 * (6.9 + 6.7), 1e-2), area(r.in)); }
// ---------- closed solids: Manifold ----------
(async function () {
  global.location = { href: 'file:///x/' }; const src = read('manifold_embed.js').replace('createRequire("")', 'createRequire(' + JSON.stringify(__filename) + ')') + ';return {M:ManifoldModule,B:MANIFOLD_WASM_B64};', E = (new Function(src))(), w = await E.M({ wasmBinary: Uint8Array.from(atob(E.B), function (c) { return c.charCodeAt(0); }) }); w.setup();
  const q0 = read('qcut.js'), at = q0.indexOf('  function qcSolid('), fn = (new Function(q0.slice(at, q0.indexOf('\n  }\n', at) + 5) + ';return qcSolid;'))();
  const cut = function (q) { const made = [], keep = function (s) { made.push(s); return s; }, toM = function (m) { const x = new w.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }); x.merge(); return keep(new w.Manifold(x)); }; try { return fn(w, Object.assign({ F: ID, B: ID, z: [-50, 50], depth: 0 }, q), toM, keep); } finally { for (const s of made) s.delete(); } };
  const none = function () { return false; };
  let r = cut({ mesh: B8, contours: [rect] }); ok('solid: hole through, both parts closed', near(r.in.volume, 1600, 0.01) && near(r.out.volume, 6400, 0.01) && !cracks(r.in, none).open && !cracks(r.out, none).open, [r.in.volume, r.out.volume].join(' / '));
  r = cut({ mesh: B8, contours: [rect], depth: 5 }); ok('solid: pocket 5 mm deep', near(r.in.volume, 400, 0.01) && near(r.out.volume, 7600, 0.01), r.in.volume);
  r = cut({ mesh: ball(20, 80, 40), contours: core.qcStroke([[-30, 0], [0, 3], [30, 0]], 4) }); ok('solid: brush stroke through a ball', r.in.volume > 0 && near(r.in.volume + r.out.volume, core.stats(ball(20, 80, 40).positions, ball(20, 80, 40).indices).volume, 0.1) && !cracks(r.out, none).open);
  r = cut({ mesh: B8, contours: [core.qcKnife([[-3, -9], [1, 0], [-2, 9]], [0, 0], 40, false)].map(function (c) { return core.qcArea(c) < 0 ? c.reverse() : c; }) }); ok('solid: open profile parts the cube', r.in.volume > 2000 && r.out.volume > 2000 && near(r.in.volume + r.out.volume, 8000, 0.01), [r.in.volume, r.out.volume].join(' / '));
  const s = 2, F = [0, 0, s, 0, s, 0, 0, 0, 0, s, 0, 0, 1, 2, 3, 1], Bk = [0, 1 / s, 0, 0, 0, 0, 1 / s, 0, 1 / s, 0, 0, 0, -3 / s, -1 / s, -2 / s, 1];   // looking along x, body twice as large
  r = cut({ mesh: B8, contours: [[[-9, -8], [11, -8], [11, 12], [-9, 12]]], F: F, B: Bk, depth: 10 }); ok('solid: view along x, scaled body, 10 mm deep', near(r.in.volume, 10 * 10 * 5, 0.01), r.in.volume);
  r = core.qcTrim(B8, [[[-9, -8], [11, -8], [11, 12], [-9, 12]]], F, 10); ok('the same without closing', near(area(r.in), 100, 1e-2), area(r.in));
  const big = ball(20, 1000, 500), t0 = Date.now(); r = core.qcTrim(big, [circle(7, 300, 3, 2)], ID, 0); ok('1 million triangles', !cracks(r.in, function (p) { return segD(p, [circle(7, 300, 3, 2)]) < 1e-3; }).bad, (Date.now() - t0) + ' ms');
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
