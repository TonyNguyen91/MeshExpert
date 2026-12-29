
  // ================= Drawing extras: pictures, note leaders, inserted / crop views, detail views, part menu =================
  // Pictures   V6S.pics[mode] = [{ id, src (data URL), x, y (centre, fraction of the sheet), w, h (fraction of W / H), rot (°), ar }]
  //            drag = move; handles (picked picture): corner = uniform scale, right / bottom edge = stretch, round knob = turn
  // Leaders    note.ld = [[x, y], ...] arrow tips (fraction of the sheet): arrow -> slanted line -> short shoulder -> text
  // Views      V6S.xvs['6v'] = [{ id, t: 'view' | 'det', ... }]
  //            'view': dir (front..bottom | iso with az / el), x, y (centre), k (scale x the sheet's), crop [r0, r1, u0, u1]
  //                    (mm in the view, null = whole), scl (scale written under it)
  //            'det':  n (letter), par (parent view name: a view, 's:<id>' or 'x:<id>'), dc [r, u, radius] (mm in the
  //                    parent), k (scale x the sheet's), x, y, scl
  //            named 'x:<id>' like the sections ('s:<id>'): dimensions can be put on them
  // Labels     exploded part labels moved by V6S.loff[id] (fraction of the sheet) relative to their part
  const V6X_DIRS = ['front', 'back', 'left', 'right', 'top', 'bottom'];
  function v6Xv(id) { return (V6S.xvs['6v'] || []).find(function (x) { return x.id === id; }); }
  function v6Pic(id) { return (V6S.pics[V6S.mode] || []).find(function (p) { return p.id === id; }); }
  // directions (and section cut) of a view of the sheet by name
  function v6DirsOf(n) {
    n = String(n);
    if (V6_VIEWS[n]) return { D: v6Dirs(V6_VIEWS[n]) };
    if (n.slice(0, 2) === 's:') { const sc = v6Sec(+n.slice(2)); if (!sc) return null; const D = v6SecDirs(sc); return { D: D, clip: D.z }; }
    if (n.slice(0, 2) === 'x:') { const xv = v6Xv(+n.slice(2)); if (!xv || xv.t !== 'view') return null; return { D: v6XvDirs(xv) }; }
    return null;
  }
  function v6XvDirs(xv) { return xv.dir === 'iso' ? v6Dirs(v6IsoSpec(xv.az || 45, xv.el || 30)) : v6Dirs(V6_VIEWS[xv.dir] || V6_VIEWS.front); }
  // what to render for an extra view: directions, scale (x the sheet's) and the view options (window, cut)
  function v6XvJob(xv, out, sc, M, k) {
    if (xv.t === 'view') return { D: v6XvDirs(xv), m: xv.k || 1, o: xv.crop ? { win: xv.crop.slice() } : {} };
    const par = String(xv.par), pd = v6DirsOf(par); if (!pd || !xv.dc) return null;
    if (V6_VIEWS[par] && !out.views[par]) return null;
    if (par.slice(0, 2) === 's:' && !(out.secs || {})[par.slice(2)]) return null;
    const c = xv.dc, o = { win: [c[0] - c[2], c[0] + c[2], c[1] - c[2], c[1] + c[2]], wcirc: true };
    if (pd.clip !== undefined) { o.clip = pd.clip; o.hpx = 2.5 * M.ppmm * k; }
    return { D: pd.D, m: xv.k || 2, o: o };
  }
  function v6XvName(xv) {
    if (xv.t === 'det') return L('CHI TIẾT ', 'DETAIL ') + xv.n;
    return xv.dir === 'iso' ? 'ISO' : L(V6_VIEWS[xv.dir].vi, V6_VIEWS[xv.dir].en);
  }
  // ---------- sheet: extra views (inserted / crop views first, then the details) and the detail circles on their parents
  function v6XvPut(c2, o, R, frames, hits, put, W, H, font, lw, fnt) {
    const list = (V6S.xvs['6v'] || []).slice().sort(function (a, b) { return (a.t === 'det' ? 1 : 0) - (b.t === 'det' ? 1 : 0); });
    const hs = V6S.hs || 7;
    for (const xv of list) {
      const v = R.xvs && R.xvs[xv.id]; if (!v) continue;
      const cx = xv.x * W, cy = xv.y * H, sk = v.sc && v.k ? (R.sc * (R.k || 1)) / (v.sc * v.k) : 1, w = v.w * sk, h = v.h * sk;
      c2.save(); c2.beginPath();
      if (xv.t === 'det') c2.arc(cx, cy, w / 2, 0, Math.PI * 2); else c2.rect(cx - w / 2, cy - h / 2, w, h);
      c2.clip();
      const f = put(v, cx, cy);
      c2.restore();
      frames['x:' + xv.id] = f; hits.push({ kind: 'xv', id: xv.id, n: 'x:' + xv.id, r: f });
      hits.push({ kind: 'xvR', id: xv.id, r: { x: f.x + f.w - hs, y: f.y + f.h - hs, w: 2 * hs, h: 2 * hs } });
      c2.save(); c2.strokeStyle = c2.fillStyle = '#111'; c2.setLineDash([]);
      if (xv.t === 'det') { c2.lineWidth = Math.max(1, lw * 0.7); c2.beginPath(); v6XCircle(c2, cx, cy, f.w / 2); c2.stroke(); }
      c2.font = fnt; c2.textAlign = 'center'; c2.textBaseline = 'top';
      let ty = f.y + f.h + 0.8 * font;
      c2.fillText(v6XvName(xv), cx, ty); ty += 1.3 * font;
      if (xv.scl) c2.fillText(L('TỈ LỆ ', 'SCALE ') + v6Ratio(R.sc * (xv.k || 1), o), cx, ty);
      c2.restore();
    }
    // detail circles on the parent views: chain-dashed circle, the letter outside its upper left
    for (const xv of list) {
      if (xv.t !== 'det' || !xv.dc) continue;
      const pv = v6VOf(R, xv.par), pf = frames[xv.par]; if (!pv || !pf || !pv.map) continue;
      const P = v6RuToSheet(pv, pf, xv.dc[0], xv.dc[1]), rad = xv.dc[2] * pv.map.S2 * pf.tr.s;
      c2.save(); c2.strokeStyle = c2.fillStyle = '#111'; c2.lineWidth = Math.max(1, lw * 0.55); c2.setLineDash([1.4 * font, 0.3 * font, 0.2 * font, 0.3 * font]);
      c2.beginPath(); v6XCircle(c2, P.x, P.y, rad); c2.stroke(); c2.setLineDash([]);
      c2.font = v6Font(font * 1.25, true); c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.fillText(xv.n, P.x - rad * 0.72 - 0.8 * font, P.y - rad * 0.72 - 0.8 * font);
      c2.restore();
      hits.push({ kind: 'dcirc', id: xv.id, c: [P.x, P.y], rad: rad, r: { x: P.x - rad, y: P.y - rad, w: 2 * rad, h: 2 * rad } });
    }
  }
  // a circle as line segments (the PDF record has no arcs)
  function v6XCircle(c2, x, y, r) { const n = 72; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; if (i) c2.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); else c2.moveTo(x + r, y); } }
  // ---------- exploded part labels: leader from a moved label to its part
  function v6LabelLeader(c2, lb, f, font, lw) {
    const lx = lb.x + lb.w / 2, ly = lb.y + lb.h / 2;
    const px = Math.max(f.x, Math.min(f.x + f.w, lx)), py = Math.max(f.y, Math.min(f.y + f.h, ly));
    if (Math.hypot(lx - px, ly - py) < 1.5 * font) return;
    // from the label's nearest edge to the nearest point of the part's box
    const ex = lx < f.x ? lb.x + lb.w : lx > f.x + f.w ? lb.x : lx, ey = ly < f.y ? lb.y + lb.h : ly > f.y + f.h ? lb.y : ly;
    c2.save(); c2.strokeStyle = c2.fillStyle = '#555'; c2.lineWidth = Math.max(1, lw * 0.5); c2.setLineDash([]);
    c2.beginPath(); c2.moveTo(ex, ey); c2.lineTo(px, py); c2.stroke();
    c2.beginPath(); v6XCircle(c2, px, py, Math.max(1.5, 0.18 * font)); c2.fill(); c2.restore();
  }
  // ---------- note leaders
  function v6LeadDraw(c2, n, nb, px, lw, W, H, hits) {
    const hs = V6S.hs || 7, al = Math.max(lw * 9, px * 0.75), aw = al * 0.28;
    c2.save(); c2.strokeStyle = c2.fillStyle = '#111'; c2.lineWidth = Math.max(1, lw * 0.6); c2.setLineDash([]);
    n.ld.forEach(function (tp, i) {
      const T = [tp[0] * W, tp[1] * H], left = T[0] < nb.x + nb.w / 2, A = [left ? nb.x : nb.x + nb.w, nb.y + 3 + px * 0.62], S2 = [A[0] + (left ? -1.2 : 1.2) * px, A[1]];
      c2.beginPath(); c2.moveTo(A[0], A[1]); c2.lineTo(S2[0], S2[1]); c2.lineTo(T[0], T[1]); c2.stroke();
      const dx = T[0] - S2[0], dy = T[1] - S2[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
      c2.beginPath(); c2.moveTo(T[0], T[1]); c2.lineTo(T[0] - ux * al - uy * aw, T[1] - uy * al + ux * aw); c2.lineTo(T[0] - ux * al + uy * aw, T[1] - uy * al - ux * aw); c2.closePath(); c2.fill();
      hits.push({ kind: 'ldtip', id: n.id, i: i, r: { x: T[0] - 1.5 * hs, y: T[1] - 1.5 * hs, w: 3 * hs, h: 3 * hs } });
    });
    c2.restore();
  }
  // ---------- pictures
  const v6Img = new Map();
  function v6PicImg(p) {
    let im = v6Img.get(p.src);
    if (!im) {
      im = new Image(); im.onload = function () { if (v6Act && V6S.prev) v6Paint(); }; im.src = p.src; v6Img.set(p.src, im);
      if (v6Img.size > 40) { const k0 = v6Img.keys().next().value; v6Img.delete(k0); }
    }
    return im;
  }
  // every picture of the drawing loaded (exports wait for them)
  function v6PicsReady() {
    const ps = (V6S.pics[V6S.mode] || []).map(function (p) {
      const im = v6PicImg(p); if (im.complete) return null;
      return new Promise(function (ok) { const t = setTimeout(ok, 3000); im.addEventListener('load', function () { clearTimeout(t); ok(); }); im.addEventListener('error', function () { clearTimeout(t); ok(); }); });
    }).filter(Boolean);
    return ps.length ? Promise.all(ps) : Promise.resolve();
  }
  // corners / handles of a picture on the sheet: centre c, angle a (rad), half sizes
  function v6PicGeo(p, W, H) {
    const c = [p.x * W, p.y * H], hw = p.w * W / 2, hh = p.h * H / 2, a = (p.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const at = function (lx, ly) { return [c[0] + lx * ca - ly * sa, c[1] + lx * sa + ly * ca]; };
    return { c: c, a: a, hw: hw, hh: hh, at: at, pts: [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)] };
  }
  function v6PicsDraw(c2, W, H, hits) {
    const hs = V6S.hs || 7;
    for (const p of (V6S.pics[V6S.mode] || [])) {
      const im = v6PicImg(p), G = v6PicGeo(p, W, H);
      if (im.complete && im.naturalWidth) { c2.save(); c2.translate(G.c[0], G.c[1]); c2.rotate(G.a); c2.drawImage(im, -G.hw, -G.hh, 2 * G.hw, 2 * G.hh); c2.restore(); }
      const xs = G.pts.map(function (q) { return q[0]; }), ys = G.pts.map(function (q) { return q[1]; }), x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
      hits.push({ kind: 'pic', id: p.id, r: { x: x0, y: y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0 } });
      if (V6S.isel === p.id) {
        const hb = function (k, q) { hits.push({ kind: k, id: p.id, r: { x: q[0] - hs, y: q[1] - hs, w: 2 * hs, h: 2 * hs } }); };
        hb('picS', G.at(G.hw, G.hh)); hb('picX', G.at(G.hw, 0)); hb('picY', G.at(0, G.hh)); hb('picR', G.at(0, -G.hh - 3 * hs));
      }
    }
  }
  function v6PicInsert() {
    if (!V6S.prev) return;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.addEventListener('change', function () {
      const f = inp.files && inp.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = function () {
        const im = new Image();
        im.onload = function () { v6PicAdd(im, /png|gif|svg|webp/i.test(f.type)); };
        im.onerror = function () { flash(L('Không đọc được ảnh', 'Could not read the picture')); };
        im.src = rd.result;
      };
      rd.readAsDataURL(f);
    });
    inp.click();
  }
  // a picture onto the sheet (at most 1600 px on its long side), a quarter of the sheet wide, in the middle
  function v6PicAdd(im, alpha) {
    const q = V6S.prev, o = q ? q.o : v6Opt(), k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight, 1));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = cv.getContext('2d'); if (!alpha) { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); } g.drawImage(im, 0, 0, cv.width, cv.height);
    const ar = cv.height / cv.width, w = 0.25, p = { id: V6S.seq++, src: cv.toDataURL(alpha ? 'image/png' : 'image/jpeg', 0.92), x: 0.5, y: 0.5, w: w, h: w * ar * o.W / o.H, rot: 0, ar: ar };
    (V6S.pics[V6S.mode] || (V6S.pics[V6S.mode] = [])).push(p);
    V6S.isel = p.id; v6Paint();
    return p;
  }
  function v6PicDel(id) { const L2 = V6S.pics[V6S.mode] || [], p = v6Pic(id); if (p) L2.splice(L2.indexOf(p), 1); V6S.isel = null; v6Paint(); }
  // ---------- tools: insert a view, detail view, crop, leader (V6S.xt)
  function v6XTool(t) {
    V6S.xt = t;
    if (t) { V6S.dt = null; V6S.sct = null; V6S.rt = null; V6S.dsel = null; if (t.k !== 'ld' && V6S.mode !== '6v') { V6S.xt = null; flash(L('Dùng trên bản vẽ 6 Views', 'For 6 Views sheets')); } }
    $('v6Prev').style.cursor = V6S.xt ? 'crosshair' : 'default';
    v6Paint();
    if (typeof dwSyncRibbon === 'function') dwSyncRibbon();
  }
  // the view of the sheet under a point (views, sections, inserted views; details only when asked)
  function v6XViewAt(x, y, det) {
    const q = V6S.prev; if (!q || !q.hits) return null;
    let best = null;
    for (const h of q.hits) {
      if (!(h.kind === 'view' || h.kind === 'sec' || h.kind === 'xv')) continue;
      if (h.kind === 'xv' && !det && (v6Xv(h.id) || {}).t === 'det') continue;
      if (x >= h.r.x && x <= h.r.x + h.r.w && y >= h.r.y && y <= h.r.y + h.r.h) best = h;
    }
    return best ? (best.kind === 'view' ? best.n : best.n) : null;
  }
  function v6XClick(t, e) {
    const T = V6S.xt, q = V6S.prev, Wd = V6S.lay.W, Hd = V6S.lay.H;
    if (T.k === 'xv') {
      const xv = { id: V6S.seq++, t: 'view', dir: T.dir, x: t.x / Wd, y: t.y / Hd, k: 1, crop: null, scl: false };
      if (T.dir === 'iso') { xv.az = v6Num('v6Az', 45); xv.el = v6Num('v6El', 30); }
      V6S.xvs['6v'].push(xv); V6S.vsel = 'x:' + xv.id; v6XTool(null); v6Preview(); if (typeof dwRefresh === 'function') dwRefresh(true); return;
    }
    if (T.k === 'ld') {
      const n = v6Note(T.n); if (n) { (n.ld || (n.ld = [])).push([t.x / Wd, t.y / Hd]); }
      v6XTool(null); return;
    }
    if (T.k === 'crop') {
      const xv = v6Xv(T.id), f = q.frames['x:' + T.id], v = q.xvs && q.xvs[T.id]; if (!xv || !f || !v) { v6XTool(null); return; }
      if (!T.a) { T.a = [t.x, t.y]; v6Paint(); return; }
      const A = v6SheetToRu(v, f, T.a[0], T.a[1]), B = v6SheetToRu(v, f, t.x, t.y);
      if (Math.abs(A.r - B.r) < 1e-3 || Math.abs(A.u - B.u) < 1e-3) return;
      xv.crop = [Math.min(A.r, B.r), Math.max(A.r, B.r), Math.min(A.u, B.u), Math.max(A.u, B.u)];
      xv.x = (T.a[0] + t.x) / 2 / Wd; xv.y = (T.a[1] + t.y) / 2 / Hd;
      v6XTool(null); v6Preview(); return;
    }
    if (T.k === 'det') {
      if (!T.a) {
        const n = v6XViewAt(t.x, t.y, false); if (!n) { flash(L('Bấm vào một hình chiếu để đặt tâm vòng chi tiết', 'Click a view for the centre of the detail circle')); return; }
        const v = v6VOf(q, n), f = q.frames[n]; if (!v || !f || !v.map) return;
        T.a = { n: n, x: t.x, y: t.y, ru: v6SheetToRu(v, f, t.x, t.y), s: v.map.S2 * f.tr.s }; v6Paint(); return;
      }
      if (!T.rad) { const r = Math.hypot(t.x - T.a.x, t.y - T.a.y); if (r < 3) return; T.rad = r; v6Paint(); return; }
      const xv = { id: V6S.seq++, t: 'det', n: v6SecLetter(), par: T.a.n, dc: [T.a.ru.r, T.a.ru.u, T.rad / T.a.s], k: 2, x: t.x / Wd, y: t.y / Hd, scl: true };
      V6S.xvs['6v'].push(xv); V6S.vsel = 'x:' + xv.id; v6XTool(null); v6Preview(); if (typeof dwRefresh === 'function') dwRefresh(true);
    }
  }
  function v6XMove(t) { if (V6S.xt) V6S.xt.m = [t.x, t.y]; }
  // ghosts of the tools, the picked picture's frame and handles
  function v6XOverlay(c2, q, u, hover) {
    const T = V6S.xt, W2 = q.o.W * q.k, H2 = q.o.H * q.k;
    c2.save(); c2.strokeStyle = c2.fillStyle = '#2f8cff'; c2.lineWidth = 1.5 * u; c2.setLineDash([8 * u, 4 * u]);
    if (T && T.m) {
      const m = T.m;
      if (T.k === 'crop' && T.a) c2.strokeRect(Math.min(T.a[0], m[0]), Math.min(T.a[1], m[1]), Math.abs(m[0] - T.a[0]), Math.abs(m[1] - T.a[1]));
      if (T.k === 'ld') {
        const n = v6Note(T.n), h = n && q.hits.find(function (x) { return x.kind === 'note' && x.id === n.id; });
        if (h) { c2.beginPath(); c2.moveTo(m[0] < h.r.x + h.r.w / 2 ? h.r.x : h.r.x + h.r.w, h.r.y + h.r.h / 2); c2.lineTo(m[0], m[1]); c2.stroke(); }
      }
      if (T.k === 'xv') { c2.beginPath(); c2.moveTo(m[0] - 20 * u, m[1]); c2.lineTo(m[0] + 20 * u, m[1]); c2.moveTo(m[0], m[1] - 20 * u); c2.lineTo(m[0], m[1] + 20 * u); c2.stroke(); }
      if (T.k === 'det') {
        if (T.a) { const r = T.rad || Math.hypot(m[0] - T.a.x, m[1] - T.a.y); c2.beginPath(); v6XCircle(c2, T.a.x, T.a.y, r); c2.stroke(); if (T.rad) { c2.beginPath(); v6XCircle(c2, m[0], m[1], r * 2); c2.stroke(); } }
        else { c2.beginPath(); v6XCircle(c2, m[0], m[1], 4 * u); c2.stroke(); }
      }
    }
    c2.setLineDash([]);
    const p = V6S.isel && v6Pic(V6S.isel);
    if (p) {
      const G = v6PicGeo(p, W2, H2), hs = 5 * u;
      c2.beginPath(); G.pts.forEach(function (pt, i) { if (i) c2.lineTo(pt[0], pt[1]); else c2.moveTo(pt[0], pt[1]); }); c2.closePath(); c2.stroke();
      const top = G.at(0, -G.hh), knob = G.at(0, -G.hh - 3 * (V6S.hs || 7 * u));
      c2.beginPath(); c2.moveTo(top[0], top[1]); c2.lineTo(knob[0], knob[1]); c2.stroke();
      [G.at(G.hw, G.hh), G.at(G.hw, 0), G.at(0, G.hh)].forEach(function (pt) { c2.fillRect(pt[0] - hs, pt[1] - hs, 2 * hs, 2 * hs); });
      c2.beginPath(); c2.arc(knob[0], knob[1], hs * 1.1, 0, Math.PI * 2); c2.fill();
    }
    // the picked extra view: its scale handle
    const xs = V6S.vsel && String(V6S.vsel).slice(0, 2) === 'x:' ? q.hits.find(function (h) { return h.kind === 'xvR' && 'x:' + h.id === V6S.vsel; }) : null;
    if (xs) { const r = xs.r, a = r.w * 0.36; c2.fillRect(r.x + r.w / 2 - a, r.y + r.h / 2 - a, 2 * a, 2 * a); }
    c2.restore();
  }
  // ---------- dragging what this file adds (V6S.drag.x2)
  function v6XDown(h, t, e) {
    const q = V6S.prev, k = h.kind;
    if (k === 'pic' || k === 'picS' || k === 'picX' || k === 'picY' || k === 'picR') {
      const p = v6Pic(h.id); if (!p) return false;
      V6S.isel = p.id; V6S.nsel = null; V6S.nsels = []; V6S.rsel = null; V6S.vsel = null;
      V6S.drag = { x2: 1, h: h, x: t.x, y: t.y, p0: { x: p.x, y: p.y, w: p.w, h: p.h, rot: p.rot || 0 }, G: v6PicGeo(p, V6S.lay.W, V6S.lay.H) };
      v6Paint(h); return true;
    }
    if (k === 'ldtip') { const n = v6Note(h.id); if (!n || !n.ld) return false; V6S.drag = { x2: 1, h: h, x: t.x, y: t.y, p0: n.ld[h.i].slice() }; v6Paint(h); return true; }
    if (k === 'xv' || k === 'xvR') {
      const xv = v6Xv(h.id); if (!xv) return false;
      V6S.vsel = 'x:' + xv.id; V6S.dsel = null;
      const f = q.frames['x:' + xv.id], c = f ? [f.x + f.w / 2, f.y + f.h / 2] : [t.x, t.y];
      V6S.drag = { x2: 1, h: h, x: t.x, y: t.y, p0: [xv.x, xv.y], k0: xv.k || 1, c: c, d0: Math.max(4, Math.hypot(t.x - c[0], t.y - c[1])) };
      v6Paint(h); if (typeof dwRefresh === 'function') dwRefresh(false); return true;
    }
    if (k === 'dcirc') {
      const xv = v6Xv(h.id); if (!xv) return false;
      const d = Math.hypot(t.x - h.c[0], t.y - h.c[1]), tol = 8 * V6S.lay.dpr / V6S.lay.s;
      V6S.vsel = 'x:' + xv.id;
      V6S.drag = { x2: 1, h: h, x: t.x, y: t.y, ring: Math.abs(d - h.rad) < tol, dc0: xv.dc.slice(), s: h.rad / Math.max(1e-9, xv.dc[2]) };
      v6Paint(h); return true;
    }
    return false;
  }
  function v6XDrag(D, t, e) {
    const h = D.h, k = h.kind, Wd = V6S.lay.W, Hd = V6S.lay.H, dx = t.x - D.x, dy = t.y - D.y;
    if (Math.abs(dx) + Math.abs(dy) > 2 * V6S.lay.dpr / V6S.lay.s) D.moved = true;
    if (!D.moved) return;
    if (k.slice(0, 3) === 'pic') {
      const p = v6Pic(h.id), G = D.G; if (!p) return;
      const loc = function (x, y) { const X = x - G.c[0], Y = y - G.c[1], ca = Math.cos(-G.a), sa = Math.sin(-G.a); return [X * ca - Y * sa, X * sa + Y * ca]; };
      if (k === 'pic') { p.x = D.p0.x + dx / Wd; p.y = D.p0.y + dy / Hd; }
      else if (k === 'picS') { const a = loc(D.x, D.y), b = loc(t.x, t.y), f = Math.max(0.02, Math.hypot(b[0], b[1]) / Math.max(1e-6, Math.hypot(a[0], a[1]))); p.w = D.p0.w * f; p.h = D.p0.h * f; }
      else if (k === 'picX') { p.w = Math.max(0.005, 2 * Math.abs(loc(t.x, t.y)[0]) / Wd); }
      else if (k === 'picY') { p.h = Math.max(0.005, 2 * Math.abs(loc(t.x, t.y)[1]) / Hd); }
      else if (k === 'picR') {
        let a = D.p0.rot + (Math.atan2(t.y - G.c[1], t.x - G.c[0]) - Math.atan2(D.y - G.c[1], D.x - G.c[0])) * 180 / Math.PI;
        if (e.shiftKey) a = Math.round(a / 15) * 15;
        a = ((a + 180) % 360 + 360) % 360 - 180; p.rot = Math.round(a * 10) / 10;
      }
      return;
    }
    if (k === 'ldtip') { const n = v6Note(h.id); if (n && n.ld && n.ld[h.i]) n.ld[h.i] = [D.p0[0] + dx / Wd, D.p0[1] + dy / Hd]; return; }
    const xv = v6Xv(h.id); if (!xv) return;
    if (k === 'xv') { xv.x = D.p0[0] + dx / Wd; xv.y = D.p0[1] + dy / Hd; return; }
    if (k === 'xvR') { xv.k = Math.round(Math.max(0.1, Math.min(20, D.k0 * Math.hypot(t.x - D.c[0], t.y - D.c[1]) / D.d0)) * 100) / 100; D.rerender = true; return; }
    if (k === 'dcirc') {
      if (D.ring) xv.dc[2] = Math.max(0.2, Math.hypot(t.x - h.c[0], t.y - h.c[1]) / D.s);
      else { xv.dc[0] = D.dc0[0] + dx / D.s; xv.dc[1] = D.dc0[1] - dy / D.s; }
      D.rerender = true;
    }
  }
  function v6XUp(D) {
    if (D.rerender) { v6Paint(V6S.hov); v6Preview(); return; }
    v6Paint(V6S.hov);
  }
  // ---------- right-click menus
  function v6XScaleMenu(xv, x, y) {
    const q = V6S.prev, ms = [0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 10];
    showMenu(ms.map(function (m) { return [(Math.abs((xv.k || 1) - m) < 1e-6 ? '✓ ' : '') + v6Ratio(q.sc * m, q.o), function () { xv.k = m; v6Preview(); }, 'dot']; }), x, y);
  }
  function v6XMenu(h, e) {
    const k = h.kind, x = e.clientX, y = e.clientY;
    if (k.slice(0, 3) === 'pic') {
      const p = v6Pic(h.id); if (!p) return false;
      V6S.isel = p.id; v6Paint(h);
      showMenu([[L('Xoay 90°', 'Turn 90°'), function () { p.rot = (((p.rot || 0) + 90 + 180) % 360 + 360) % 360 - 180; v6Paint(); }, 'dot'],
        [L('Về tỉ lệ gốc của ảnh', 'Back to the picture\'s own proportions'), function () { const o = V6S.prev.o; p.h = p.w * (p.ar || 1) * o.W / o.H; v6Paint(); }, 'home'],
        [L('Bỏ xoay', 'No rotation'), function () { p.rot = 0; v6Paint(); }, 'home'], null,
        [L('Xoá ảnh', 'Delete picture'), function () { v6PicDel(p.id); }, 'del']], x, y);
      return true;
    }
    if (k === 'ldtip') {
      const n = v6Note(h.id); if (!n) return false;
      showMenu([[L('Xoá leader này', 'Delete this leader'), function () { n.ld.splice(h.i, 1); if (!n.ld.length) delete n.ld; v6Paint(); }, 'del']], x, y);
      return true;
    }
    if (k === 'xv' || k === 'xvR' || k === 'dcirc') {
      const xv = v6Xv(h.id); if (!xv) return false;
      const n = 'x:' + xv.id; V6S.vsel = n; v6Paint(h);
      const items = [];
      if (xv.t === 'view') {
        items.push([L('Crop view (bấm 2 góc)', 'Crop view (click 2 corners)'), function () { v6XTool({ k: 'crop', id: xv.id }); }, 'edit']);
        if (xv.crop) items.push([L('Bỏ crop', 'Remove crop'), function () { xv.crop = null; v6Preview(); }, 'home']);
      }
      items.push([L('Tỉ lệ…', 'Scale…'), function () { v6XScaleMenu(xv, x, y); }, 'dot'],
        [(xv.scl ? '✓ ' : '') + L('Hiện tỉ lệ', 'Show scale'), function () { xv.scl = !xv.scl; v6Paint(); }, 'dot'], null,
        [xv.t === 'det' ? L('Xoá detail view', 'Delete detail view') : L('Xoá view', 'Delete view'), function () { v6DelView(n); }, 'del']);
      showMenu(items, x, y);
      return true;
    }
    return false;
  }
  // ---------- exploded parts: right-click on picked parts
  function v6PickedBodies() { return v6PSel().map(function (id) { return S.bodies.find(function (b) { return b.id === id; }); }).filter(Boolean); }
  function v6PartMenu(h, e) {
    const bs = v6PickedBodies(), cnt = bs.length > 1 ? ' (' + bs.length + ')' : '', x = e.clientX, y = e.clientY;
    const items = [];
    if (bs.length === 1) items.push([L('Đổi tên…', 'Rename…'), function () { v6Edit(Object.assign({}, h, { kind: 'part' })); }, 'ren']);
    items.push([L('Gán vật liệu', 'Set material') + cnt + '…', function () { v6MatMenu(bs, x, y); }, 'dot'],
      [L('Đổi màu', 'Change colour') + cnt + '…', function () { v6ColorPick(bs, x, y); }, 'dot'],
      [L('Ẩn trong Sheet này', 'Hide in this sheet') + cnt, function () { v6HideBodies(bs); }, 'hide'],
      [L('Chỉ hiện các part này', 'Show only these parts') + cnt, function () { dwSrcOnly(bs.map(function (b) { return b.uid; })); }, 'show']);
    if (bs.some(function (b) { return (V6S.loff || {})[b.id]; })) items.push([L('Nhãn về dưới part', 'Label back under the part') + cnt, function () { bs.forEach(function (b) { delete V6S.loff[b.id]; }); v6Paint(); }, 'home']);
    return items;
  }
  // one material for several bodies (a list of the materials)
  function v6MatMenu(bs, x, y) {
    showMenu(matAll().filter(function (m) { return m[0]; }).map(function (m) {
      const on = bs.length && bs.every(function (b) { return b.material === m[0]; });
      return [(on ? '✓ ' : '') + matTxt(m), function () { bs.forEach(function (b) { v6SetMat(b, m[0]); }); v6PartRow(); v6Paint(); v6Preview(); }, 'dot'];
    }).concat([null, [L('Vật liệu mới…', 'New material…'), function () { matDlg(bs); }, 'ren']]), x, y);
  }
  // one colour for several bodies (the system colour picker; changes the bodies in 3D too, one undo step)
  // (x, y): where the menu was opened; the colour picker opens there, inside the window
  function v6ColorPick(bs, x, y) {
    if (!bs.length) return;
    const inp = document.createElement('input'), c0 = bs[0].color; inp.type = 'color';
    inp.value = '#' + c0.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('');
    const px = Math.max(8, Math.min(window.innerWidth - 260, x === undefined ? window.innerWidth / 2 : x)), py = Math.max(8, Math.min(window.innerHeight - 330, y === undefined ? window.innerHeight / 2 : y));
    inp.style.cssText = 'position:fixed;left:' + px + 'px;top:' + py + 'px;width:1px;height:1px;opacity:0;border:0;padding:0;z-index:99999'; document.body.appendChild(inp);
    const gone = function () { setTimeout(function () { if (inp.parentNode) inp.parentNode.removeChild(inp); }, 0); };
    inp.addEventListener('blur', gone);
    let undo = false;
    const set = function () {
      const v = inp.value, c = [parseInt(v.substr(1, 2), 16), parseInt(v.substr(3, 2), 16), parseInt(v.substr(5, 2), 16)];
      if (!undo) { pushUndo(); undo = true; }
      bs.forEach(function (b) { b.color = c.slice(); }); dirty = true; updateList(); v6Preview();
    };
    inp.addEventListener('input', set); inp.addEventListener('change', function () { set(); if (inp.parentNode) inp.parentNode.removeChild(inp); });
    inp.click();
  }
  function v6HideBodies(bs) {
    bs.forEach(function (b) { if (V6S.hide.indexOf(b.uid) < 0) V6S.hide.push(b.uid); });
    v6PClear(); V6S.prev = null; v6Preview();
    if (typeof dwCapture === 'function' && typeof DW !== 'undefined' && DW.doc) { dwCapture(); dwRefresh(true); }
  }
