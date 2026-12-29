// Tests for the Sculpt brushes and the triangle selection (src/core_sculpt.js). Run: node src/test_sculpt.js  (after python3 src/build.py)
const fs = require('fs'), path = require('path');
const core = (new Function(fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8') + ';return MeshCore();'))();
let fails = 0;
function ok(name, cond, extra) { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!cond) fails++; }
// a closed box a x a x h, n x n squares on each face, welded; outward triangles
function box(a, h, n) {
  const P = [], I = [], key = new Map(), sz = [a, a, h];
  const v = function (p) { const k = p.join(); let i = key.get(k); if (i === undefined) { i = P.length / 3; key.set(k, i); P.push(p[0] * a / n, p[1] * a / n, p[2] * h / n); } return i; };
  for (let ax = 0; ax < 3; ax++) for (const s of [0, n]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(function (q) { const p = [0, 0, 0]; p[ax] = s; p[(ax + 1) % 3] = q[0]; p[(ax + 2) % 3] = q[1]; return v(p); });
    if (s) I.push(c[0], c[1], c[2], c[0], c[2], c[3]); else I.push(c[0], c[2], c[1], c[0], c[3], c[2]);
  }
  void sz; return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}
const m = box(40, 10, 40), O = m.positions, S = core.smPrep(O, m.indices), bvh = core.buildBVH(O, m.indices), c = [20.2, 20.3, 10], hit = core.raycast(bvh, [20.2, 20.3, 50], [0, 0, -1], 0, Infinity), vd = [0, 0, -1];
const dab = function (o, k) { const P = Float32Array.from(O); let vs = []; for (let i = 0; i < (k || 1); i++) vs = core.scDab(S, P, c, 8, hit.tri, vd, Object.assign({ brush: 'standard', strength: 0.5, inv: false, soft: 0.7, mask: null }, o)); return { P: P, vs: vs }; };
const top = function (P) { let hi = -9, lo = 99; for (let i = 0; i < P.length; i += 3) if (O[i + 2] === 10 && Math.hypot(O[i] - 20, O[i + 1] - 20) < 2) { hi = Math.max(hi, P[i + 2]); lo = Math.min(lo, P[i + 2]); } return [hi, lo]; };
const outside = function (P) { let n = 0; for (let i = 0; i < P.length; i += 3) if ((P[i] !== O[i] || P[i + 1] !== O[i + 1] || P[i + 2] !== O[i + 2]) && (O[i + 2] !== 10 || Math.hypot(O[i] - c[0], O[i + 1] - c[1]) > 8)) n++; return n; };
for (const k of ['standard', 'clay', 'inflate']) {
  const a = dab({ brush: k }), b = dab({ brush: k, inv: true });
  ok(k + ': out, inverted in, nothing outside the brush', top(a.P)[1] > 10.05 && top(b.P)[0] < 9.95 && !outside(a.P) && !outside(b.P), top(a.P)[0].toFixed(3) + ' / ' + top(b.P)[1].toFixed(3));
}
{ const a = dab({ brush: 'crease' }, 3); ok('crease: a groove, the rim hardly moves', top(a.P)[1] < 9.5 && !outside(a.P), top(a.P)[1].toFixed(3)); }
{
  const near = function (P) { let n = 0; for (let i = 0; i < P.length; i += 3) if (O[i + 2] === 10 && Math.hypot(P[i] - c[0], P[i + 1] - c[1]) < 3) n++; return n; }, a = dab({ brush: 'pinch', strength: 1 }, 5), b = dab({ brush: 'pinch', strength: 1, inv: true }, 5);
  ok('pinch: vertices come together, inverted: apart, height kept', near(a.P) > near(O) && near(b.P) < near(O) && Math.abs(top(a.P)[0] - 10) < 1e-3, near(O) + ' -> ' + near(a.P) + ' / ' + near(b.P));
}
{
  const bump = dab({ brush: 'standard', strength: 1 }, 4).P, P = Float32Array.from(bump), Q = Float32Array.from(bump);
  for (let i = 0; i < 6; i++) { core.scDab(S, P, c, 12, hit.tri, vd, { brush: 'flatten', strength: 1, soft: 0.5 }); core.scDab(S, Q, c, 12, hit.tri, vd, { brush: 'smooth', strength: 1, soft: 0.5 }); }
  ok('flatten and smooth lower a bump', top(P)[0] < top(bump)[0] - 0.5 && top(Q)[0] < top(bump)[0] - 0.05, [top(bump)[0], top(P)[0], top(Q)[0]].map(function (x) { return x.toFixed(2); }).join(' '));
}
// marks: brush, flood, grow, mask
const nt = m.indices.length / 3, mark = function (l) { const a = new Uint8Array(nt); for (const t of l) a[t] = 1; return a; }, cnt = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
{
  const b = core.msBrush(S, O, c, 5, hit.tri, vd), A = b.length / 2; ok('select brush: about the area of the circle, one side only', A > 25 * Math.PI * 0.9 && A < 36 * Math.PI, A);
  const f = core.msFlood(S, O, hit.tri, 15), g = core.msFlood(S, O, hit.tri, 180); ok('smooth face: the top only; shell: everything', f.length === 3200 && g.length === nt, f.length + ' / ' + g.length);
  const s = mark(f), w = core.msGrow(S, s, true), n = core.msGrow(S, w, false); ok('grow, then shrink', cnt(w) > 3200 && cnt(n) === 3200, cnt(w) + ' / ' + cnt(n));
  const big = box(40, 10, 1), S1 = core.smPrep(big.positions, big.indices), t1 = core.raycast(core.buildBVH(big.positions, big.indices), [20, 20.5, 50], [0, 0, -1], 0, Infinity).tri;
  ok('select brush on a coarse box: both triangles of the face near its diagonal', core.msBrush(S1, big.positions, [20, 20.5, 10], 3, t1, vd).length === 2);
}
{
  const s = mark(core.msBrush(S, O, c, 5, hit.tri, vd)), chk = function (only) { const a = dab({ mask: core.scMask(S, s, only) }), P = a.P; let bad = 0, mv = 0; for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const v = 3 * m.indices[3 * t + k]; if (P[v + 2] !== O[v + 2]) { mv++; if (!s[t] === only) bad++; } } return [bad, mv]; };
  const i = chk(true), o = chk(false); ok('brush only inside / only outside the marks: the other triangles do not move', i[0] === 0 && i[1] > 0 && o[0] === 0 && o[1] > 0, i + ' | ' + o);
  const r = core.msOffset(m, s, 1, 0), q = core.msOffset(m, s, -1, 3); let hi = 0, lo = 99; for (let k = 2; k < O.length; k += 3) { hi = Math.max(hi, r.positions[k]); if (O[k] === 10) lo = Math.min(lo, q.positions[k]); }
  ok('offset: exactly 1 mm out; with a soft border 1 mm in at the middle', Math.abs(hi - 11) < 1e-5 && Math.abs(lo - 9) < 1e-5 && Math.abs(r.max - 1) < 1e-5, hi + ' / ' + lo);
  const x = core.msSmooth({ positions: r.positions, indices: m.indices }, s, 1, 50, 0); let h2 = 0; for (let k = 2; k < O.length; k += 3) h2 = Math.max(h2, x.positions[k]); ok('smooth inside the marks', h2 < 10.9 && x.moved > 0, h2.toFixed(3));
  const two = core.msSplit(m, s); ok('split: no triangle lost', two[0].indices.length / 3 === cnt(s) && two[1].indices.length / 3 === nt - cnt(s) && Math.max.apply(null, two[0].indices) === two[0].positions.length / 3 - 1);
}
{
  const P = Float32Array.from(O), g = core.scGrab(S, P, c, 8, hit.tri, { soft: 0.7 }); g.d = [0, 0, 5]; core.scPull(P, [g]); const a = top(P)[0]; g.d = [0, 0, 2]; core.scPull(P, [g]); ok('move: follows the pull, not added up', Math.abs(a - 15) < 0.02 && Math.abs(top(P)[0] - 12) < 0.02, a + ' ' + top(P)[0]);
}
{
  const b = box(40, 10, 290), t0 = Date.now(), Sb = core.smPrep(b.positions, b.indices), h = core.raycast(core.buildBVH(b.positions, b.indices), [20.2, 20.3, 50], vd, 0, Infinity), t1 = Date.now(), P = Float32Array.from(b.positions);
  for (let i = 0; i < 20; i++) core.scDab(Sb, P, c, 4, h.tri, vd, { brush: 'clay', strength: 0.5, soft: 0.7 });
  const t2 = Date.now(); ok('1 million triangles: a touch under 60 ms', (t2 - t1) / 20 < 60, 'prepare ' + (t1 - t0) + ' ms, touch ' + ((t2 - t1) / 20).toFixed(1) + ' ms');
}
console.log(fails ? 'FAILS ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
