
  // ================= exact solids (embedded B-rep engine) =================
  // A solid made from a sketch is rebuilt in the B-rep engine from its recipe (Extrude / Revolve, then Fillet,
  // Chamfer, Shell). The engine gives exact faces, so rounds and walls come out clean and the solid can be
  // saved as STEP. Anything the engine cannot do falls back to the mesh method used before.
  let brW = null, brP = null, brWhy = '';
  const brKeep = new Map();                                  // recipe step key -> engine body id
  const brFail = new Set();                                  // recipe step keys the engine could not build
  async function brepLib() {
    if (brW) return brW;
    if (!brP) brP = (async function () {
      try {
        if (typeof BREP_GZ === 'undefined' || typeof wasm_bindgen === 'undefined') { brWhy = L('file không có lõi B-rep', 'this file has no B-rep engine'); return null; }
        if (typeof DecompressionStream === 'undefined') { brWhy = L('trình duyệt quá cũ (cần Chrome / Edge 80 trở lên)', 'the browser is too old (Chrome / Edge 80 or newer needed)'); return null; }
        brW = await wasm_bindgen({ module_or_path: await brepModule() });
      } catch (e) { console.warn('B-rep engine not available', e); brW = null; brWhy = L('không nạp được lõi B-rep: ', 'the B-rep engine could not load: ') + (e.message || e); }
      return brW;
    })();
    const w = await brP;
    if (!w) brP = null;
    return w;
  }
  // the engine compiled once (the window and the STEP reader's worker each start their own copy of it)
  let brModP = null;
  function brepModule() {
    if (!brModP) brModP = (async function () {
      // Uint8Array.fromBase64 (Chrome / Edge 140+) takes ~20 ms; atob + a copy loop takes about a second on 19 MB
      const bin = Uint8Array.fromBase64 ? Uint8Array.fromBase64(BREP_GZ) : Uint8Array.from(atob(BREP_GZ), function (c) { return c.charCodeAt(0); });
      const raw = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      return WebAssembly.compile(raw);
    })().catch(function (e) { brModP = null; throw e; });
    return brModP;
  }
  const brEnc = new TextEncoder(), brDec = new TextDecoder();
  function brCall(o) {
    const w = brW;
    if (!w) throw new Error('B-rep engine not loaded');
    let r;
    try {
      const b = brEnc.encode(JSON.stringify(o)), p = w.mrt_alloc(b.length);
      new Uint8Array(w.memory.buffer, p, b.length).set(b);
      const n = w.mrt_call(p, b.length);
      w.mrt_free(p, b.length);
      r = JSON.parse(brDec.decode(new Uint8Array(w.memory.buffer, w.mrt_out(), n)));
    } catch (e) {                                             // the engine stopped: start a fresh one next time
      brW = null; brP = null; brKeep.clear(); brFail.clear();
      throw new Error('B-rep: ' + (e.message || e));
    }
    if (r.err) throw new Error(r.err);
    return r.ok;
  }
  const BR_FEATS = { fillet: true, chamfer: true, shell: true, moveface: true, draft: true, removeface: true, mirror: true };
  function brCan(r) {
    if (!r || (r.type !== 'extrude' && r.type !== 'revolve')) return false;
    return (r.feats || []).every(function (f) { return BR_FEATS[f.type]; });
  }
  function brBase(r) {
    const reg = skRegions(r.ents).regions.filter(function (g, i) { return !r.off || r.off.indexOf(i) < 0; });
    if (!reg.length || reg.some(function (g) { return g.segs.some(function (s) { return !s; }); })) throw new Error('profile');
    const plane = { origin: r.frame.o, x_dir: r.frame.u, y_dir: r.frame.v };
    const regions = reg.map(function (g) { return { outer: { segs: g.segs[0] }, holes: g.segs.slice(1).map(function (s) { return { segs: s }; }) }; });
    const p = r.params;
    if (r.type === 'extrude') {
      const d = p.depth, n = V.norm(r.frame.n), es = p.edge && p.edge !== 'none' ? (p.edgeSize || 0) : 0, sh = p.shell || 0;
      if (!(d > 0)) throw new Error('depth');
      if (es * (p.edgeBoth ? 2 : 1) >= d || (sh > 0 && sh >= d)) throw new Error('size');
      const top = p.sym ? d / 2 : p.flip ? -d : d, bot = p.sym ? -d / 2 : 0, out = top > bot ? 1 : -1;
      let id;
      if (!p.draft) id = brCall({ op: 'extrude', plane: plane, regions: regions, start: p.sym ? -d / 2 : p.flip ? -d : 0, end: p.sym ? d / 2 : p.flip ? 0 : d }).id;
      else {                                                  // draft: the profile is the section at the bottom, the walls lean in going up
        const pl = p.sym ? { origin: V.add(r.frame.o, V.mul(n, -d / 2)), x_dir: r.frame.u, y_dir: r.frame.v } : plane;
        id = brCall({ op: 'extrudeTapered', plane: pl, regions: regions, from: 0, to: d, dir: p.flip && !p.sym ? -1 : 1, taper: -p.draft * Math.PI / 180 }).id;
      }
      const lvl = function (q) { return V.dot(V.sub(q, r.frame.o), n); };
      const swap = function (nx) { brCall({ op: 'free', id: id }); id = nx; };
      if (es > 0) {                                           // round / bevel the edges of the end face(s)
        const caps = [top].concat(p.edgeBoth && !sh ? [bot] : []), tol = 1e-6 * (1 + d);
        const pts = brCall({ op: 'info', id: id }).edges.filter(function (e) { return caps.some(function (h) { return Math.abs(lvl(e.mid) - h) < tol; }); }).map(function (e) { return e.mid; });
        if (pts.length) swap(brCall(p.edge === 'fillet' ? { op: 'fillet', id: id, r: es, edges: pts } : { op: 'chamfer', id: id, d: es, edges: pts }).id);
      }
      if (sh > 0) {                                           // hollow, open at the end face(s)
        const m = brCall({ op: 'mesh', id: id, chord: 0.5 }), P = m.pos, T = m.tri, seen = new Set(), open = [], tol = 1e-5 * (1 + d);
        for (let t = 0; t < T.length; t += 3) {
          const fc = m.face[t / 3];
          if (seen.has(fc)) continue;
          const A = [P[3 * T[t]], P[3 * T[t] + 1], P[3 * T[t] + 2]], B = [P[3 * T[t + 1]], P[3 * T[t + 1] + 1], P[3 * T[t + 1] + 2]], C = [P[3 * T[t + 2]], P[3 * T[t + 2] + 1], P[3 * T[t + 2] + 2]];
          const c = V.mul(V.add(V.add(A, B), C), 1 / 3), nn = V.cross(V.sub(B, A), V.sub(C, A));
          if (Math.abs(lvl(c) - top) < tol && V.dot(nn, n) * out > 0.99 * V.len(nn)) { seen.add(fc); open.push(c); }
        }
        if (!open.length) throw new Error('shell: end face not found');
        swap(brCall({ op: 'shell', id: id, t: sh, open: open }).id);
      }
      return id;
    }
    let o = [0, 0], dir = p.axis === 'v' ? [0, 1] : [1, 0];
    if (p.axis !== 'u' && p.axis !== 'v') { const e = r.ents.filter(function (q) { return q.axis; })[+p.axis]; if (!e) throw new Error('axis'); o = e.a; dir = [e.b[0] - e.a[0], e.b[1] - e.a[1]]; }
    return brCall({ op: 'revolve', plane: plane, regions: regions, axisOrigin: o, axisDir: dir, angle: Math.min(360, Math.max(1, p.angle)) * Math.PI / 180 }).id;
  }
  function brFeat(id, f) {
    if (f.type === 'removeface') return brCall({ op: 'deleteFaces', id: id, at: f.at }).id;   // needs an engine built with deleteFaces
    if (f.type === 'mirror') {                                // reflect (m: body coordinates); merge: union with the unmirrored solid
      const t = brCall({ op: 'transform', id: id, m: f.m }).id;
      if (!f.merge) return t;
      const u = brCall({ op: 'bool', a: id, b: t, kind: 'union' }).id;
      brCall({ op: 'free', id: t });
      if (!u) throw new Error('mirror: empty union');
      return u;
    }
    if (f.type !== 'moveface' && !(f.v > 0)) throw new Error('size');
    const facePt = function (d) { return d.at || d.c; };
    if (f.type === 'shell') return brCall({ op: 'shell', id: id, t: f.v, open: (f.sel.faces || []).map(facePt) }).id;
    if (f.type === 'moveface') return brCall({ op: 'offsetFaces', id: id, at: f.sel.faces.map(facePt), d: f.v }).id;
    if (f.type === 'draft') {
      const N = f.sel.neutral[0], n = V.norm(N.n), x = V.norm(Math.abs(n[0]) < 0.9 ? V.cross([1, 0, 0], n) : V.cross([0, 1, 0], n)), y = V.cross(n, x);
      return brCall({ op: 'draft', id: id, faces: f.sel.faces.map(facePt), neutral: { origin: facePt(N), x_dir: x, y_dir: y }, pull: V.mul(n, f.flip ? -1 : 1), angle: f.v * Math.PI / 180 }).id;
    }
    const pts = f.sel.edges.map(function (d) { return d.at || d.pts[4]; });
    return brCall(f.type === 'fillet' ? { op: 'fillet', id: id, r: f.v, edges: pts } : { op: 'chamfer', id: id, d: f.v, edges: pts }).id;
  }
  // the engine body of a recipe (null when the engine is missing or cannot build it)
  async function brepSolid(r) {
    if (!brCan(r) || !(await brepLib())) return null;
    while (brKeep.size > 40) { const k = brKeep.keys().next().value; try { brCall({ op: 'free', id: brKeep.get(k) }); } catch (e) { /* engine reset */ } brKeep.delete(k); }
    let key = JSON.stringify([r.type, r.frame, r.ents, r.params, r.off || []]);
    const step = function (k, make) {
      if (brFail.has(k)) throw new Error('known failure');
      let v = brKeep.get(k);
      if (v === undefined) { try { v = make(); } catch (e) { if (brW) { brFail.add(k); if (brFail.size > 200) brFail.clear(); } throw e; } brKeep.set(k, v); }
      return v;
    };
    let id = step(key, function () { return brBase(r); });
    for (const f of r.feats || []) {
      key += '|' + JSON.stringify([f.type, f.v, f.flip, f.sel, f.at, f.m, f.merge]);
      const from = id;
      id = step(key, function () { return brFeat(from, f); });
    }
    return id;
  }
  function brMesh(id, chord) {
    const m = brCall({ op: 'mesh', id: id, chord: chord || 0.02 });
    // faces carry their own copies of shared nodes: weld equal points so the mesh is closed
    const P = m.pos, map = new Map(), at = new Int32Array(P.length / 3), out = [];
    for (let i = 0; i < at.length; i++) {
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], k = Math.round(x * 1e5) + ',' + Math.round(y * 1e5) + ',' + Math.round(z * 1e5);
      let j = map.get(k);
      if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(x, y, z); }
      at[i] = j;
    }
    const T = m.tri, I = [], own = new Map(), E = [], nv = out.length / 3;
    for (let t = 0; t < T.length; t += 3) {
      const a = at[T[t]], b = at[T[t + 1]], c = at[T[t + 2]];
      if (a === b || b === c || a === c) continue;
      I.push(a, b, c);
      const fc = m.face[t / 3];
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {          // a mesh edge between two different B-rep faces is a B-rep edge
        const k = u < v ? u * nv + v : v * nv + u, o = own.get(k);
        if (o === undefined) own.set(k, fc); else if (o !== fc && o !== -1) { E.push(u, v); own.set(k, -1); }
      }
    }
    return { positions: Float32Array.from(out), indices: Uint32Array.from(I), edges: Uint32Array.from(E), engine: 'brep' };
  }
  // the geometry of an engine mesh: it knows it is B-rep and carries its true edges for drawing
  function brGeo(bm) {
    const g = makeGeo(bm.positions, bm.indices);
    g.brep = true; g.brepE = bm.edges;
    return g;
  }
  // mesh of a recipe from the engine, or null (then the caller uses the mesh method)
  // (it runs on the page: the busy box or the note of the previews is put on the screen first)
  async function brepMeshOf(r) {
    if (busy || BZ.live.size) await busyPaint();
    try {
      const id = await brepSolid(r);
      if (id === null) { brLast = brCan(r) ? brWhy : L('lệnh này chưa có trong lõi B-rep (Replace face)', 'this command is not in the B-rep engine yet (Replace face)'); return null; }
      brLast = ''; return brMesh(id);
    }
    catch (e) { console.warn('B-rep:', e.message || e); brLast = L('lõi B-rep không dựng được: ', 'the B-rep engine could not build it: ') + (e.message === 'known failure' ? L('như lần trước', 'as before') : (e.message || e)); return null; }
  }
  let brLast = '';
  // tell which engine made the solid (and why not B-rep)
  function brNote(isBrep) {
    if (isBrep) flash(L('Khối B-rep (chính xác, xuất được STEP)', 'B-rep solid (exact, can be saved as STEP)'));
    else flash(L('Khối dựng bằng lưới — ', 'Built as a mesh — ') + (brLast || L('lõi B-rep không chạy', 'the B-rep engine did not run')), true);
  }
  // can the body be saved as STEP: a recipe the engine builds, or a geometry that keeps its STEP text
  function brOut(b) { return !!((b.solid && brCan(b.solid)) || (b.geo && b.geo.step)); }
  // the STEP text of a solid moved by m (column-major, a reflection too); '' when the engine cannot
  async function stepMoved(text, m) {
    try {
      if (!(await brepLib())) return '';
      const ids = [];
      for (const rb of brCall({ op: 'stepImport', text: text }).bodies) { ids.push(brCall({ op: 'transform', id: rb.id, m: Array.from(m) }).id); brCall({ op: 'free', id: rb.id }); }
      const t = ids.length ? brCall({ op: 'step', ids: ids }).step : '';
      for (const id of ids) brCall({ op: 'free', id: id });
      return t;
    } catch (e) { console.warn('B-rep:', e.message || e); return ''; }
  }
  async function exportStep() {
    const l = selBodies();
    if (!l.length) { needSel(); return; }
    const solids = l.filter(brOut);
    if (!solids.length) { flash(L('Body đang tick không có dữ liệu B-rep để xuất STEP (body mở từ file STEP bằng bản cũ: hãy mở lại file STEP gốc). Sketch / geometry xuất bằng nút STEP ở danh sách Sketches / Geos', 'The ticked bodies have no B-rep data to save as STEP (opened from a STEP file by an older version: open that file again). Sketches / geometry go out with the STEP button on the Sketches / Geos list'), true); return; }
    if (busy) return;
    let dir; try { dir = await outDir(); } catch (e) { showError(e); return; }
    if (dir === false) return;
    showError(null); setBusy(true, L('Đang xuất STEP...', 'Writing STEP...'));
    try {
      await busyPaint();
      const ids = [];
      for (const b of solids) {
        await busyStep(0.8 * ids.length / solids.length, L('Đang xuất STEP... ', 'Writing STEP... ') + Math.min(solids.length, ids.length + 1) + ' / ' + solids.length);
        if (b.geo.step && !(b.solid && brCan(b.solid))) {         // from Mesh -> STEP or a STEP file: read its STEP back, placed as the body
          if (!(await brepLib())) throw new Error(L('Không khởi động được lõi B-rep', 'The B-rep engine could not start'));
          for (const rb of brCall({ op: 'stepImport', text: b.geo.step }).bodies) { ids.push(brCall({ op: 'transform', id: rb.id, m: Array.from(b.matrix) }).id); brCall({ op: 'free', id: rb.id }); }
          continue;
        }
        const id = await brepSolid(b.solid);
        if (id === null) throw new Error(L('Không khởi động được lõi B-rep', 'The B-rep engine could not start'));
        ids.push(brCall({ op: 'transform', id: id, m: Array.from(b.matrix) }).id);   // both column-major
      }
      setProgress(0.8); await busyPaint();
      const txt = brCall({ op: 'step', ids: ids }).step;
      for (const id of ids) brCall({ op: 'free', id: id });
      const where = await outSave(dir, [[(solids.length === 1 ? safe(solids[0].name) : 'solids') + '.step', [txt]]]);
      const skip = l.length - solids.length, holes = solids.filter(function (b) { return b.geo.stepOpen; }).length;
      flash(L('Đã xuất STEP: ', 'STEP written: ') + solids.length + L(' khối', ' solids') + (skip ? L(' · bỏ qua ', ' · skipped ') + skip + L(' body không phải B-rep', ' non-B-rep bodies') : '') +
        (holes ? L(' · ' + holes + ' khối hở (thiếu mặt từ lúc mở file)', ' · ' + holes + ' open (faces missing since the file was opened)') : '') + where, true);
    } catch (e) { showError(e); }
    setBusy(false);
  }
  $('bStep').addEventListener('click', exportStep);

  // ================= open STEP (worker) =================
  // The engine reads the file in a worker, a few solids at a time, like SolidCraft's web app: the window keeps
  // drawing, the busy bar shows how far it is, and each solid is added as soon as its display mesh is made.
  // The display mesh uses SolidCraft's display tolerance (1/1000 of the solid's size, with a facet angle).
  function brWorkerMain() {
    let w = null;
    const enc = new TextEncoder(), dec = new TextDecoder();
    function call(o) {
      const b = enc.encode(JSON.stringify(o)), p = w.mrt_alloc(b.length);
      new Uint8Array(w.memory.buffer, p, b.length).set(b);
      const n = w.mrt_call(p, b.length);
      w.mrt_free(p, b.length);
      const r = JSON.parse(dec.decode(new Uint8Array(w.memory.buffer, w.mrt_out(), n)));
      if (r.err) throw new Error(r.err);
      return r.ok;
    }
    // faces carry their own copies of shared nodes: weld equal points; a mesh edge between two faces is a B-rep edge
    function weld(m) {
      const P = m.pos, map = new Map(), at = new Int32Array(P.length / 3), out = [];
      for (let i = 0; i < at.length; i++) {
        const k = Math.round(P[3 * i] * 1e5) + ',' + Math.round(P[3 * i + 1] * 1e5) + ',' + Math.round(P[3 * i + 2] * 1e5);
        let j = map.get(k);
        if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(P[3 * i], P[3 * i + 1], P[3 * i + 2]); }
        at[i] = j;
      }
      const T = m.tri, I = [], own = new Map(), E = [], nv = out.length / 3;
      for (let t = 0; t < T.length; t += 3) {
        const a = at[T[t]], b = at[T[t + 1]], c = at[T[t + 2]];
        if (a === b || b === c || a === c) continue;
        I.push(a, b, c);
        const fc = m.face[t / 3];
        for (const uv of [[a, b], [b, c], [c, a]]) {
          const u = uv[0], v = uv[1], k = u < v ? u * nv + v : v * nv + u, o = own.get(k);
          if (o === undefined) own.set(k, fc); else if (o !== fc && o !== -1) { E.push(u, v); own.set(k, -1); }
        }
      }
      return { positions: Float32Array.from(out), indices: Uint32Array.from(I), edges: Uint32Array.from(E) };
    }
    onmessage = async function (e) {
      const q = e.data;
      try {
        if (!w) w = await wasm_bindgen({ module_or_path: q.module });
        if (q.recon) {                                        // mesh -> solid on fitted faces (Mesh -> STEP)
          const t = performance.now(), r = call({ op: 'reconstruct', pos: q.recon.pos, tri: q.recon.tri, tol: q.recon.tol, groups: q.recon.groups || undefined });
          const mesh = weld(call({ op: 'mesh', id: r.id, display: true })), step = call({ op: 'step', ids: [r.id] }).step;
          call({ op: 'free', id: r.id }); delete r.id;
          postMessage({ kind: 'done', recon: r, mesh: mesh, step: step, ms: performance.now() - t }, [mesh.positions.buffer, mesh.indices.buffer, mesh.edges.buffer]);
          return;
        }
        const t0 = performance.now();
        postMessage({ kind: 'stage', name: 'read' });
        const total = call({ op: 'stepBegin', text: dec.decode(q.buf) }).total;
        postMessage({ kind: 'progress', done: 0, total: total });
        let more = true, last = performance.now();
        while (more) {
          const r = call({ op: 'stepStep', n: 1 });
          more = r.more;
          const now = performance.now();
          if (now - last > 150 || !more) { last = now; postMessage({ kind: 'progress', done: r.done, total: r.total }); }
        }
        postMessage({ kind: 'stage', name: 'finish' });
        const f = call({ op: 'stepFinish' }), t1 = performance.now();
        postMessage({ kind: 'head', count: f.bodies.length, warnings: f.warnings, readMs: t1 - t0 });
        for (let i = 0; i < f.bodies.length; i++) {
          const rb = f.bodies[i];
          let mesh = null, err = '';
          try { mesh = weld(call(q.chord ? { op: 'mesh', id: rb.id, chord: q.chord } : { op: 'mesh', id: rb.id, display: true })); } catch (x) { err = String(x && x.message || x); }
          if (q.chord || !mesh) { try { call({ op: 'free', id: rb.id }); } catch (x) { /* ignore */ } }
          postMessage({ kind: 'body', i: i, name: rb.name, color: rb.color, hidden: rb.hidden, closed: rb.closed, refused: rb.refused, mesh: mesh, err: err },
            mesh ? [mesh.positions.buffer, mesh.indices.buffer, mesh.edges.buffer] : []);
        }
        const t2 = performance.now();
        // opened as bodies: each solid's own STEP text, so it can be saved as STEP again. Last, because an engine
        // that stops on one solid must not cost the bodies already shown
        if (!q.chord) for (let i = 0; i < f.bodies.length; i++) {
          let step = '';
          try { step = call({ op: 'step', ids: [f.bodies[i].id] }).step; } catch (x) { if (x instanceof WebAssembly.RuntimeError) { w = null; break; } }
          try { call({ op: 'free', id: f.bodies[i].id }); } catch (x) { /* ignore */ }
          postMessage({ kind: 'step', i: i, step: step });
        }
        postMessage({ kind: 'done', readMs: t1 - t0, meshMs: t2 - t1 });
      } catch (x) {
        w = null;                                             // the engine may have stopped: a fresh one next time
        postMessage({ kind: 'error', message: String(x && x.message || x) });
      }
    };
  }
  let brWorkerUrl = null;
  function brepWorkerUrl() {
    if (brWorkerUrl) return brWorkerUrl;
    // the engine's glue code is the embedded script after the compressed engine (BREP_GZ="...";)
    const sc = Array.from(document.scripts).find(function (x) { return x.text.length > 1e6 && x.text.indexOf('const BREP_GZ="') >= 0; });
    if (!sc) throw new Error(L('không tìm thấy lõi B-rep trong file', 'the B-rep engine is not in this file'));
    const t = sc.text, a = t.indexOf('const BREP_GZ="') + 15, z = t.indexOf('"', a);
    const src = t.slice(z + 2) + '\n;(' + brWorkerMain.toString() + ')();\n';
    brWorkerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    return brWorkerUrl;
  }
  // read a STEP file in a worker; onMsg gets 'stage', 'progress', 'head' and 'body' messages
  // opt: chord (mesh tolerance in mm; without it the display tolerance), ctl (gets .stop(), which ends the worker)
  async function stepRead(buffer, onMsg, opt) {
    opt = opt || {};
    let stopped = false;
    if (opt.ctl) opt.ctl.stop = function () { stopped = true; };
    if (typeof BREP_GZ === 'undefined' || typeof wasm_bindgen === 'undefined') throw new Error(L('file không có lõi B-rep', 'this file has no B-rep engine'));
    if (typeof DecompressionStream === 'undefined' || typeof Worker === 'undefined') throw new Error(L('trình duyệt quá cũ (cần Chrome / Edge 80 trở lên)', 'the browser is too old (Chrome / Edge 80 or newer needed)'));
    const mod = await brepModule();
    if (stopped) throw new Error(L('Đã dừng', 'Stopped'));
    const wk = new Worker(brepWorkerUrl());
    return new Promise(function (res, rej) {
      if (opt.ctl) opt.ctl.stop = function () { wk.terminate(); rej(new Error(L('Đã dừng', 'Stopped'))); };
      wk.onmessage = function (e) {
        const m = e.data;
        if (m.kind === 'done') { wk.terminate(); res(m); }
        else if (m.kind === 'error') { wk.terminate(); rej(new Error(m.message)); }
        else { try { onMsg(m); } catch (x) { console.warn(x); } }
      };
      wk.onerror = function (e) { wk.terminate(); rej(new Error(L('lõi B-rep dừng: ', 'the B-rep engine stopped: ') + (e.message || ''))); };
      wk.postMessage({ module: mod, buf: buffer, chord: opt.chord || 0 }, [buffer]);
    });
  }
  // Mesh -> STEP in a worker: {pos, tri, tol, groups?} -> {recon, mesh, step, ms}; the worker is returned at once
  // (.stop() ends it) with the result as .done
  function brepRecon(job) {
    if (typeof BREP_GZ === 'undefined' || typeof wasm_bindgen === 'undefined') throw new Error(L('file không có lõi B-rep', 'this file has no B-rep engine'));
    let wk = null, fail = null;
    const done = brepModule().then(function (mod) {
      return new Promise(function (res, rej) {
        fail = rej;
        wk = new Worker(brepWorkerUrl());
        wk.onmessage = function (e) { const m = e.data; wk.terminate(); if (m.kind === 'done') res(m); else rej(new Error(m.message)); };
        wk.onerror = function (e) { wk.terminate(); rej(new Error(L('lõi B-rep dừng: ', 'the B-rep engine stopped: ') + (e.message || ''))); };
        wk.postMessage({ module: mod, recon: job });
      });
    });
    return { done: done, stop: function () { if (wk) wk.terminate(); if (fail) fail(new Error(L('Đã dừng', 'Stopped'))); } };
  }
  // open a STEP file: each solid becomes a B-rep body (true edges, name and colour from the file); returns how many
  async function openStep(fname, buffer) {
    const base = safe(fname.replace(/\.[^.]+$/, ''));
    const geos = [];                                          // by the solid's number in the file
    let added = 0, open = 0, failed = 0, count = 0, warns = [], lastDraw = 0;
    const say = function (s) { $('busyText').textContent = fname + ': ' + s; };
    say(L('đang đọc cấu trúc file...', 'reading the file structure...'));
    const end = await stepRead(buffer, function (m) {
      if (m.kind === 'progress') { say(L('dựng khối ', 'building solids ') + m.done + ' / ' + m.total); setProgress(m.total ? 0.85 * m.done / m.total : 0); }
      else if (m.kind === 'head') { count = m.count; warns = m.warnings || []; say(L('chia lưới ', 'meshing ') + '0 / ' + count); }
      else if (m.kind === 'step') {
        say(L('giữ dữ liệu B-rep ', 'keeping the B-rep data ') + (m.i + 1) + ' / ' + count); setProgress(0.95 + 0.05 * (m.i + 1) / Math.max(1, count));
        if (m.step && geos[m.i]) geos[m.i].step = m.step;
      } else if (m.kind === 'body') {
        say(L('chia lưới ', 'meshing ') + (m.i + 1) + ' / ' + count); setProgress(0.85 + 0.1 * (m.i + 1) / Math.max(1, count));
        if (!m.mesh) { failed++; console.warn('STEP ' + fname + ' / ' + m.name + ':', m.err); return; }
        const g = makeGeo(m.mesh.positions, m.mesh.indices); g.brep = true; g.brepE = m.mesh.edges; geos[m.i] = g;
        const col = m.color ? m.color.map(function (c) { return Math.round(255 * Math.min(1, Math.max(0, c))); }) : undefined;
        const nb = addBody(safe(m.name || base), g, { color: col, visible: !m.hidden });
        nb.geoBrep = true; added++;
        if (!m.closed) { open++; g.stepOpen = true; }
        const now = performance.now();                         // show the solids as they come (not on every one)
        if (added === 1 || now - lastDraw > 400) { lastDraw = now; sceneChanged(added === 1); refresh(); }
      }
    });
    if (!count) throw new Error(L('file không có khối nào', 'the file has no solids'));
    const noStep = geos.filter(function (g) { return !g.step; }).length;
    if (warns.length) console.warn('STEP ' + fname + ':', warns);
    const sec = function (ms) { return (ms / 1000).toFixed(1) + ' s'; };
    flash(L('Đã mở STEP: ', 'STEP opened: ') + added + L(' khối', ' solids') +
      L(' (đọc ' + sec(end.readMs) + ', chia lưới ' + sec(end.meshMs) + ')', ' (read ' + sec(end.readMs) + ', mesh ' + sec(end.meshMs) + ')') +
      (open ? L(' · ' + open + ' khối hở (thiếu mặt)', ' · ' + open + ' open (faces missing)') : '') +
      (noStep ? L(' · ' + noStep + ' khối không xuất lại STEP được', ' · ' + noStep + ' cannot be saved as STEP again') : '') +
      (failed ? L(' · ' + failed + ' khối không chia lưới được', ' · ' + failed + ' could not be meshed') : '') +
      (warns.length ? L(' · ' + warns.length + ' cảnh báo (xem Console F12)', ' · ' + warns.length + ' warnings (see Console F12)') : ''), true);
    return added;
  }
