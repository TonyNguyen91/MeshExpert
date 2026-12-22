// Tests for Smooth / Polish (core.smooth, core.smDab, core.refitBVH). Run: node src/test_smooth.js  (after python3 src/build.py)
const fs = require('fs'), path = require('path');
const core = (new Function(fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8') + ';return MeshCore();'))();
let fails = 0;
function ok(name, cond, extra) { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!cond) fails++; }
let seed = 7; const rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
function sphere(r, nu, nv, noise) {
  const P = [], I = [];
  P.push(0, 0, r); for (let j = 1; j < nv; j++) for (let i = 0; i < nu; i++) { const th = Math.PI * j / nv, ph = 2 * Math.PI * i / nu, q = r + (noise || 0) * rnd(); P.push(q * Math.sin(th) * Math.cos(ph), q * Math.sin(th) * Math.sin(ph), q * Math.cos(th)); } P.push(0, 0, -r);
  const id = function (j, i) { return 1 + (j - 1) * nu + i % nu; }, last = P.length / 3 - 1;
  for (let i = 0; i < nu; i++) { I.push(0, id(1, i), id(1, i + 1)); I.push(last, id(nv - 1, i + 1), id(nv - 1, i)); for (let j = 1; j < nv - 1; j++) I.push(id(j, i), id(j + 1, i), id(j + 1, i + 1), id(j, i), id(j + 1, i + 1), id(j, i + 1)); }
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}
// a cube of side a with n x n squares on each face, welded; noise square to the faces, not on the edges
function cube(a, n, noise) {
  const P = [], I = [], key = new Map();
  const v = function (p) { const k = p.join(); let i = key.get(k); if (i === undefined) { i = P.length / 3; key.set(k, i); const q = p.map(function (x) { return x * a / n; }), on = p.map(function (x) { return x === 0 || x === n; }); if (on[0] + on[1] + on[2] === 1) q[on.indexOf(true)] += noise * rnd(); P.push(q[0], q[1], q[2]); } return i; };
  for (let ax = 0; ax < 3; ax++) for (const s of [0, n]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(function (q) { const p = [0, 0, 0]; p[ax] = s; p[(ax + 1) % 3] = q[0]; p[(ax + 2) % 3] = q[1]; return v(p); });
    if (s) I.push(c[0], c[1], c[2], c[0], c[2], c[3]); else I.push(c[0], c[2], c[1], c[0], c[3], c[2]);
  }
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}
const rms = function (P, f) { let s = 0; for (let i = 0; i < P.length; i += 3) s += f(P[i], P[i + 1], P[i + 2]) ** 2; return Math.sqrt(s / (P.length / 3)); };
const onS = function (x, y, z) { return Math.hypot(x, y, z) - 10; };
const onC = function (x, y, z) { return Math.min(Math.abs(x), Math.abs(y), Math.abs(z), Math.abs(x - 20), Math.abs(y - 20), Math.abs(z - 20)); };
const edgeDev = function (m, P) { let d = 0; const O = m.positions; for (let i = 0; i < O.length; i += 3) { const e = [0, 1, 2].filter(function (k) { return Math.abs(O[i + k]) < 1e-6 || Math.abs(O[i + k] - 20) < 1e-6; }); if (e.length < 2) continue; for (const k of e) d = Math.max(d, Math.abs(P[i + k] - O[i + k])); } return d; };
const D = { mode: 'smooth', strength: 0.5, iter: 10, sharp: true, ang: 40, vol: true, fix: true, maxDev: 0 }, O = function (o) { return Object.assign({}, D, o); };

// (measured away from the poles, where this ball's triangles are thinner than its grain)
const s = sphere(10, 80, 40, 0.1), mid = function (P) { const q = []; for (let i = 0; i < P.length; i += 3) if (Math.abs(s.positions[i + 2]) < 8) q.push(P[i], P[i + 1], P[i + 2]); return rms(q, onS); }, r0 = mid(s.positions);
let r = core.smooth(s, O({}));
ok('noisy sphere: grain down to under half', mid(r.positions) < 0.5 * r0, r0.toFixed(4) + ' -> ' + mid(r.positions).toFixed(4));
ok('noisy sphere: volume kept within 0.5%', Math.abs(r.vol1 / r.vol0 - 1) < 0.005, (100 * (r.vol1 / r.vol0 - 1)).toFixed(3) + '%');
const big = core.smooth(s, O({ iter: 100 })), shr = core.smooth(s, O({ iter: 100, vol: false }));
ok('100 passes: keep volume holds it, without it the ball shrinks', Math.abs(big.vol1 / big.vol0 - 1) < 0.02 && shr.vol1 < 0.97 * shr.vol0, (big.vol1 / big.vol0).toFixed(4) + ' / ' + (shr.vol1 / shr.vol0).toFixed(4));
r = core.smooth(s, O({ mode: 'polish' }));
ok('polish: grain of the sphere down to under 35%', mid(r.positions) < 0.35 * r0, mid(r.positions).toFixed(4));
ok('more strength, smoother', rms(core.smooth(s, O({ strength: 1 })).positions, onS) < rms(core.smooth(s, O({ strength: 0.1 })).positions, onS));
r = core.smooth(s, O({ iter: 50, vol: false, maxDev: 0.05 }));
ok('limit 0.05 mm: no vertex goes further', r.max <= 0.05 + 1e-6 && r.max > 0.04, r.max.toFixed(5));
ok('strength 0: nothing moves', core.smooth(s, O({ strength: 0 })).max === 0);

const c = cube(20, 20, 0.12), c0 = rms(c.positions, onC);
r = core.smooth(c, O({}));
ok('noisy cube, smooth: faces flatter', rms(r.positions, onC) < 0.55 * c0, c0.toFixed(4) + ' -> ' + rms(r.positions, onC).toFixed(4));
ok('noisy cube, smooth: sharp edges stay', edgeDev(c, r.positions) < 1e-4, edgeDev(c, r.positions));
r = core.smooth(c, O({ sharp: false }));
ok('without keep sharp edges: the edges round off', edgeDev(c, r.positions) > 0.1, edgeDev(c, r.positions).toFixed(3));
r = core.smooth(c, O({ mode: 'polish', iter: 20 }));
ok('noisy cube, polish: faces much flatter, edges crisp', rms(r.positions, onC) < 0.35 * c0 && edgeDev(c, r.positions) < 0.06, rms(r.positions, onC).toFixed(4) + ' edges ' + edgeDev(c, r.positions).toFixed(4));
const clean = cube(20, 10, 0);
ok('clean cube: polish changes nothing', core.smooth(clean, O({ mode: 'polish' })).max < 1e-5);

// an STL soup (every triangle its own vertices) gives the same as the welded mesh and does not come apart
const soup = { positions: new Float32Array(c.indices.length * 3), indices: new Uint32Array(c.indices.length) };
c.indices.forEach(function (v, i) { soup.indices[i] = i; for (let k = 0; k < 3; k++) soup.positions[3 * i + k] = c.positions[3 * v + k]; });
r = core.smooth(c, O({})); const q = core.smooth(soup, O({})); let dd = 0;
c.indices.forEach(function (v, i) { for (let k = 0; k < 3; k++) dd = Math.max(dd, Math.abs(q.positions[3 * i + k] - r.positions[3 * v + k])); });
ok('unwelded mesh: same result, no cracks', dd < 1e-4, dd);

// an open sheet: the border stays, or slides along itself
const n = 20, sh = { positions: new Float32Array((n + 1) * (n + 1) * 3), indices: [] };
for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) sh.positions.set([i, j, 0.2 * rnd()], 3 * (i + j * (n + 1)));
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = i + j * (n + 1); sh.indices.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); } sh.indices = new Uint32Array(sh.indices);
const bd = function (R) { let d = 0; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) if (!i || !j || i === n || j === n) { const o = 3 * (i + j * (n + 1)); d = Math.max(d, Math.hypot(R[o] - sh.positions[o], R[o + 1] - sh.positions[o + 1], R[o + 2] - sh.positions[o + 2])); } return d; };
ok('open sheet: border fixed', bd(core.smooth(sh, O({ iter: 30 })).positions) === 0 && bd(core.smooth(sh, O({ iter: 30, mode: 'polish' })).positions) === 0);
r = core.smooth(sh, O({ iter: 30, fix: false }));
ok('open sheet: border free, outline kept', bd(r.positions) > 0.02 && bd(r.positions) < 0.8, bd(r.positions).toFixed(3));

// the brush: only the near side within R, limited, and never the back of a thin wall
const P = Float32Array.from(s.positions), S = core.smPrep(s.positions, s.indices), bvh = core.buildBVH(s.positions, s.indices), h = core.raycast(bvh, [20, 1, 1], [-1, 0, 0], 0, Infinity), at = [20 - h.t, 1, 1];
for (let k = 0; k < 10; k++) core.smDab(S, P, s.positions, at, 3, h.tri, [-1, 0, 0], D);
let far = 0, near = 0; for (let i = 0; i < P.length; i += 3) { const m = Math.hypot(P[i] - s.positions[i], P[i + 1] - s.positions[i + 1], P[i + 2] - s.positions[i + 2]); if (Math.hypot(s.positions[i] - at[0], s.positions[i + 1] - 1, s.positions[i + 2] - 1) > 3.3) far = Math.max(far, m); else near = Math.max(near, m); }
ok('brush: moves vertices under it only', far === 0 && near > 0.01, near.toFixed(4));
const th = cube(20, 20, 0.05); for (let i = 2; i < th.positions.length; i += 3) th.positions[i] *= 0.05;      // a wall 1 mm thick
const P2 = Float32Array.from(th.positions), S2 = core.smPrep(th.positions, th.indices), h2 = core.raycast(core.buildBVH(th.positions, th.indices), [19, 10, 9], [0, 0, -1], 0, Infinity);
for (const m of ['smooth', 'polish']) core.smDab(S2, P2, th.positions, [19, 10, 1], 5, h2.tri, [0, 0, -1], O({ mode: m, sharp: false }));
let back = 0, front = 0; for (let i = 0; i < P2.length; i += 3) { const z = th.positions[i + 2], m = Math.abs(P2[i + 2] - z), x = th.positions[i], y = th.positions[i + 1]; if (x < 19.5 && y > 0.5 && y < 19.5) { if (z < 0.5) back = Math.max(back, m); else front = Math.max(front, m); } }
ok('brush: the other side of a thin wall is left alone', back === 0 && front > 0, front.toFixed(4));
// the refitted BVH gives the hits of a new one
const f = core.refitBVH(bvh, big.positions), g = core.buildBVH(big.positions, s.indices); let same = 0;
for (let i = 0; i < 200; i++) { const o = [20, 9 * rnd(), 9 * rnd()], a = core.raycast(f, o, [-1, 0, 0], 0, Infinity), b = core.raycast(g, o, [-1, 0, 0], 0, Infinity); if (!a === !b && (!a || Math.abs(a.t - b.t) < 1e-9)) same++; }
ok('refitted BVH: same hits as a new one', same === 200, same);

const L = sphere(50, 1000, 500, 0.05); let t0 = Date.now(); core.smooth(L, O({})); const ms = Date.now() - t0; t0 = Date.now(); core.smooth(L, O({ mode: 'polish' })); const mp = Date.now() - t0;
ok('1 million triangles, 10 passes: under 20 s', ms < 20000 && mp < 20000, 'smooth ' + ms + ' ms, polish ' + mp + ' ms');
console.log(fails ? 'FAILS ' + fails : 'ALL OK');
process.exitCode = fails ? 1 : 0;
