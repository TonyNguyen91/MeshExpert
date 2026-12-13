// Tests for the Segment tool core (core.segment / segFit). Run: node src/test_seg.js  (after python3 src/build.py)
const fs = require('fs'), path = require('path');
const core = (new Function(fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8') + ';return MeshCore();'))();
let fails = 0;
function ok(name, cond, extra) { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!cond) fails++; }
const load = function () { const b = fs.readFileSync(path.join(__dirname, '..', 'tests', 'fixtures', 'seg_part.stl')); return core.parse('seg_part.stl', b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const count = function (r) { const c = {}; r.regions.forEach(function (g) { c[g.type] = (c[g.type] || 0) + 1; }); return c; };
// the part: 6 faces, 12 edge fillets R4, 8 corner spheres R4, hole R6, boss R5 + its top, cone pin = 29-31 regions
const m = load();
let t0 = Date.now(), r = core.segment(m, { sens: 50, rough: 30 });
const c = count(r), ms = Date.now() - t0;
ok('clean part: 26-36 regions', r.regions.length >= 26 && r.regions.length <= 36, r.regions.length + ' ' + JSON.stringify(c) + ' ' + ms + ' ms');
ok('every triangle has a region', r.labels.every(function (l) { return l >= 0 && l < r.regions.length; }));
ok('planes: the 6 faces + boss top', (c.plane || 0) >= 7 && (c.plane || 0) <= 9);
ok('fillets R4 as cylinders', r.regions.filter(function (g) { return g.type === 'cyl' && Math.abs(g.fit.r - 4) < 0.4; }).length >= 10);
ok('corners R4 as spheres', r.regions.filter(function (g) { return g.type === 'sphere' && Math.abs(g.fit.r - 4) < 0.4; }).length >= 6);
ok('hole R6, boss R5', [6, 5].every(function (R) { return r.regions.some(function (g) { return g.type === 'cyl' && Math.abs(g.fit.r - R) < 0.3; }); }));
ok('cone pin (half angle ~21.8°)', r.regions.some(function (g) { return g.type === 'cone' && Math.abs(g.fit.half - 21.8) < 2; }));
ok('largest first', r.regions.every(function (g, i) { return !i || r.regions[i - 1].area >= g.area - 1e-9; }));
// a noisy scan (±0.08 mm) still reads the main surfaces
const n = load(); let s = 7; const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
for (let i = 0; i < n.positions.length; i++) n.positions[i] += rnd() * 0.16;
const rn = core.segment(n, { sens: 50, rough: 70 }), cn = count(rn);
ok('noisy part (roughness 70): 26-50 regions', rn.regions.length >= 26 && rn.regions.length <= 50, rn.regions.length + ' ' + JSON.stringify(cn));
ok('noisy: hole and boss still cylinders', [6, 5].every(function (R) { return rn.regions.some(function (g) { return g.type === 'cyl' && Math.abs(g.fit.r - R) < 0.4; }); }));
// sensitivity changes how fine it splits; only masked triangles are segmented
const lo = core.segment(m, { sens: 1 }), hi = core.segment(m, { sens: 100 });
ok('sensitivity: low <= high region count', lo.regions.length <= hi.regions.length + 2, lo.regions.length + ' / ' + hi.regions.length);
const mask = new Uint8Array(r.labels.length); r.labels.forEach(function (l, t) { if (l === 0 || l === 1) mask[t] = 1; });
const rm = core.segment(m, { sens: 50, mask: mask });
ok('mask: two planes back, nothing outside', rm.regions.length === 2 && rm.regions.every(function (g) { return g.type === 'plane'; }) && rm.labels.every(function (l, t) { return mask[t] ? l >= 0 : l === -1; }), rm.regions.length);
// segFit: forced kinds
const tris = []; r.labels.forEach(function (l, t) { if (r.regions[l].type === 'cyl' && Math.abs(r.regions[l].fit.r - 6) < 0.3) tris.push(t); });
ok('segFit automatic: cylinder', core.segFit(m, tris, { tol: r.tol, nTol: r.nTol }).type === 'cyl');
ok('segFit forced plane / free', core.segFit(m, tris, { force: 'plane' }).type === 'plane' && core.segFit(m, tris, { force: 'free' }).type === 'free');
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
