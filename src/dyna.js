  // ================= Dynamesh (as ZBrush): rebuild the ticked bodies as one even, closed mesh on a voxel grid =================
  // core.dynamesh runs in a worker. Each body on its own: its mesh is replaced (Undo brings it back). Add / Sub / Intersect:
  // the ticked bodies (in world space, in list order; Sub and Intersect: the first one against all the others) give one
  // new body, the sources are hidden. Resolution = grid cells along the longest side, as in ZBrush; the cell size box
  // shows the same thing in mm for the ticked bodies and can be typed instead.
  const dynNum = function (id, d) { const v = parseFloat($(id).value); return isFinite(v) ? v : d; };
  function dynBox(b) {                                       // world bounding box of a body (its 8 box corners moved)
    const g = b.geo, m = b.matrix, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 8; c++) {
      const x = c & 1 ? g.max[0] : g.min[0], y = c & 2 ? g.max[1] : g.min[1], z = c & 4 ? g.max[2] : g.min[2];
      const p = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    }
    return [lo, hi];
  }
  function dynSide(list) {                                   // longest side of what one run meshes
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const op = $('dynOp').value, use = op === 'sub' ? list.slice(0, 1) : list;
    if (op === 'each') return Math.max.apply(null, list.map(function (b) { const q = dynBox(b); return Math.max(q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]); }).concat([0]));
    for (const b of use) { const q = dynBox(b); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[0][k]); hi[k] = Math.max(hi[k], q[1][k]); } }
    return use.length ? Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
  }
  function dynSyncH() {                                      // resolution → cell size (for the ticked bodies)
    const s = dynSide(selBodies()); if (!(s > 0)) return;
    const h = s / Math.max(8, dynNum('dynRes', 128));
    $('dynH').value = +h.toPrecision(3); $('dynHR').value = Math.min(5, h);
  }
  function dynSyncRes() {                                    // cell size → resolution
    const s = dynSide(selBodies()), h = dynNum('dynH', 0); if (!(s > 0) || !(h > 0)) return;
    const r = Math.max(8, Math.min(4096, Math.round(s / h)));
    $('dynRes').value = r; $('dynResR').value = Math.min(1024, r);
  }
  [['dynResR', 'dynRes', dynSyncH], ['dynHR', 'dynH', dynSyncRes], ['dynSmR', 'dynSm', null]].forEach(function (p) {
    const r = $(p[0]), n = $(p[1]);
    r.addEventListener('input', function () { n.value = r.value; if (p[2]) p[2](); });
    n.addEventListener('input', function () { r.value = n.value; if (p[2]) p[2](); });
  });
  $('dynOp').addEventListener('change', dynSyncH);
  $('dynSec').addEventListener('pointerenter', dynSyncH);

  async function dynRun() {
    if (blocked()) return;
    const op = $('dynOp').value;
    // joining makes a new body and leaves the ticked ones as they are, so locked ones may take part
    const list = (op === 'each' ? needEdit() : needSel()).filter(function (b) { return !b.geo.walls && !b.geo.surf; });
    if (!list.length) return;
    if ((op === 'sub' || op === 'and') && list.length < 2) { flash(L('Sub / Giao nhau cần tick ít nhất 2 body', 'Sub / Intersect needs at least 2 ticked bodies'), true); return; }
    showError(null);
    const res = Math.max(8, Math.min(4096, Math.round(dynNum('dynRes', 128))));
    const base = { res: res, sharp: $('dynSharp').checked, smooth: Math.max(0, Math.round(dynNum('dynSm', 0))), op: op === 'each' ? 'union' : op };
    const t0 = performance.now();
    let before = 0, after = 0, hUsed = 0;
    pushUndo();
    setBusy(true, 'Dynamesh...');
    try {
      if (op === 'each') {
        for (let i = 0; i < list.length; i++) {
          const b = list[i], q = dynBox(b), side = Math.max(q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]);
          const sc = Math.cbrt(Math.abs(M.det3(b.matrix))) || 1, h = side / res;
          const m = await run('dynamesh', { meshes: [{ positions: b.geo.positions, indices: b.geo.indices, g: 0 }], opt: Object.assign({}, base, { h: h / sc }) }, function (p) { setProgress((i + p) / list.length); });
          if (!m.indices.length) throw new Error(L('Body "' + b.name + '" không có thể tích (mesh hở hoặc quá mỏng so với ô lưới)', 'Body "' + b.name + '" has no volume (open mesh, or thinner than the grid)'));
          before += b.geo.indices.length / 3; after += m.indices.length / 3; hUsed = Math.max(hUsed, h);
          setGeo(b, makeGeo(m.positions, m.indices));
        }
      } else {
        const meshes = list.map(function (b, i) { const w = worldMesh(b); before += b.geo.indices.length / 3; return { positions: w.positions, indices: w.indices, g: i ? 1 : 0 }; });
        if (op === 'union') meshes.forEach(function (m) { m.g = 0; });
        const m = await run('dynamesh', { meshes: meshes, opt: base }, setProgress);
        if (!m.indices.length) throw new Error(L('Kết quả rỗng (các body không chồng lên nhau, hoặc mesh hở)', 'The result is empty (the bodies do not overlap, or the meshes are open)'));
        after = m.indices.length / 3; hUsed = m.h;
        const src = list[0], nb = addBody(src.name + '_Dynamesh', makeGeo(m.positions, m.indices), { color: src.color, index: S.bodies.indexOf(list[list.length - 1]) + 1 });
        if ($('dynHide').checked) for (const b of list) b.visible = false;
        S.sel.clear(); S.sel.add(nb);
      }
      $('dynRes2').innerHTML = L('Tam giác: ', 'Triangles: ') + fmtN(before) + ' → <b>' + fmtN(after) + '</b> · ' + L('ô lưới ', 'cell ') + f2(hUsed, 3) + ' mm · ' + f2((performance.now() - t0) / 1000, 1) + L(' giây', ' s');
    } catch (e) {
      showError(/resolution/.test(e.message || '') ? new Error(L('Độ phân giải quá lớn cho bộ nhớ, hãy giảm xuống', 'The resolution is too high for the memory, lower it')) : e);
    }
    setBusy(false); updateExplode(); sceneChanged(false); refresh();
  }
  $('dynRun').addEventListener('click', function () { dynRun().catch(showError); });
