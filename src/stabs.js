
  // ===================== Session tabs: several sessions open at once in the 3D workspace =====================
  // The bar under the 3D view has one tab per session, like the sheet bar of the Drawing Workspace. The active session
  // lives in S / hist / mainCam / DW as always; the others are kept aside as plain references (tab.st), so a switch copies
  // no mesh and keeps Undo / Redo, camera, section, measurements, Segment regions, SLA environment and drawing sheets.
  // Copied bodies (S.clip) are shared by every tab: Ctrl+C in one, Ctrl+V in another.
  // tab = { id, n (number of an unnamed session), label (name given by hand), st (null = active), used, base (content when last saved) }
  var TB = { list: [], cur: null, seq: 1, use: 1, sig: '', ren: null, drag: null };
  const TB_GPU = 8e6;            // triangles of the other tabs kept on the graphics card (least recently used go first)
  const TB_W = { def: 150, min: 80, max: 280 };
  const TB_KEYS = ['bodies', 'sel', 'explode', 'measures', 'measSel', 'colorSeq', 'spl', 'sketches', 'skSel', 'skSeq', 'geos', 'geoSeq', 'geoSel', 'geoSet',
    'seg', 'm2s', 'pivot3', 'ucDir', 'ucList', 'ucHid', 'sesHandle', 'sesName'];
  const tbStem = function (n) { return String(n || '').replace(/\.mrtl$/i, ''); };
  function tbName(t) {
    const q = t.st || S;
    return t.label || tbStem(q.sesName) || (q.bodies[0] ? q.bodies[0].name : L('Phiên ', 'Session ') + t.n);
  }
  const tbEmpty = function (t) { const q = t.st || S; return !q.bodies.length && !q.sketches.length && !q.geos.length && !q.measures.length; };
  // ---------- unsaved changes: the content compared with what was last opened / saved
  const tbGeoIds = new WeakMap(); let tbGeoN = 0;
  const tbGeoId = function (g) { let i = tbGeoIds.get(g); if (!i) tbGeoIds.set(g, i = ++tbGeoN); return i; };
  function tbContent() {
    dwCapture();
    const d = dwDoc();
    return JSON.stringify([S.bodies.map(function (b) { return [b.uid, b.name, tbGeoId(b.geo), b.matrix, b.color, b.opacity, b.visible, b.material, b.density, !!b.noDrw, !!b.lock]; }), S.sketches, S.geos, S.measures,
      d.name, d.sheets.map(function (s) { return [s.name, s.snt || '', !!s.noExp, dwCanon(s.work)]; })]);
  }
  function tbSaved() { TB.cur.base = tbContent(); TB.cur.label = null; tbRender(); }
  const tbModified = function (t) { return !tbEmpty(t) && (t.st ? t.st.mod : tbContent() !== t.base); };
  // ---------- switching
  // unfinished commands: a sketch being drawn is kept, open dialogs and picks are dropped
  function tbSettle() {
    if (S.sk) skLeave(!!(S.sk.id || S.sk.m.ents.length));
    closeFeature(); closeDlg(); $('skplane').style.display = 'none';
    ['pat', 'mir', 'rd', 'rf'].forEach(function (k) { openPop(k, false); });
    S.pat.pickD = S.pat.pickA = null; patPreview(); mirPreview();
    rdSetBody(null); rdGpu();
    if (S.secItem) secItemMode(false); S.secMan = false;
    setTool('select'); flash(''); showError(null); closeMenu();
    S.col = null; S.mateLast = null; S.lenFirst = undefined; S.hovLab = null; S.measFocus = false; S.viewPivot = null; S.box = null;
  }
  // the active session -> tab.st
  function tbStash() {
    const t = TB.cur; if (!t || t.st) return;
    tbSettle();
    const mod = tbModified(t), sla = !!S.sla.env;
    if (sla) { slaLeave(); openPop('sla', false); }
    const st = { mod: mod, slaOpen: sla, sla: { ws: S.sla.ws, last: S.sla.last, gap: S.sla.gap }, sec: S.sec, split: splitLevel, cam: camGet(),
      undo: hist.undo.slice(), redo: hist.redo.slice(), doc: dwDoc(), dhist: new Map(DWU.hist), fold: DW.fold };
    for (const k of TB_KEYS) st[k] = S[k];
    t.st = st; t.used = TB.use++;
  }
  function tbPanels() {
    ['colRes', 'splitRes', 'holeRes'].forEach(resetBox);
    $('expl').value = Math.round(S.explode * 100); $('explV').textContent = $('expl').value + '%';
    secUI(); ucDirText(); $('ucIso').checked = !!S.ucHid;
    segSetMode(S.seg.mode); segShow(); $('m2sView').value = S.m2s.view; m2sShow();
  }
  // an empty session in place of the one just put aside
  function tbBlank() {
    S.bodies = []; S.sel = new Set(); S.measures = []; S.sketches = []; S.geos = []; S.geoSet = new Set(); S.skSeq = 1; S.measSel = -1; S.explode = 0;
    S.pivot3 = null; S.ucDir = null; S.ucList = null; S.ucHid = null; splitLevel = 1;
    S.seg = { body: null, geo: null, labels: null, regs: [], sel: new Set(), adj: null, tol: S.seg.tol, nTol: S.seg.nTol, mode: null, hist: [], gpu: null, paint: null, cut: null, brushPx: null };
    S.m2s = { src: null, cad: null, view: 'map', frac: S.m2s.frac, job: null, info: null };
    S.sec = secNew();
    const clip = S.clip; clearAll(); S.clip = clip;
    hist.undo.length = 0; hist.redo.length = 0; updateHistBtns();
    S.sesHandle = null; S.sesName = ''; mainCam.R = isoView(); DW.fold = {};
    tbPanels(); sceneChanged(true); refresh(); v6Load(null); dwLoad(null); sesShow();
    TB.cur.base = tbContent();
  }
  function tbRestore(t) {
    const st = t.st; t.st = null; TB.cur = t; t.used = TB.use++;
    for (const k of TB_KEYS) S[k] = st[k];
    S.sla.ws = st.sla.ws; S.sla.last = st.sla.last; S.sla.gap = st.sla.gap;
    S.sec = st.sec; splitLevel = st.split;
    hist.undo.length = 0; Array.prototype.push.apply(hist.undo, st.undo);
    hist.redo.length = 0; Array.prototype.push.apply(hist.redo, st.redo); updateHistBtns();
    DW.doc = st.doc; DW.fold = st.fold; DW.sig = ''; DW.bsel = null; V6S.hl = null;
    DWU.hist.clear(); st.dhist.forEach(function (h, k) { DWU.hist.set(k, h); });
    tbPanels(); updateExplode(); sceneChanged(false); camSet(st.cam);
    updateMeasList(); refresh(); sesShow();
    v6Put(dwCur().work);
    if (st.slaOpen) { openPop('sla', true); slaEnter(); refresh(); }
    if (DW.open) { dwTabSet(dwCur().work.mode); dwRefresh(true); }
  }
  // the graphics card keeps the meshes of the tabs used last; the others are uploaded again when their tab opens
  function tbTrim() {
    let n = 0;
    TB.list.filter(function (t) { return t.st; }).sort(function (a, b) { return b.used - a.used; }).forEach(function (t) {
      const gs = new Set(t.st.bodies.map(function (b) { return b.geo; }).filter(function (g) { return g.gl; }));
      gs.forEach(function (g) { n += g.indices.length / 3; });
      if (n > TB_GPU) gs.forEach(releaseGeo);
    });
  }
  function tbGo(t, force) {
    if (!t || t === TB.cur || (!force && blocked())) return false;
    tbStash(); tbRestore(t); tbTrim(); tbRender(); return true;
  }
  function tbNew(force) {
    if (!force && blocked()) return null;
    tbStash();
    const t = { id: TB.seq++, n: 1, label: null, st: null, used: TB.use++, base: '' };
    const nums = new Set(TB.list.map(function (x) { return x.n; })); while (nums.has(t.n)) t.n++;
    TB.list.splice(TB.cur ? TB.list.indexOf(TB.cur) + 1 : 0, 0, t); TB.cur = t;
    tbBlank(); tbTrim(); tbRender(); return t;
  }
  // forget a tab that is not active: its meshes leave the graphics card
  function tbDrop(t) {
    const st = t.st; TB.list.splice(TB.list.indexOf(t), 1);
    if (!st) return;
    for (const b of st.bodies) { freeAna(b); releaseGeo(b.geo); }
    const seg = S.seg; S.seg = st.seg; segGpuFree(); S.seg = seg;
    t.st = null;
  }
  function tbClose(t, force) {
    if (!t || (!force && blocked())) return false;
    if (!force && tbModified(t) && !confirm(L('Đóng phiên "' + tbName(t) + '"? Thay đổi chưa lưu sẽ mất.', 'Close session "' + tbName(t) + '"? Unsaved changes are lost.'))) return false;
    if (t === TB.cur) {
      const i = TB.list.indexOf(t), nx = TB.list[i + 1] || TB.list[i - 1];
      if (nx) tbGo(nx, true); else tbNew(true);
    }
    tbDrop(t); tbRender(); return true;
  }
  function tbCloseOthers(t) {
    if (blocked()) return;
    tbGo(t);
    for (const x of TB.list.slice()) if (x !== t && !tbClose(x)) break;
  }
  async function tbDup(t) {
    if (blocked()) return;
    tbGo(t);
    const name = tbName(t), used = new Set(TB.list.map(tbName)); let i = 2; while (used.has(name + ' (' + i + ')')) i++;
    const big = trisOf(S.bodies) >= HEAVY;
    if (big) { setBusy(true, L('Đang nhân bản phiên...', 'Duplicating the session...')); await busyPaint(); }
    try {
      const buf = await new Blob(sessionParts()).arrayBuffer();
      if (!big && blocked()) return;
      await busyStep(0.5);
      const n = tbNew(big); if (!n) return;
      try { loadSession(buf); secUI(); n.label = name + ' (' + i + ')'; n.base = ''; } catch (e) { tbClose(n, true); throw e; }
      tbRender();
    } finally { if (big) setBusy(false); }
  }
  // a session file being opened: the tab that already holds this file, or null
  async function tbFind(handle) {
    if (!handle || !handle.isSameEntry) return null;
    for (const t of TB.list) { const h = (t.st || S).sesHandle; try { if (h && await handle.isSameEntry(h)) return t; } catch (e) { /* another kind of handle */ } }
    return null;
  }
  // opens a session file in its own tab (an empty, unnamed active tab is used instead)
  function tbOpenFile(buffer, name, handle) {
    const from = TB.cur, fresh = !tbEmpty(from) || S.sesName || from.label, t = fresh ? tbNew(true) : from;
    try { loadSession(buffer); } catch (e) { if (fresh) { tbGo(from, true); tbDrop(t); tbRender(); } throw e; }
    S.sesHandle = handle && handle.createWritable ? handle : null; S.sesName = name; sesShow(); tbPanels(); tbSaved();
  }

  // ---------- the bar
  (function () {
    const w = document.createElement('div'); w.id = 'sesBar';
    w.innerHTML = '<div id="sesTabs"></div><div class="dwsBtns"><input type="range" id="sesW" min="' + TB_W.min + '" max="' + TB_W.max + '" step="5"' + dwTip('Bề rộng tab (bấm đúp: mặc định)', 'Tab width (double-click: default)') + '>' +
      '<button id="sesDup"' + dwTip('Nhân bản phiên hiện tại sang tab mới', 'Duplicate the current session in a new tab') + '>' + dwIco('dup') + dwT('Duplicate', 'Duplicate') + '</button></div>';
    $('wrap').after(w);
    const r = $('sesW'), put = function (v, keep) {
      v = Math.max(TB_W.min, Math.min(TB_W.max, +v || TB_W.def)); r.value = v; w.style.setProperty('--sesW', v + 'px');
      if (keep) try { localStorage.setItem('mx.sesW', v); } catch (e) { /* not kept */ }
    };
    let v0 = null; try { v0 = localStorage.getItem('mx.sesW'); } catch (e) { /* default */ }
    put(v0 || TB_W.def);
    r.addEventListener('input', function () { put(r.value, true); });
    r.addEventListener('dblclick', function () { put(TB_W.def, true); });
    $('sesDup').addEventListener('click', function () { tbDup(TB.cur).catch(showError); });
  })();
  function tbRender() {
    if (!TB || !TB.cur || TB.ren) return;
    const sig = lang + '|' + TB.cur.id + '|' + TB.list.map(function (t) { const q = t.st || S; return t.id + ':' + q.bodies.length + ':' + tbName(t); }).join('\n');
    if (sig === TB.sig) return;
    TB.sig = sig;
    const bar = $('sesTabs'), x0 = bar.scrollLeft; bar.innerHTML = '';
    TB.list.forEach(function (t) {
      const el = document.createElement('div'), q = t.st || S; el.className = 'dwsTab' + (t === TB.cur ? ' on' : ''); el.dataset.id = t.id; el.draggable = true;
      el.innerHTML = '<span class="nm"></span><span class="tx">✕</span>'; el.querySelector('.nm').textContent = tbName(t);
      el.querySelector('.tx').title = L('Đóng tab', 'Close tab'); el.title = (q.sesName || tbName(t)) + ' · ' + q.bodies.length + ' body'; bar.appendChild(el);
    });
    const add = document.createElement('div'); add.className = 'dwsTab add'; add.textContent = '+'; add.dataset.add = '1'; add.title = L('Phiên mới', 'New session'); bar.appendChild(add);
    bar.scrollLeft = x0; const on = bar.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function tbRename(t) {
    const el = document.querySelector('#sesTabs [data-id="' + t.id + '"]'); if (!el) return;
    const nm = el.querySelector('.nm'), old = tbName(t), inp = document.createElement('input');
    el.draggable = false; inp.value = old; nm.textContent = ''; nm.appendChild(inp); inp.focus(); inp.select();
    const ren = TB.ren = { done: function (ok) {
      if (TB.ren !== ren) return; TB.ren = null;
      const v = inp.value.trim(); if (ok && v && v !== old) t.label = v;
      TB.sig = ''; tbRender();
    } };
    inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') ren.done(true); else if (e.key === 'Escape') ren.done(false); });
    inp.addEventListener('blur', function () { ren.done(true); });
  }
  (function () {
    const c = $('sesTabs'), of = function (e) { const n = e.target.closest('.dwsTab'); return n ? { el: n, add: !!n.dataset.add, t: TB.list.find(function (t) { return t.id === +n.dataset.id; }) } : null; };
    const unmark = function () { c.querySelectorAll('.dragover').forEach(function (x) { x.classList.remove('dragover'); }); };
    c.addEventListener('click', function (e) {
      const n = of(e); if (!n || TB.ren) return;
      if (n.add) tbNew(); else if (e.target.closest('.tx')) tbClose(n.t); else tbGo(n.t);
    });
    c.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });
    c.addEventListener('auxclick', function (e) { const n = of(e); if (e.button === 1 && n && n.t && !TB.ren) { e.preventDefault(); tbClose(n.t); } });
    c.addEventListener('dblclick', function (e) { const n = of(e); if (n && n.t && !TB.ren && !e.target.closest('.tx')) tbRename(n.t); });
    c.addEventListener('wheel', function (e) { if (!e.deltaX) { c.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    c.addEventListener('contextmenu', function (e) {
      e.preventDefault(); const n = of(e); if (!n || !n.t || TB.ren) return; const t = n.t;
      const save = function (f) { return function () { if (t === TB.cur || tbGo(t)) f().catch(showError); }; };
      showMenu([[L('Mở', 'Open'), function () { tbGo(t); }, 'show'], [L('Đổi tên', 'Rename'), function () { tbRename(t); }, 'ren'], [L('Nhân bản', 'Duplicate'), function () { tbDup(t).catch(showError); }, 'dup'], null,
        [L('Lưu phiên', 'Save session'), save(saveSession), 'stl'], [L('Lưu thành file khác', 'Save as'), save(saveSessionAs), 'stl'], null,
        [L('Đóng', 'Close'), function () { tbClose(t); }, 'del'], [L('Đóng các tab khác', 'Close other tabs'), function () { tbCloseOthers(t); }, 'del']], e.clientX, e.clientY);
    });
    // reorder by drag and drop
    c.addEventListener('dragstart', function (e) { const n = of(e); if (!n || !n.t || TB.ren) { e.preventDefault(); return; } TB.drag = n.t; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', tbName(n.t)); });
    c.addEventListener('dragover', function (e) { if (!TB.drag) return; e.preventDefault(); e.stopPropagation(); unmark(); const n = of(e); if (n) n.el.classList.add('dragover'); });
    c.addEventListener('drop', function (e) {
      if (!TB.drag) return; e.preventDefault(); e.stopPropagation(); unmark();
      const t = TB.drag, n = of(e); TB.drag = null; if (!n || n.t === t) return;
      const i = TB.list.indexOf(t), j = n.add ? TB.list.length - 1 : TB.list.indexOf(n.t);
      TB.list.splice(i, 1); TB.list.splice(j, 0, t); tbRender();
    });
    c.addEventListener('dragend', function () { TB.drag = null; unmark(); });
  })();
  function tbStep(d) { const n = TB.list.length; if (n > 1) tbGo(TB.list[(TB.list.indexOf(TB.cur) + d + n) % n]); }
  // the session the app starts with
  function tbInit() { TB.cur = { id: TB.seq++, n: 1, label: null, st: null, used: 0, base: '' }; TB.list.push(TB.cur); TB.cur.base = tbContent(); tbRender(); }
