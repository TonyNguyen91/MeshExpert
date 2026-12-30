  // ================= Sculpt: brushes that push the surface about (core.scDab, core.scGrab) =================
  // A stroke is the one of the Smooth brush (smStart / smTouched / smEnd in smooth.js): one Undo step, the picture updated in
  // place, the triangles stay the same. Shift = Smooth, Alt = the other way round, as sculptors are used to.
  const SC = { brush: null, at: null, twin: null, mask: null, mir: null, grab: null, str: { standard: 40, clay: 50, inflate: 40, move: 100, pinch: 50, flatten: 60, crease: 50, smooth: 60 }, cen: new WeakMap() };
  const scLive = function () { return !!SC.brush && $('pop_scu').classList.contains('on') && msOpen() && S.tool === 'select' && !busy; };
  const scPx = function () { return smNum('scPx', 2, 1000, 50); };
  function scShow() {
    document.querySelectorAll('#scuSec .scb').forEach(function (b) { b.classList.toggle('on', b.dataset.b === SC.brush); });
    $('scInv').disabled = SC.brush === 'move' || SC.brush === 'smooth' || SC.brush === 'flatten';
    dirty = true;
  }
  function scSet(k) {
    if (!k && !SC.brush) return;
    SC.brush = k; SC.at = SC.twin = null;
    if (k) {
      $('scStr').value = $('scStrR').value = SC.str[k];
      segSetMode(null); if (SM.on) smBrushSet(false); msSet(null); qcSet(null); if (S.tool !== 'select') setTool('select'); smReady(selBodies());
    }
    scShow();
  }
  [['scPxR', 'scPx'], ['scStrR', 'scStr'], ['scSoftR', 'scSoft']].forEach(function (p) {
    const r = $(p[0]), n = $(p[1]), f = function () { if (p[1] === 'scStr' && SC.brush) SC.str[SC.brush] = smNum('scStr', 0, 100, 50); dirty = true; };
    r.addEventListener('input', function () { n.value = r.value; f(); });
    n.addEventListener('input', function () { r.value = n.value; f(); });
  });
  document.querySelectorAll('#scuSec .scb').forEach(function (b) { b.addEventListener('click', function () { scSet(SC.brush === b.dataset.b ? null : b.dataset.b); }); });
  $('scSym').addEventListener('change', function () { SC.twin = null; dirty = true; });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SC.brush && !SM.st) scSet(null); });

  // symmetry: x -> 2c - x along one axis of the body, c = the middle of the body when it was first sculpted
  function scMirror(b) {
    const k = ['x', 'y', 'z'].indexOf($('scSym').value); if (k < 0) return null;
    let c = SC.cen.get(b.geo.indices); if (!c) SC.cen.set(b.geo.indices, c = [0, 1, 2].map(function (i) { return (b.geo.min[i] + b.geo.max[i]) / 2; }));
    return { pt: function (p) { const q = p.slice(); q[k] = 2 * c[k] - q[k]; return q; }, vec: function (v) { const q = v.slice(); q[k] = -q[k]; return q; } };
  }
  function scHitLocal(b, px, py, mir) {                      // what is under the mirror image of the mouse, in the body's own space
    const ray = screenRay(px, py), mi = M.inv(dispMatrix(b)), o = mir.pt(M.point(mi, ray.o)), d = mir.vec(M.vec(mi, ray.d));
    const h = core.raycast(ensureBVH(b.geo), o, d, 0, Infinity);
    return h && { tri: h.tri, p: V.add(o, V.mul(d, h.t)), d: d };
  }
  // the tree still has the surface as it was before the stroke: the same place on the triangle as it is now
  function scNow(q, h) {
    const I = q.b.geo.indices, O = q.O, P = q.P, v = [0, 1, 2].map(function (k) { return 3 * I[3 * h.tri + k]; }), at = function (A, i) { return [A[i], A[i + 1], A[i + 2]]; };
    const a = at(O, v[0]), e0 = V.sub(at(O, v[1]), a), e1 = V.sub(at(O, v[2]), a), w = V.sub(h.p, a), A = V.dot(e0, e0), B = V.dot(e0, e1), C = V.dot(e1, e1), D = V.dot(w, e0), E = V.dot(w, e1), den = A * C - B * B;
    if (!(den > 1e-12 * A * C)) return h.p;
    const s = (C * D - B * E) / den, t = (A * E - B * D) / den, p = at(P, v[0]);
    return V.add(p, V.add(V.mul(V.sub(at(P, v[1]), p), s), V.mul(V.sub(at(P, v[2]), p), t)));
  }
  function scDabAt(px, py) {
    const q = SM.st, h = pick(px, py, [q.b]); if (!h) return;
    const R = smPxLocal(q.b, h, scPx()), k = q.brush, opt = { brush: k, strength: SC.str[k] / 100, inv: q.inv, soft: smNum('scSoft', 5, 100, 70) / 100, mask: SC.mask }, got = new Set();
    const mi = M.inv(h.dm), hs = [{ tri: h.tri, p: M.point(mi, h.point), d: M.vec(mi, camDir()) }, SC.mir && scHitLocal(q.b, px, py, SC.mir)];
    for (const x of hs) if (x) for (const v of core.scDab(q.pr, q.P, scNow(q, x), R, x.tri, x.d, opt)) got.add(v);
    smTouched(Array.from(got));
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (!scLive() || e.button !== 0) return;
    const p = evPos(e), h = pick(p[0], p[1]); if (!h || h.body.geo.walls) return;       // empty space: as usual
    e.stopImmediatePropagation(); e.preventDefault();
    if (lockStop([h.body]) || !smReady([h.body])) return;
    const b = h.body, sel = $('scUse').value !== 'off' && msOf(b), pr = smPrepOf(b.geo);
    SC.mask = sel ? core.scMask(pr, sel.a, $('scUse').value === 'in') : null; SC.mir = scMirror(b); SC.twin = null;
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* pointer gone */ }
    smStart(h, 'scRes');
    const q = SM.st; q.last = p; q.brush = e.shiftKey ? 'smooth' : SC.brush; q.inv = $('scInv').checked !== e.altKey; SC.grab = null;
    if (q.brush !== 'move') { scDabAt(p[0], p[1]); return; }
    const R = smPxLocal(b, h, scPx()), opt = { soft: smNum('scSoft', 5, 100, 70) / 100, mask: SC.mask }, y = SC.mir && scHitLocal(b, p[0], p[1], SC.mir);
    SC.grab = { o: screenRay(p[0], p[1]).o, mi: M.inv(h.dm), a: core.scGrab(pr, q.P, M.point(M.inv(h.dm), h.point), R, h.tri, opt), b: y ? core.scGrab(pr, q.P, y.p, R, y.tri, opt) : null };
  }, true);
  canvas.addEventListener('pointermove', function (e) {
    if (!scLive()) { if (SC.at) { SC.at = SC.twin = null; dirty = true; } return; }
    const p = evPos(e), q = SM.st; SC.at = p; dirty = true;
    if (!q) {                                                // where the mirrored brush would touch
      SC.twin = null; if ($('scSym').value === 'off' || e.buttons) return;
      const h = pick(p[0], p[1]); if (!h || h.body.geo.walls) return;
      const x = scHitLocal(h.body, p[0], p[1], scMirror(h.body)); if (x) SC.twin = M.point(h.dm, x.p);
      return;
    }
    e.stopImmediatePropagation();
    if (q.brush === 'move') {
      const g = SC.grab; if (!g) return;
      const d = V.mul(M.vec(g.mi, V.sub(screenRay(p[0], p[1]).o, g.o)), SC.str.move / 100), l = [g.a]; g.a.d = d;
      if (g.b) { g.b.d = SC.mir.vec(d); l.push(g.b); }
      core.scPull(q.P, l); smTouched(g.b ? Array.from(new Set(g.a.verts.concat(g.b.verts))) : g.a.verts);
      return;
    }
    const step = Math.max(2, scPx() / 4), t0 = performance.now();
    for (let d; (d = Math.hypot(p[0] - q.last[0], p[1] - q.last[1])) >= step;) {
      if (performance.now() - t0 > 60) { q.last = p; break; }       // a slow computer skips some rather than fall behind
      q.last = [q.last[0] + (p[0] - q.last[0]) * step / d, q.last[1] + (p[1] - q.last[1]) * step / d]; scDabAt(q.last[0], q.last[1]);
    }
  }, true);
  // before smEnd (which closes the stroke): too few vertices under the brush to give a shape
  window.addEventListener('pointerup', function () {
    const q = SM.st; if (!q || !q.brush) return; const n = SC.grab ? SC.grab.a.verts.length : q.n; SC.grab = null;
    if (n < 12 && !SC.mask) flash(L('Lưới ở đây quá thưa để nặn: chạy Dynamesh trước để có lưới dày hơn', 'The mesh is too coarse here to sculpt: run Dynamesh first for a denser one'), true);
  }, true);
  canvas.addEventListener('pointerleave', function () { if (SC.at) { SC.at = SC.twin = null; dirty = true; } });
  function drawSculpt() {
    if (!SC.at || !scLive()) return;
    const r = scPx(), h = 1 - smNum('scSoft', 5, 100, 70) / 100;
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(SC.at[0], SC.at[1], r, 0, 7); ctx.stroke();
    if (h > 0.02) { ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(SC.at[0], SC.at[1], r * h, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }   // full strength up to here
    if (SC.twin) dot2(project(SC.twin), '#ffb347', 4);
  }
  scShow(); msShow();
