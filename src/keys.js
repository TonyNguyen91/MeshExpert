  // ================= shortcuts: every command, on the keyboard and on the mouse (Settings ▸ Shortcuts) =================
  // The list is read from the buttons of the page, so a new button on a ribbon has its place here by itself.
  // ctx says where a command works: g everywhere, v the view (3D + sketch), 3d, sk sketch, mk Draw, dw Drawing Workspace.
  // The same key may serve two commands that are never live together (L = Line in a sketch and in Draw).
  const KB_LIVE = { dw: ['dw', 'g'], mk: ['mk', 'g'], sk: ['sk', 'v', 'g'], '3d': ['3d', 'v', 'g'] };
  const kbCtx = function () { return DW.open ? 'dw' : MK.on ? 'mk' : S.sk ? 'sk' : '3d'; };
  // id: [key, mouse]
  const KB_DEF = {
    undo: ['Ctrl+Z', 'Mouse4'], redo: ['Ctrl+Y', 'Mouse5'], save: ['Ctrl+S', ''], saveas: ['Ctrl+Shift+S', ''],
    normal: ['N', ''], fit: ['F', 'Mouse3'], front: ['Shift+1', ''], back: ['Shift+2', ''], left: ['Shift+3', ''], right: ['Shift+4', ''], top: ['Shift+5', ''], bottom: ['Shift+6', ''], iso: ['Shift+7', ''],
    turnl: ['ArrowLeft', ''], turnr: ['ArrowRight', ''], turnu: ['ArrowUp', ''], turnd: ['ArrowDown', ''], tabprev: ['Alt+PageUp', ''], tabnext: ['Alt+PageDown', ''],
    copy: ['Ctrl+C', ''], paste: ['Ctrl+V', ''], 'b:bSelAll': ['Ctrl+A', ''], hide: ['Y', ''],
    extrude: ['3', ''], 'p:section': ['Alt+3', ''], move: ['M', ''], scale: ['S', ''], sketch: ['Shift+S', ''], revolve: ['Shift+R', ''], boolean: ['B', ''], fillet: ['Shift+F', ''],
    chamfer: ['Shift+C', ''], moveface: ['Shift+M', ''], shell: ['Shift+L', ''], draft: ['Shift+D', ''],
    's:line': ['L', ''], 's:rect': ['R', ''], 's:circle': ['C', ''], 's:arc': ['A', ''], 's:tarc': ['G', ''], 's:point': ['P', ''], 's:trim': ['T', ''], 's:offset': ['O', ''], 's:dim': ['D', ''], 's:select': ['S', ''],
    'b:skCons': ['Q', ''], 'c:coinc': ['I', ''], 'c:h': ['H', ''], 'c:v': ['V', ''], 'c:eq': ['E', ''], 'c:par': ['B', ''],
    'm:sel': ['V', ''], 'm:pen': ['P', ''], 'm:hl': ['H', ''], 'm:er': ['E', ''], 'm:line': ['L', ''], 'm:arrow': ['A', ''], 'm:rect': ['R', ''], 'm:ell': ['O', ''], 'm:text': ['T', ''], 'm:fill': ['F', ''], 'm:pick': ['I', ''], 'b:mkCopy': ['Ctrl+C', ''],
    'b:dwsDup': ['Ctrl+D', ''], 'd:fit': ['', 'Mouse3']
  };
  // buttons whose command had a name before the list was read from the page
  const KB_OLD = { bUndo: 'undo', bRedo: 'redo', bSaveSes: 'save', bSaveAs: 'saveas', bNormal: 'normal', bFit: 'fit', bIso: 'iso', bSketch: 'sketch', bExtrude: 'extrude', bRevolve: 'revolve',
    b_boolean: 'boolean', b_fillet: 'fillet', b_chamfer: 'chamfer', b_moveface: 'moveface', b_replace: 'replace', b_shell: 'shell', b_draft: 'draft' };
  const CMDS = [], KB_ID = new Map();
  let keymap = {}, kbOwn = {};                               // keymap: what is in force, kbOwn: what the user changed
  (function () {
    const G = { gen: ['Chung', 'General'], view: ['Góc nhìn', 'View'], body: ['Body', 'Bodies'], sk: ['Trong Sketch', 'In a sketch'], mk: ['Trong Draw', 'In Draw'], tool: ['Công cụ', 'Tools'], flt: ['Bộ lọc chọn', 'Selection filter'], exp: ['Xuất file', 'Export'], dw: ['Drawing Workspace', 'Drawing Workspace'] };
    const grp = function (k) { return function () { return L(G[k][0], G[k][1]); }; };
    const add = function (id, ctx, g, o) { if (KB_ID.has(id)) return; const c = Object.assign({ id: id, ctx: ctx, g: typeof g === 'string' ? grp(g) : g }, o); CMDS.push(c); KB_ID.set(id, c); };
    const fn = function (vi, en, f, x) { return Object.assign({ n: function () { return L(vi, en); }, f: f }, x); };
    const idOf = function (b) { const d = b.dataset; return b.id ? KB_OLD[b.id] || 'b:' + b.id : d.tool ? (d.tool === 'move' || d.tool === 'scale' ? d.tool : 't:' + d.tool) : d.pop ? 'p:' + d.pop : d.flt ? 'f:' + d.flt : d.sk ? 's:' + d.sk : d.cn ? 'c:' + d.cn : d.mk ? 'm:' + d.mk : d.tab ? 'tab:' + d.tab : ''; };
    const els = function (q, ctx, g) { document.querySelectorAll(q).forEach(function (b) { const id = idOf(b); if (id && !b.classList.contains('popx') && !b.hidden) add(id, ctx, g, { el: function () { return b; } }); }); };
    const rot = function (x, y) { return function () { rotateView(x, y); }; }, zoom = function (k) { return function () { const c = mainCam; c.zoom = Math.max(1e-9, c.zoom * k); syncCams(c); dirty = true; }; };
    // ---- everywhere
    add('undo', 'g', 'gen', { el: function () { return $('bUndo'); }, rep: 1, f: function () { kbUndo(false); } });
    add('redo', 'g', 'gen', { el: function () { return $('bRedo'); }, rep: 1, f: function () { kbUndo(true); } });
    const save = function (as) { return function () { if (DW.open) dwCapture(); (as ? saveSessionAs() : saveSession()).catch(showError); }; };
    add('save', 'g', 'gen', { el: function () { return $('bSaveSes'); }, typ: 1, f: save(false) });
    add('saveas', 'g', 'gen', { el: function () { return $('bSaveAs'); }, typ: 1, f: save(true) });
    els('#top .trow > button', '3d', 'gen'); els('#rtabs .rtab', '3d', 'gen');
    add('tabprev', 'v', 'gen', fn('Tab phiên trước', 'Previous session tab', function () { tbStep(-1); }));
    add('tabnext', 'v', 'gen', fn('Tab phiên kế tiếp', 'Next session tab', function () { tbStep(1); }));
    // ---- view
    add('normal', 'v', 'view', { el: function () { return $('bNormal'); } }); add('fit', 'v', 'view', { el: function () { return $('bFit'); } });
    [['front', 'Trước', 'Front'], ['back', 'Sau', 'Back'], ['left', 'Trái', 'Left'], ['right', 'Phải', 'Right'], ['top', 'Trên', 'Top'], ['bottom', 'Dưới', 'Bottom']].forEach(function (v) { add(v[0], 'v', 'view', fn('Nhìn từ ' + v[1].toLowerCase(), v[2] + ' view', function () { setView(v[0]); })); });
    add('iso', 'v', 'view', { el: function () { return $('bIso'); } });
    add('turnl', 'v', 'view', fn('Xoay hình sang trái', 'Turn left', rot(-0.2618, 0), { rep: 1 })); add('turnr', 'v', 'view', fn('Xoay hình sang phải', 'Turn right', rot(0.2618, 0), { rep: 1 }));
    add('turnu', 'v', 'view', fn('Xoay hình lên', 'Turn up', rot(0, -0.2618), { rep: 1 })); add('turnd', 'v', 'view', fn('Xoay hình xuống', 'Turn down', rot(0, 0.2618), { rep: 1 }));
    add('zoomin', 'v', 'view', fn('Phóng to', 'Zoom in', zoom(1 / 1.2), { rep: 1 })); add('zoomout', 'v', 'view', fn('Thu nhỏ', 'Zoom out', zoom(1.2), { rep: 1 }));
    // ---- 3D
    els('#tools [data-tool]', '3d', 'tool');
    add('copy', '3d', 'body', fn('Chép body', 'Copy bodies', function () { copySel(); if (S.clip.length) flash(L('Đã chép ' + S.clip.length + ' body', S.clip.length + ' bodies copied')); }, { soft: 1 }));
    add('paste', '3d', 'body', fn('Dán body', 'Paste bodies', function () { paste(); }));
    add('hide', '3d', 'body', fn('Ẩn / hiện body, sketch đang chọn', 'Hide / show the selected bodies, sketch', toggleHide));
    els('#leftScroll .bgrid button', '3d', 'body'); els('#bGeoVis, #bGeoStep, #bMeasClr', '3d', 'body');
    document.querySelectorAll('#ribbon .rgrp').forEach(function (r, i) {
      r.dataset.kb = i; const t = r.querySelector('.rtitle'); els('#ribbon .rgrp[data-kb="' + i + '"] button, #ribbon .rgrp[data-kb="' + i + '"] input[type=checkbox]', '3d', function () { return t ? t.textContent : ''; });
    });
    els('#tools input[type=checkbox]', '3d', 'tool'); els('#selFlt [data-flt]', '3d', 'flt'); els('#expBox button', '3d', 'exp');
    // ---- sketch, Draw
    els('#sktools button, #sktools input[type=checkbox]', 'sk', 'sk'); KB_ID.delete('b:skUndo'); CMDS.splice(CMDS.findIndex(function (c) { return c.id === 'b:skUndo'; }), 1);
    els('#pop_draw [data-mk], #mkClear, #mkPrev, #mkCopy', 'mk', 'mk');
    // ---- Drawing Workspace: a command may stand on both drawing types; the one of this sheet is taken
    els('#dwsBack, #dwsDup', 'dw', 'dw'); KB_ID.get('b:dwsDup').typ = 1;
    document.querySelectorAll('#dwsTabs button').forEach(function (b) { add('d:tab:' + b.dataset.k, 'dw', 'dw', { el: function () { return b; } }); });
    document.querySelectorAll('#dwsRibbon button').forEach(function (b) {
      const d = b.dataset, a = ['act', 'click', 'chk', 'zon'].filter(function (k) { return d[k]; })[0]; if (!a) return;
      const all = Array.from(document.querySelectorAll('#dwsRibbon button')).filter(function (o) { return o.dataset[a] === d[a]; }), t = b.closest('.rgrp') && b.closest('.rgrp').querySelector('.rtitle');
      add('d:' + (a === 'act' ? '' : a + ':') + d[a], 'dw', function () { return 'Drawing ▸ ' + (t ? t.textContent : L('Hiệu ứng', 'Effects')); }, {
        el: function (any) { return all.find(function (o) { return o.offsetParent; }) || all.find(function (o) { const p = o.closest('.rpage'); return any || !p.classList.contains('dwp') || p.dataset.k === V6S.mode; }); } });
    });
  })();
  function kbUndo(fwd) {
    if (DW.open) dwUndo(fwd); else if (MK.on) mkUndo(fwd); else if (S.sk) { if (!fwd) $('skUndo').click(); }
    else if (!fwd && qcLive() && qcAll().length) { if (!QC.drag) qcBack(); }   // Quick cut: the last point first
    else if (fwd) redo(); else undo();
  }
  const kbTip = function (s) { return (s || '').replace(/ \[[^\]]*\]$/, ''); };
  function kbName(c) {
    if (c.n) return c.n();
    const b = c.el(true), box = b.type === 'checkbox' ? b.closest('label') || b.parentNode : b, zon = b.dataset.zon && b.parentNode;
    const s = zon ? zon.textContent : b.classList.contains('gl') ? '' : b.id === 'bSet' ? L('Cài đặt', 'Settings') : Array.from(box.querySelectorAll('span')).map(function (x) { return x.textContent; }).join(' ').trim() || box.textContent;
    const sub = b.closest('.dwsXs'), h = sub && sub.querySelector('.dwsXh');              // Export: PNG of this sheet, PNG of every sheet
    return (h ? h.textContent + ': ' : '') + (s.replace(/\s+/g, ' ').trim() || kbTip(b.title || box.title).split(/[:(]/)[0].trim());
  }
  function loadKeys() {
    kbOwn = {};
    try {
      const s = localStorage.getItem('mx.keys');
      if (s) kbOwn = JSON.parse(s) || {};
      else {                                                 // before v1.36 the whole list was stored: only what differs from the defaults of that time is the user's
        const o = JSON.parse(localStorage.getItem('mrt_keys') || '{}');
        for (const k in o) if (KB_ID.has(k) && typeof o[k] === 'string' && o[k] !== (k === 'extrude' ? 'E' : (KB_DEF[k] || [''])[0])) kbOwn[k] = [o[k], ''];
      }
    } catch (e) { kbOwn = {}; }
    for (const k in kbOwn) if (!Array.isArray(kbOwn[k]) || kbOwn[k].length !== 2 || !kbOwn[k].every(function (x) { return typeof x === 'string'; })) delete kbOwn[k];
    keymap = {};
    for (const c of CMDS) keymap[c.id] = (kbOwn[c.id] || KB_DEF[c.id] || ['', '']).slice();
    // a key the user gave to a command is not a default of another one any more
    for (const k in kbOwn) { const c = KB_ID.get(k); if (c) for (const o of CMDS) if (!kbOwn[o.id] && kbMeet(c, o)) keymap[o.id] = keymap[o.id].map(function (x) { return x && kbOwn[k].indexOf(x) >= 0 ? '' : x; }); }
  }
  function saveKeys() { try { localStorage.setItem('mx.keys', JSON.stringify(kbOwn)); } catch (e) { /* not kept */ } }
  function kbMeet(a, b) { return a !== b && Object.keys(KB_LIVE).some(function (k) { return KB_LIVE[k].indexOf(a.ctx) >= 0 && KB_LIVE[k].indexOf(b.ctx) >= 0; }); }
  function kbSet(c, slot, k) {
    const lost = [], v = keymap[c.id].slice();
    if (k) {
      if (v[1 - slot] === k) v[1 - slot] = '';
      for (const o of CMDS) if (kbMeet(c, o) && keymap[o.id].indexOf(k) >= 0) { kbOwn[o.id] = keymap[o.id] = keymap[o.id].map(function (x) { return x === k ? '' : x; }); lost.push(kbName(o)); }
    }
    v[slot] = k; kbOwn[c.id] = keymap[c.id] = v; saveKeys(); kbFill(); tipKeys();
    if (lost.length) flash(L(kbShow(k) + ' đã chuyển từ "' + lost.join('", "') + '" sang lệnh này', kbShow(k) + ' moved from "' + lost.join('", "') + '" to this command'));
  }
  // ---------- names of keys and mouse buttons ----------
  const kbMods = function (e) { return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : ''); };
  function comboOf(e) {
    if (!e.key || !e.code && !/^(Browser|F\d)/.test(e.key) || ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'NumLock'].indexOf(e.key) >= 0) return '';
    const k = e.key === 'BrowserBack' ? 'Mouse4' : e.key === 'BrowserForward' ? 'Mouse5' : e.code.indexOf('Key') === 0 ? e.code.slice(3) : e.code.indexOf('Digit') === 0 ? e.code.slice(5) : e.code === 'Space' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    return kbMods(e) + k;
  }
  const kbBtn = function (e) { return e.button === 0 ? '' : kbMods(e) + 'Mouse' + (e.button === 1 ? 3 : e.button === 2 ? 2 : e.button + 1); };
  const kbWheel = function (e) { const m = kbMods(e), d = e.deltaY || e.deltaX; return m && d ? m + (d < 0 ? 'WheelUp' : 'WheelDown') : ''; };   // Shift turns the wheel sideways in some browsers
  const KB_SHOW = { ArrowLeft: ['←', '←'], ArrowRight: ['→', '→'], ArrowUp: ['↑', '↑'], ArrowDown: ['↓', '↓'], Mouse2: ['Nút phải', 'Right click'], Mouse3: ['Nút giữa', 'Middle click'], Mouse4: ['Nút Back', 'Back button'], Mouse5: ['Nút Forward', 'Forward button'], WheelUp: ['Lăn lên', 'Wheel up'], WheelDown: ['Lăn xuống', 'Wheel down'] };
  function kbShow(k) { const m = /^((?:(?:Ctrl|Alt|Shift)\+)*)(.*)$/.exec(k), s = KB_SHOW[m[2]]; return m[1] + (s ? L(s[0], s[1]) : m[2]); }
  function kbText(id) { return (keymap[id] || []).filter(Boolean).map(kbShow).join(' / '); }
  function tipKeys() {                                       // the shortcuts in the button tooltips
    for (const c of CMDS) if (c.el) {
      const b = c.el(true), t = b && (b.type === 'checkbox' ? b.closest('label') || b : b), s = kbText(c.id); if (!t) continue;
      const v = (kbTip(t.title) + (s ? ' [' + s + ']' : '')).trim(); if (t.title !== v) t.title = v;
    }
  }
  // ---------- running a command ----------
  const kbModal = function () { return busy || ['licdlg', 'matdlg'].some(function (i) { return $(i).style.display === 'flex'; }) || Array.from(document.querySelectorAll('.dwsModal')).some(function (m) { return m.offsetParent || getComputedStyle(m).display !== 'none'; }); };
  const kbDrags = function () { return !!(drag || MK.d || MS.drag || QC.drag || SM.st || V6S.drag || V6S.pan); };
  function kbFind(k) {
    if (!k) return null; const x = kbCtx(), on = KB_LIVE[x];
    const c = CMDS.find(function (c) { return on.indexOf(c.ctx) >= 0 && keymap[c.id].indexOf(k) >= 0; });
    if (c) return c;
    if (k === 'Ctrl+Shift+Z') return KB_ID.get('redo');
    return x === 'sk' ? ['extrude', 'revolve'].map(function (i) { return KB_ID.get(i); }).find(function (c) { return keymap[c.id].indexOf(k) >= 0; }) || null : null;   // these say that the sketch has to be finished first
  }
  function kbRun(c) {
    if (c.f) { c.f(); return; }
    const b = c.el(), no = function () { flash(L('Lúc này không dùng được: ', 'Not available now: ') + kbName(c)); };
    if (!b || b.disabled || getComputedStyle(b).pointerEvents === 'none') { no(); return; }
    if (b.classList.contains('mtb') && !document.body.classList.contains('tabMesh')) { showTab('mesh'); ribFit(); if (b.classList.contains('on')) return; }   // its dialog shows on this tab only
    if (b.dataset.act === 'type2d' && !b.offsetParent) document.querySelector('#dwsTabs [data-k=draw]').click();      // opens a menu at the button
    b.click();
  }
  // a key pressed: true = it was a shortcut
  function kbKey(e) {
    const t = e.target || {}, tag = t.tagName || '', k = comboOf(e); if (!k) return false;
    if (t.classList && t.classList.contains('keyin')) return false;
    const typing = tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable || (tag === 'INPUT' && ['checkbox', 'radio', 'range', 'color', 'button', 'file'].indexOf(t.type) < 0);
    const c = kbFind(k); if (!c) return false;
    if (typing && !(c.typ && /^(Ctrl|Alt)\+|^F\d+$/.test(k))) return false;
    if ((t.type === 'range' || t.type === 'radio') && /^(Shift\+)?(Arrow|Page|Home|End)/.test(k)) return false;       // they move the slider
    if (!c.soft) e.preventDefault();
    if ((e.repeat && !c.rep) || kbModal() || (MK.on && MK.d)) return true;
    kbRun(c); return true;
  }
  // ---------- mouse: middle click, the side buttons, Ctrl / Alt / Shift + right click or wheel ----------
  // The browser must never act on the side buttons: they would leave the page and the open session with it.
  let kbDn = null, kbMenu = 0, kbAlt = false, kbWh = 0;
  const kbView = function (t) { return t && t.tagName === 'CANVAS' && t.closest('#main, #dwsCanvas'); };
  const kbIn = function (t) { return t && t.classList && t.classList.contains('keyin'); };
  function kbFire(k) {
    const c = kbFind(k); if (!c || kbModal()) return;
    const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur();      // a value being typed is taken first
    if (k.indexOf('Alt+') >= 0) kbAlt = true;
    kbRun(c);
  }
  window.addEventListener('mousedown', function (e) {
    kbDn = null; const side = e.button > 2; if (side) e.preventDefault();
    const k = kbBtn(e);
    const at = kbIn(e.target) ? e.target : e.button && kbIn(document.activeElement) ? document.activeElement : null;      // a box waits for its button: the pointer may have slipped off it
    if (at) { if (k && k !== 'Mouse2') { e.preventDefault(); kbTake(at, k); } return; }
    if (!k || k === 'Mouse2' || (e.buttons & 7 & ~(e.button === 1 ? 4 : e.button === 2 ? 2 : 0))) return;     // another button is held: a drag goes on
    if (side) { if (!kbDrags()) kbFire(k); } else if (kbView(e.target)) kbDn = { k: k, b: e.button, x: e.clientX, y: e.clientY };
  }, true);
  window.addEventListener('mouseup', function (e) {
    if (e.button > 2) e.preventDefault();
    const d = kbDn; if (!d || d.b !== e.button) return; kbDn = null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4 || !kbFind(d.k)) return;     // moved: the view was panned
    if (d.b === 2) { kbMenu = performance.now(); closeMenu(); }
    kbFire(d.k);
  }, true);
  window.addEventListener('auxclick', function (e) { if (e.button > 2 || kbIn(e.target)) e.preventDefault(); }, true);
  window.addEventListener('contextmenu', function (e) { if (kbIn(e.target) || performance.now() - kbMenu < 300) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('wheel', function (e) {
    const k = kbWheel(e), now = performance.now(); if (!k) return;
    if (kbIn(e.target)) { if (document.activeElement === e.target) { e.preventDefault(); kbTake(e.target, k); } return; }
    if (!kbView(e.target) || !kbFind(k)) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (now - kbWh < 120 || kbDrags()) return; kbWh = now; kbFire(k);
  }, { capture: true, passive: false });
  window.addEventListener('keyup', function (e) { if (e.key === 'Alt' && kbAlt) { kbAlt = false; e.preventDefault(); } }, true);      // Alt + mouse must not open the browser's menu
  // ---------- Settings ▸ Shortcuts ----------
  function kbTake(inp, k) {
    const c = KB_ID.get(inp.dataset.id), slot = +inp.dataset.s;
    if (!slot && /Mouse|Wheel/.test(k)) { flash(L('Nút chuột đặt ở cột Chuột', 'Mouse buttons go in the Mouse column')); return; }
    if (/^(Enter|Space)$/.test(k)) { flash(L('Phím này có việc cố định, hãy thêm Ctrl / Alt / Shift', 'This key has a fixed job, add Ctrl / Alt / Shift')); return; }
    kbSet(c, slot, k);
  }
  function kbFill() { document.querySelectorAll('#keyTbl .keyin').forEach(function (i) { i.value = kbShow(keymap[i.dataset.id][+i.dataset.s]); }); }
  function kbFilter() {
    const w = $('keyFind').value.trim().toLowerCase(); let hd = null, n = 0;
    document.querySelectorAll('#keyTbl tr').forEach(function (r) {
      if (r.classList.contains('kg')) { if (hd) hd.style.display = n ? '' : 'none'; hd = r; n = 0; return; }
      const on = !w || (r.dataset.t + ' ' + kbText(r.dataset.id)).toLowerCase().indexOf(w) >= 0; r.style.display = on ? '' : 'none'; n += on;
    });
    if (hd) hd.style.display = n ? '' : 'none';
  }
  function buildSettings() {
    const t = $('keyTbl'), by = new Map(); t.innerHTML = '';
    for (const c of CMDS) { const g = c.g(); if (!by.has(g)) by.set(g, []); by.get(g).push(c); }
    by.forEach(function (l, g) {
      const h = t.insertRow(); h.className = 'kg'; [g, L('Bàn phím', 'Keyboard'), L('Chuột', 'Mouse')].forEach(function (s) { h.insertCell().textContent = s; });
      for (const c of l) {
        const r = t.insertRow(), b = c.el && c.el(true), nm = kbName(c); r.dataset.id = c.id;
        r.dataset.t = [g, nm, b ? kbTip(b.title) + ' ' + (b.dataset.enTitle || '') : ''].join(' ');
        const a = r.insertCell(); a.textContent = nm; if (b && b.title) a.title = kbTip(b.title);
        [0, 1].forEach(function (s) {
          const i = document.createElement('input'); i.type = 'text'; i.readOnly = true; i.className = 'keyin'; i.dataset.id = c.id; i.dataset.s = s; i.placeholder = '—';
          i.setAttribute('aria-label', nm + ', ' + (s ? L('chuột', 'mouse') : L('bàn phím', 'keyboard'))); r.insertCell().appendChild(i);
        });
      }
    });
    kbFill(); kbFilter();
  }
  $('keyTbl').addEventListener('focusin', function (e) { if (kbIn(e.target)) e.target.placeholder = +e.target.dataset.s ? L('Bấm nút chuột…', 'Press a button…') : L('Nhấn phím…', 'Press a key…'); });
  $('keyTbl').addEventListener('focusout', function (e) { if (kbIn(e.target)) e.target.placeholder = '—'; });
  // in the capture phase: whatever is open behind the panel, the key belongs to the box
  window.addEventListener('keydown', function (e) {
    const i = e.target; if (!kbIn(i)) return;
    if (e.key === 'Tab') return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Escape') { i.blur(); return; }
    if ((e.key === 'Backspace' || e.key === 'Delete') && !kbMods(e)) { kbSet(KB_ID.get(i.dataset.id), +i.dataset.s, ''); return; }
    const k = comboOf(e); if (k && !e.repeat) kbTake(i, k);
  }, true);
  $('keyFind').addEventListener('input', kbFilter);
  $('bSet').addEventListener('click', function () { const el = $('setdlg'); if (el.style.display === 'block') { el.style.display = 'none'; return; } buildSettings(); el.style.display = 'block'; });
  $('setClose').addEventListener('click', function () { $('setdlg').style.display = 'none'; });
  $('setReset').addEventListener('click', function () { kbOwn = {}; saveKeys(); loadKeys(); kbFill(); tipKeys(); });
  loadKeys(); tipKeys();
