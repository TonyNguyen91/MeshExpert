  // ================= Draw: paint on the 3D view, as in Paint =================
  // Capture > Draw puts a see-through sheet (#mk) over the 3D view. Its marks belong to the view they were drawn on: they
  // follow zoom and pan, and the view does not turn while drawing (a turn from elsewhere closes Draw and keeps the marks).
  // Copy Image takes the marks along while Draw is open. Every session tab has its own marks; session files do not hold them.
  // sheet  = { t, z, H, R (view it was started on), items, undo, redo }
  // item   = { t: 'pen'|'hl'|'line'|'arrow'|'rect'|'ell'|'text'|'fill', x, y (moved by), c, w, a (0..1), fill, pts, u, txt, fs, img, px, er: [{ w, pts }] }
  //          never changed in place, so an Undo step is just the list of items. Lengths are pixels of the starting view.
  // er     = eraser strokes over that item, in its own coordinates: the holes move with it
  var MK = { on: false, tool: 'pen', c: '#ff2d20', sh: null, prev: null, tab: null, tabs: new WeakMap(), sel: null, d: null, at: null, ed: null, ver: 0, key: '', raf: 0, slide: false };
  const MKC = $('mk'), MKG = MKC.getContext('2d'), mkBack = document.createElement('canvas');
  const MK_COL = ['#000000', '#7f7f7f', '#ffffff', '#8b1a1a', '#ff2d20', '#ff8c1a', '#ffd800', '#22b14c', '#9be22d', '#00a2e8', '#1c4fd6', '#8e44ad', '#ff7ac6', '#a5673f'];
  // setting, default, min, max
  const MK_SET = [['mkW', 4, 1, 80], ['mkA', 100, 5, 100], ['mkFs', 24, 8, 160], ['mkTol', 24, 0, 160]];
  const mkVal = function (i) { const q = MK_SET[i], v = parseFloat($(q[0]).value); return isFinite(v) ? Math.max(q[2], Math.min(q[3], v)) : q[1]; };
  const mkNew = function () { return { t: mainCam.target.slice(), z: mainCam.zoom, H: H, R: mainCam.R.slice(), items: [], undo: [], redo: [] }; };
  const mkSameR = function (s) { return s.R.every(function (v, i) { return Math.abs(v - mainCam.R[i]) < 1e-6; }); };
  // sheet -> screen: x' = x * k + ox
  function mkTf(s) {
    const k = H * s.z / (mainCam.zoom * s.H), d = V.sub(s.t, mainCam.target), R = mainCam.R, q = H / (2 * mainCam.zoom);
    return { k: k, ox: W / 2 + q * (R[0] * d[0] + R[1] * d[1] + R[2] * d[2]), oy: H / 2 - q * (R[3] * d[0] + R[4] * d[1] + R[5] * d[2]) };
  }
  const mkDoc = function (p) { const T = mkTf(MK.sh); return [(p[0] - T.ox) / T.k, (p[1] - T.oy) / T.k]; };
  // ---------- drawing the items
  function mkPath(g, P) {                                     // a smooth line through the points
    g.beginPath(); g.moveTo(P[0][0], P[0][1]);
    if (P.length < 3) { const q = P[P.length - 1]; g.lineTo(q[0] + (P.length < 2 ? 0.01 : 0), q[1]); return; }
    for (let i = 1; i < P.length - 1; i++) g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
    g.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
  }
  const mkFont = function (fs) { return '600 ' + fs + 'px "Segoe UI", Arial, sans-serif'; }, MK_LH = 1.25;
  function mkShape(g, it) {
    const P = it.pts, a = P && P[0], b = P && P[P.length - 1];
    g.strokeStyle = g.fillStyle = it.c; g.lineWidth = it.w; g.lineCap = g.lineJoin = 'round';
    if (it.t === 'pen' || it.t === 'hl') { mkPath(g, P); g.stroke(); }
    else if (it.t === 'line') { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    else if (it.t === 'arrow') {
      const L0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = Math.min(L0, mkHead(it)), u = [(b[0] - a[0]) / L0, (b[1] - a[1]) / L0], m = [b[0] - u[0] * h, b[1] - u[1] * h], s = h * 0.42;
      g.lineCap = 'butt'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(m[0] + u[0] * h * 0.1, m[1] + u[1] * h * 0.1); g.stroke();
      g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(m[0] - u[1] * s, m[1] + u[0] * s); g.lineTo(m[0] + u[1] * s, m[1] - u[0] * s); g.closePath(); g.fill();
    } else if (it.t === 'rect' || it.t === 'ell') {
      const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
      g.lineJoin = 'miter'; g.beginPath();
      if (it.t === 'rect') g.rect(x, y, w, h); else g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI);
      if (it.fill) g.fill(); g.stroke();
    } else if (it.t === 'text') {
      g.font = mkFont(it.fs); g.textBaseline = 'middle'; g.textAlign = 'left';
      it.txt.split('\n').forEach(function (s, i) { g.fillText(s, a[0], a[1] + (i + 0.5) * MK_LH * it.fs); });
    } else if (it.t === 'fill') g.drawImage(it.img, a[0], a[1], it.img.width * it.px, it.img.height * it.px);
  }
  const mkHead = function (it) { return it.w * 3 + 9 * it.u; };
  function mkItem(g, it, T, dpr) {
    const put = function (q) { q.setTransform(dpr * T.k, 0, 0, dpr * T.k, dpr * (T.ox + it.x * T.k), dpr * (T.oy + it.y * T.k)); };
    // overlapping parts under one opacity, and erased places, need a picture of the item alone
    if (it.er.length || (it.a < 1 && (it.t === 'arrow' || it.fill))) {
      const cv = g.canvas, c = cv.mkTmp || (cv.mkTmp = document.createElement('canvas')), q = c.getContext('2d');
      if (c.width !== cv.width || c.height !== cv.height) { c.width = cv.width; c.height = cv.height; }
      q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, c.width, c.height);
      put(q); mkShape(q, it); q.globalCompositeOperation = 'destination-out'; it.er.forEach(function (e) { mkRub(q, e); });
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = it.a; g.drawImage(c, 0, 0);
    } else { put(g); g.globalAlpha = it.a; mkShape(g, it); }
    g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0);
  }
  function mkRub(g, e) { g.strokeStyle = '#000'; g.lineWidth = e.w; g.lineCap = g.lineJoin = 'round'; mkPath(g, e.pts); g.stroke(); }
  // box of an item on the sheet, line width included: [x0, y0, x1, y1]
  function mkBox(it) {
    let q = it.pts, m = it.w / 2;
    if (it.t === 'text') { MKG.font = mkFont(it.fs); const L0 = it.txt.split('\n'), a = q[0]; q = [a, [a[0] + Math.max.apply(null, L0.map(function (s) { return MKG.measureText(s).width; })), a[1] + L0.length * MK_LH * it.fs]]; m = 0; }
    else if (it.t === 'fill') { q = [q[0], [q[0][0] + it.img.width * it.px, q[0][1] + it.img.height * it.px]]; m = 0; }
    else if (it.t === 'arrow') m = Math.max(m, mkHead(it) * 0.42);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of q) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    return [x0 - m + it.x, y0 - m + it.y, x1 + m + it.x, y1 + m + it.y];
  }
  // what is under the pointer: the topmost item with ink within 4 px
  const mkProbe = document.createElement('canvas'); mkProbe.width = mkProbe.height = 9;
  const mkPG = mkProbe.getContext('2d', { willReadFrequently: true });
  function mkHit(p) {
    const T = mkTf(MK.sh), I = MK.sh.items, q = mkDoc(p), t = { k: T.k, ox: T.ox - p[0] + 4.5, oy: T.oy - p[1] + 4.5 };
    for (let i = I.length - 1; i >= 0; i--) {
      const b = mkBox(I[i]), s = 5 / T.k;
      if (q[0] < b[0] - s || q[0] > b[2] + s || q[1] < b[1] - s || q[1] > b[3] + s) continue;
      if (I[i].t === 'text' && !I[i].er.length) return I[i];
      mkPG.clearRect(0, 0, 9, 9); mkItem(mkPG, I[i], t, 1);
      if (mkPG.getImageData(0, 0, 9, 9).data.some(function (v, k) { return k % 4 === 3 && v > 8; })) return I[i];
    }
    return null;
  }
  // the marks alone, over whatever g already holds (g is as large as the 3D view)
  function mkMarks(g, dpr) { const T = mkTf(MK.sh); for (const it of MK.sh.items) if (!MK.ed || MK.ed.it !== it) mkItem(g, it, T, dpr); }
  function mkPaint() {
    MK.raf = 0; if (!MK.on) return;
    const dpr = window.devicePixelRatio || 1, T = mkTf(MK.sh), w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (MKC.width !== w || MKC.height !== h) { MKC.width = w; MKC.height = h; }
    const key = [MK.ver, w, h, T.k, T.ox, T.oy].join();
    if (key !== MK.key) {                                     // all finished items in one picture, redrawn only when something changed
      MK.key = key; mkBack.width = w; mkBack.height = h; mkMarks(mkBack.getContext('2d'), dpr); mkEdPlace();
    }
    const g = MKG, d = MK.d; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.drawImage(mkBack, 0, 0);
    if (d && d.it) mkItem(g, d.it, T, dpr);
    if (d && d.rub) { g.setTransform(dpr * T.k, 0, 0, dpr * T.k, dpr * T.ox, dpr * T.oy); g.globalCompositeOperation = 'destination-out'; mkRub(g, d.rub); g.globalCompositeOperation = 'source-over'; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (MK.sel) {
      const b = mkBox(MK.sel); g.strokeStyle = '#2f8cff'; g.lineWidth = 1.2; g.setLineDash([5, 4]);
      g.strokeRect(T.ox + b[0] * T.k - 4, T.oy + b[1] * T.k - 4, (b[2] - b[0]) * T.k + 8, (b[3] - b[1]) * T.k + 8); g.setLineDash([]);
    }
    if (MK.at && ['pen', 'hl', 'er'].indexOf(MK.tool) >= 0 && mkWid() > 6) {   // how wide the brush is
      g.lineWidth = 1; [['#000', 0.5], ['#fff', -0.5]].forEach(function (q) { g.strokeStyle = q[0]; g.beginPath(); g.arc(MK.at[0], MK.at[1], mkWid() / 2 + q[1], 0, 2 * Math.PI); g.stroke(); });
    }
    $('mkUndo').disabled = !MK.sh.undo.length; $('mkRedo').disabled = !MK.sh.redo.length; $('mkClear').disabled = !MK.sh.items.length;
    $('mkPrevRow').style.display = MK.prev ? '' : 'none';
  }
  const mkDraw = function () { if (!MK.raf) MK.raf = requestAnimationFrame(mkPaint); };
  // called at the end of every render() of the 3D view
  function mkSync() {
    if (!MK || !MK.on) return;
    if (MK.tab !== TB.cur) mkSet(false);
    else if (!mkSameR(MK.sh)) { const n = MK.sh.items.length; mkSet(false); if (n) flash(L('Góc nhìn đã đổi: hình vẽ được cất, bấm Draw rồi "Mở lại hình vẽ trước"', 'The view has turned: the marks are kept, press Draw then "Bring back the last marks"')); }
    else if (DW.open) mkSet(false);
    else mkDraw();
  }
  // ---------- changes
  function mkPut(items) {                                     // a new list of items = one Undo step
    const s = MK.sh; s.undo.push(s.items); if (s.undo.length > 200) s.undo.shift();
    s.redo.length = 0; s.items = items; MK.ver++; mkDraw();
  }
  function mkSwap(old, it, quiet) {                           // quiet: still the same Undo step
    const I = MK.sh.items.map(function (x) { return x === old ? it : x; });
    if (quiet) { MK.sh.items = I; MK.ver++; mkDraw(); } else mkPut(I);
    if (MK.sel === old) MK.sel = it;
  }
  function mkUndo(fwd) {
    mkEdEnd(); if (MK.d) return;
    const s = MK.sh, from = fwd ? s.redo : s.undo, to = fwd ? s.undo : s.redo; if (!from.length) return;
    to.push(s.items); s.items = from.pop(); MK.sel = null; MK.ver++; mkDraw();
  }
  function mkDel() { if (!MK.sel) return; const x = MK.sel; MK.sel = null; mkPut(MK.sh.items.filter(function (i) { return i !== x; })); }
  const mkWid = function () { return mkVal(0) * (MK.tool === 'hl' || MK.tool === 'er' ? 4 : 1); };   // highlighter and eraser are wide by nature
  function mkMake(t, pts) {
    const k = mkTf(MK.sh).k, al = mkVal(1) / 100;
    return { t: t, x: 0, y: 0, c: MK.c, w: mkWid() / k, a: t === 'hl' ? al * 0.4 : al, fill: (t === 'rect' || t === 'ell') && $('mkFill').checked, pts: pts, u: 1 / k, er: [] };
  }
  // the eraser takes the ink off the items it went over
  function mkErase(e) {
    const m = e.w / 2; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, hit = false;
    for (const p of e.pts) { x0 = Math.min(x0, p[0] - m); y0 = Math.min(y0, p[1] - m); x1 = Math.max(x1, p[0] + m); y1 = Math.max(y1, p[1] + m); }
    const I = MK.sh.items.map(function (it) {
      const b = mkBox(it); if (b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0) return it;
      hit = true;
      return Object.assign({}, it, { er: it.er.concat([{ w: e.w, pts: e.pts.map(function (p) { return [p[0] - it.x, p[1] - it.y]; }) }]) });
    });
    if (hit) { MK.sel = null; mkPut(I); }
  }
  // Fill: floods the picture on the screen (model and marks) from the point, over colours close to the one pressed
  function mkFlood(p) {
    const c = viewPic(), w = c.width, h = c.height, dpr = window.devicePixelRatio || 1, D = c.getContext('2d').getImageData(0, 0, w, h).data;
    const sx = Math.min(w - 1, Math.max(0, Math.floor(p[0] * dpr))), sy = Math.min(h - 1, Math.max(0, Math.floor(p[1] * dpr))), s = 4 * (sy * w + sx), r = D[s], g = D[s + 1], b = D[s + 2], tol = mkVal(3);
    const near = function (i) { i *= 4; return Math.abs(D[i] - r) <= tol && Math.abs(D[i + 1] - g) <= tol && Math.abs(D[i + 2] - b) <= tol; };
    const M0 = new Uint8Array(w * h), st = [sy * w + sx]; let x0 = sx, x1 = sx, y0 = sy, y1 = sy;
    while (st.length) {
      let i = st.pop(); if (M0[i]) continue;
      const y = (i / w) | 0, row = y * w; let a = i, e = i;
      while (a > row && !M0[a - 1] && near(a - 1)) a--;
      while (e < row + w - 1 && !M0[e + 1] && near(e + 1)) e++;
      x0 = Math.min(x0, a - row); x1 = Math.max(x1, e - row); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (i = a; i <= e; i++) M0[i] = 1;
      for (const o of [y > 0 ? -w : 0, y < h - 1 ? w : 0]) if (o) for (i = a; i <= e; i++) if (!M0[i + o] && near(i + o) && (i === a || M0[i + o - 1] || !near(i + o - 1))) st.push(i + o);
    }
    // one pixel wider, so that no thin rim is left along soft edges
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(h - 1, y1 + 1);
    const o = document.createElement('canvas'), nw = o.width = x1 - x0 + 1, nh = o.height = y1 - y0 + 1, q = o.getContext('2d'), im = q.createImageData(nw, nh);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      if (M0[i] || (x > 0 && M0[i - 1]) || (x < w - 1 && M0[i + 1]) || (y > 0 && M0[i - w]) || (y < h - 1 && M0[i + w])) im.data[4 * ((y - y0) * nw + x - x0) + 3] = 255;
    }
    q.putImageData(im, 0, 0); mkTint(o, MK.c);
    const it = mkMake('fill', [mkDoc([x0 / dpr, y0 / dpr])]); it.img = o; it.px = it.u / dpr;
    mkPut(MK.sh.items.concat([it]));
  }
  function mkTint(c, col) { const q = c.getContext('2d'); q.globalCompositeOperation = 'source-in'; q.fillStyle = col; q.fillRect(0, 0, c.width, c.height); }
  function mkPick(p) {
    const c = viewPic(), dpr = window.devicePixelRatio || 1, D = c.getContext('2d').getImageData(Math.floor(p[0] * dpr), Math.floor(p[1] * dpr), 1, 1).data;
    mkColor('#' + [D[0], D[1], D[2]].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''));
    mkTool(MK.last || 'pen');
  }
  // ---------- text: typed straight on the picture; a click elsewhere or Ctrl+Enter finishes it
  function mkEdPlace() {
    const e = MK.ed; if (!e) return;
    const T = mkTf(MK.sh), s = e.el.style, x = T.ox + e.at[0] * T.k, y = T.oy + e.at[1] * T.k, fs = e.fs * T.k;
    e.el.style.width = '10px'; e.el.style.height = '10px';
    s.left = x + 'px'; s.top = y + 'px'; s.font = mkFont(fs); s.lineHeight = MK_LH * fs + 'px'; s.color = e.c; s.opacity = Math.max(0.3, e.a);
    s.width = Math.max(e.el.scrollWidth + 6, fs * 2) + 'px'; s.height = Math.max(e.el.scrollHeight, MK_LH * fs) + 'px';
  }
  function mkEdStart(at, it) {
    const k = mkTf(MK.sh).k, el = document.createElement('textarea'); el.id = 'mkText'; el.wrap = 'off'; el.spellcheck = false;
    if (it) { mkColor(it.c, true); mkPutVal(2, it.fs * k); mkPutVal(1, it.a * 100); }
    MK.sel = null; MK.ed = { el: el, at: at, it: it || null, fs: it ? it.fs : mkVal(2) / k, c: MK.c, a: mkVal(1) / 100 };
    el.value = it ? it.txt : ''; $('main').appendChild(el);
    el.addEventListener('input', mkEdPlace);
    el.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); mkEdEnd(); } });
    mkEdPlace(); el.focus(); MK.ver++; mkDraw();
  }
  function mkEdEnd() {
    const e = MK.ed; if (!e) return; MK.ed = null; MK.ver++;
    const txt = e.el.value.replace(/\s+$/, ''), old = e.it; e.el.remove(); mkDraw();
    if (old && txt === old.txt && e.fs === old.fs && e.c === old.c && e.a === old.a) return;
    const rest = MK.sh.items;
    if (!txt) { if (old) mkPut(rest.filter(function (i) { return i !== old; })); return; }
    const it = Object.assign(mkMake('text', [e.at]), { txt: txt, fs: e.fs, c: e.c, a: e.a, er: old ? old.er : [] });
    if (old) mkSwap(old, it); else mkPut(rest.concat([it]));
  }
  // ---------- tools, colours, sliders
  function mkTool(t) {
    mkEdEnd(); if (MK.tool !== 'pick') MK.last = MK.tool;
    MK.tool = t; if (t !== 'sel') MK.sel = null;
    document.querySelectorAll('#pop_draw [data-mk]').forEach(function (b) { b.classList.toggle('on', b.dataset.mk === t); });
    mkRows(); mkDraw();
  }
  function mkRows() {                                         // only the settings that the tool (or the picked item) uses
    const t = MK.tool === 'sel' && MK.sel ? MK.sel.t : MK.tool, on = function (id, v) { $(id).style.display = v ? '' : 'none'; };
    on('mkWRow', ['text', 'fill', 'pick', 'sel'].indexOf(t) < 0); on('mkARow', ['er', 'pick', 'sel'].indexOf(t) < 0);
    on('mkFsRow', t === 'text'); on('mkTolRow', MK.tool === 'fill'); on('mkFillRow', t === 'rect' || t === 'ell');
    MKC.style.cursor = MK.tool === 'sel' ? 'default' : MK.tool === 'text' ? 'text' : 'crosshair';
  }
  // a setting changed: the text being typed or the picked item follows (one Undo step per drag of a slider)
  function mkApply(f) {
    if (MK.ed) { f(MK.ed); mkEdPlace(); $('mkText').focus(); return; }
    if (MK.tool !== 'sel' || !MK.sel) { mkDraw(); return; }
    const it = Object.assign({}, MK.sel); f(it); mkSwap(MK.sel, it, MK.slide); MK.slide = true;
  }
  function mkColor(c, quiet) {
    MK.c = c; $('mkCol').value = c;
    document.querySelectorAll('#mkPal button').forEach(function (b) { b.classList.toggle('on', b.dataset.c === c); });
    if (!quiet) mkApply(function (o) { o.c = c; if (o.t === 'fill') { const n = document.createElement('canvas'); n.width = o.img.width; n.height = o.img.height; n.getContext('2d').drawImage(o.img, 0, 0); mkTint(n, c); o.img = n; } });
  }
  function mkPutVal(i, v) { const q = MK_SET[i]; v = Math.max(q[2], Math.min(q[3], Math.round(v))); $(q[0]).value = v; $(q[0] + 'R').value = v; }
  MK_COL.forEach(function (c) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.c = c; b.style.background = c; b.title = c;
    b.addEventListener('click', function () { MK.slide = false; mkColor(c); MK.slide = false; }); $('mkPal').appendChild(b);
  });
  $('mkCol').addEventListener('input', function () { mkColor(this.value); });
  $('mkCol').addEventListener('change', function () { MK.slide = false; });
  MK_SET.forEach(function (q, i) {
    const n = $(q[0]), r = $(q[0] + 'R');
    try { const v = parseFloat(localStorage.getItem('mx.' + q[0])); if (v >= q[2] && v <= q[3]) mkPutVal(i, v); } catch (e) { /* no storage */ }
    const put = function (from) {
      const v = Math.max(q[2], Math.min(q[3], parseFloat(from.value))); if (!isFinite(v)) return;
      if (from !== n) n.value = v; r.value = v;
      try { localStorage.setItem('mx.' + q[0], v); } catch (e) { /* no storage */ }
      const k = mkTf(MK.sh || mkNew()).k;
      if (i === 0) mkApply(function (o) { if (o.pts && o.t !== 'text' && o.t !== 'fill') o.w = v * (o.t === 'hl' ? 4 : 1) / k; });
      if (i === 1) mkApply(function (o) { o.a = v / 100 * (o.t === 'hl' ? 0.4 : 1); });
      if (i === 2) mkApply(function (o) { if (o.fs) o.fs = v / k; });
    };
    r.addEventListener('input', function () { put(r); }); n.addEventListener('input', function () { put(n); });
    [r, n].forEach(function (x) { x.addEventListener('change', function () { n.value = mkVal(i); r.value = n.value; MK.slide = false; }); });
    r.addEventListener('dblclick', function () { r.value = q[1]; put(r); MK.slide = false; });
  });
  $('mkFill').addEventListener('change', function () { const v = this.checked; MK.slide = false; mkApply(function (o) { if (o.t === 'rect' || o.t === 'ell') o.fill = v; }); MK.slide = false; });
  document.querySelectorAll('#pop_draw [data-mk]').forEach(function (b) { b.addEventListener('click', function () { mkTool(b.dataset.mk); }); });
  $('mkUndo').addEventListener('click', function () { mkUndo(false); });
  $('mkRedo').addEventListener('click', function () { mkUndo(true); });
  $('mkClear').addEventListener('click', function () { mkEdEnd(); MK.sel = null; if (MK.sh.items.length) mkPut([]); });
  $('mkCopy').addEventListener('click', function () { shot(); });
  $('mkPrev').addEventListener('click', function () {         // the marks made on another view, with that view
    mkEdEnd(); const p = MK.prev; if (!p) return;
    MK.prev = MK.sh.items.length ? Object.assign(MK.sh, { cam: camGet() }) : null; MK.sh = p; MK.sel = null; MK.ver++;
    if (p.cam) camSet(p.cam); else { mainCam.R = p.R.slice(); mainCam.target = p.t.slice(); mainCam.zoom = p.z; }
    MK.tabs.set(MK.tab, { sh: MK.sh, prev: MK.prev }); dirty = true; mkDraw();
  });
  // ---------- on / off
  function mkSet(on) {
    if (on === MK.on || (on && blocked())) return;
    if (on) {
      const k = MK.tabs.get(TB.cur) || {}; MK.tab = TB.cur; MK.sh = k.sh || null; MK.prev = k.prev || null;
      if (!MK.sh || !mkSameR(MK.sh)) { if (MK.sh && MK.sh.items.length) MK.prev = MK.sh; MK.sh = mkNew(); }
    } else {
      mkEdEnd(); if (MK.d) mkCancel();
      MK.tabs.set(MK.tab, { sh: MK.sh, prev: MK.prev });
    }
    MK.on = on; MK.sel = null; MK.at = null; MK.ver++;
    document.body.classList.toggle('mk-on', on); $('bDraw').classList.toggle('on', on); $('pop_draw').classList.toggle('on', on);
    if (on) { mkTool(MK.tool); dirty = true; }
  }
  $('bDraw').addEventListener('click', function () { mkSet(!MK.on); });
  $('mkX').addEventListener('click', function () { mkSet(false); });
  $('b_dws').addEventListener('click', function () { mkSet(false); });
  // ---------- pointer
  const mkPos = function (e) { const r = MKC.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function mkEnd2(a, q, t, shift) {                           // Shift: level / upright / 45 degrees, square, circle
    if (!shift) return q;
    let dx = q[0] - a[0], dy = q[1] - a[1];
    if (t === 'rect' || t === 'ell') { const m = Math.max(Math.abs(dx), Math.abs(dy)); return [a[0] + (dx < 0 ? -m : m), a[1] + (dy < 0 ? -m : m)]; }
    const s = Math.PI / 4, g = Math.round(Math.atan2(dy, dx) / s) * s, l = dx * Math.cos(g) + dy * Math.sin(g);
    return [a[0] + l * Math.cos(g), a[1] + l * Math.sin(g)];
  }
  function mkCancel() { const d = MK.d; MK.d = null; if (d && d.mv && d.moved) { mkSwap(d.mv, d.from, true); MK.sh.undo.pop(); } mkDraw(); }
  MKC.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  MKC.addEventListener('mousedown', function (e) { e.preventDefault(); if (document.activeElement && document.activeElement !== document.body && document.activeElement.id !== 'mkText') document.activeElement.blur(); });
  MKC.addEventListener('pointerdown', function (e) {
    closeMenu(); if (MK.d) return;
    const p = mkPos(e), q = mkDoc(p), t = MK.tool;
    if (e.button === 1 || e.button === 2) { if (!(S.cmp && S.cmp.split)) { MK.d = { pan: p }; MKC.setPointerCapture(e.pointerId); MKC.style.cursor = 'grabbing'; } return; }
    if (e.button !== 0) return;
    if (MK.ed) { mkEdEnd(); return; }
    MK.slide = false;
    if (t === 'pick') { mkPick(p); return; }
    if (t === 'fill') { mkFlood(p); return; }
    if (t === 'text') { mkEdStart([q[0], q[1] - mkVal(2) * MK_LH / 2 / mkTf(MK.sh).k]); return; }
    MKC.setPointerCapture(e.pointerId);
    if (t === 'sel') {
      const it = MK.sel = mkHit(p);
      if (it) { mkColor(it.c, true); if (it.t !== 'text' && it.t !== 'fill') mkPutVal(0, it.w * mkTf(MK.sh).k / (it.t === 'hl' ? 4 : 1)); mkPutVal(1, it.a * (it.t === 'hl' ? 250 : 100)); if (it.fs) mkPutVal(2, it.fs * mkTf(MK.sh).k); $('mkFill').checked = !!it.fill; MK.d = { mv: it, from: it, p0: p, q0: q, moved: false }; }
      mkRows(); mkDraw(); return;
    }
    MK.d = t === 'er' ? { rub: { w: mkWid() / mkTf(MK.sh).k, pts: [q] } } : { it: mkMake(t, [q]), p0: p, a: q };
    mkDraw();
  });
  MKC.addEventListener('pointermove', function (e) {
    const p = mkPos(e), d = MK.d; MK.at = p; mkDraw();
    if (!d) return;
    if (d.pan) {
      const k = 2 * mainCam.zoom / H, R = mainCam.R, dx = -(p[0] - d.pan[0]) * k, dy = (p[1] - d.pan[1]) * k;
      mainCam.target = [0, 1, 2].map(function (i) { return mainCam.target[i] + R[i] * dx + R[3 + i] * dy; }); d.pan = p; dirty = true; return;
    }
    const q = mkDoc(p);
    if (d.mv) {
      if (!d.moved) { if (Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]) < 3) return; d.moved = true; MK.sh.undo.push(MK.sh.items); MK.sh.redo.length = 0; }
      const it = Object.assign({}, d.mv, { x: d.from.x + q[0] - d.q0[0], y: d.from.y + q[1] - d.q0[1] }); mkSwap(d.mv, it, true); d.mv = it; return;
    }
    const free = d.rub ? d.rub.pts : d.it.t === 'pen' || d.it.t === 'hl' ? d.it.pts : null;
    if (free) (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]).forEach(function (c) { free.push(mkDoc(mkPos(c))); });
    else d.it.pts = [d.a, mkEnd2(d.a, q, d.it.t, e.shiftKey)];
  });
  MKC.addEventListener('pointerup', function () {
    const d = MK.d; if (!d) return; MK.d = null; mkDraw();
    if (d.pan) { mkRows(); return; }
    if (d.rub) { mkErase(d.rub); return; }
    if (!d.it) return;
    const P = d.it.pts, k = mkTf(MK.sh).k;
    if (d.it.t !== 'pen' && d.it.t !== 'hl' && (P.length < 2 || Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) * k < 3)) return;   // a click, not a shape
    mkPut(MK.sh.items.concat([d.it]));
  });
  MKC.addEventListener('pointercancel', mkCancel);
  MKC.addEventListener('pointerleave', function () { MK.at = null; mkDraw(); });
  MKC.addEventListener('dblclick', function (e) {
    if (MK.tool !== 'sel') return; const it = mkHit(mkPos(e));
    if (it && it.t === 'text') { MK.d = null; mkEdStart([it.pts[0][0] + it.x, it.pts[0][1] + it.y], it); mkRows(); }
  });
  MKC.addEventListener('wheel', function (e) {                // zoom as in the 3D view, the marks come along
    e.preventDefault(); if (MK.d || (S.cmp && S.cmp.split)) return;
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: e.deltaY, clientX: e.clientX, clientY: e.clientY, cancelable: true }));
  }, { passive: false });
  // ---------- keys: the shortcuts of the 3D view rest while drawing (Delete must not remove a body)
  const MK_KEY = { v: 'sel', p: 'pen', h: 'hl', e: 'er', l: 'line', a: 'arrow', r: 'rect', o: 'ell', t: 'text', f: 'fill', i: 'pick' };
  window.addEventListener('keydown', function (e) {
    if (!MK.on || DW.open || $('licdlg').style.display === 'flex') return;
    const k = (e.key || '').toLowerCase(), tg = e.target, tag = tg && tg.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && ['checkbox', 'radio', 'range', 'color', 'button'].indexOf(tg.type) < 0)) return;
    if (/^f\d+$/.test(k)) return;
    if (e.ctrlKey || e.metaKey) {
      if (k === 's') return;
      if (k === 'z' || k === 'y') { e.preventDefault(); mkUndo(k === 'y' || e.shiftKey); }
      else if (k === 'c') { e.preventDefault(); shot(); }
    } else if (!e.altKey) {
      if (k === 'escape') { if (MK.d) mkCancel(); else if (MK.sel) { MK.sel = null; mkRows(); mkDraw(); } else mkSet(false); }
      else if (k === 'delete' || k === 'backspace') mkDel();
      else if ((k === '[' || k === ']') && MK.tool !== 'sel') { mkPutVal(0, mkVal(0) + (k === ']' ? 1 : -1)); mkDraw(); }
      else if (MK_KEY[k] && !MK.d) mkTool(MK_KEY[k]);
    }
    e.stopPropagation();
  }, true);
  mkColor(MK.c, true);
