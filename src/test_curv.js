// Tests for the radius under the mouse (core.curvAt). Run: node src/test_curv.js  (after python3 src/build.py)
const fs = require('fs'), path = require('path');
const core = (new Function(fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8') + ';return MeshCore();'))();
let fails = 0;
function ok(name, cond, extra) { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!cond) fails++; }
let seed = 11; const rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
// a grid of nu x nv squares over f(u, v), u and v in 0..1
function patch(f, nu, nv) {
  const P = [], I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push.apply(P, f(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; I.push(a, b, d, a, d, c); }
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}
// at the middle of triangle t, seen from outside of the winding
function at(m, t, rings, mat) {
  const P = m.positions, I = m.indices, S = core.smPrep(P, I), q = [0, 1, 2].map(function (k) { const v = 3 * I[3 * t + k], x = P[v], y = P[v + 1], z = P[v + 2]; return mat ? [mat[0] * x, mat[5] * y, mat[10] * z] : [x, y, z]; });
  const u = q[1].map(function (x, k) { return x - q[0][k]; }), w = q[2].map(function (x, k) { return x - q[0][k]; }), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(n[0], n[1], n[2]);
  const p = [0, 1, 2].map(function (k) { return (q[0][k] + q[1][k] + q[2][k]) / 3; });
  const t0 = process.hrtime.bigint(), c = core.curvAt(S, P, mat || null, t, p, n.map(function (x) { return x / l; }), { rings: rings || 4 });
  if (c) { c.ms = Number(process.hrtime.bigint() - t0) / 1e6; c.q = p; } return c;
}
const T = 2 * Math.PI, near = function (a, b, tol) { return Math.abs(a - b) <= tol * Math.abs(b); };
const str = function (c) { return c && [1 / c.k1, 1 / c.k2, c.rms, c.cnt, c.ms.toFixed(1) + 'ms'].map(function (x) { return typeof x === 'number' ? +x.toPrecision(6) : x; }).join(' '); };
const flat = function (c, R) { return Math.abs(c.k2) < 1e-3 / R; };
{ // cylinder: long thin strips, as CAD writes them
  const m = patch(function (u, v) { return [8 * Math.cos(T * u), 8 * Math.sin(T * u), 40 * v]; }, 36, 1), c = at(m, 10);
  ok('cylinder R 8, one strip long', c && near(c.k1, -1 / 8, 1e-3) && flat(c, 8) && Math.abs(c.d2[2]) > 0.9999, str(c));
}
{ const m = patch(function (u, v) { const a = u * Math.PI / 2; return [-3 * Math.cos(a), 50 * v, 3 * Math.sin(a)]; }, 5, 1), c = at(m, 4); ok('quarter fillet R 3 in 5 strips', c && near(Math.abs(c.k1), 1 / 3, 1e-3) && flat(c, 3), str(c)); }
{ const m = patch(function (u, v) { const a = Math.PI * (0.05 + 0.9 * v), b = T * u; return [25 * Math.sin(a) * Math.cos(b), 25 * Math.sin(a) * Math.sin(b), 25 * Math.cos(a)]; }, 24, 12), c = at(m, 300); ok('coarse sphere R 25', c && near(Math.abs(c.k1), 1 / 25, 1e-3) && near(c.k2, c.k1, 2e-3), str(c)); }
for (const nu of [24, 200]) for (const th of [0.1, 0.35, 0.6, 0.85]) { // torus 20 / 5: outside, top, inside (saddle)
  const nv = nu / 2, m = patch(function (u, v) { const a = T * u, b = T * v; return [(20 + 5 * Math.cos(b)) * Math.cos(a), (20 + 5 * Math.cos(b)) * Math.sin(a), 5 * Math.sin(b)]; }, nu, nv), t = 2 * (Math.floor(th * nv) * nu + 5), c = at(m, t);
  const b = Math.atan2(c.p[2], Math.hypot(c.p[0], c.p[1]) - 20), k2 = Math.cos(b) / (20 + 5 * Math.cos(b));
  ok('torus 20/5, ' + nu + ' steps, profile angle ' + Math.round(b * 57.3), near(Math.abs(c.k1), 0.2, 3e-3) && Math.abs(Math.abs(c.k2) - Math.abs(k2)) < 1e-3 && (Math.abs(k2) < 2e-3 || Math.sign(c.k1 * c.k2) === Math.sign(k2)), str(c) + ' want 5 ' + (1 / k2).toFixed(3));
}
for (const al of [20, 45]) { // cone, only the two end circles have vertices: the radius must follow the point
  const s = Math.tan(al / 57.29578), m = patch(function (u, v) { const r = 4 + 10 * v * s; return [r * Math.cos(T * u), r * Math.sin(T * u), 10 * v]; }, 48, 1);
  for (const t of [6, 7]) { const c = at(m, t), R = Math.hypot(c.p[0], c.p[1]) / Math.cos(al / 57.29578); ok('cone ' + al + ' deg, R across the slope', near(Math.abs(c.k1), 1 / R, 3e-3) && flat(c, R), str(c) + ' want ' + R.toFixed(3)); }
}
{ // freeform: an ellipsoid 30 / 20 / 10, at the top R = 30²/10 and 20²/10
  const m = patch(function (u, v) { const x = 8 * (u - 0.5), y = 8 * (v - 0.5); return [x, y, 10 * Math.sqrt(1 - x * x / 900 - y * y / 400)]; }, 40, 40), c = at(m, 2 * (20 * 40 + 20));
  ok('ellipsoid top: R 40 across, R 90 along', near(c.k1, -1 / 40, 0.01) && near(c.k2, -1 / 90, 0.01) && Math.abs(c.d1[1]) > 0.999 && Math.abs(c.d2[0]) > 0.999, str(c));
}
{ const mat = [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1], m = patch(function (u, v) { return [8 * Math.cos(T * u), 8 * Math.sin(T * u), 40 * v]; }, 36, 4), c = at(m, 90, 4, mat); ok('body scaled x2: R 16', near(Math.abs(c.k1), 1 / 16, 1e-3), str(c)); }
{ // a flat face, and a scan (noise 0.01 mm): more rings, steadier R
  const f = at(patch(function (u, v) { return [30 * u, 30 * v, 5]; }, 20, 20), 420); ok('flat: no curvature', Math.abs(f.k1) < 1e-5 && Math.abs(f.k2) < 1e-5, str(f));
  const m = patch(function (u, v) { const r = 20 + 0.01 * rnd(); return [r * Math.cos(2 * u), r * Math.sin(2 * u), 40 * v]; }, 80, 80), e = function (r) { let s = 0; for (let i = 0; i < 40; i++) { const c = at(m, 2 * ((20 + i) * 80 + 40), r); s += Math.pow(Math.abs(c.k1) * 20 - 1, 2); } return Math.sqrt(s / 40); };
  const a = e(3), b = e(10); ok('scan of R 20: 10 rings within 3%, steadier than 3 rings', b < 0.03 && b < a, [a, b].map(function (x) { return (100 * x).toFixed(2) + '%'; }).join(' ')); 
  const c = at(m, 2 * (40 * 80 + 40), 12); ok('12 rings in under 40 ms', c.ms < 40, c.ms.toFixed(1) + ' ms, ' + c.cnt + ' vertices');
}
console.log('FAILS ' + fails); process.exit(fails ? 1 : 0);
