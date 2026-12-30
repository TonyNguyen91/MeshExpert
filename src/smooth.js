  // ================= Smooth / Polish: smooth the ticked bodies at once, or by hand with a brush =================
  // The whole body: core.smooth in a worker, one Undo step for all ticked bodies. The brush: core.smDab moves the vertices
  // under it right here while the button is down (the picture is updated in place: only the changed vertices go to the
  // graphics card); one stroke = one Undo step. Only positions change, the triangles stay the same.
  const SM = { on: false, at: null, px: null, st: null, prep: new WeakMap() };      // prep: neighbours of a mesh, by its index array
  const smNum = function (id, lo, hi, d) { const v = parseFloat($(id).value); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const smScale = function (b) { return Math.cbrt(Math.abs(M.det3(b.matrix))) || 1; };
  function smOpt(b) {
    return { mode: $('smMode').value, strength: smNum('smStr', 0, 100, 50) / 100, iter: Math.round(smNum('smIt', 1, 500, 10)), ang: smNum('smAng', 1, 120, 40),
      sharp: $('smSharp').checked, vol: $('smVol').checked, fix: $('smFix').checked, maxDev: smNum('smDev', 0, 1000, 0) / smScale(b) };
  }
  const smLive = function () { return SM.on && document.body.classList.contains('tabMesh') && $('pop_smo').classList.contains('on') && S.tool === 'select' && !S.sk && !S.cmp && !S.sla.env && !busy; };
  function smShow() {
    const pol = $('smMode').value === 'polish';
    $('smAngRow').style.opacity = pol || $('smSharp').checked ? 1 : 0.45;
    $('smSharp').disabled = $('smVol').disabled = pol;                       // Polish always keeps edges, by the angle
    $('smItRow').style.opacity = SM.on ? 0.45 : 1; $('smBrRow').style.opacity = SM.on ? 1 : 0.45;
    $('smBrush').classList.toggle('on', SM.on); dirty = true;
  }
  function smBrushSet(on) {
    SM.on = on; SM.at = null;
    if (on) { segSetMode(null); msSet(null); scSet(null); qcSet(null); if (S.tool !== 'select') setTool('select'); }
    smShow();
  }
  [['smStrR', 'smStr'], ['smItR', 'smIt'], ['smAngR', 'smAng'], ['smDevR', 'smDev'], ['smPxR', 'smPx']].forEach(function (p) {
    const r = $(p[0]), n = $(p[1]);
    r.addEventListener('input', function () { n.value = r.value; dirty = true; });
    n.addEventListener('input', function () { r.value = n.value; dirty = true; });
  });
  ['smMode', 'smSharp'].forEach(function (id) { $(id).addEventListener('change', smShow); });
  $('smBrush').addEventListener('click', function () { smBrushSet(!SM.on); });
  document.querySelectorAll('#segSec .segm').forEach(function (b) { b.addEventListener('click', function () { if (!S.seg.mode) return; if (SM.on) smBrushSet(false); msSet(null); scSet(null); qcSet(null); }); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SM.on && !SM.st) smBrushSet(false); });

  function smNewGeo(old, positions) { const g = makeGeo(positions, old.indices); if (old.surf) g.surf = true; return g; }
  async function smRun() {
    if (blocked()) return;
    const list = needEdit().filter(function (b) { return !b.geo.walls; });
    if (!list.length) return;
    showError(null);
    const t0 = performance.now(), out = [];
    setBusy(true, $('smMode').value === 'polish' ? 'Polish...' : 'Smooth...');
    try {
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        out.push(await run('smooth', { mesh: { positions: b.geo.positions, indices: b.geo.indices }, opt: smOpt(b) }, function (p) { setProgress((i + p) / list.length); }));
      }
    } catch (e) { setBusy(false); showError(e); return; }
    let mx = 0, sum = 0, n = 0, v0 = 0, v1 = 0, lock = 1;
    list.forEach(function (b, i) { const r = out[i], s = smScale(b), k = b.geo.positions.length / 3; mx = Math.max(mx, r.max * s); sum += r.mean * s * k; n += k; v0 += r.vol0 * s * s * s; v1 += r.vol1 * s * s * s; lock = Math.min(lock, r.locked); });
    setBusy(false);
    if (mx > 0) {
      pushUndo();
      list.forEach(function (b, i) { if (out[i].max > 0) setGeo(b, smNewGeo(b.geo, out[i].positions)); });
      geomChanged();
    }
    $('smRes').innerHTML = L('Đỉnh dịch: lớn nhất ', 'Vertices moved: at most ') + '<b>' + f2(mx, 3) + '</b> mm · ' + L('trung bình ', 'mean ') + f2(sum / Math.max(1, n), 3) + ' mm<br>' +
      L('Thể tích ', 'Volume ') + (Math.abs(v0) > 1e-12 ? (v1 >= v0 ? '+' : '') + f2(100 * (v1 / v0 - 1), 2) + '%' : '-') + ' · ' + f2((performance.now() - t0) / 1000, 1) + L(' giây', ' s');
    if (lock > 0.95 && $('smMode').value === 'smooth') flash(L('Hầu hết đỉnh nằm trên cạnh sắc nên gần như không đổi: tắt "Giữ cạnh sắc", hoặc chạy Dynamesh để có lưới dày hơn trước', 'Nearly every vertex is on a sharp edge, so little changes: turn off "Keep sharp edges", or run Dynamesh first for a denser mesh'), true);
  }
  $('smRun').addEventListener('click', function () { smRun().catch(showError); });

  // ---------- brush ----------
  function smPrepOf(g) { let pr = SM.prep.get(g.indices); if (!pr) SM.prep.set(g.indices, pr = core.smPrep(g.positions, g.indices)); return pr; }
  // brushes: is the body ready? A big one is prepared behind the progress box first, the stroke starts with the next press
  function smReady(list) {
    list = list.filter(function (b) { return !b.geo.walls && !(SM.prep.has(b.geo.indices) && b.geo.bvh); });
    if (trisOf(list) < HEAVY) return true;
    if (!busy) busyDo(trisOf(list), L('Đang chuẩn bị mesh cho cọ...', 'Preparing the mesh for the brush...'), async function () {
      for (let i = 0; i < list.length; i++) { smPrepOf(list[i].geo); await busyStep((i + 0.6) / list.length); ensureBVH(list[i].geo); await busyStep((i + 1) / list.length); }
    });
    return false;
  }
  // a brush radius of px pixels on the screen, at the picked place, in the body's own units
  function smPxLocal(b, h, px) {
    const vd = camDir(), e = V.norm(V.cross(vd, Math.abs(vd[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), a = project(h.point), c = project(V.add(h.point, e));
    return px / (Math.hypot(c[0] - a[0], c[1] - a[1]) || 1) / smScale(b);
  }
  // starts a stroke (one Undo step); res: the box that shows the result
  function smStart(h, res) {
    const b = h.body, old = b.geo, P = Float32Array.from(old.positions);
    const pr = smPrepOf(old);
    ensureBVH(old);
    pushUndo();
    const g = smNewGeo(old, P);
    g.bvh = old.bvh;                                         // the pointer goes over the surface as it was before the stroke
    // the buffers on the graphics card go over to the new mesh (Undo makes new ones), unless another body shows the same mesh
    if (old.gl && !old.brepE && !S.bodies.some(function (x) { return x !== b && x.geo === old; })) {
      if (old.holes && old.holes.vao) { gl.deleteVertexArray(old.holes.vao); gl.deleteBuffer(old.holes.buf); }
      old.holes = null; g.gl = old.gl; g.zs = old.zs; old.gl = null; old.zs = null;
    }
    setGeo(b, g);
    SM.st = { b: b, O: old.positions, P: P, pr: pr, dup: pr.dup.length ? smDups(pr) : null, last: null, res: res || 'smRes', max: 0, seen: new Uint8Array(pr.nv), n: 0 };
  }
  function smDups(pr) { if (!pr.dm) { pr.dm = new Map(); for (const v of pr.dup) { const a = pr.dm.get(pr.map[v]); if (a) a.push(v); else pr.dm.set(pr.map[v], [v]); } } return pr.dm; }
  function smDabAt(px, py) {
    const q = SM.st, h = pick(px, py, [q.b]); if (!h) return;
    const mi = M.inv(h.dm), R = smPxLocal(q.b, h, smNum('smPx', 2, 1000, 40));
    smTouched(core.smDab(q.pr, q.P, q.O, M.point(mi, h.point), R, h.tri, M.vec(mi, camDir()), smOpt(q.b)));
  }
  // vertices vs were moved in the stroke's array: their twins follow, the picture and the largest shift are updated
  function smTouched(vs) {
    const q = SM.st, P = q.P, O = q.O; if (!vs.length) return;
    let all = vs;
    if (q.dup) { all = vs.slice(); for (const v of vs) for (const w of q.dup.get(v) || []) { P[3 * w] = P[3 * v]; P[3 * w + 1] = P[3 * v + 1]; P[3 * w + 2] = P[3 * v + 2]; all.push(w); } }
    for (const v of vs) { const d = Math.hypot(P[3 * v] - O[3 * v], P[3 * v + 1] - O[3 * v + 1], P[3 * v + 2] - O[3 * v + 2]); if (d > q.max) q.max = d; if (!q.seen[v]) { q.seen[v] = 1; q.n++; } }
    smGpu(q.b.geo, q.pr, all, vs);
    dirty = true;
  }
  // runs of neighbouring items of a sorted list (small gaps are sent along): put(first, count)
  function smRuns(list, gap, put) {
    const a = Uint32Array.from(list).sort();
    for (let i = 0; i < a.length;) { let j = i; while (j + 1 < a.length && a[j + 1] - a[j] <= gap) j++; put(a[i], a[j] - a[i] + 1); i = j + 1; }
  }
  function smGpu(g, pr, all, vs) {
    if (!gl) return;
    const P = g.positions, I = g.indices;
    gl.bindVertexArray(null);
    if (g.gl) { gl.bindBuffer(gl.ARRAY_BUFFER, g.gl.pos); smRuns(all, 256, function (s, n) { gl.bufferSubData(gl.ARRAY_BUFFER, 12 * s, P, 3 * s, 3 * n); }); }
    const z = g.zs; if (!z) return;
    // the shaded picture has its own corners (position + normal): the changed triangles and the ring around them
    const T = new Set(); for (const v of vs) for (let j = pr.vs[v]; j < pr.vs[v + 1]; j++) T.add(pr.vt[j]);
    const R = new Set(T); for (const t of T) for (let k = 3 * t; k < 3 * t + 3; k++) for (let v = pr.J[k], j = pr.vs[v]; j < pr.vs[v + 1]; j++) R.add(pr.vt[j]);
    const cosA = Math.cos(Math.min(89.9, Math.max(0, z.ang)) * Math.PI / 180), soft = z.ang > 0.5, F = new Map();
    const fn = function (t) {
      let n = F.get(t); if (n) return n;
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], x = P[c] - P[a], y = P[c + 1] - P[a + 1], w = P[c + 2] - P[a + 2];
      n = [uy * w - uz * y, uz * x - ux * w, ux * y - uy * x, 0]; n[3] = Math.hypot(n[0], n[1], n[2]) || 1; F.set(t, n); return n;
    };
    smRuns(R, 1, function (s, n) {
      const pos = new Float32Array(9 * n), nor = new Int8Array(9 * n);
      for (let i = 0; i < n; i++) {
        const t = s + i, f = fn(t);
        for (let k = 0; k < 3; k++) {
          const v = 3 * I[3 * t + k], o = 9 * i + 3 * k; pos[o] = P[v]; pos[o + 1] = P[v + 1]; pos[o + 2] = P[v + 2];
          let x = f[0], y = f[1], w = f[2];
          if (soft) { x = y = w = 0; const u = pr.J[3 * t + k]; for (let j = pr.vs[u]; j < pr.vs[u + 1]; j++) { const m = fn(pr.vt[j]); if (m[0] * f[0] + m[1] * f[1] + m[2] * f[2] >= cosA * m[3] * f[3]) { x += m[0]; y += m[1]; w += m[2]; } } }
          const l = Math.hypot(x, y, w) || 1; nor[o] = Math.round(127 * x / l); nor[o + 1] = Math.round(127 * y / l); nor[o + 2] = Math.round(127 * w / l);
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, z.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 36 * s, pos);
      gl.bindBuffer(gl.ARRAY_BUFFER, z.nb); gl.bufferSubData(gl.ARRAY_BUFFER, 9 * s, nor);
    });
  }
  function smEnd() {
    const q = SM.st; if (!q) return; SM.st = null;
    if (S.bodies.indexOf(q.b) < 0) return;
    if (!q.n) { restore(hist.undo.pop()); updateHistBtns(); return; }                // nothing under the brush: no Undo step
    // everything worked out from the old places (box, centre of mass, holes...) is dropped with the stroke's mesh; its buffers stay
    const old = q.b.geo, g = smNewGeo(old, q.P);
    if (old.holes && old.holes.vao) { gl.deleteVertexArray(old.holes.vao); gl.deleteBuffer(old.holes.buf); }
    old.holes = null; g.gl = old.gl; g.zs = old.zs; old.gl = null; old.zs = null;
    g.bvh = core.refitBVH(old.bvh, q.P);
    setGeo(q.b, g); geomChanged();
    $(q.res).innerHTML = L('Đỉnh dịch: lớn nhất ', 'Vertices moved: at most ') + '<b>' + f2(q.max * smScale(q.b), 3) + '</b> mm · ' + fmtN(q.n) + L(' đỉnh', ' vertices');
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (!smLive() || e.button !== 0) return;
    const p = evPos(e), h = pick(p[0], p[1]);
    if (!h || h.body.geo.walls) return;                      // empty space: as usual
    e.stopImmediatePropagation(); e.preventDefault();
    if (lockStop([h.body]) || !smReady([h.body])) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* pointer gone */ }
    smStart(h); SM.st.last = p; smDabAt(p[0], p[1]);
  }, true);
  canvas.addEventListener('pointermove', function (e) {
    if (!smLive()) { if (SM.at) { SM.at = null; dirty = true; } return; }
    const p = evPos(e); SM.at = p; dirty = true;
    const q = SM.st; if (!q) return;
    e.stopImmediatePropagation();
    // touches a third of the brush apart along the way; a slow computer skips some rather than fall behind
    const step = Math.max(2, smNum('smPx', 2, 1000, 40) / 3), t0 = performance.now();
    for (let d; (d = Math.hypot(p[0] - q.last[0], p[1] - q.last[1])) >= step;) {
      if (performance.now() - t0 > 60) { q.last = p; break; }
      q.last = [q.last[0] + (p[0] - q.last[0]) * step / d, q.last[1] + (p[1] - q.last[1]) * step / d];
      smDabAt(q.last[0], q.last[1]);
    }
  }, true);
  window.addEventListener('pointerup', smEnd);
  window.addEventListener('pointercancel', smEnd);
  canvas.addEventListener('pointerleave', function () { if (SM.at) { SM.at = null; dirty = true; } });
  function drawSmooth() {
    if (!SM.at || !smLive()) return;
    ctx.strokeStyle = '#3ce0ff'; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(SM.at[0], SM.at[1], smNum('smPx', 2, 1000, 40), 0, 7); ctx.stroke();
    ctx.globalAlpha = 0.1; ctx.fillStyle = ctx.strokeStyle; ctx.fill(); ctx.globalAlpha = 1;
  }
  smShow();
