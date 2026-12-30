  // ================= Select mesh: mark triangles by hand, then delete / split off / offset / smooth them =================
  // The marks are kept per triangle list (MS.sel: indices -> { a: one byte per triangle, n: how many, ver }), so they stay
  // through everything that only moves vertices (sculpt, smooth, Undo of those) and are gone when the triangles change.
  // The Sculpt brushes can work only inside them, or leave them alone.
  const MS = { mode: null, at: null, drag: null, sel: new WeakMap(), hist: [], gpu: new WeakMap() };
  const msOpen = function () { return document.body.classList.contains('tabMesh') && ($('pop_msel').classList.contains('on') || $('pop_scu').classList.contains('on')) && !S.sk && !S.cmp && !S.sla.env; };
  const msLive = function () { return !!MS.mode && $('pop_msel').classList.contains('on') && msOpen() && S.tool === 'select' && !busy; };
  function msOf(b) { const e = MS.sel.get(b.geo.indices); return e && e.n ? e : null; }
  const msBodies = function () { return S.bodies.filter(function (b) { return b.visible && msOf(b); }); };
  function msPut(I, a) { let n = 0; for (let i = 0; i < a.length; i++) n += a[i]; const o = MS.sel.get(I); MS.sel.set(I, { a: a, n: n, ver: (o ? o.ver : 0) + 1 }); }
  // the marks of these bodies before a change, for the panel's own Undo
  function msPush(list) {
    MS.hist.push(list.map(function (b) { const I = b.geo.indices, e = MS.sel.get(I); return { I: I, a: e ? e.a.slice() : new Uint8Array(I.length / 3) }; }));
    if (MS.hist.length > 25) MS.hist.shift();
  }
  function msArr(b) { const I = b.geo.indices; let e = MS.sel.get(I); if (!e) MS.sel.set(I, e = { a: new Uint8Array(I.length / 3), n: 0, ver: 0 }); return e; }
  function msAdd(b, tris, on) { const e = msArr(b), v = on ? 1 : 0; let k = 0; for (const t of tris) if (e.a[t] !== v) { e.a[t] = v; k++; } if (k) { e.n += on ? k : -k; e.ver++; dirty = true; } return k; }
  function msShow() {
    const l = msBodies(); let n = 0; l.forEach(function (b) { n += msOf(b).n; }); MS.shown = n;
    $('msRes').innerHTML = '<b>' + fmtN(n) + '</b> ' + L('tam giác đang chọn', 'triangles selected') + (l.length > 1 ? ' · ' + l.length + ' body' : '');
    ['msClear', 'msGrow', 'msShrink', 'msDel', 'msSplit', 'msOff', 'msSmo'].forEach(function (id) { $(id).disabled = !n; });
    $('msUndo').disabled = !MS.hist.length;
    $('msBrRow').style.opacity = MS.mode === 'brush' ? 1 : 0.45; $('msAngRow').style.opacity = MS.mode === 'face' ? 1 : 0.45;
    document.querySelectorAll('#mselSec .msm').forEach(function (b) { b.classList.toggle('on', b.dataset.m === MS.mode); });
    dirty = true;
  }
  function msSet(m) {
    if (!m && !MS.mode) return;
    MS.mode = m; MS.at = null; MS.drag = null;
    if (m) { segSetMode(null); if (SM.on) smBrushSet(false); scSet(null); qcSet(null); if (S.tool !== 'select') setTool('select'); smReady(selBodies()); }
    msShow();
  }
  [['msPxR', 'msPx'], ['msAngR', 'msAng'], ['msSoftR', 'msSoft'], ['msDistR', 'msDist'], ['msStrR', 'msStr']].forEach(function (p) {
    const r = $(p[0]), n = $(p[1]);
    r.addEventListener('input', function () { n.value = r.value; dirty = true; });
    n.addEventListener('input', function () { r.value = n.value; dirty = true; });
  });
  document.querySelectorAll('#mselSec .msm').forEach(function (b) { b.addEventListener('click', function () { msSet(MS.mode === b.dataset.m ? null : b.dataset.m); }); });

  // ---------- commands on the marks ----------
  function msTargets() { const s = selBodies().filter(function (b) { return b.visible && !b.geo.walls; }); return s.length ? s : S.bodies.filter(function (b) { return b.visible && !b.geo.walls; }); }
  function msEach(list, text, fn) {
    if (blocked() || !list.length) return;
    return busyDo(trisOf(list), text, function () { msPush(list); for (const b of list) msPut(b.geo.indices, fn(b)); msShow(); });
  }
  $('msAll').addEventListener('click', function () { msEach(msTargets(), L('Đang chọn...', 'Selecting...'), function (b) { return new Uint8Array(b.geo.indices.length / 3).fill(1); }); });
  $('msInv').addEventListener('click', function () { const l = msBodies(); msEach(l.length ? l : msTargets(), L('Đang chọn...', 'Selecting...'), function (b) { return msArr(b).a.map(function (x) { return x ? 0 : 1; }); }); });
  $('msClear').addEventListener('click', function () { msEach(msBodies(), L('Đang chọn...', 'Selecting...'), function (b) { return new Uint8Array(b.geo.indices.length / 3); }); });
  $('msGrow').addEventListener('click', function () { msEach(msBodies(), L('Đang chọn...', 'Selecting...'), function (b) { return core.msGrow(smPrepOf(b.geo), msOf(b).a, true); }); });
  $('msShrink').addEventListener('click', function () { msEach(msBodies(), L('Đang chọn...', 'Selecting...'), function (b) { return core.msGrow(smPrepOf(b.geo), msOf(b).a, false); }); });
  $('msUndo').addEventListener('click', function () { const h = MS.hist.pop(); if (h) for (const x of h) msPut(x.I, x.a); msShow(); });

  // the marked triangles are taken away (their hole stays open), or become a body of their own
  function msCut(keep) {
    if (blocked()) return;
    const marked = msBodies(), all = lockSkip(marked), list = all.filter(function (b) { return msOf(b).n < msOf(b).a.length; });
    if (!list.length) { if (all.length) flash(L('Đang chọn toàn bộ tam giác của body: bỏ bớt vùng chọn trước', 'Every triangle of the body is selected: select less first'), true); return; }
    return busyDo(trisOf(list), keep ? L('Đang tách vùng chọn...', 'Splitting the selection off...') : L('Đang xoá vùng chọn...', 'Deleting the selection...'), async function () {
      const out = [];
      for (let i = 0; i < list.length; i++) { out.push(core.msSplit(list[i].geo, msOf(list[i]).a)); await busyStep((i + 1) / list.length); }
      pushUndo();
      list.forEach(function (b, i) {
        const surf = b.geo.surf, mk = function (m) { const g = makeGeo(m.positions, m.indices); if (surf) g.surf = true; return g; };
        setGeo(b, mk(out[i][1]));
        if (keep) addBody(b.name + '_sel', mk(out[i][0]), { matrix: b.matrix, matrix0: b.matrix0, material: b.material, density: b.density, noDrw: b.noDrw, index: S.bodies.indexOf(b) + 1 });
      });
      geomChanged(); msShow();
      flash(keep ? L('Đã tách ' + list.length + ' body mới', list.length + ' new bodies') : L('Đã xoá vùng chọn', 'Selection deleted'));
    });
  }
  $('msDel').addEventListener('click', function () { msCut(false); });
  $('msSplit').addEventListener('click', function () { msCut(true); });
  async function msMove(cmd, text, opt) {
    if (blocked()) return;
    const list = lockSkip(msBodies()), out = []; if (!list.length) return;
    showError(null); setBusy(true, text);
    try { for (let i = 0; i < list.length; i++) { const b = list[i]; out.push(await run(cmd, Object.assign({ mesh: { positions: b.geo.positions, indices: b.geo.indices }, sel: msOf(b).a }, opt(b)), function (p) { setProgress((i + p) / list.length); })); } }
    catch (e) { setBusy(false); showError(e); return; }
    setBusy(false);
    let mx = 0, n = 0; list.forEach(function (b, i) { mx = Math.max(mx, out[i].max * smScale(b)); n += out[i].moved; });
    if (!n) { flash(L('Không có đỉnh nào nằm hẳn trong vùng chọn: chọn rộng hơn, hoặc chạy Dynamesh để có lưới dày hơn', 'No vertex lies fully inside the selection: select more, or run Dynamesh for a denser mesh'), true); return; }
    pushUndo(); list.forEach(function (b, i) { if (out[i].moved) setGeo(b, smNewGeo(b.geo, out[i].positions)); }); geomChanged(); msShow();
    $('msRes').innerHTML += '<br>' + L('Đỉnh dịch: lớn nhất ', 'Vertices moved: at most ') + '<b>' + f2(mx, 3) + '</b> mm · ' + fmtN(n) + L(' đỉnh', ' vertices');
  }
  $('msOff').addEventListener('click', function () { msMove('msOffset', 'Offset...', function (b) { return { dist: smNum('msDist', -1000, 1000, 0) / smScale(b), soft: smNum('msSoft', 0, 1000, 0) / smScale(b) }; }).catch(showError); });
  $('msSmo').addEventListener('click', function () { msMove('msSmooth', 'Smooth...', function (b) { return { strength: 1, iter: Math.round(smNum('msStr', 1, 500, 20)), soft: smNum('msSoft', 0, 1000, 0) / smScale(b) }; }).catch(showError); });

  // ---------- marking with the mouse ----------
  function msBrushAt(px, py) {
    const q = MS.drag, h = pick(px, py, q.b ? [q.b] : undefined); if (!h) return;
    const mi = M.inv(h.dm), g = h.body.geo;
    msAdd(h.body, core.msBrush(smPrepOf(g), g.positions, M.point(mi, h.point), smPxLocal(h.body, h, smNum('msPx', 2, 1000, 30)), h.tri, M.vec(mi, camDir())), q.on);
  }
  // every triangle whose middle is inside the outline (list of screen points); through: also those behind others
  async function msArea(poly, on) {
    const list = msTargets(), through = $('msThru').checked, cl = secClips(), clip = clipOn(), dv = V.mul(camDir(), -1), all = visibleBodies(), eps = sceneSize() * 1e-5;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of poly) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    if (x1 - x0 < 2 && y1 - y0 < 2) return;
    const inside = function (x, y) {
      if (x < x0 || x > x1 || y < y0 || y > y1) return false;
      let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) r = !r; }
      return r;
    };
    const rays = through ? null : all.map(function (b) { const mi = M.inv(dispMatrix(b)); return { b: b, mi: mi, d: M.vec(mi, dv), bvh: null, cut: clip && secHits(b) }; });
    const hidden = function (p) {                            // something between this place and the eye?
      for (const r of rays) {
        if (!r.bvh) r.bvh = ensureBVH(r.b.geo);
        const o = M.point(r.mi, p); let t0 = eps;
        for (let k = 0; k < 200; k++) { const h = core.raycast(r.bvh, o, r.d, t0, Infinity); if (!h) break; if (r.cut && secCutAt(cl, V.add(p, V.mul(dv, h.t)))) { t0 = h.t + eps; continue; } return true; }
      }
      return false;
    };
    await busyDo(trisOf(list), L('Đang chọn...', 'Selecting...'), async function () {
      msPush(list); let done = 0; const tot = trisOf(list), slow = tot >= HEAVY;
      for (const b of list) {
        const dm = dispMatrix(b), P = b.geo.positions, I = b.geo.indices, nt = I.length / 3, o = project(M.point(dm, [0, 0, 0])), hits = [], cut = clip && secHits(b);
        // parallel view: screen place = o + x*ax + y*ay + z*az
        const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(function (e) { const q = project(M.point(dm, e)); return [(q[0] - o[0]) / 3, (q[1] - o[1]) / 3]; });
        for (let t = 0; t < nt; t++) {
          if (slow && !(t & 4095)) await busyStep((done + t) / tot);
          const a = 3 * I[3 * t], c = 3 * I[3 * t + 1], d = 3 * I[3 * t + 2], x = P[a] + P[c] + P[d], y = P[a + 1] + P[c + 1] + P[d + 1], z = P[a + 2] + P[c + 2] + P[d + 2];
          if (!inside(o[0] + x * ax[0][0] + y * ax[1][0] + z * ax[2][0], o[1] + x * ax[0][1] + y * ax[1][1] + z * ax[2][1])) continue;
          if (cut || !through) { const w = M.point(dm, [x / 3, y / 3, z / 3]); if ((cut && secCutAt(cl, w)) || (!through && hidden(w))) continue; }
          hits.push(t);
        }
        done += nt; msAdd(b, hits, on);
      }
      msShow();
    });
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (!msLive() || e.button !== 0) return;
    const p = evPos(e), m = MS.mode, on = !e.altKey && !$('msMinus').checked;
    if (m === 'rect' || m === 'lasso') MS.drag = { on: on, pts: [p] };
    else {
      const h = pick(p[0], p[1]); if (!h || h.body.geo.walls) return;            // empty space: as usual
      if (smReady([h.body])) {
        msPush([h.body]);
        if (m === 'brush') { MS.drag = { on: on, b: h.body, last: p }; msBrushAt(p[0], p[1]); }
        else { const g = h.body.geo; busyDo(trisOf([g]), L('Đang chọn...', 'Selecting...'), function () { msAdd(h.body, core.msFlood(smPrepOf(g), g.positions, h.tri, m === 'shell' ? 180 : smNum('msAng', 0, 179, 15)), on); msShow(); }); }
      }
    }
    e.stopImmediatePropagation(); e.preventDefault();
    if (MS.drag) try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* pointer gone */ }
  }, true);
  canvas.addEventListener('pointermove', function (e) {
    if (!msLive()) { if (MS.at) { MS.at = null; dirty = true; } return; }
    const p = evPos(e), q = MS.drag; MS.at = p; dirty = true; if (!q) return;
    e.stopImmediatePropagation();
    if (MS.mode === 'rect') q.pts = [q.pts[0], p];
    else if (MS.mode === 'lasso') q.pts.push(p);
    else {
      const step = Math.max(2, smNum('msPx', 2, 1000, 30) / 2), t0 = performance.now();
      for (let d; (d = Math.hypot(p[0] - q.last[0], p[1] - q.last[1])) >= step;) {
        if (performance.now() - t0 > 60) { q.last = p; break; }
        q.last = [q.last[0] + (p[0] - q.last[0]) * step / d, q.last[1] + (p[1] - q.last[1]) * step / d]; msBrushAt(q.last[0], q.last[1]);
      }
    }
  }, true);
  window.addEventListener('pointerup', function () {
    const q = MS.drag; if (!q) return; MS.drag = null;
    if (q.pts) { const a = q.pts[0], c = q.pts[1]; if (c) msArea(MS.mode === 'rect' ? [a, [c[0], a[1]], c, [a[0], c[1]]] : q.pts, q.on).catch(showError); }
    msShow();
  });
  window.addEventListener('pointercancel', function () { MS.drag = null; dirty = true; });
  canvas.addEventListener('pointerleave', function () { if (MS.at) { MS.at = null; dirty = true; } });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && MS.mode && !MS.drag) { msSet(null); return; }
    // Delete takes the marked triangles, not the ticked body, while the tool is in use
    if (e.key === 'Delete' && msLive() && msBodies().length && !/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) { e.preventDefault(); e.stopImmediatePropagation(); msCut(false); }
  }, true);

  // ---------- picture ----------
  function drawMsel() {                                      // the marked triangles, over their body, from the body's own vertex buffer
    if (!msOpen()) return;
    let n = 0; for (const b of msBodies()) n += msOf(b).n;
    if (n !== MS.shown && !MS.drag) msShow();                // Undo or another tool changed the bodies
    for (const b of S.bodies) {
      const e = b.visible && msOf(b); if (!e) continue;
      const I = b.geo.indices, pos = ensureGL(b.geo).pos; let g = MS.gpu.get(I);
      if (!g) MS.gpu.set(I, g = { vao: null, ib: gl.createBuffer(), pos: null, ver: -1 });
      if (g.pos !== pos) {
        if (g.vao) gl.deleteVertexArray(g.vao);
        g.vao = gl.createVertexArray(); g.pos = pos; gl.bindVertexArray(g.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ib);
      }
      gl.bindVertexArray(g.vao);
      if (g.ver !== e.ver) {
        const X = new Uint32Array(3 * e.n); let k = 0; for (let t = 0; t < e.a.length; t++) if (e.a[t]) { X[k++] = I[3 * t]; X[k++] = I[3 * t + 1]; X[k++] = I[3 * t + 2]; }
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, X, gl.DYNAMIC_DRAW); g.ver = e.ver;
      }
      gl.uniformMatrix4fv(U.uM, false, dispMatrix(b)); gl.frontFace(M.det3(b.matrix) < 0 ? gl.CW : gl.CCW);
      secBody(b); gl.uniform1f(U.uSel, 0); gl.uniform1i(U.uMode, 0); gl.uniform4f(U.uColor, 0.1, 0.75, 1, 0.75);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
      gl.drawElements(gl.TRIANGLES, 3 * e.n, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }
  function drawMselOv() {
    if (!msLive()) return;
    ctx.strokeStyle = '#3ce0ff'; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    const q = MS.drag;
    if (MS.mode === 'brush' && MS.at) { ctx.beginPath(); ctx.arc(MS.at[0], MS.at[1], smNum('msPx', 2, 1000, 30), 0, 7); ctx.stroke(); }
    else if (q && q.pts && q.pts.length > 1) {
      ctx.setLineDash([6, 4]); ctx.beginPath();
      if (MS.mode === 'rect') ctx.rect(q.pts[0][0], q.pts[0][1], q.pts[1][0] - q.pts[0][0], q.pts[1][1] - q.pts[0][1]);
      else { q.pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); }
      ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 0.1; ctx.fillStyle = ctx.strokeStyle; ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  new MutationObserver(function () { msShow(); }).observe($('pop_msel'), { attributes: true, attributeFilter: ['class'] });
