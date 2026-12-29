
  // ================= progress of long commands =================
  // Rule: nothing that can take long runs without something moving on the screen.
  // - setBusy(true, text) ... setBusy(false): the box over the view (blocks input). Its bar always moves: the light on it is a
  //   transform animation, which the browser keeps running even while the page itself is computing (WebAssembly, big loops).
  // - setProgress(0..1): percent and time left; without it the box shows the time passed only.
  // - await busyPaint(): the box is really on the screen after it. Call it between setBusy(true) and work done on the page.
  // - await busyStep(p, text): progress from a loop on the page; gives the page a moment about ten times a second.
  // - busyDo(tris, text, fn): fn at once for small meshes, behind the box for big ones.
  // - live(key, text): the small note at the bottom for background work that does not block (previews, face recognition).
  // The first drawing of big meshes (new buffers on the graphics card, edges, smooth shading) gets the box by itself: busyHold.
  const HEAVY = 300000;                                      // triangles: from here on a command counts as long
  const BZ = { on: false, painted: false, own: false, t0: 0, p: 0, a: 0, b: 1, tick: 0, last: 0, seq: 0, live: new Map() };
  function busyTime(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return s < 60 ? s + ' s' : Math.floor(s / 60) + L(' phút ', ' min ') + String(s % 60).padStart(2, '0') + ' s';
  }
  function busyMeta() {
    const el = performance.now() - BZ.t0, p = BZ.p;
    $('busyPct').textContent = p > 0 ? Math.min(99, Math.floor(p * 100)) + '%' : '';
    $('busyEl').textContent = el >= 1000 ? busyTime(el) : '';
    $('busyEta').textContent = p > 0.03 && el > 2500 ? L('còn khoảng ', 'about ') + busyTime(Math.max(1000, el * (1 - p) / p)) + L('', ' left') : '';
  }
  function busyBox(text) {
    if (!BZ.on) {
      BZ.on = true; BZ.painted = false; $('busy').style.display = 'flex';
      const n = ++BZ.seq; busyPaint().then(function () { if (n === BZ.seq) BZ.painted = true; });
    }
    BZ.t0 = BZ.last = performance.now(); BZ.p = 0; BZ.a = 0; BZ.b = 1;
    if (text) $('busyText').textContent = text;
    $('bar').classList.add('ind'); $('bar').firstElementChild.style.width = '0%';
    clearInterval(BZ.tick); BZ.tick = setInterval(busyMeta, 250); busyMeta();
  }
  function busyHide() {
    BZ.on = BZ.own = BZ.painted = false; BZ.seq++; clearInterval(BZ.tick);
    $('busy').style.display = 'none';
  }
  function setBusy(on, text) {
    busy = on;
    if (on) { BZ.own = false; busyBox(text); return; }
    if (!BZ.on) return;
    if (busyDraw() < HEAVY) { busyHide(); return; }
    BZ.own = true; dirty = true;                             // the result is still to be drawn: the box goes after that frame
    $('busyText').textContent = busyDrawText();
  }
  function setProgress(p) {
    p = BZ.a + (BZ.b - BZ.a) * Math.max(0, Math.min(1, p || 0));
    if (p <= BZ.p) return;                                   // never backwards
    BZ.p = p; $('bar').classList.remove('ind'); $('bar').firstElementChild.style.width = (p * 100).toFixed(1) + '%';
  }
  // the part of the bar that the next setProgress(0..1) fills
  function busyRange(a, b) { BZ.a = a; BZ.b = b; }
  // resolves once the page has been painted (a hidden browser tab paints nothing: then after a moment)
  function busyPaint() {
    return new Promise(function (res) {
      const t = setTimeout(res, 150);
      requestAnimationFrame(function () { setTimeout(function () { clearTimeout(t); BZ.last = performance.now(); res(); }, 0); });
    });
  }
  async function busyStep(p, text) {
    if (!busy) return;
    if (p !== null) setProgress(p);
    if (text) $('busyText').textContent = text;
    if (!BZ.painted || performance.now() - BZ.last > 100) { busyMeta(); await busyPaint(); }
  }
  // tris: number of triangles the command works on. Errors go to the error box either way
  function busyDo(tris, text, fn) {
    if (tris < HEAVY) {
      try { const r = fn(); return r && r.catch ? r.catch(showError) : r; } catch (e) { showError(e); return undefined; }
    }
    return (async function () {
      setBusy(true, text);
      try { await busyPaint(); return await fn(); } catch (e) { showError(e); } finally { setBusy(false); }
    })();
  }
  function trisOf(list) { let n = 0; for (const b of list) n += (b.geo || b).indices.length / 3; return n; }

  // ---------- drawing what the graphics card does not have yet ----------
  // triangles whose buffers the next frame has to build; g.bz: what was built (or tried) for this geometry already
  function busyDrawKey() { return ($('cWire').checked ? 'w' : '') + (ZS.on ? 'z' + zsSmoothEff : ''); }
  function busyDraw() {
    const key = busyDrawKey(), seen = new Set(); let n = 0;
    for (const b of S.bodies) {
      const g = b.geo; if (!b.visible || !g || seen.has(g)) continue; seen.add(g);
      if (g.gl && g.bz === key) continue;
      const nt = g.indices.length / 3;
      if (!g.gl) n += nt;
      if ($('cWire').checked && !g.brepE && !(g.gl && g.gl.line)) n += nt;
      if (ZS.on && !(g.zs && g.zs.ang === zsSmoothEff && g.zs.ref === g.gl)) n += nt;
    }
    return n;
  }
  function busyDrawText() { return L('Đang dựng hình 3D...', 'Preparing the 3D view...'); }
  // asked before each frame: true = not now, the box has to come on the screen first
  function busyHold() {
    if (BZ.on) return !BZ.painted;
    if (busyDraw() < HEAVY) return false;
    BZ.own = true; busyBox(busyDrawText()); return true;
  }
  function busyDrawn() {
    const key = busyDrawKey();
    for (const b of S.bodies) if (b.visible && b.geo) b.geo.bz = key;
    if (BZ.own && !busy) busyHide();
  }

  // ---------- background work ----------
  // shown after half a second (or at once with now = true), so quick work does not make it blink; text null = finished
  function live(key, text, now) {
    const e = BZ.live.get(key);
    if (!text) { if (e) { clearTimeout(e.t); BZ.live.delete(key); liveShow(); } return; }
    if (e) { e.text = text; if (now) e.on = true; liveShow(); return; }
    const n = { text: text, on: !!now, t: 0 };
    n.t = setTimeout(function () { n.on = true; liveShow(); }, 500);
    BZ.live.set(key, n); liveShow();
  }
  function liveShow() {
    const l = Array.from(BZ.live.values()).filter(function (e) { return e.on; });
    $('live').style.display = l.length ? 'flex' : 'none';
    if (l.length) $('liveText').textContent = l[l.length - 1].text;
  }
