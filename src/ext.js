  // ================= Extrude to plane: the ticked bodies run on down to a plane, straight or with a draft angle =================
  // Mesh: core.extrudePlane (worker) gives closed solids whose union (Manifold, in its worker) is the result.
  // B-rep bodies are built again in the B-rep engine: at each level where the walls start, the body's own section is
  // extruded (tapered) to the plane and joined to the body above it. That is checked against the mesh result; where the
  // engine cannot build it (contours that are not level, free-form outlines) the mesh result is used and the app says so.
  const EX = { made: new WeakSet(), n: null, o: null, name: '', seq: 0, tm: 0, open: false, note: '' };
  const EX_PRE = 60000;                                      // triangles: up to here the result is shown while the sliders move
  const exNum = function (id, lo, hi, d) { const v = parseFloat($(id).value); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const exDraft = function () { return exNum('exAng', 0, 80, 0) * Math.PI / 180; };
  function exPlane() {
    const k = $('exPl').value, q = ORG_PL[k === 'xz' ? 1 : k === 'yz' ? 2 : 0], pick = k === 'pick' && EX.n;
    const n = pick ? EX.n : k === 'xz' ? [0, 1, 0] : q[1], o = pick ? EX.o : [0, 0, 0];
    return { n: n, o: V.add(o, V.mul(n, exNum('exPos', -1e6, 1e6, 0))) };
  }
  // the frame of the job: z up from the plane towards the body, the origin under its middle
  function exFrame(b, wm) {
    const pl = exPlane(); let lo = Infinity, hi = -Infinity; const P = wm.positions;
    for (let i = 0; i < P.length; i += 3) { const d = (P[i] - pl.o[0]) * pl.n[0] + (P[i + 1] - pl.o[1]) * pl.n[1] + (P[i + 2] - pl.o[2]) * pl.n[2]; if (d < lo) lo = d; if (d > hi) hi = d; }
    const e = 1e-6 * Math.max(1, hi - lo), cross = lo < -e && hi > e;
    let up = lo + hi >= 0; if (cross && $('exFlip').checked) up = !up;
    const n = up ? pl.n : V.mul(pl.n, -1), u = anyPerp(n), v = V.cross(n, u), c = boxCenter(bodyBox(b, false)), dc = V.dot(V.sub(c, pl.o), n), o = V.sub(c, V.mul(n, dc));
    const F = [u[0], v[0], n[0], 0, u[1], v[1], n[1], 0, u[2], v[2], n[2], 0, -V.dot(u, o), -V.dot(v, o), -V.dot(n, o), 1];   // world -> frame
    return { F: F, cross: cross, dc: dc, h: up ? hi : -lo };
  }
  const exMove = function (m, P) {                           // double precision in, so the frame adds no rounding of its own
    const Q = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; Q[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; Q[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; Q[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; }
    return Q;
  };
  function exErr(e) {
    const t = String(e && e.message || e);
    if (/nothing above/.test(t)) return new Error(L('Body nằm sát mặt phẳng, không có gì để kéo tới', 'The body lies on the plane, there is nothing to extrude'));
    if (/too rough/.test(t)) return new Error(L('Mesh quá nhám: hãy Smooth hoặc Dynamesh trước, hoặc tăng góc nghiêng', 'The mesh is too rough: run Smooth or Dynamesh first, or use a larger draft'));
    return e;
  }
  // the mesh result of one body, in the body's own coordinates
  async function exMesh(b, prog) {
    const wm = worldMesh(b), fr = exFrame(b, wm);
    let r;
    try { r = await run('extrudePlane', { mesh: { positions: exMove(fr.F, wm.positions), indices: wm.indices }, opt: { draft: exDraft() } }, function (p) { prog(0.7 * p); }); }
    catch (e) { throw exErr(e); }
    const m = await mfUnion(r.solids);
    prog(0.95);
    const back = M.mul(M.inv(b.matrix), M.inv(fr.F));
    const out = { positions: exMove(back, m.positions), indices: m.indices };
    if (M.det3(back) < 0) for (let t = 0; t < out.indices.length; t += 3) { const v = out.indices[t]; out.indices[t] = out.indices[t + 1]; out.indices[t + 1] = v; }
    return { mesh: out, local: m, r: r, fr: fr };
  }
  // ---------- B-rep ----------
  // the outlines of the flat faces at height h that look up, from the STEP text of a body
  function exCaps(text, h, tol) {
    const D = new Map(), re = /#(\d+)\s*=\s*([^;]*);/g; let q;
    while ((q = re.exec(text))) D.set(+q[1], q[2]);
    const refs = function (i) { return (D.get(i).match(/#\d+/g) || []).map(function (s) { return +s.slice(1); }); };
    const is = function (i, k) { return D.get(i).trim().indexOf(k + '(') === 0; };
    const nums = function (i) { return D.get(i).replace(/^[^(]*\(\s*'[^']*'/, '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:E[-+]?\d+)?/gi).map(Number); };
    const vec = function (i) { return nums(i).slice(-3); }, last = function (i) { return /\.T\.\s*\)\s*$/.test(D.get(i)); };
    const frame = function (i) { const r = refs(i); return { p: vec(r[0]), z: r[1] ? vec(r[1]) : [0, 0, 1] }; };
    const seg = function (oe) {
      const f = last(oe), ec = refs(oe)[0], r = refs(ec); let c = r[2], g = last(ec);
      while (is(c, 'SURFACE_CURVE') || is(c, 'SEAM_CURVE')) c = refs(c)[0];
      const A = vec(refs(r[0])[0]), B = vec(refs(r[1])[0]);
      let s;
      if (is(c, 'LINE')) s = { type: 'line', a: A.slice(0, 2), b: B.slice(0, 2) };
      else if (is(c, 'CIRCLE')) {
        const fr = frame(refs(c)[0]), R = nums(c).pop(), ccw = (fr.z[2] > 0) === g, a0 = Math.atan2(A[1] - fr.p[1], A[0] - fr.p[0]), a1 = Math.atan2(B[1] - fr.p[1], B[0] - fr.p[0]);
        let w = ccw ? a1 - a0 : a0 - a1; while (w <= 1e-9) w += TAU; while (w > TAU + 1e-9) w -= TAU;
        s = { type: 'arc', center: fr.p.slice(0, 2), radius: R, start: a0, sweep: ccw ? w : -w };
      } else throw new Error('outline ' + D.get(c).slice(0, 24));
      return f ? s : skSegsDir([s], false)[0];
    };
    const merge = function (l) {                               // arcs of one circle, cut by a seam, become one again
      const same = function (a, b) { return a.type === 'arc' && b.type === 'arc' && Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]) < tol && Math.abs(a.radius - b.radius) < tol && a.sweep * b.sweep > 0; };
      const o = []; for (const s of l) { const p = o[o.length - 1]; if (p && same(p, s)) p.sweep += s.sweep; else o.push(Object.assign({}, s)); }
      if (o.length > 1 && same(o[o.length - 1], o[0])) { const s = o.pop(); o[0].start = s.start; o[0].sweep += s.sweep; }
      return o;
    };
    const out = [];
    for (const i of D.keys()) {
      if (!is(i, 'ADVANCED_FACE')) continue;
      const r = refs(i), sf = r[r.length - 1]; if (!is(sf, 'PLANE')) continue;
      const fr = frame(refs(sf)[0]); if (Math.abs(fr.p[2] - h) > tol && Math.abs(fr.z[2]) > 0.5) continue;
      if (Math.abs(Math.abs(fr.z[2]) - 1) > 1e-9 || (fr.z[2] > 0) !== last(i)) continue;
      const loops = r.slice(0, -1).map(function (b) { return merge(refs(refs(b)[0]).map(seg)); }).map(function (l) {
        let a = 0; const pt = [];
        for (const s of l) for (let k = 0; k < (s.type === 'line' ? 1 : 32); k++) { const w = s.start + s.sweep * k / 32; pt.push(s.type === 'line' ? s.a : [s.center[0] + s.radius * Math.cos(w), s.center[1] + s.radius * Math.sin(w)]); }
        for (let k = 0; k < pt.length; k++) { const x = pt[k], y = pt[(k + 1) % pt.length]; a += (x[0] * y[1] - y[0] * x[1]) / 2; }
        return { l: l, a: a };
      }).sort(function (x, y) { return Math.abs(y.a) - Math.abs(x.a); });
      out.push({ outer: { segs: skSegsDir(loops[0].l, loops[0].a > 0) }, holes: loops.slice(1).map(function (x) { return { segs: skSegsDir(x.l, x.a < 0) }; }) });
    }
    return out;
  }
  // exact heights where walls can start: flat faces, and the contour of balls, rings and lying cylinders at the draft angle
  function exHeights(text, a) {
    const D = new Map(), re = /#(\d+)\s*=\s*([^;]*);/g, z = []; let q;
    while ((q = re.exec(text))) D.set(+q[1], q[2]);
    const num = function (s) { return (s.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:E[-+]?\d+)?/gi) || []).map(Number); }, after = function (s) { return s.replace(/^[^(]*\(\s*'[^']*'/, ''); };
    for (const t of D.values()) {
      const k = /^\s*(PLANE|SPHERICAL_SURFACE|TOROIDAL_SURFACE|CYLINDRICAL_SURFACE)\(/.exec(t); if (!k) continue;
      const ax = +/#(\d+)/.exec(after(t))[1], r = (after(D.get(ax)).match(/#\d+/g) || []).map(function (s) { return +s.slice(1); });
      const p = num(after(D.get(r[0]))).slice(-3)[2], v = r[1] ? Math.abs(num(after(D.get(r[1]))).slice(-3)[2]) : 1, R = num(after(t).replace(/#\d+/g, '')), rr = R.length ? R[R.length - 1] : 0;
      if (k[1] === 'PLANE') { if (v > 0.999999) z.push(p); }
      else if (k[1] === 'SPHERICAL_SURFACE' || (k[1] === 'TOROIDAL_SURFACE' && v > 0.999999) || (k[1] === 'CYLINDRICAL_SURFACE' && v < 1e-6)) z.push(p + rr * Math.sin(a));
    }
    return z;
  }
  async function exBrep(b, x) {
    if (!brOut(b) || !(await brepLib())) return null;
    const ids = [], keep = function (id) { ids.push(id); return id; }, a = exDraft(), L0 = M.mul(x.fr.F, b.matrix), bb = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    const P = x.local.positions; for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < bb[0][k]) bb[0][k] = P[i]; if (P[i] > bb[1][k]) bb[1][k] = P[i]; }
    const size = Math.max(bb[1][0] - bb[0][0], bb[1][1] - bb[0][1], bb[1][2]), pad = size + 2 * Math.abs(x.fr.h) + 10, v0 = core.stats(x.local.positions, x.local.indices).volume;
    const src = [];
    if (b.solid && brCan(b.solid)) { const id = await brepSolid(b.solid); if (id === null) return null; src.push(keep(brCall({ op: 'transform', id: id, m: Array.from(L0) }).id)); }
    else for (const rb of brCall({ op: 'stepImport', text: b.geo.step }).bodies) { keep(rb.id); src.push(keep(brCall({ op: 'transform', id: rb.id, m: Array.from(L0) }).id)); }
    let body = src[0]; for (const s of src.slice(1)) body = keep(brCall({ op: 'bool', a: body, b: s, kind: 'union' }).id);
    const Z = exHeights(brCall({ op: 'step', ids: [body] }).step, a), snap = function (z) { let r = z, d = 0.015 * size; for (const w of Z) if (Math.abs(w - z) < d) { d = Math.abs(w - z); r = w; } return r; };
    const lv = Array.from(new Set(x.r.levels.map(snap))).filter(function (z) { return z > 1e-6 * size; });
    if (lv.length > 40) return null;
    const box = function (z0, z1) { return keep(brCall({ op: 'box', a: [bb[0][0] - pad, bb[0][1] - pad, z0], b: [bb[1][0] + pad, bb[1][1] + pad, z1] }).id); };
    const bool = function (p, q, kind) { const id = brCall({ op: 'bool', a: p, b: q, kind: kind }).id; return id ? keep(id) : 0; };
    const build = function (levels) {
      const lowest = levels.length && !x.fr.cross ? Math.min.apply(null, levels) : 0;
      let r = bool(body, box(-pad, lowest), 'cut');
      for (const h of levels) {
        const lo = bool(body, box(-pad, h), 'intersect'); if (!lo) continue;
        const reg = exCaps(brCall({ op: 'step', ids: [lo] }).step, h, 1e-6 * size); if (!reg.length) continue;
        const pl = { origin: [0, 0, h], x_dir: [1, 0, 0], y_dir: [0, 1, 0] };
        const f = keep(a ? brCall({ op: 'extrudeTapered', plane: pl, regions: reg, from: 0, to: h, dir: -1, taper: a }).id : brCall({ op: 'extrude', plane: pl, regions: reg, start: -h, end: 0 }).id);
        r = r ? bool(r, f, 'union') : f;
      }
      return r;
    };
    // the same shape as the mesh result? (volume, and no corner of either further off than the display mesh allows)
    const good = async function (id) {
      const bm = brMesh(id, Math.max(0.005, 5e-4 * size)), v = core.stats(bm.positions, bm.indices).volume;
      if (!(Math.abs(v - v0) < 4e-3 * v0)) return false;
      const d1 = await run('deviation', { b: x.local, a: bm }, null), d2 = await run('deviation', { b: bm, a: x.local }, null);
      return Math.max(-d1.min, d1.max, -d2.min, d2.max) < 5e-3 * size;
    };
    try {
      const tries = x.r.flat || !lv.length ? [lv] : []; if (!a && lv.length > (x.r.flat ? 1 : 0)) tries.push([Math.min.apply(null, lv)]);
      for (const t of tries) {
        try {
          const id = build(t); if (!id || !(await good(id))) continue;
          const nb = keep(brCall({ op: 'transform', id: id, m: Array.from(M.inv(L0)) }).id), g = brGeo(brMesh(nb));
          g.step = brCall({ op: 'step', ids: [nb] }).step;
          return g;
        } catch (e) { console.warn('B-rep:', e.message || e); if (!brW) return null; }
      }
      return null;
    } finally { if (brW) for (const id of ids) { try { brCall({ op: 'free', id: id }); } catch (e) { /* engine reset */ } } }
  }
  // ---------- run ----------
  const exList = function () { return selBodies().filter(function (b) { return b.visible && !b.geo.walls; }); };
  async function exRun() {
    if (blocked()) return;
    const keepOld = $('exKeep').checked, l0 = keepOld ? needSel() : needEdit(), list = l0.filter(function (b) { return !b.geo.walls && b.geo.indices.length; });
    if (!list.length) return;
    if ($('exPl').value === 'pick' && !EX.n) { flash(L('Hãy bấm chọn một mặt trước', 'Pick a face first')); setTool('extpick'); return; }
    EX.seq++; clearTimeout(EX.tm); exGhost(null); showError(null);
    const t0 = performance.now(), out = []; let nb = 0, asked = 0;
    setBusy(true, 'Extrude to plane...');
    try {
      await busyPaint();
      for (let i = 0; i < list.length; i++) {
        const b = list[i], x = await exMesh(b, function (p) { setProgress((i + 0.8 * p) / list.length); });
        let g = null;
        if (brOut(b)) {
          asked++; $('busyText').textContent = 'Extrude to plane: ' + L('dựng khối B-rep...', 'building the B-rep solid...'); await busyPaint();
          try { g = await exBrep(b, x); } catch (e) { console.warn('B-rep:', e.message || e); }
          if (g) nb++;
        }
        out.push({ g: g || makeGeo(x.mesh.positions, x.mesh.indices), x: x });
      }
    } catch (e) { setBusy(false); showError(e); exSoon(); return; }
    setBusy(false);
    pushUndo();
    const made = [];
    list.forEach(function (b, i) {
      const g = out[i].g; EX.made.add(g);
      if (keepOld) { const c = addBody(b.name + '_extrude', g, { matrix: b.matrix, matrix0: b.matrix0, color: b.color, opacity: b.opacity, material: b.material, density: b.density }); c.geoBrep = !!g.brep; made.push(c); }
      else { setGeo(b, g); b.geoBrep = !!g.brep; }
    });
    if (keepOld) { for (const b of list) b.visible = false; S.sel = new Set(made); }
    geomChanged();
    let vol = 0; list.forEach(function (b, i) { vol += Math.abs(core.stats(out[i].g.positions, out[i].g.indices).volume * M.det3(b.matrix)); });
    EX.note = L('Thể tích ', 'Volume ') + '<b>' + f2(vol, 1) + '</b> mm³ · ' + (nb === list.length ? 'B-rep' : nb ? 'B-rep ' + nb + ' / ' + list.length : 'Mesh') + ' · ' + f2((performance.now() - t0) / 1000, 1) + L(' giây', ' s') +
      (asked > nb ? '<br>' + L((asked - nb) + ' khối B-rep ra dạng mesh: đường bao không nằm ngang hoặc có đường cong tự do nên lõi B-rep chưa dựng được', (asked - nb) + ' B-rep solid(s) came out as a mesh: the outline is not level or has free-form curves, which the B-rep engine cannot build yet') : '');
    exShow();
    flash('Extrude to plane: ' + list.length + ' body' + (asked > nb ? L(' · ' + (asked - nb) + ' khối B-rep ra dạng mesh', ' · ' + (asked - nb) + ' B-rep came out as a mesh') : ''));
  }
  // ---------- preview ----------
  function exGhost(list) { if (list || EX.ghost) { setGhosts(list || []); EX.ghost = !!list; } }
  const exLive = function () { return $('pop_ext').classList.contains('on') && document.body.classList.contains('tabMesh') && !S.sk && !S.cmp && !S.sla.env; };
  function exSoon() {                                        // a moment after the last change
    clearTimeout(EX.tm); EX.seq++; exShow(); dirty = true;
    if (!exLive() || !$('exPrev').checked) { exGhost(null); return; }
    EX.tm = setTimeout(function () { exPreview().catch(function (e) { console.warn(e); }); }, 200);
  }
  async function exPreview() {
    const my = ++EX.seq, list = exList().filter(function (b) { return !EX.made.has(b.geo); });   // what the command has just made is not shown again
    if (busy || S.od || S.fd || !list.length || trisOf(list) > EX_PRE || ($('exPl').value === 'pick' && !EX.n)) { if (!S.od && !S.fd) exGhost(null); return; }
    const out = [];
    for (const b of list) {
      let x; try { x = await exMesh(b, function () {}); } catch (e) { if (my === EX.seq) { exGhost(null); $('exRes').textContent = e.message || e; } return; }
      if (my !== EX.seq || !exLive()) return;
      out.push({ geo: makeGeo(x.mesh.positions, x.mesh.indices), matrix: b.matrix.slice(), color: GHOST.result, alpha: 0.35 });
    }
    if (busy || S.od || S.fd) return;
    exGhost(out);
  }
  function drawExt() {                                       // the plane, and how far it is
    if (!exLive() || busy || ($('exPl').value === 'pick' && !EX.n)) return;
    const list = exList(), pl = exPlane(), n = V.norm(pl.n), u = anyPerp(n), v = V.cross(n, u), bb = list.length ? unionBox(list, false) : null;
    const c = bb ? boxCenter(bb) : pl.o, d = V.dot(V.sub(c, pl.o), n), p = V.sub(c, V.mul(n, d)), s = (bb ? 0.5 * V.len(V.sub(bb.max, bb.min)) : 20) * 1.25 + Math.abs(d) * Math.tan(exDraft());
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (k) { return project(V.add(p, V.add(V.mul(u, k[0] * s), V.mul(v, k[1] * s)))); });
    ctx.fillStyle = 'rgba(240,160,48,0.10)'; ctx.beginPath(); q.forEach(function (a, i) { if (i) ctx.lineTo(a[0], a[1]); else ctx.moveTo(a[0], a[1]); }); ctx.closePath(); ctx.fill();
    poly2(q.concat([q[0]]), '#f0a030', 1.6);
    if (!bb) return;
    const a = project(c), b = project(p);
    ctx.setLineDash([5, 4]); line2(a, b, '#f0a030', 1.4); ctx.setLineDash([]); dot2(b, '#f0a030', 3);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 30) label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, f2(Math.abs(d)) + ' mm', '#ffd28a');
  }
  // ---------- the dialog ----------
  function exRange() {                                       // the slider reaches well past the bodies on both sides
    const list = exList(), pl = exPlane(), k = exNum('exPos', -1e6, 1e6, 0), bb = list.length ? unionBox(list, false) : null, r = $('exPosR');
    const c = bb ? k + V.dot(V.sub(boxCenter(bb), pl.o), V.norm(pl.n)) : 0, w = Math.max(50, bb ? 2 * V.len(V.sub(bb.max, bb.min)) : 50), g = Math.pow(10, Math.floor(Math.log10(w)));
    r.min = Math.min(Math.floor((c - w) / g) * g, k); r.max = Math.max(Math.ceil((c + w) / g) * g, k); r.step = 'any'; r.value = k;
  }
  function exShow() {
    const list = exList(), ready = !($('exPl').value === 'pick' && !EX.n); let t = '', cross = false;
    if (list.length && ready) {
      const pl = exPlane(), n = V.norm(pl.n);
      for (const b of list.slice(0, 50)) { const bb = bodyBox(b, false), c = boxCenter(bb), e = V.mul(V.sub(bb.max, bb.min), 0.5), h = Math.abs(n[0]) * e[0] + Math.abs(n[1]) * e[1] + Math.abs(n[2]) * e[2]; if (Math.abs(V.dot(V.sub(c, pl.o), n)) < h * (1 - 1e-6)) cross = true; }
      const c = boxCenter(unionBox(list, false));
      t = L('Tâm body cách mặt phẳng ', 'Body centre to the plane ') + '<b>' + f2(Math.abs(V.dot(V.sub(c, pl.o), n)), 3) + '</b> mm';
      if ($('exPrev').checked && trisOf(list) > EX_PRE) t += '<br>' + L('Mesh lớn: không xem trước, bấm Tạo', 'Large mesh: no preview, press Apply');
    }
    $('exFlip').disabled = !cross; $('exFlip').parentNode.style.opacity = cross ? 1 : 0.45;
    $('exPick').classList.toggle('on', S.tool === 'extpick');
    $('exRes').innerHTML = [t, EX.note].filter(Boolean).join('<br>');
    if (document.activeElement !== $('exPosR')) exRange();
  }
  function exFirst() {                                       // opened: the plane touches the bodies from below, unless it was set before
    if (EX.set) return;
    const list = exList(); if (!list.length) return;
    const bb = unionBox(list, false); $('exPos').value = +Math.min(0, bb.min[2]).toFixed(3); EX.set = true;
  }
  function exPickClick(px, py) {
    const e = secSnapEnt(px, py);
    if (!e) { flash(L('Ở đây không có mặt mesh hay plane nào', 'No mesh face or plane here')); return; }
    EX.n = V.norm(e.n); EX.o = e.o.slice(); $('exPl').value = 'pick'; $('exPos').value = 0; EX.set = true; S.skHov = null; setTool('select');
    flash(L('Mặt phẳng: ', 'Plane: ') + e.text); exSoon();
  }
  [['exPosR', 'exPos'], ['exAngR', 'exAng']].forEach(function (p) {
    const r = $(p[0]), n = $(p[1]);
    r.addEventListener('input', function () { n.value = p[0] === 'exPosR' ? +(+r.value).toFixed(Math.abs(r.max - r.min) > 500 ? 0 : 1) : r.value; EX.set = true; EX.note = ''; EX.made = new WeakSet(); exSoon(); });
    r.addEventListener('change', function () { r.blur(); exShow(); });
    n.addEventListener('input', function () { if (p[0] === 'exAngR') r.value = n.value; EX.set = true; EX.note = ''; EX.made = new WeakSet(); exSoon(); });
  });
  $('exPl').addEventListener('change', function () { EX.note = ''; EX.made = new WeakSet(); if (this.value === 'pick') { if (!EX.n) setTool('extpick'); } else if (S.tool === 'extpick') setTool('select'); $('exPos').value = 0; EX.set = true; exSoon(); });
  $('exPick').addEventListener('click', function () { setTool(S.tool === 'extpick' ? 'select' : 'extpick'); exShow(); });
  ['exFlip', 'exPrev'].forEach(function (id) { $(id).addEventListener('change', exSoon); });
  $('exRun').addEventListener('click', function () { exRun().catch(function (e) { setBusy(false); showError(e); }); });
  // follows what is ticked, moved, undone... while the dialog is open (a cheap look, the work only when something changed)
  let exKey = '';
  setInterval(function () {
    const on = exLive(); if (!on && !EX.open) return;
    if (on && !EX.open) { EX.open = true; EX.note = ''; EX.lang = lang; exFirst(); exKey = ''; }
    if (!on) { EX.open = false; exKey = ''; clearTimeout(EX.tm); EX.seq++; exGhost(null); if (S.tool === 'extpick') setTool('select'); dirty = true; return; }
    if (busy || drag) return;
    if (!EX.set) exFirst();
    const k = exList().map(function (b) { return b.uid + ':' + tbGeoId(b.geo) + ':' + b.matrix.join(); }).join('|') + lang + S.tool;
    if (k !== exKey) { exKey = k; if (EX.lang !== lang) { EX.lang = lang; EX.note = ''; } exSoon(); }
  }, 200);
