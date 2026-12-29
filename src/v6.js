
  // ================= 6 views + Exploded view: drawing-style projections on a sheet =================
  // Each view is rendered off screen (WebGL2) into a depth image and a colour image; edges (B-rep edges, sharp mesh edges,
  // silhouettes) are traced with Canvas 2D where the depth image shows they are not covered. Views are drawn larger and scaled
  // down (anti-aliasing). The sheet window shows a live preview: views slide along their projection lines, the iso view, parts
  // of the exploded view and notes move freely; part names / materials are the bodies' own (edited here or in the body list).
  const V6_VIEWS = {   // in the drawing frame: d = looking direction, r = screen right, u = screen up (Z is up)
    front: { d: [0, 1, 0], r: [1, 0, 0], u: [0, 0, 1], vi: 'TRƯỚC', en: 'FRONT' },
    back: { d: [0, -1, 0], r: [-1, 0, 0], u: [0, 0, 1], vi: 'SAU', en: 'BACK' },
    left: { d: [1, 0, 0], r: [0, -1, 0], u: [0, 0, 1], vi: 'TRÁI', en: 'LEFT' },
    right: { d: [-1, 0, 0], r: [0, 1, 0], u: [0, 0, 1], vi: 'PHẢI', en: 'RIGHT' },
    top: { d: [0, 0, -1], r: [1, 0, 0], u: [0, 1, 0], vi: 'TRÊN', en: 'TOP' },
    bottom: { d: [0, 0, 1], r: [1, 0, 0], u: [0, -1, 0], vi: 'DƯỚI', en: 'BOTTOM' }
  };
  const V6_ORDER = ['top', 'front', 'left', 'right', 'back', 'bottom'];
  const V6_PAPER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594] };
  const V6_MAXPX = 150e6, V6_MAXVIEW = 64e6;
  // the 6-view sheet and the exploded view are two separate drawings: each keeps its own panel values (cfg) and its own
  // placements (st: model turn, view / iso / part / totals positions); both are saved with the session (.mrtl)
  const V6S = { mode: '6v', R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], pos: null, iso: null, off: {}, prot: {}, psels: [], box: null, tot: null, notes: { '6v': [], exp: [] }, nsel: null, nsels: [], clip: null, odo: {}, ods: {}, psel: null, rects: { '6v': [], exp: [] }, rsel: null, rt: null, hl: null,
    prev: null, vc: new Map(), vg: new Map(), gen: 0, fine: new Map(), seq: 1, cfg: null, st: { '6v': {}, exp: {} }, def: null, grp: {}, comb: null, dims: { '6v': [], exp: [] }, secs: { '6v': [], exp: [] }, sct: null, xvs: { '6v': [], exp: [] }, pics: { '6v': [], exp: [] }, xt: null, isel: null, loff: {}, src: null, hide: [], dt: null, dsel: null, vsel: null, vz: 1, vp: [0, 0], lay: null, est: 0 };
  // ms of rest after zoom / pan before the sheet is drawn sharp again (Settings > General, kept between sessions)
  const V6_REST_DEF = 1500;
  let v6Rest = V6_REST_DEF;
  try { const v = +localStorage.getItem('mx.dwRest'); if (v >= 200 && v <= 5000) v6Rest = v; } catch (e) { }
  function v6RestUI() { $('dwRest').value = v6Rest / 1000; $('dwRestV').textContent = (v6Rest / 1000).toFixed(1) + ' s'; }
  function v6RestSet(ms) { v6Rest = Math.round(ms); v6RestUI(); try { localStorage.setItem('mx.dwRest', String(v6Rest)); } catch (e) { } }
  $('dwRest').addEventListener('input', function () { v6RestSet(+this.value * 1000); });
  $('dwRest').addEventListener('dblclick', function () { v6RestSet(V6_REST_DEF); });
  v6RestUI();
  const V6_PREVPX = 12e6;   // the preview never renders the sheet above this many pixels (zooming further only scales)
  let v6Act = false;   // the Drawing Workspace is open and shows the sheet
  const V6_PAIRS = [['v6SnSR', 'v6SnS'], ['v6PtR', 'v6Pt'], ['v6PiR', 'v6Pi'], ['v6PlR', 'v6Pl'], ['v6FxOwR', 'v6FxOw'], ['v6DpiR', 'v6Dpi'], ['v6WR', 'v6W'], ['v6HR', 'v6H'], ['v6LwR', 'v6Lw'], ['v6AngR', 'v6Ang'], ['v6QR', 'v6Q'], ['v6AzR', 'v6Az'], ['v6ElR', 'v6El'], ['v6ExR', 'v6Ex'],
    ['v6ZmR', 'v6Zm'], ['v6FsR', 'v6Fs'], ['v6NsR', 'v6Ns'], ['v6IsoKR', 'v6IsoK'], ['v6RsR', 'v6Rs'], ['v6RwR', 'v6Rw'],
    ['v6FxTR', 'v6FxT'], ['v6FxWR', 'v6FxW'], ['v6FxBR', 'v6FxB'], ['v6FxBsR', 'v6FxBs'],
    ['v6FxAR', 'v6FxA'], ['v6FxAsR', 'v6FxAs'], ['v6FxSR', 'v6FxS'], ['v6FxSaR', 'v6FxSa'], ['v6FxSeR', 'v6FxSe'], ['v6FxCR', 'v6FxC']];
  let v6gl = null;

  function v6Num(id, def) { const v = parseFloat($(id).value); return isFinite(v) ? v : def; }
  function v6Hex(h) { return [parseInt(h.substr(1, 2), 16) / 255, parseInt(h.substr(3, 2), 16) / 255, parseInt(h.substr(5, 2), 16) / 255]; }
  function v6Opt() {
    const views = {};
    document.querySelectorAll('.v6v').forEach(function (c) { views[c.dataset.v] = c.checked; });
    const dpi = Math.max(72, Math.min(1200, v6Num('v6Dpi', 600))), paper = $('v6Paper').value, exp = V6S.mode === 'exp';
    let W, H;
    if (paper === 'px') { W = Math.round(v6Num('v6W', 4000)); H = Math.round(v6Num('v6H', 2800)); }
    else { let mm = V6_PAPER[paper].slice(); if ($('v6Ori').value === 'P') mm = [mm[1], mm[0]]; W = Math.round(mm[0] / 25.4 * dpi); H = Math.round(mm[1] / 25.4 * dpi); }
    W = Math.max(100, W); H = Math.max(100, H);
    let cut = false;
    if (W * H > V6_MAXPX) { const k = Math.sqrt(V6_MAXPX / (W * H)); W = Math.floor(W * k); H = Math.floor(H * k); cut = true; }
    const fmt = $('v6Fmt').value, scv = $('v6Scale').value;
    const scale = scv === 'c' ? Math.max(1e-3, (parseFloat($('v6ScA').value) || 1) / (parseFloat($('v6ScB').value) || 1)) : parseFloat(scv) || 0;
    return { isoK: Math.max(0.1, Math.min(5, v6Num('v6IsoK', 100) / 100)), tot: exp && $('v6Tot').checked, exp: exp, views: views, iso: !exp && $('v6Iso').checked, az: v6Num('v6Az', 45), el: v6Num('v6El', 30), spread: v6Num('v6Ex', 0) / 100,
      pn: $('v6PN').checked, pm: $('v6PM').checked,
      col: $('v6Col').value, one: v6Hex($('v6One').value), light: $('v6Light').value, fine: $('v6Fine').checked,
      edge: $('v6Edge').checked, hidden: $('v6Hid').checked, ang: v6Num('v6Ang', 30), dim: !exp && ($('v6DimW').checked || $('v6DimD').checked || $('v6DimH').checked), dimW: $('v6DimW').checked, dimD: $('v6DimD').checked, dimH: $('v6DimH').checked, unit: $('v6Unit').value,
      lbl: !exp && $('v6Lbl').checked, scn: $('v6ScN').checked, scale: scale, zoom: v6Num('v6Zm', 100) / 100,
      fs: v6Num('v6Fs', 2.6), fb: $('v6Fb').checked, W: W, H: H, cut: cut, dpi: dpi,
      fx: { t: v6Num('v6FxT', 5), w: v6Num('v6FxW', 0.01), bw: v6Num('v6FxB', 5), bs: v6Num('v6FxBs', 4) / 100, id: $('v6FxId').checked, ow: v6Num('v6FxOw', 0.05), oc: v6Hex($('v6FxOc').value), ar: v6Num('v6FxA', 0.2), as: v6Num('v6FxAs', 0) / 100, ss: v6Num('v6FxS', 0) / 100, sa: v6Num('v6FxSa', 0), se: v6Num('v6FxSe', 5), cs: v6Num('v6FxC', 0) / 100 },
      lw: v6Num('v6Lw', 0.25), ss: +$('v6SS').value || 1, fmt: fmt, q: v6Num('v6Q', 92) / 100, bg: fmt === 'jpg' ? 'w' : $('v6Bg').value };
  }
  // bodies of the drawing: the sheet's source bodies (Drawing Workspace), drawn from the geometry the sheet was last
  // updated to; a sheet without its own list follows the 3D view (shown bodies, or the picked ones)
  function v6Bodies() { return dwBodies(); }
  function v6Live() {
    const s = S.bodies.filter(function (b) { return b.visible && S.sel.has(b); });
    return s.length ? s : S.bodies.filter(function (b) { return b.visible; });
  }
  // drawing-frame direction expressed in model (world) coordinates
  function v6MV(v) { const R = V6S.R; return [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]]; }
  function v6Dirs(spec) { return { r: v6MV(spec.r), u: v6MV(spec.u), d: v6MV(spec.d) }; }
  // iso direction: turned az about the vertical, looking down el (az 0 / el 0 = Front)
  function v6IsoSpec(az, el) {
    const a = az * Math.PI / 180, e = el * Math.PI / 180, c = [Math.cos(e) * Math.sin(a), -Math.cos(e) * Math.cos(a), Math.sin(e)];
    const d = V.mul(c, -1), r = V.norm(V.cross(d, [0, 0, 1])), u = V.cross(r, d);
    return { d: d, r: r, u: u };
  }
  function v6mm(v) { return (Math.round(v * 10) / 10).toFixed(1) + ' mm'; }
  function v6in(v) { return (v / 25.4).toFixed(2) + ' in'; }
  function v6Txt(v, unit) { return unit === 'mm' ? v6mm(v) : unit === 'in' ? v6in(v) : v6mm(v) + '  (' + v6in(v) + ')'; }
  function v6Mat(b) { const m = MATS.find(function (x) { return x[0] === b.material; }); return m && m[0] ? (m[0] === 'custom' ? b.density + ' g/cm³' : (lang === 'en' ? m[2] : m[1])) : ''; }
  function v6Mass(b) { return b.density > 0 ? massTxt(getStats(b).volume / 1000 * b.density) : ''; }
  // two bodies have the same mass (or, without material, the same volume) within 0.5 %
  function v6Same(a, b) {
    const ka = a.density > 0, kb = b.density > 0; if (ka !== kb) return false;
    const ma = getStats(a).volume * (ka ? a.density : 1), mb = getStats(b).volume * (kb ? b.density : 1);
    return Math.abs(ma - mb) <= 0.005 * Math.max(Math.abs(ma), Math.abs(mb), 1e-9);
  }
  // combined parts: V6S.grp[leader id] = [member ids]; members are not drawn, the leader carries "xN"
  function v6GrpOf(ids) {
    const have = new Set(ids), hide = new Set(), n = {};
    for (const L in V6S.grp) {
      if (!have.has(+L)) continue;
      const m = V6S.grp[L].filter(function (id) { return have.has(id) && id !== +L; });
      m.forEach(function (id) { hide.add(id); }); n[L] = 1 + m.length;
    }
    return { hide: hide, n: n };
  }
  // "Tổng ABS 100 g" lines, one per material (custom materials grouped by density), in the order they first appear
  function v6Totals(bodies) {
    const g = new Map();
    for (const b of bodies) {
      if (!b.material || !(b.density > 0)) continue;
      const key = b.material === 'custom' ? 'c' + b.density : v6Mat(b);
      const e = g.get(key) || { n: b.material === 'custom' ? L('Tùy chọn ', 'Custom ') + b.density + ' g/cm³' : v6Mat(b), m: 0 };
      e.m += getStats(b).volume / 1000 * b.density; g.set(key, e);
    }
    return Array.from(g.values()).map(function (e) { return L('Tổng ', 'Total ') + e.n + ' ' + massTxt(e.m); });
  }

  // ---------- geometry of one body in world space, with edges and normals for drawing
  async function v6Geo(b, o, sc) {
    const base = { P: b.geo.positions, I: b.geo.indices, E: b.geo.brepE };
    if (!(o.fine && sc && b.solid && b.geo.brep)) return base;
    const chord = Math.max(0.002, Math.min(0.02, 0.4 / sc)), key = b.id + '|' + JSON.stringify(b.solid) + '|' + chord.toFixed(4);
    if (V6S.fine.has(key)) return V6S.fine.get(key);
    try {
      const m = brMesh(await brepSolid(b.solid), chord), g = { P: m.positions, I: m.indices, E: m.edges };
      if (V6S.fine.size > 12) V6S.fine.clear();
      V6S.fine.set(key, g); return g;
    } catch (e) { return base; }
  }
  // prepared bodies are kept between previews (same body, same geometry, same display transform, edge angle and light).
  // The preparation itself (welding, normals, edges) runs in a worker (core.drawPrep), several bodies at once, so the
  // page keeps answering while a heavy mesh is prepared; small bodies are prepared right here.
  const v6PrepC = new Map();
  let v6PrepSeq = 1;
  function v6FreeGL(p) {
    if (!p) return;
    const g = p.gl;
    if (p.vao && g && !g.isContextLost()) { g.deleteVertexArray(p.vao); g.deleteBuffer(p.vb); g.deleteBuffer(p.nb); }
    p.vao = null; p.gl = null;
  }
  function v6PrepCached(b, geo, o) {
    const key = b.id + (geo.P === b.geo.positions ? '|b' : '|f'), smooth = o.light === 'studio';
    const mk = dispMatrix(b).join() + '|' + o.ang + '|' + smooth;
    const col = function (p) { p.b = b; p.color = [b.color[0] / 255, b.color[1] / 255, b.color[2] / 255]; return p; };
    const e = v6PrepC.get(key);
    if (e && e.P === geo.P && e.I === geo.I && e.E === geo.E && e.mk === mk) return e.pr.then(col);
    if (e) e.pr.then(v6FreeGL, function () { });
    const m = dispMatrix(b), nt = geo.I.length / 3;
    const job = nt < 20000 ? Promise.resolve(core.drawPrep(geo.P, geo.I, geo.E, m, o.ang, smooth))
      : runOne('drawPrep', { P: geo.P, I: geo.I, E: geo.E || null, m: m, ang: o.ang, smooth: smooth });
    const pr = job.then(function (r) {
      return { pid: v6PrepSeq++, b: b, P: geo.P, W: r.W, I: geo.I, N: r.N, NN: r.NN, fixed: r.fixed, sil: r.sil, lo: r.lo, hi: r.hi,
        cen: [(r.lo[0] + r.hi[0]) / 2, (r.lo[1] + r.hi[1]) / 2, (r.lo[2] + r.hi[2]) / 2] };
    });
    const ent = { P: geo.P, I: geo.I, E: geo.E, mk: mk, pr: pr, bid: b.id };
    v6PrepC.set(key, ent);
    pr.catch(function () { if (v6PrepC.get(key) === ent) v6PrepC.delete(key); });
    return pr.then(col);
  }

  function v6GL() {
    if (v6gl && !v6gl.g.isContextLost()) return v6gl;
    const c = document.createElement('canvas'); c.width = c.height = 4;
    const g = c.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!g) throw new Error(L('Trình duyệt không có WebGL2', 'WebGL2 is not available'));
    const sh = function (type, src) { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s; };
    const vs = '#version 300 es\nprecision highp float;layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;uniform vec3 uR,uU,uD,uO;uniform vec4 uBox;uniform vec2 uZ;out vec3 vN;out float vZ;\n' +
      'void main(){vec3 q=aP+uO;float x=dot(q,uR),y=dot(q,uU),z=dot(q,uD);vZ=z;vN=vec3(dot(aN,uR),dot(aN,uU),-dot(aN,uD));' +
      'gl_Position=vec4((x-uBox.x)/uBox.z*2.0-1.0,(y-uBox.y)/uBox.w*2.0-1.0,(z-uZ.x)/uZ.y*2.0-1.0,1.0);}';
    // four outputs: 0 depth packed in RGBA, 1 colour, 2 body number, 3 normal (towards the viewer).
    // Section views (uCut.x = 1): what lies in front of the cutting plane (depth uCut.y) is left out; where the inside of
    // a body shows through the cut (a face turned away from the viewer) the pixel is hatched at 45° (lines uCut.z px
    // apart, uCut.w px wide, the direction alternating from body to body) and marked in the depth picture's alpha
    const fs = '#version 300 es\nprecision highp float;in vec3 vN;in float vZ;uniform int uLight;uniform vec3 uC;uniform vec2 uId;uniform vec4 uCut;\n' +
      'layout(location=0) out vec4 oD;layout(location=1) out vec4 oC;layout(location=2) out vec4 oI;layout(location=3) out vec4 oN;\n' +
      'void main(){if(uCut.x>0.5&&vZ<uCut.y)discard;bool cs=uCut.x>0.5&&vN.z<0.0;' +
      'float v=floor(gl_FragCoord.z*16777215.0);float r=floor(v/65536.0);float gg=floor((v-r*65536.0)/256.0);float b=v-r*65536.0-gg*256.0;oD=vec4(r,gg,b,cs?128.0:255.0)/255.0;' +
      'oI=vec4(uId,0.0,1.0);vec3 n=normalize(vN);if(n.z<0.0)n=-n;' +
      'if(cs){oN=vec4(0.5,0.5,1.0,1.0);float sg=mod(floor(uId.x*255.0+0.5),2.0)<0.5?1.0:-1.0;float t=mod(gl_FragCoord.x+sg*gl_FragCoord.y,uCut.z);' +
      'vec3 bc=uLight==2?vec3(1.0):mix(uC,vec3(1.0),0.55);oC=vec4(t<uCut.w?vec3(0.1):bc,1.0);return;}' +
      'oN=vec4(n*0.5+0.5,1.0);' +
      'if(uLight==2){oC=vec4(uC,1.0);return;}vec3 c;' +
      'if(uLight==0)c=uC*(n.z*0.72+0.28);' +
      'else{vec3 l1=normalize(vec3(-0.45,0.6,0.66)),l2=normalize(vec3(0.7,-0.3,0.62));float d1=max(dot(n,l1),0.0),d2=max(dot(n,l2),0.0);' +
      'float sp=pow(max(dot(n,normalize(l1+vec3(0.0,0.0,1.0))),0.0),48.0)*0.25;c=uC*(0.22+0.6*d1+0.2*d2+0.14*n.z)+vec3(sp);}' +
      'oC=vec4(min(c,vec3(1.0)),1.0);}';
    const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, vs)); g.attachShader(p, sh(g.FRAGMENT_SHADER, fs)); g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p));
    const U = {}; ['uR', 'uU', 'uD', 'uO', 'uBox', 'uZ', 'uLight', 'uC', 'uId', 'uCut'].forEach(function (n) { U[n] = g.getUniformLocation(p, n); });
    v6gl = { g: g, p: p, U: U, max: Math.min(g.getParameter(g.MAX_RENDERBUFFER_SIZE), g.getParameter(g.MAX_VIEWPORT_DIMS)[0], g.getParameter(g.MAX_TEXTURE_SIZE)) };
    return v6gl;
  }

  // ---------- scene: bodies prepared in world space + extents in the drawing frame
  async function v6Scene(o, sc) {
    const bodies = v6Bodies();
    if (!bodies.length) throw new Error(L('Không có body nào đang hiện', 'No visible body'));
    const jobs = [];
    for (const b of bodies) jobs.push(v6PrepCached(b, await v6Geo(b, o, sc), o));
    const preps = await Promise.all(jobs);
    const alive = new Set(S.bodies.map(function (b) { return b.id; }));
    for (const [k, e] of v6PrepC) if (!alive.has(e.bid)) { e.pr.then(v6FreeGL, function () { }); v6PrepC.delete(k); }
    const ax = [v6MV([1, 0, 0]), v6MV([0, 1, 0]), v6MV([0, 0, 1])];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of preps) for (let i = 0; i < p.W.length; i += 3) for (let k = 0; k < 3; k++) {
      const v = ax[k][0] * p.W[i] + ax[k][1] * p.W[i + 1] + ax[k][2] * p.W[i + 2]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v;
    }
    const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], cd = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const ctr = V.add(V.add(V.mul(ax[0], cd[0]), V.mul(ax[1], cd[1])), V.mul(ax[2], cd[2]));
    return { preps: preps, ext: ext, ctr: ctr };
  }
  function v6Upload(G, sc6) {
    const g = G.g, c = sc6.ctr;
    for (const p of sc6.preps) {
      p.off = [p.cen[0] - c[0], p.cen[1] - c[1], p.cen[2] - c[2]];   // body centre relative to the scene centre (uniform uO)
      if (p.vao && p.gl === g) continue;                               // still on the GPU from an earlier preview
      const nt = p.I.length / 3, F = new Float32Array(nt * 9), cc = p.cen;
      for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const v = 3 * p.I[3 * t + k]; F[9 * t + 3 * k] = p.W[v] - cc[0]; F[9 * t + 3 * k + 1] = p.W[v + 1] - cc[1]; F[9 * t + 3 * k + 2] = p.W[v + 2] - cc[2]; }
      p.n = nt * 3; p.gl = g; p.vao = g.createVertexArray(); g.bindVertexArray(p.vao);
      p.vb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, p.vb); g.bufferData(g.ARRAY_BUFFER, F, g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 3, g.FLOAT, false, 0, 0);
      p.nb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, p.nb); g.bufferData(g.ARRAY_BUFFER, p.NN, g.STATIC_DRAW); g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 3, g.FLOAT, false, 0, 0);
    }
    g.bindVertexArray(null);
  }
  // GPU buffers stay with their prepared body (see v6PrepCached / v6FreeGL), so nothing is released after a preview
  function v6Release(G, sc6) { }
  // projected extents (mm, relative to the scene centre) of some bodies along r / u
  function v6Ranges(preps, c, r, u) {
    let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity;
    for (const p of preps) for (let i = 0; i < p.W.length; i += 3) {
      const x = p.W[i] - c[0], y = p.W[i + 1] - c[1], z = p.W[i + 2] - c[2], a = x * r[0] + y * r[1] + z * r[2], b = x * u[0] + y * u[1] + z * u[2];
      if (a < r0) r0 = a; if (a > r1) r1 = a; if (b < u0) u0 = b; if (b > u1) u1 = b;
    }
    return [r0, r1, u0, u1];
  }

  // the GPU pictures of one view, drawn in one pass (multiple render targets): depth (packed in RGBA), colour, and when
  // asked the body numbers and normals; returns raw depth (top-down, 0..1), base colour picture (top-down RGBA), body
  // numbers per pixel (preview highlight) and, for the effects, the body-number / normal pictures left on the GPU
  // cut (section views): { z: depth of the cutting plane (mm along d from the scene centre), sp / w: hatch line spacing /
  // width (px) } -> E.cut = 1 where the picture shows a cut face
  function v6Raster(G, preps, vw, vh, r, u, d, box, d0, d1, light, colOf, idm, keep, cut) {
    const g = G.g, U = G.U, made = [];
    const tx = function () { const t = v6FxTex(g, vw, vh, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, null); made.push(t); return t; };
    const fb = g.createFramebuffer(), db = g.createRenderbuffer(), tD = tx(), tC = tx(), tI = idm || (keep && keep.id) ? tx() : null, tN = keep && keep.n ? tx() : null;
    g.bindFramebuffer(g.FRAMEBUFFER, fb);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tD, 0); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT1, g.TEXTURE_2D, tC, 0);
    if (tI) g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT2, g.TEXTURE_2D, tI, 0);
    if (tN) g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT3, g.TEXTURE_2D, tN, 0);
    g.bindRenderbuffer(g.RENDERBUFFER, db); g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, vw, vh);
    g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, db);
    g.drawBuffers([g.COLOR_ATTACHMENT0, g.COLOR_ATTACHMENT1, tI ? g.COLOR_ATTACHMENT2 : g.NONE, tN ? g.COLOR_ATTACHMENT3 : g.NONE]);
    g.viewport(0, 0, vw, vh); g.useProgram(G.p); g.enable(g.DEPTH_TEST); g.disable(g.CULL_FACE); g.disable(g.SCISSOR_TEST); g.disable(g.BLEND);
    g.clearBufferfv(g.COLOR, 0, [1, 1, 1, 1]); g.clearBufferfv(g.COLOR, 1, [1, 1, 1, 0]);
    if (tI) g.clearBufferfv(g.COLOR, 2, [0, 0, 0, 0]);
    if (tN) g.clearBufferfv(g.COLOR, 3, [0, 0, 0, 0]);
    g.clearBufferfv(g.DEPTH, 0, [1]);
    g.uniform3fv(U.uR, r); g.uniform3fv(U.uU, u); g.uniform3fv(U.uD, d); g.uniform4fv(U.uBox, box); g.uniform2fv(U.uZ, [d0, d1 - d0]); g.uniform1i(U.uLight, light);
    g.uniform4fv(U.uCut, cut ? [1, cut.z, Math.max(2, cut.sp), Math.max(1, cut.w)] : [0, 0, 1, 1]);
    preps.forEach(function (p, i) {
      const k = i + 1;
      g.uniform3fv(U.uC, colOf(p)); g.uniform2fv(U.uId, [(k & 255) / 255, ((k >> 8) & 255) / 255]);
      g.uniform3fv(U.uO, p.off); g.bindVertexArray(p.vao); g.drawArrays(g.TRIANGLES, 0, p.n);
    });
    g.bindVertexArray(null);
    const px = new Uint8Array(vw * vh * 4);
    g.readBuffer(g.COLOR_ATTACHMENT0); g.readPixels(0, 0, vw, vh, g.RGBA, g.UNSIGNED_BYTE, px);
    const raw = new Float32Array(vw * vh), cm = cut ? new Uint8Array(vw * vh) : null;
    for (let y = 0; y < vh; y++) { const ro = (vh - 1 - y) * vw * 4, wo = y * vw; for (let x = 0; x < vw; x++) { const k = ro + 4 * x; raw[wo + x] = (px[k] * 65536 + px[k + 1] * 256 + px[k + 2]) / 16777215; if (cm && px[k + 3] < 200) cm[wo + x] = 1; } }
    const base = new Uint8ClampedArray(vw * vh * 4);
    g.readBuffer(g.COLOR_ATTACHMENT1); g.readPixels(0, 0, vw, vh, g.RGBA, g.UNSIGNED_BYTE, px);
    for (let y = 0; y < vh; y++) { const ro = (vh - 1 - y) * vw * 4; base.set(px.subarray(ro, ro + 4 * vw), y * vw * 4); }
    // preview: which body each pixel shows, so a body picked in a list lights up without a new render (v6HlMask)
    let ids = null;
    if (idm) {
      g.readBuffer(g.COLOR_ATTACHMENT2); g.readPixels(0, 0, vw, vh, g.RGBA, g.UNSIGNED_BYTE, px);
      ids = new Uint16Array(vw * vh);
      for (let y = 0; y < vh; y++) { const ro = (vh - 1 - y) * vw * 4, wo = y * vw; for (let x = 0; x < vw; x++) { const k = ro + 4 * x; ids[wo + x] = px[k] | (px[k + 1] << 8); } }
    }
    g.readBuffer(g.COLOR_ATTACHMENT0);
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.deleteFramebuffer(fb); g.deleteRenderbuffer(db);
    g.deleteTexture(tD); g.deleteTexture(tC);
    const E = { raw: raw, base: base, ids: ids, tId: keep && keep.id ? tI : null, tN: tN, tex: [], cut: cm };
    if (tI && !E.tId) g.deleteTexture(tI); else if (tI) E.tex.push(tI);
    if (tN) E.tex.push(tN);
    return E;
  }
  function v6VcFree(E) {
    if (!E) return;
    if (E.g && !E.g.isContextLost()) for (const t of E.tex) E.g.deleteTexture(t);
    E.tex = []; E.tId = E.tN = null;
  }
  // a view no longer on the sheet (or all, when the drawing or its bodies changed)
  function v6VcDrop(keepSlots) {
    for (const [k, E] of V6S.vc) if (!keepSlots || !keepSlots.has(k)) { v6VcFree(E); V6S.vc.delete(k); }
    for (const k of Array.from(V6S.vg.keys())) if (!keepSlots || !keepSlots.has(k)) V6S.vg.delete(k);
  }

  // ---------- one picture of some bodies along dirs {r,u,d} (model space), at `sc` px per mm times `ss`
  // returns {cv, ss, pad, w, h, rc, uc}: w, h = picture size in px at sc, (rc, uc) = its centre in mm from the scene centre
  function v6View(G, sc6, preps, D, sc, ss, lwPx, o) {
    const g = G.g, U = G.U, r = D.r, u = D.u, d = D.d;
    // size, depth range and extreme points of the view: kept with the view's slot while bodies, direction and size stay
    const gk = o.slot ? [preps.map(function (p) { return p.pid + ':' + p.off.join(','); }).join(';'), r.join(), u.join(), d.join(), sc, ss, lwPx, G.max, sc6.ctr.join(), o.win ? o.win.join() : ''].join('|') : null;
    const gc = gk && V6S.vg.get(o.slot);
    const GV = gc && gc.gk === gk ? gc : (function () {
      // o.win: only this window of the view (mm from the scene centre along r / u: crop and detail views)
      const rg = o.win ? o.win.slice() : v6Ranges(preps, sc6.ctr, r, u);
      const er = Math.max(rg[1] - rg[0], 1e-6), eu = Math.max(rg[3] - rg[2], 1e-6);
      let s2 = ss, vw, vh, pad;
      for (;;) {
        pad = Math.ceil(lwPx * s2) + 3; if (o.slot) pad = 8 * Math.ceil(pad / 8);   // preview: a thicker line keeps the pictures
        vw = Math.max(2, Math.ceil(er * sc * s2) + 2 * pad); vh = Math.max(2, Math.ceil(eu * sc * s2) + 2 * pad);
        if ((vw <= G.max && vh <= G.max && vw * vh <= V6_MAXVIEW) || s2 <= 1) break;
        s2 = Math.max(1, s2 - 1);
      }
      if (vw > G.max || vh > G.max || vw * vh > V6_MAXVIEW) throw new Error(L('Hình chiếu quá lớn cho card đồ hoạ: giảm DPI, khổ giấy hoặc tỉ lệ', 'View too large for the graphics card: lower the DPI, paper or scale'));
      const S2 = sc * s2;
      let d0 = Infinity, d1 = -Infinity;
      for (const p of preps) for (let i = 0; i < p.W.length; i += 3) { const z = (p.W[i] - sc6.ctr[0]) * d[0] + (p.W[i + 1] - sc6.ctr[1]) * d[1] + (p.W[i + 2] - sc6.ctr[2]) * d[2]; if (z < d0) d0 = z; if (z > d1) d1 = z; }
      const dz = Math.max(d1 - d0, 1e-6); d0 -= 0.01 * dz; d1 += 0.01 * dz;
      const R0 = rg[0] - pad / S2, U0 = rg[2] - pad / S2, box = [R0, U0, vw / S2, vh / S2];
      // extreme points of the bodies in this view (image px): the overall dimensions start their extension lines there.
      // L / R: lowest and highest image y of the points on the left / right extreme, T / B: smallest and largest x on the
      // top / bottom extreme
      const xp = (function () {
        const c = sc6.ctr; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const p of preps) for (let i = 0; i < p.W.length; i += 3) {
          const x = p.W[i] - c[0], y = p.W[i + 1] - c[1], z = p.W[i + 2] - c[2];
          const qx = (x * r[0] + y * r[1] + z * r[2] - R0) * S2, qy = vh - (x * u[0] + y * u[1] + z * u[2] - U0) * S2;
          if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
        }
        const t = 0.002 * Math.max(x1 - x0, y1 - y0) + 0.3, X = { x0: x0, x1: x1, y0: y0, y1: y1, L: [Infinity, -Infinity], R: [Infinity, -Infinity], T: [Infinity, -Infinity], B: [Infinity, -Infinity] };
        const mm = function (a, v) { if (v < a[0]) a[0] = v; if (v > a[1]) a[1] = v; };
        for (const p of preps) for (let i = 0; i < p.W.length; i += 3) {
          const x = p.W[i] - c[0], y = p.W[i + 1] - c[1], z = p.W[i + 2] - c[2];
          const qx = (x * r[0] + y * r[1] + z * r[2] - R0) * S2, qy = vh - (x * u[0] + y * u[1] + z * u[2] - U0) * S2;
          if (qx <= x0 + t) mm(X.L, qy); if (qx >= x1 - t) mm(X.R, qy); if (qy <= y0 + t) mm(X.T, qx); if (qy >= y1 - t) mm(X.B, qx);
        }
        return isFinite(x0) ? X : null;
      })();
      return { gk: gk, rg: rg, er: er, eu: eu, s2: s2, vw: vw, vh: vh, pad: pad, S2: S2, d0: d0, d1: d1, R0: R0, U0: U0, box: box, xp: xp };
    })();
    if (gk) V6S.vg.set(o.slot, GV);
    const rg = GV.rg, er = GV.er, eu = GV.eu, s2 = GV.s2, vw = GV.vw, vh = GV.vh, pad = GV.pad, S2 = GV.S2, d0 = GV.d0, d1 = GV.d1, R0 = GV.R0, U0 = GV.U0, box = GV.box, xp = GV.xp;
    // one pass over the geometry draws four pictures at once (depth, colour, body number, normal); the preview keeps
    // the pictures of each view (V6S.vc, by slot) and only redraws what a changed setting needs: the GPU pictures when
    // the bodies, direction or size changed, the effects when an effect setting changed, the lines when a line setting did
    const light = o.col === 'white' ? 2 : o.light === 'studio' ? 1 : 0, fxOn = !!(o.fx && v6FxOn(o.fx));
    const needN = fxOn && (o.fx.ss > 0 || o.fx.cs > 0), needT = fxOn && !!o.fx.id && preps.length > 1, needId = !!o.idm || needT;
    const colOf = function (p) { return o.col === 'white' ? [1, 1, 1] : o.col === 'one' ? o.one : p.color; };
    // section view: the cutting plane at depth o.clip (mm along d), hatch lines o.hpx px apart on paper
    const cut = o.clip !== undefined && o.clip !== null ? { z: o.clip, sp: (o.hpx || 12) * s2, w: Math.max(1, 0.6 * lwPx * s2) } : null;
    const rk = [preps.map(function (p) { return p.pid + ':' + p.off.join(',') + ':' + colOf(p).join(','); }).join(';'), r.join(), u.join(), d.join(), S2, vw, vh, R0, U0, d0, d1, light, !!o.idm, needT, needN, cut ? [cut.z, cut.sp, cut.w].join(',') : ''].join('|');
    let E = o.slot ? V6S.vc.get(o.slot) : null;
    if (E && (E.rk !== rk || E.g !== g)) { v6VcFree(E); E = null; }
    if (!E) {
      E = v6Raster(G, preps, vw, vh, r, u, d, box, d0, d1, light, colOf, o.idm, needT || needN ? { id: needT, n: needN } : null, cut);
      E.rk = rk; E.g = g;
      if (o.slot) V6S.vc.set(o.slot, E);
    }
    const raw = E.raw, ids = E.ids;
    // effects (Effects tab) on the depth / colour / body-number / normal pictures
    const fk = fxOn ? JSON.stringify(o.fx) + '|' + (o.ppk || 1) * s2 + '|' + S2 : '';
    if (E.fk !== fk || !E.fxd) {
      let fd = E.base;
      if (fxOn) {
        const fo = v6Fx(G, { vw: vw, vh: vh, raw: raw, rgba: new Uint8Array(E.base.buffer), dr: d1 - d0, S2: S2, ppx: (o.ppk || 1) * s2, tId: E.tId, tN: E.tN, nb: preps.length }, o.fx);
        if (fo) fd = new Uint8ClampedArray(fo.buffer);
      }
      E.fk = fk; E.fxd = fd; E.ek = null; E.out = null;
    }
    if (!o.slot) v6VcFree(E);
    const ek = [o.edge, o.col === 'white', !!o.snap, !!o.vec, !!o.hidden, lwPx * s2, o.slot ? preps.map(function (p) { return p.b.uid; }).join() : '', cut ? cut.z : ''].join('|');
    if (E.out && E.ek === ek) return E.out;
    const fill = new ImageData(E.fxd, vw, vh);
    const cv = document.createElement('canvas'); cv.width = vw; cv.height = vh;
    const c2 = cv.getContext('2d'); c2.putImageData(fill, 0, 0);
    const map = { R0: R0, U0: U0, S2: S2, vh: vh, ctr: sc6.ctr, D: D, ids: ids, uids: ids ? preps.map(function (p) { return p.b.uid; }) : null };
    let vec = null, snaps = null;
    if (o.edge || o.col === 'white' || o.snap) {
      // farthest depth of the 3x3 neighbourhood: an edge is hidden only when everything around it is in front
      const tmp = new Float32Array(vw * vh), dep = new Float32Array(vw * vh);
      for (let y = 0; y < vh; y++) for (let x = 0; x < vw; x++) { const i = y * vw + x; let m = raw[i]; if (x > 0 && raw[i - 1] > m) m = raw[i - 1]; if (x < vw - 1 && raw[i + 1] > m) m = raw[i + 1]; tmp[i] = m; }
      for (let y = 0; y < vh; y++) for (let x = 0; x < vw; x++) { const i = y * vw + x; let m = tmp[i]; if (y > 0 && tmp[i - vw] > m) m = tmp[i - vw]; if (y < vh - 1 && tmp[i + vw] > m) m = tmp[i + vw]; dep[i] = m; }
      const vis = new Path2D(), hid = new Path2D(), tol = 1.5e-3, c = sc6.ctr, VL = [], HL = [];
      const zc = cut ? (cut.z - d0) / (d1 - d0) - 1e-4 : -Infinity;      // section: nothing in front of the cutting plane
      // window views: nothing outside the picture (crop) or outside its circle (detail)
      const wr = o.win ? (Math.min(vw, vh) - 2 * pad) / 2 : 0, out = function (x, y) { return o.win && (x < pad - 1 || y < pad - 1 || x > vw - pad + 1 || y > vh - pad + 1 || (o.wcirc && Math.hypot(x - vw / 2, y - vh / 2) > wr + 1)); };
      let cur = null;
      const proj = function (W, i) { const x = W[3 * i] - c[0], y = W[3 * i + 1] - c[1], z = W[3 * i + 2] - c[2]; return [(x * r[0] + y * r[1] + z * r[2] - R0) * S2, vh - (x * u[0] + y * u[1] + z * u[2] - U0) * S2, (x * d[0] + y * d[1] + z * d[2] - d0) / (d1 - d0)]; };
      const seg = function (A, B) {
        const n2 = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 0.75));
        if (A[2] < zc && B[2] < zc) return;
        let state = -1;
        for (let i = 0; i <= n2; i++) {
          const t = i / n2, x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, z = A[2] + (B[2] - A[2]) * t, ix = Math.floor(x), iy = Math.floor(y);
          // 1 = seen, 0 = hidden, 2 = cut away (section view)
          const on = z < zc || out(x, y) ? 2 : ix < 0 || iy < 0 || ix >= vw || iy >= vh || dep[iy * vw + ix] >= z - tol ? 1 : 0;
          if (on !== state) {
            if (state === 0 || state === 1) { (state ? vis : hid).lineTo(x, y); if (cur) cur.push(x, y); }
            cur = null;
            if (on !== 2) { (on ? vis : hid).moveTo(x, y); if (o.vec) { cur = [x, y]; (on ? VL : HL).push(cur); } }
            state = on;
          }
          if (i === n2 && state !== 2) { (state ? vis : hid).lineTo(x, y); if (cur) cur.push(x, y); }
        }
        cur = null;
      };
      const seen = o.snap ? new Set() : null;
      snaps = o.snap ? [] : null;
      // edge ends seen from this side: the points a dimension can be picked on
      const snap = function (p, i) {
        const k = p.b.id + ':' + i; if (seen.has(k)) return; seen.add(k);
        const q = proj(p.W, i), ix = Math.floor(q[0]), iy = Math.floor(q[1]);
        if (q[2] < zc) return;
        if (out(q[0], q[1])) return;
        if (ix >= 0 && iy >= 0 && ix < vw && iy < vh && dep[iy * vw + ix] < q[2] - 4 * tol) return;
        snaps.push({ x: q[0], y: q[1], b: p.b.id, i: i });
      };
      const drawE = o.edge || o.col === 'white';
      for (const p of preps) {
        for (let k = 0; k < p.fixed.length; k += 2) { const ea = p.fixed[k], eb = p.fixed[k + 1]; if (drawE) seg(proj(p.W, ea), proj(p.W, eb)); if (seen) { snap(p, ea); snap(p, eb); } }
        const N = p.N;
        for (let k = 0; k < p.sil.length; k += 4) {
          const ea = p.sil[k], eb = p.sil[k + 1], t1 = p.sil[k + 2], t2 = p.sil[k + 3];
          const a = N[3 * t1] * d[0] + N[3 * t1 + 1] * d[1] + N[3 * t1 + 2] * d[2], b2 = N[3 * t2] * d[0] + N[3 * t2 + 1] * d[1] + N[3 * t2 + 2] * d[2];
          if (a * b2 < 0 || (a === 0) !== (b2 === 0)) { if (drawE) seg(proj(p.W, ea), proj(p.W, eb)); if (seen) { snap(p, ea); snap(p, eb); } }
        }
      }
      const lw = lwPx * s2;
      if (E.cut) v6CutLine(c2, E.cut, vw, vh, lw);
      if (drawE && o.vec) vec = { vis: VL, hid: o.hidden ? HL : [], lw: lw };
      else if (drawE) {
        c2.lineCap = 'round'; c2.lineJoin = 'round';
        if (o.hidden) { c2.save(); c2.strokeStyle = '#7d7d7d'; c2.lineWidth = Math.max(1, lw * 0.6); c2.setLineDash([4 * lw, 3 * lw]); c2.stroke(hid); c2.restore(); }
        c2.strokeStyle = '#111111'; c2.lineWidth = lw; c2.stroke(vis);
      }
    }
    const out = { cv: cv, ss: s2, pad: pad, w: er * sc, h: eu * sc, rc: (rg[0] + rg[1]) / 2, uc: (rg[2] + rg[3]) / 2, map: map, vec: vec, snaps: snaps, xp: xp };
    if (o.slot) { E.ek = ek; E.out = out; }
    return out;
  }

  // section view: the outline of the cut faces (border pixels of the cut mask), drawn as thick as the edges
  function v6CutLine(c2, m, vw, vh, lw) {
    const P = new Path2D(), h = Math.max(1, lw) / 2;
    for (let y = 0; y < vh; y++) for (let x = 0; x < vw; x++) {
      const i = y * vw + x; if (!m[i]) continue;
      if (x > 0 && y > 0 && x < vw - 1 && y < vh - 1 && m[i - 1] && m[i + 1] && m[i - vw] && m[i + vw]) continue;
      P.rect(x + 0.5 - h, y + 0.5 - h, 2 * h, 2 * h);
    }
    c2.save(); c2.fillStyle = '#111111'; c2.fill(P); c2.restore();
  }
  // ---------- section views (6 Views): V6S.secs['6v'] = [{ id, n: letter, view: parent view, ax: 'v' | 'h' (cut line
  // vertical / horizontal on the parent), c: where the line cuts (mm from the scene centre along the parent's r / u),
  // sd: 'l' | 'r' | 't' | 'b' = the side of the parent the section view sits on (it looks from there, third angle like
  // the other views), p: its centre along the sheet (fraction of W for l / r, of H for t / b) }]
  // The section view is aligned with its parent: same height (l / r) or same column (t / b), and moves only along that line.
  function v6Sec(id) { return (V6S.secs['6v'] || []).find(function (x) { return x.id === id; }); }
  function v6SecDirs(sec) {
    const P = v6Dirs(V6_VIEWS[sec.view]);
    const d = sec.sd === 'l' ? P.r : sec.sd === 'r' ? V.mul(P.r, -1) : sec.sd === 't' ? V.mul(P.u, -1) : P.u;
    const u = sec.sd === 't' ? P.d : sec.sd === 'b' ? V.mul(P.d, -1) : P.u;
    const ax = sec.ax === 'v' ? P.r : P.u;
    return { r: V.cross(d, u), u: u, d: d, z: sec.c * V.dot(ax, d) };
  }
  function v6SecDir(sd) { return sd === 'l' ? [1, 0] : sd === 'r' ? [-1, 0] : sd === 't' ? [0, 1] : [0, -1]; }      // looking direction on the sheet
  function v6SecName(sec) { return L('MẶT CẮT ', 'SECTION ') + sec.n + '-' + sec.n; }
  // next free letter (I and O are skipped, as on drawings)
  function v6SecLetter() {
    const used = new Set((V6S.secs['6v'] || []).concat(V6S.xvs['6v'] || []).map(function (x) { return x.n; }));
    for (const ch of 'ABCDEFGHJKLMNPQRSTUVWXYZ') if (!used.has(ch)) return ch;
    return 'S' + ((V6S.secs['6v'] || []).length + 1);
  }
  // the section views on the sheet (next to their parents) and their cutting lines on the parents: chain line, thick
  // ends, arrows looking the way the section looks, the letter at each arrow; "SECTION A-A" under the section view
  function v6SecPut(c2, o, R, frames, hits, put, W, H, font, lw, fnt) {
    const tw = Math.max(1, lw * 0.55);
    for (const sec of (V6S.secs['6v'] || [])) {
      const pv = R.views[sec.view], fp = frames[sec.view]; if (!pv || !fp || !pv.map) continue;
      const v = R.secs && R.secs[sec.id], cl = v6SecLine(sec, pv, fp, font);
      if (v) {
        const f = sec.ax === 'v' ? put(v, sec.p * W, fp.y + fp.h / 2) : put(v, fp.x + fp.w / 2, sec.p * H);
        frames['s:' + sec.id] = f; hits.push({ kind: 'sec', id: sec.id, n: 's:' + sec.id, r: f });
        c2.save(); c2.fillStyle = '#111'; c2.font = fnt; c2.textAlign = 'center'; c2.textBaseline = 'top';
        c2.fillText(v6SecName(sec), f.x + f.w / 2, f.y + f.h + 0.8 * font); c2.restore();
      }
      // cutting line
      const dv = v6SecDir(sec.sd), a = cl[0], b = cl[1], ux = b[0] - a[0], uy = b[1] - a[1], ul = Math.hypot(ux, uy) || 1, ex = ux / ul, ey = uy / ul, te = Math.min(font, ul / 4);
      c2.save(); c2.strokeStyle = c2.fillStyle = '#111'; c2.lineCap = 'butt';
      c2.lineWidth = tw; c2.setLineDash([1.6 * font, 0.35 * font, 0.25 * font, 0.35 * font]);
      c2.beginPath(); c2.moveTo(a[0], a[1]); c2.lineTo(b[0], b[1]); c2.stroke(); c2.setLineDash([]);
      c2.lineWidth = Math.max(1.5, lw * 1.6); c2.beginPath(); c2.moveTo(a[0], a[1]); c2.lineTo(a[0] + ex * te, a[1] + ey * te); c2.moveTo(b[0], b[1]); c2.lineTo(b[0] - ex * te, b[1] - ey * te); c2.stroke();
      c2.font = v6Font(font * 1.25, true); c2.textAlign = 'center'; c2.textBaseline = 'middle';
      for (const q of [a, b]) {
        const al = 1.8 * font, hx = q[0] + dv[0] * al, hy = q[1] + dv[1] * al, hl = font * 0.9, hw = hl * 0.32;
        c2.lineWidth = tw; c2.beginPath(); c2.moveTo(q[0], q[1]); c2.lineTo(hx, hy); c2.stroke();
        c2.beginPath(); c2.moveTo(hx, hy); c2.lineTo(hx - dv[0] * hl - dv[1] * hw, hy - dv[1] * hl + dv[0] * hw); c2.lineTo(hx - dv[0] * hl + dv[1] * hw, hy - dv[1] * hl - dv[0] * hw); c2.closePath(); c2.fill();
        // the letter beside the arrow, on the outer side of the line end
        const sx = q === a ? -ex : ex, sy = q === a ? -ey : ey;
        c2.fillText(sec.n, q[0] + dv[0] * al * 0.55 + sx * 0.9 * font, q[1] + dv[1] * al * 0.55 + sy * 0.9 * font);
      }
      c2.restore();
      const m = 0.6 * font, x0 = Math.min(a[0], b[0]) - m, y0 = Math.min(a[1], b[1]) - m;
      hits.push({ kind: 'cut', id: sec.id, r: { x: x0, y: y0, w: Math.max(a[0], b[0]) + m - x0, h: Math.max(a[1], b[1]) + m - y0 } });
    }
  }
  // section tool on screen: the picked point, the cutting line it gives and a dashed box where the section view goes
  function v6SecGhost(c2, q, u) {
    const st = V6S.sct, pt = st.a || st.hov; if (!pt || !q.frames) return;
    const f = q.frames[pt.view]; if (!f) return;
    c2.save(); c2.strokeStyle = c2.fillStyle = '#2f8cff'; c2.lineWidth = 1.5 * u;
    c2.beginPath(); c2.arc(pt.x, pt.y, 5 * u, 0, Math.PI * 2); if (st.a) c2.fill(); c2.stroke();
    const pl = st.a ? st.pl : null, m = 12 * u;
    c2.setLineDash([8 * u, 4 * u]); c2.beginPath();
    if (!pl || pl.ax === 'v') { c2.moveTo(pt.x, f.y - m); c2.lineTo(pt.x, f.y + f.h + m); }
    if (!pl || pl.ax === 'h') { c2.moveTo(f.x - m, pt.y); c2.lineTo(f.x + f.w + m, pt.y); }
    c2.stroke();
    if (pl) {
      const W2 = q.o.W * q.k, H2 = q.o.H * q.k, cx = pl.ax === 'v' ? pl.p * W2 : f.x + f.w / 2, cy = pl.ax === 'v' ? f.y + f.h / 2 : pl.p * H2;
      const w = pl.w || f.w, h = pl.h || f.h;
      c2.strokeRect(cx - w / 2, cy - h / 2, w, h);
      c2.setLineDash([]); c2.font = Math.round(14 * u) + 'px sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.fillText(v6SecLetter() + '-' + v6SecLetter(), cx, cy);
    }
    c2.restore();
  }
  // the cutting line of a section on its parent view (sheet px): from beyond one side of the picture to the other
  function v6SecLine(sec, pv, fp, font) {
    const m = 0.9 * font, P = v6RuToSheet(pv, fp, sec.ax === 'v' ? sec.c : 0, sec.ax === 'v' ? 0 : sec.c);
    return sec.ax === 'v' ? [[P.x, fp.y - m], [P.x, fp.y + fp.h + m]] : [[fp.x - m, P.y], [fp.x + fp.w + m, P.y]];
  }
  // a view of the sheet by name: the six views, or a section view 's:<id>'
  function v6VOf(R, n) { const p = String(n).slice(0, 2); return R.views[n] || (p === 's:' && R.secs ? R.secs[n.slice(2)] : null) || (p === 'x:' && R.xvs ? R.xvs[n.slice(2)] : null) || null; }
  // ---------- layout (full-size sheet px; positions are fractions of the sheet, item centres)
  function v6Names(o) { return o.exp ? [] : V6_ORDER.filter(function (n) { return o.views[n]; }); }
  const V6_COL = { left: 0, front: 1, top: 1, bottom: 1, right: 2, back: 3 }, V6_ROW = { top: 0, bottom: 2, front: 1, left: 1, right: 1, back: 1 };
  function v6Metrics(o) { const ppmm = o.dpi / 25.4; return { ppmm: ppmm, font: Math.max(8, o.fs * ppmm), lw: Math.max(1, o.lw * ppmm) }; }
  // default 6-view layout; also the fitting scale when sc is not given
  function v6Auto(o, ext, sc) {
    const names = v6Names(o), M = v6Metrics(o), W = o.W, H = o.H;
    const colW = [ext[1], ext[0], ext[1], ext[0]], rowH = [ext[1], ext[2], ext[1]];
    const cols = [0, 1, 2, 3].filter(function (c) { return names.some(function (n) { return V6_COL[n] === c; }); });
    const rows = [0, 1, 2].filter(function (r) { return names.some(function (n) { return V6_ROW[n] === r; }); });
    const gap = Math.max(0.045 * Math.min(W, H), (o.dim ? 6 : 2) * M.font), margin = Math.max(0.04 * Math.min(W, H), (o.dim ? 4 : 1.5) * M.font);
    const rgap = rows.slice(1).map(function (r) { return gap + (o.lbl ? 1.4 * M.font : 0) + (o.dim && r === 2 && rows.indexOf(1) >= 0 ? 3.2 * M.font : 0); });
    const gapsH = rgap.reduce(function (s, v) { return s + v; }, 0), top = o.lbl ? 1.4 * M.font : 0;
    const sumW = cols.reduce(function (s, c) { return s + colW[c]; }, 0) || 1, sumH = rows.reduce(function (s, r) { return s + rowH[r]; }, 0) || 1;
    if (!sc) sc = Math.max(1e-6, Math.min((W - 2 * margin - gap * (cols.length - 1)) / sumW, (H - 2 * margin - gapsH - top - (o.scn ? 2 * M.font : 0)) / sumH)) * o.zoom;
    const usedW = sumW * sc + gap * (cols.length - 1), usedH = sumH * sc + gapsH + top;
    const cx = {}, cy = {};
    let x = (W - usedW) / 2; for (const c of cols) { cx[c] = x + colW[c] * sc / 2; x += colW[c] * sc + gap; }
    let y = (H - usedH) / 2 + top; rows.forEach(function (r, i) { cy[r] = y + rowH[r] * sc / 2; y += rowH[r] * sc + (rgap[i] || 0); });
    const f = function (c) { return cx[c] !== undefined ? cx[c] / W : 0.5; }, g = function (r) { return cy[r] !== undefined ? cy[r] / H : 0.5; };
    return { sc: sc, pos: { front: [f(1), g(1)], left: f(0), right: f(2), back: f(3), top: g(0), bottom: g(2) } };
  }
  // views stay on their projection lines: Left / Right / Back share the Front's height, Top / Bottom its column
  function v6Centre(pos, n) {
    const F = pos.front;
    if (n === 'front') return F.slice();
    if (n === 'left' || n === 'right' || n === 'back') return [pos[n], F[1]];
    return [F[0], pos[n]];
  }
  function v6Ratio(sc, o) {
    const r = sc / (o.dpi / 25.4), t = function (v) { return (Math.round(v * 100) / 100).toString(); };
    return r >= 1 ? t(r) + ':1' : '1:' + t(1 / r);
  }
  // exploded: each part's centre in the iso picture (mm from the assembly centre) after pulling it out from the centre
  // a part turned on its own (V6S.prot[id] = [turn, tilt, roll] in degrees, about the screen's vertical axis, the
  // screen's horizontal axis and the viewing direction, through the part's centre): drawn as if the view turned the
  // other way round it, so the part's own picture is made with these directions
  function v6PartDirs(D, a) {
    if (!a || (!a[0] && !a[1] && !a[2])) return D;
    const rad = Math.PI / 180, rot = function (v, ax, t) {      // v turned by t about the unit axis ax (Rodrigues)
      const c = Math.cos(t), s2 = Math.sin(t), k = V.dot(ax, v), x = V.cross(ax, v);
      return [v[0] * c + x[0] * s2 + ax[0] * k * (1 - c), v[1] * c + x[1] * s2 + ax[1] * k * (1 - c), v[2] * c + x[2] * s2 + ax[2] * k * (1 - c)];
    };
    // the part turns by Q = roll(d) . tilt(r) . turn(u) (screen axes); the view directions turn by Q^-1
    let r = D.r, u = D.u, d = D.d;
    const inv = [[D.d, -a[2]], [D.r, -a[1]], [D.u, -a[0]]];
    for (const q of inv) { const t = q[1] * rad; if (!t) continue; r = rot(r, q[0], t); u = rot(u, q[0], t); d = rot(d, q[0], t); }
    return { r: r, u: u, d: d };
  }
  function v6ExpPlan(o, sc6) {
    const D = v6Dirs(v6IsoSpec(o.az, o.el)), C = sc6.ctr, items = [], G = v6GrpOf(sc6.preps.map(function (p) { return p.b.id; }));
    for (const p of sc6.preps) {
      if (G.hide.has(p.b.id)) continue;
      const Dp = v6PartDirs(D, V6S.prot[p.b.id]), rg = v6Ranges([p], C, Dp.r, Dp.u), mid = V.mul(V.add(p.lo, p.hi), 0.5), sh = V.mul(V.sub(mid, C), o.spread);
      // the part's centre stays where the unturned part has it; its picture is centred on it by the turned extents
      const m0 = V.sub(mid, C), fx = V.dot(m0, D.r) - V.dot(m0, Dp.r), fy = V.dot(m0, D.u) - V.dot(m0, Dp.u);
      items.push({ p: p, id: p.b.id, n: G.n[p.b.id] || 1, D: Dp, w: rg[1] - rg[0], h: rg[3] - rg[2], cx: (rg[0] + rg[1]) / 2 + fx + V.dot(sh, D.r), cy: (rg[2] + rg[3]) / 2 + fy + V.dot(sh, D.u) });
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const it of items) { x0 = Math.min(x0, it.cx - it.w / 2); x1 = Math.max(x1, it.cx + it.w / 2); y0 = Math.min(y0, it.cy - it.h / 2); y1 = Math.max(y1, it.cy + it.h / 2); }
    return { D: D, items: items, bx: (x0 + x1) / 2, by: (y0 + y1) / 2, sw: Math.max(x1 - x0, 1e-6), sh: Math.max(y1 - y0, 1e-6) };
  }
  function v6ScaleOf(o, sc6, plan) {
    if (o.scale > 0) return o.scale * o.dpi / 25.4;
    if (!o.exp) return v6Auto(o, sc6.ext).sc;
    const M = v6Metrics(o), m = Math.max(0.05 * Math.min(o.W, o.H), 2 * M.font), lab = (o.pn ? 1.3 : 0) + (o.pm ? 1.3 : 0);
    return Math.max(1e-6, Math.min((o.W - 2 * m) / plan.sw, (o.H - 2 * m - (lab + 1) * M.font * 1.4) / plan.sh)) * o.zoom;
  }

  // ---------- rendering
  async function v6Render(o, k, ss, quick) {
    if (!o.exp && !v6Names(o).length && !o.iso) throw new Error(L('Chưa chọn view nào', 'No view chosen'));
    // an export shows its progress view by view on the busy box, the preview goes through quick.tick
    if (!quick && busy) { let n = 0; o = Object.assign({}, o); o.step = function (all) { return busyStep(0.05 + 0.75 * Math.min(1, n++ / Math.max(1, all))); }; }
    let sc6 = await v6Scene(o, 0);
    if (quick) await quick.tick();
    let plan = o.exp ? v6ExpPlan(o, sc6) : null;
    const sc = v6ScaleOf(o, sc6, plan);
    if (o.fine && k >= 1 && !quick) { sc6 = await v6Scene(o, sc); if (o.exp) plan = v6ExpPlan(o, sc6); }
    const M = v6Metrics(o), G = v6GL(); v6Upload(G, sc6);
    const out = { sc6: sc6, sc: sc, views: {}, parts: [], plan: plan, isoK: o.isoK };
    const oi = Object.assign({}, o, { idm: !!quick, ppk: M.ppmm * k });      // preview: body-number pixels for the highlight
    // the preview keeps each view's pictures under a slot name and gives the page a moment between views (a newer
    // setting stops this render there: quick.tick throws)
    const at = function (op, slot) { return quick ? Object.assign({}, op, { slot: slot }) : op; }, used = new Set();
    const mark = function (v, slot, ik) { v.sc = sc; v.k = k; v.ik = ik || 0; used.add(slot); return v; };
    try {
      if (o.exp) {
        for (const it of plan.items) {
          if (o.step) await o.step(plan.items.length);
          const sl = 'p:' + it.id;
          out.parts.push(Object.assign(mark(v6View(G, sc6, [it.p], it.D || plan.D, sc * k, ss, M.lw * k, at(oi, sl)), sl), { id: it.id, n: it.n, b: it.p.b, cx: it.cx, cy: it.cy }));
          if (quick) await quick.tick(out);
        }
      } else {
        const ap = v6Auto(o, sc6.ext, sc).pos; out.pos = V6S.pos ? Object.assign({}, ap, V6S.pos) : ap;
        const os = Object.assign({}, oi, { snap: true });
        // the view the eye goes to first (front), then the others; the iso view last
        const names = v6Names(o).slice().sort(function (a, b) { return (a === 'front' ? 0 : 1) - (b === 'front' ? 0 : 1); });
        const nall = names.length + (V6S.secs['6v'] || []).length + (V6S.xvs['6v'] || []).length + (o.iso ? 1 : 0);
        for (const n of names) { if (o.step) await o.step(nall); out.views[n] = mark(v6View(G, sc6, sc6.preps, v6Dirs(V6_VIEWS[n]), sc * k, ss, M.lw * k, at(os, 'v:' + n)), 'v:' + n); if (quick) await quick.tick(out); }
        // section views of the views on the sheet: the bodies beyond the cutting plane, cut faces hatched (2.5 mm apart on paper)
        out.secs = {};
        for (const sec of (V6S.secs['6v'] || [])) {
          if (!out.views[sec.view]) continue;
          if (o.step) await o.step(nall);
          const D = v6SecDirs(sec), sl = 's:' + sec.id;
          out.secs[sec.id] = mark(v6View(G, sc6, sc6.preps, D, sc * k, ss, M.lw * k, at(Object.assign({}, os, { clip: D.z, hpx: 2.5 * M.ppmm * k }), sl)), sl);
          if (quick) await quick.tick(out);
        }
        out.xvs = {};
        for (const xv of (V6S.xvs['6v'] || [])) {
          const J = v6XvJob(xv, out, sc, M, k); if (!J) continue;
          if (o.step) await o.step(nall);
          const sl = 'x:' + xv.id;
          out.xvs[xv.id] = mark(v6View(G, sc6, sc6.preps, J.D, sc * k * J.m, ss, M.lw * k, at(Object.assign({}, os, J.o), sl)), sl);
          if (quick) await quick.tick(out);
        }
        if (o.iso && o.step) await o.step(nall);
        if (o.iso) out.iso = mark(v6View(G, sc6, sc6.preps, v6Dirs(v6IsoSpec(o.az, o.el)), sc * k * o.isoK, ss, M.lw * k * Math.min(1, o.isoK), at(oi, 'iso')), 'iso', o.isoK);
        const v2 = {}; for (const n of v6Names(o)) v2[n] = out.views[n]; out.views = v2;       // keep the usual order
      }
    } finally { v6Release(G, sc6); }
    if (quick) v6VcDrop(used);
    await v6PicsReady();
    if (o.step) await busyStep(0.85);
    return out;
  }
  const V6_STALE = { stale: true };
  const v6Yield = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
  // a sheet made of the newest pictures where there are some and the last preview's pictures elsewhere (scaled by put()
  // in v6Compose when the scale changed): shown at once while a setting is changed and while the new pictures come in
  function v6Mix(R, old, o, k) {
    if (!old || !old.o || old.o.exp !== o.exp || !old.sc6 || !R.sc6) return null;
    const ids = function (sc6) { return sc6.preps.map(function (p) { return p.b.id; }).join(); };
    if (ids(old.sc6) !== ids(R.sc6)) return null;
    const M = Object.assign({}, R, { o: o, k: k, mix: true });
    if (!o.exp) {
      M.views = {};
      for (const n of v6Names(o)) { const v = R.views[n] || old.views[n]; if (v) M.views[n] = v; }
      M.iso = R.iso || (o.iso ? old.iso : null);
      if (!M.iso) delete M.iso;
      M.secs = {};
      for (const sec of (V6S.secs['6v'] || [])) { const v = (R.secs || {})[sec.id] || (old.secs || {})[sec.id]; if (v && M.views[sec.view]) M.secs[sec.id] = v; }
      M.xvs = {};
      for (const xv of (V6S.xvs['6v'] || [])) { const v = (R.xvs || {})[xv.id] || (old.xvs || {})[xv.id]; if (v) M.xvs[xv.id] = v; }
    } else {
      const have = new Map(R.parts.map(function (p) { return [p.id, p]; })), was = new Map((old.parts || []).map(function (p) { return [p.id, p]; }));
      M.parts = [];
      for (const it of (R.plan ? R.plan.items : [])) {
        const p = have.get(it.id) || (was.get(it.id) && Object.assign({}, was.get(it.id), { n: it.n, b: it.p.b, cx: it.cx, cy: it.cy }));
        if (p) M.parts.push(p);
      }
    }
    return M;
  }
  // the sheet for new settings from the last preview's pictures, without any rendering (layout, scale, part places)
  function v6Interim(o) {
    const old = V6S.prev;
    if (!old || !old.sc6 || old.mix === 'err') return null;
    try {
      const sc6 = old.sc6, plan = o.exp ? v6ExpPlan(o, sc6) : null, sc = v6ScaleOf(o, sc6, plan);
      const R = { sc6: sc6, sc: sc, views: {}, parts: [], plan: plan, isoK: o.isoK };
      if (!o.exp) { const ap = v6Auto(o, sc6.ext, sc).pos; R.pos = V6S.pos ? Object.assign({}, ap, V6S.pos) : ap; }
      return v6Mix(R, old, o, old.k);
    } catch (e) { return null; }
  }

  // ---------- the sheet: pictures, dimensions, names, notes, drawn at k x full size; returns hit boxes
  // orange mask of some bodies over a preview picture (uids: list of body ids, or 'all' = every body of the picture),
  // made from its body-number pixels and kept until the next render
  function v6HlMask(v, uids) {
    const M = v.map; if (!M || !M.ids || !uids || !uids.length) return null;
    const ks = new Uint8Array(M.uids.length + 1); let n = 0;
    M.uids.forEach(function (u, i) { if (uids === 'all' || uids.indexOf(u) >= 0) { ks[i + 1] = 1; n++; } });
    if (!n) return null;
    const key = uids === 'all' ? '*' : uids.join(',');
    if (v.hlU === key) return v.hlC;
    const w = v.cv.width, h = v.cv.height, ids = M.ids;
    let cv = null;
    if (ids.length === w * h) {
      const im = new ImageData(w, h), d = im.data; let any = false;
      for (let i = 0; i < ids.length; i++) if (ks[ids[i]]) { const j = 4 * i; d[j] = 255; d[j + 1] = 130; d[j + 2] = 20; d[j + 3] = 150; any = true; }
      if (any) { cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(im, 0, 0); }
    }
    v.hlU = key; v.hlC = cv;
    return cv;
  }
  function v6Font(px, bold) { return (bold ? 'bold ' : '') + Math.round(px) + 'px "Segoe UI", Arial, sans-serif'; }
  const V6_FALL = { 'Times New Roman': 'Times, serif', Georgia: '"Times New Roman", serif', Cambria: '"Times New Roman", serif', 'Courier New': 'Courier, monospace', Consolas: '"Courier New", monospace' };
  function v6NoteFont(n, px) {
    const f = n.font || 'Arial';
    return (n.italic ? 'italic ' : '') + (n.bold ? 'bold ' : '') + Math.round(px) + 'px "' + f + '", ' + (V6_FALL[f] || 'Arial, sans-serif');
  }
  // the sheet's name in a corner of the sheet (Drawing Workspace, common to every sheet): bold / italic, on a dark box
  // with white letters, size in mm on paper; read from the panel at draw time so a change needs no new render
  function v6SheetName(c2, o, M, k, W, H, font) {
    if (!$('v6SnOn').checked || typeof DW === 'undefined' || !DW.doc) return;
    const sh = dwCur(), t = sh && String(sh.snt || sh.name || '').trim(); if (!t) return;
    const pos = $('v6SnPos').value || 'tl', hl = $('v6SnH').checked, px = Math.max(1, v6Num('v6SnS', 6)) * M.ppmm * k;
    const mg = 5 * M.ppmm * k, pad = hl ? 0.35 * px : 0, top = pos[0] === 't', left = pos[1] === 'l';
    c2.save(); c2.setLineDash([]);
    c2.font = v6NoteFont({ font: 'Arial', bold: $('v6SnB').checked, italic: $('v6SnI').checked }, px);
    c2.textBaseline = 'top'; c2.textAlign = 'left';
    const w = c2.measureText(t).width, bw = w + 2 * pad, bh = px * 1.2 + 2 * pad;
    // bottom right: above the scale note
    const yb = !top && !left && o.scn ? Math.min(H - mg, H - 2.6 * font) : H - mg;
    const x0 = left ? mg : W - mg - bw, y0 = top ? mg : yb - bh;
    if (hl) {
      c2.fillStyle = '#111111'; c2.beginPath(); c2.moveTo(x0, y0); c2.lineTo(x0 + bw, y0); c2.lineTo(x0 + bw, y0 + bh); c2.lineTo(x0, y0 + bh); c2.closePath(); c2.fill();
    }
    c2.fillStyle = hl ? '#ffffff' : '#111111';
    c2.fillText(t, x0 + pad, y0 + pad + px * 0.1);
    c2.restore();
  }
  function v6Compose(c2, o, R, k) {
    const W = o.W * k, H = o.H * k, M = v6Metrics(o), font = M.font * k, lw = M.lw * k, hits = [], frames = {};
    c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high';
    // lit orange: on 6 views the body picked in a list; on the exploded sheet every picked part (whole part)
    const pk = R === V6S.prev && o.exp ? v6PSel() : [];
    const put = function (v, cx, cy, f, hu) {
      f = f || 1;
      if (v.sc && v.k) f *= (R.sc * k) / (v.sc * v.k) * (v.ik ? (R.isoK || 1) / v.ik : 1);   // a picture made for another scale
      const w = v.w * f, h = v.h * f, x = cx - w / 2, y = cy - h / 2, pad = v.pad / v.ss * f;
      c2.drawImage(v.cv, x - pad, y - pad, v.cv.width / v.ss * f, v.cv.height / v.ss * f);
      if (R === V6S.prev) {
        const us = hu !== undefined ? hu : V6S.hl ? [V6S.hl] : null;
        const m = us && v6HlMask(v, us); if (m) c2.drawImage(m, x - pad, y - pad, v.cv.width / v.ss * f, v.cv.height / v.ss * f);
      }
      const tr = { x0: x - pad, y0: y - pad, s: f / v.ss };
      if (c2.__rec && v.vec) dwRecEdges(c2, v.vec, tr);
      return { x: x, y: y, w: w, h: h, tr: tr };
    };
    c2.fillStyle = '#111'; c2.strokeStyle = '#111'; c2.setLineDash([]);
    const fnt = v6Font(font, o.fb);
    if (!o.exp) {
      const pos = V6S.pos ? Object.assign({}, R.pos, V6S.pos) : R.pos;
      for (const n of Object.keys(R.views)) { const c = v6Centre(pos, n); frames[n] = put(R.views[n], c[0] * W, c[1] * H); hits.push({ kind: 'view', n: n, r: frames[n] }); }
      v6SecPut(c2, o, R, frames, hits, put, W, H, font, lw, fnt);
      v6XvPut(c2, o, R, frames, hits, put, W, H, font, lw, fnt, k);
      // points a dimension can be picked on (sheet px)
      R.snaps = [];
      for (const n of Object.keys(frames)) {
        const v = v6VOf(R, n); if (!v) continue;
        const tr = frames[n].tr;
        for (const q of (v.snaps || [])) R.snaps.push({ x: tr.x0 + q.x * tr.s, y: tr.y0 + q.y * tr.s, view: n, b: q.b, i: q.i });
      }
      if (R.iso) {
        const ip = V6S.iso || v6IsoDefault(o, R, pos);
        // while its corner is dragged the iso picture is scaled on the fly; the next render redraws it sharp
        const D = V6S.drag, ik = D && D.h.kind === 'isoR' && D.k ? D.k : o.isoK;
        const f = put(R.iso, ip[0] * W, ip[1] * H, ik / (R.isoK || 1)), hs = V6S.hs || 7;
        hits.push({ kind: 'iso', r: f }); frames.iso = f;
        hits.push({ kind: 'isoR', r: { x: f.x + f.w - hs, y: f.y + f.h - hs, w: 2 * hs, h: 2 * hs } });
      }
      const arrow = function (x0, y0, x1, y1) {
        const a = Math.atan2(y1 - y0, x1 - x0), L2 = font * 1.05, wv = L2 * 0.3;
        c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x1 - L2 * Math.cos(a) + wv * Math.sin(a), y1 - L2 * Math.sin(a) - wv * Math.cos(a));
        c2.lineTo(x1 - L2 * Math.cos(a) - wv * Math.sin(a), y1 - L2 * Math.sin(a) + wv * Math.cos(a)); c2.closePath(); c2.fill();
      };
      const dimH = function (x0, x1, yb, yd, v) {
        c2.lineWidth = Math.max(1, lw * 0.55); c2.beginPath();
        c2.moveTo(x0, yb + 0.4 * font); c2.lineTo(x0, yd + 0.5 * font); c2.moveTo(x1, yb + 0.4 * font); c2.lineTo(x1, yd + 0.5 * font);
        c2.moveTo(x0, yd); c2.lineTo(x1, yd); c2.stroke(); arrow(x1, yd, x0, yd); arrow(x0, yd, x1, yd);
        c2.font = fnt; c2.textAlign = 'center'; c2.textBaseline = 'bottom'; c2.fillText(v6Txt(v, o.unit), (x0 + x1) / 2, yd - 0.25 * font);
      };
      const dimV = function (y0, y1, xb, xd, v) {
        c2.lineWidth = Math.max(1, lw * 0.55); c2.beginPath();
        c2.moveTo(xb - 0.4 * font, y0); c2.lineTo(xd - 0.5 * font, y0); c2.moveTo(xb - 0.4 * font, y1); c2.lineTo(xd - 0.5 * font, y1);
        c2.moveTo(xd, y0); c2.lineTo(xd, y1); c2.stroke(); arrow(xd, y1, xd, y0); arrow(xd, y0, xd, y1);
        c2.save(); c2.translate(xd - 0.25 * font, (y0 + y1) / 2); c2.rotate(-Math.PI / 2);
        c2.font = fnt; c2.textAlign = 'center'; c2.textBaseline = 'bottom'; c2.fillText(v6Txt(v, o.unit), 0, 0); c2.restore();
      };
      v6DrawDims(c2, o, R, frames, font, lw, fnt, arrow, hits, W, H);
      const ext = R.sc6.ext;
      if (o.dim) {
        // overall size: length (W), width (D), height (H), each on / off. Extension lines start right at the extreme
        // points of the bodies; the dimension line sits V6S.odo[key] paper mm away from them (drag it to move)
        const pk = M.ppmm * k, offOf = function (key, d0) { const v = V6S.odo && V6S.odo[key]; return v ? v * pk : d0; };
        // text slid along the line: V6S.ods[key] paper mm from the middle (s of v6DimText in sheet px: view = null)
        const slOf = function (key) { return ((V6S.ods || {})[key] || 0) * pk; };
        const gp = 0.15 * font, nx = function (n) { const fr = frames[n], v = R.views[n]; return fr && v && v.xp ? { tr: fr.tr, xp: v.xp } : null; };
        const odH = function (n, key, val) {
          const q = nx(n); if (!q) return;
          const sx = function (x) { return q.tr.x0 + x * q.tr.s; }, sy = function (y) { return q.tr.y0 + y * q.tr.s; };
          const x0 = sx(q.xp.x0), x1 = sx(q.xp.x1), base = sy(q.xp.y1), a = sy(q.xp.L[1]), b = sy(q.xp.R[1]), yd = base + offOf(key, 2.4 * font);
          c2.font = fnt; const tx = v6Txt(val, o.unit), tw = c2.measureText(tx).width, T = v6DimText(null, null, { x: x0, y: yd }, { x: x1, y: yd }, slOf(key), tw, font);
          c2.lineWidth = Math.max(1, lw * 0.55); c2.beginPath();
          c2.moveTo(x0, a + gp); c2.lineTo(x0, yd + 0.5 * font); c2.moveTo(x1, b + gp); c2.lineTo(x1, yd + 0.5 * font);
          c2.moveTo(x0, yd); c2.lineTo(x1, yd); if (T.ext) { c2.moveTo(T.ext[0], T.ext[1]); c2.lineTo(T.ext[2], T.ext[3]); }
          c2.stroke(); arrow(x1, yd, x0, yd); arrow(x0, yd, x1, yd);
          c2.textAlign = 'center'; c2.textBaseline = 'bottom'; c2.fillText(tx, T.x, yd - 0.25 * font);
          const rx = Math.min(x0, T.x - tw / 2), rw = Math.max(x1, T.x + tw / 2) - rx;
          hits.push({ kind: 'odim', key: key, t: 'h', base: base, pk: pk, d0: 2.4 * font, min: 0.8 * font, r: { x: rx, y: yd - 1.4 * font, w: rw, h: 1.9 * font } });
        };
        const odV = function (n, key, val) {
          const q = nx(n); if (!q) return;
          const sx = function (x) { return q.tr.x0 + x * q.tr.s; }, sy = function (y) { return q.tr.y0 + y * q.tr.s; };
          const y0 = sy(q.xp.y0), y1 = sy(q.xp.y1), base = sx(q.xp.x0), a = sx(q.xp.T[0]), b = sx(q.xp.B[0]), xd = base - offOf(key, 1.6 * font);
          c2.font = fnt; const tx = v6Txt(val, o.unit), tw = c2.measureText(tx).width, T = v6DimText(null, null, { x: xd, y: y0 }, { x: xd, y: y1 }, slOf(key), tw, font);
          c2.lineWidth = Math.max(1, lw * 0.55); c2.beginPath();
          c2.moveTo(a - gp, y0); c2.lineTo(xd - 0.5 * font, y0); c2.moveTo(b - gp, y1); c2.lineTo(xd - 0.5 * font, y1);
          c2.moveTo(xd, y0); c2.lineTo(xd, y1); if (T.ext) { c2.moveTo(T.ext[0], T.ext[1]); c2.lineTo(T.ext[2], T.ext[3]); }
          c2.stroke(); arrow(xd, y1, xd, y0); arrow(xd, y0, xd, y1);
          c2.save(); c2.translate(xd - 0.25 * font, T.y); c2.rotate(-Math.PI / 2);
          c2.textAlign = 'center'; c2.textBaseline = 'bottom'; c2.fillText(tx, 0, 0); c2.restore();
          const ry = Math.min(y0, T.y - tw / 2), rh = Math.max(y1, T.y + tw / 2) - ry;
          hits.push({ kind: 'odim', key: key, t: 'v', base: base, pk: pk, d0: 1.6 * font, min: 0.8 * font, r: { x: xd - 1.4 * font, y: ry, w: 1.9 * font, h: rh } });
        };
        const fx = ['front', 'back', 'top', 'bottom'].find(function (n) { return frames[n]; });
        if (o.dimW && fx) odH(fx, 'W', ext[0]);
        const fy = ['right', 'left'].find(function (n) { return frames[n]; });
        if (o.dimD) { if (fy) odH(fy, 'D', ext[1]); else if (frames.top) odV('top', 'D', ext[1]); }
        const fz = ['right', 'front', 'left', 'back'].find(function (n) { return frames[n]; });
        if (o.dimH && fz) odV(fz, 'H', ext[2]);
      }
      if (o.lbl) {
        c2.font = fnt; c2.textAlign = 'center'; c2.textBaseline = 'bottom';
        for (const n of Object.keys(frames)) { const f = frames[n]; c2.fillText(n === 'iso' ? 'ISO' : L(V6_VIEWS[n].vi, V6_VIEWS[n].en), f.x + f.w / 2, f.y - 0.6 * font); }
      }
    } else {
      const P = R.plan, sc = R.sc * k;
      for (const pt of R.parts) {
        const off = V6S.off[pt.id] || [0, 0];
        const cx = W / 2 + (pt.cx - P.bx) * sc + off[0] * W, cy = H / 2 - (pt.cy - P.by) * sc + off[1] * H;
        const f = put(pt, cx, cy, undefined, pk.indexOf(pt.id) >= 0 ? 'all' : null); hits.push({ kind: 'part', id: pt.id, r: f });
        const lines = [];
        if (o.pn) lines.push([pt.b.name + (pt.n > 1 ? '  x' + pt.n : ''), true]);
        if (o.pm) { const m = v6Mat(pt.b), g = v6Mass(pt.b); if (m || g) lines.push([[m, g].filter(Boolean).join('  ·  '), false]); }
        // the label sits under the part, moved by V6S.loff[id] (fraction of the sheet) when dragged; away from the part a
        // thin leader line runs from the label to the part's picture
        const lo = (V6S.loff || {})[pt.id] || [0, 0], lx = cx + lo[0] * W, ly0 = f.y + f.h + 0.4 * font + lo[1] * H;
        let y = ly0 + 0.1 * font, wmax = 0;
        c2.textAlign = 'center'; c2.textBaseline = 'top';
        for (const ln of lines) {
          c2.font = v6Font(ln[1] ? font : font * 0.88, ln[1] ? true : o.fb); c2.fillStyle = ln[1] ? '#111' : '#444';
          c2.fillText(ln[0], lx, y); wmax = Math.max(wmax, c2.measureText(ln[0]).width); y += (ln[1] ? font : font * 0.88) * 1.3;
        }
        c2.fillStyle = '#111';
        if (lines.length) {
          const lb = { x: lx - wmax / 2 - 3, y: ly0, w: wmax + 6, h: y - ly0 };
          if (lo[0] || lo[1]) v6LabelLeader(c2, lb, f, font, lw);
          hits.push({ kind: 'label', id: pt.id, r: lb });
        }
      }
      // total mass per material, one line each; the box's lower right corner sits at V6S.tot (bottom right by default)
      const tl = v6Totals(R.sc6.preps.map(function (p) { return p.b; }));
      if (o.tot && tl.length) {
        c2.font = fnt; c2.textAlign = 'left'; c2.textBaseline = 'top'; c2.fillStyle = '#111';
        const lh = font * 1.35, wm = Math.max.apply(null, tl.map(function (t) { return c2.measureText(t).width; })), hh = tl.length * lh - (lh - font);
        const tp = V6S.tot || [(W - 1.5 * font) / W, (H - 1.2 * font - (o.scn ? 1.7 * font : 0)) / H];
        const x0 = tp[0] * W - wm, y0 = tp[1] * H - hh;
        tl.forEach(function (t, i) { c2.fillText(t, x0, y0 + i * lh); });
        R.totPos = tp.slice();
        hits.push({ kind: 'tot', r: { x: x0 - 3, y: y0 - 3, w: wm + 6, h: hh + 6 } });
      }
    }
    R.frames = frames;
    if (o.scn) {
      c2.font = fnt; c2.textAlign = 'right'; c2.textBaseline = 'bottom';
      c2.fillText(L('Tỉ lệ ', 'Scale ') + v6Ratio(R.sc, o) + '    ' + L('Đơn vị: mm (in)', 'Units: mm (in)'), W - 1.5 * font, H - 1.2 * font);
    }
    v6SheetName(c2, o, M, k, W, H, font);
    v6PicsDraw(c2, W, H, hits);
    // notes
    for (const n of V6S.notes[V6S.mode]) {
      const px = n.size * M.ppmm * k, ls = n.text.split('\n'), col = n.color || '#111111', al = n.align || 'left';
      c2.font = v6NoteFont(n, px); c2.textAlign = 'left'; c2.textBaseline = 'top'; c2.fillStyle = col;
      const ws = ls.map(function (t) { return c2.measureText(t).width; }), wm = Math.max.apply(null, [0].concat(ws));
      ls.forEach(function (t, i) {
        const x = n.x * W + (al === 'center' ? (wm - ws[i]) / 2 : al === 'right' ? wm - ws[i] : 0), y = n.y * H + i * px * 1.25;
        c2.fillText(t, x, y);
        if (n.under && t.trim()) { c2.strokeStyle = col; c2.lineWidth = Math.max(1, px * 0.06); c2.setLineDash([]); c2.beginPath(); c2.moveTo(x, y + px * 1.02); c2.lineTo(x + ws[i], y + px * 1.02); c2.stroke(); }
      });
      c2.fillStyle = '#111'; c2.strokeStyle = '#111';
      const nb = { x: n.x * W - 3, y: n.y * H - 3, w: wm + 6, h: ls.length * px * 1.25 + 6 };
      if (n.ld && n.ld.length) v6LeadDraw(c2, n, nb, px, M.lw * k, W, H, hits);
      hits.push({ kind: 'note', id: n.id, r: nb });
    }
    // frames around groups of parts, the group name over the top left corner
    for (const f of (V6S.rects[V6S.mode] || [])) {
      const x = f.x * W, y = f.y * H, w = f.w * W, h = f.h * H, col = f.color || '#e53935', lw = Math.max(1, (f.lw || 0.5) * M.ppmm * k), fp = (f.ts || 5) * M.ppmm * k;
      c2.save(); c2.strokeStyle = col; c2.lineWidth = lw; c2.setLineDash([]); c2.lineJoin = 'miter';
      c2.beginPath(); c2.moveTo(x, y); c2.lineTo(x + w, y); c2.lineTo(x + w, y + h); c2.lineTo(x, y + h); c2.closePath(); c2.stroke();
      let tb = null;
      if (f.title) {
        c2.font = v6Font(fp, true); c2.fillStyle = col; c2.textAlign = 'left';
        const T = v6RectTitle(f, x, y, w, h, lw, fp, c2.measureText(f.title).width);
        c2.textBaseline = T.base; c2.fillText(f.title, T.x, T.y); tb = T.box;
      }
      c2.restore();
      const m = Math.max(lw, 3), hs = V6S.hs || 7;
      hits.push({ kind: 'rect', id: f.id, r: { x: x - m, y: y - m, w: w + 2 * m, h: 2 * m } }, { kind: 'rect', id: f.id, r: { x: x - m, y: y + h - m, w: w + 2 * m, h: 2 * m } },
        { kind: 'rect', id: f.id, r: { x: x - m, y: y - m, w: 2 * m, h: h + 2 * m } }, { kind: 'rect', id: f.id, r: { x: x + w - m, y: y - m, w: 2 * m, h: h + 2 * m } });
      if (tb) hits.push({ kind: 'rect', id: f.id, title: true, r: tb });
      hits.push({ kind: 'rectR', id: f.id, r: { x: x + w - hs, y: y + h - hs, w: 2 * hs, h: 2 * hs } });
    }
    return hits;
  }
  // ---------- dimensions picked on a view: each end is a vertex of a body (stable body id + point in the body's own
  // frame), found again in the geometry the sheet is drawn from; when that vertex is gone the dimension is marked lost
  // dim = { id, view, a: {uid, L}, b: {uid, L}, t: 'h' | 'v' | 'a', o: place of the dimension line (mm in the view), la }
  function v6DimVert(p, L) {
    const key = L.join(',');
    if (!p._dv) p._dv = new Map();
    if (p._dv.has(key)) return p._dv.get(key);
    const P = p.P, n = P.length / 3, diag = Math.hypot(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1], p.hi[2] - p.lo[2]) || 1, tol = Math.pow(2e-4 * diag, 2) + 1e-12;
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) { const dx = P[3 * i] - L[0], dy = P[3 * i + 1] - L[1], dz = P[3 * i + 2] - L[2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; best = i; } }
    const r = bd <= tol ? best : -1; p._dv.set(key, r); return r;
  }
  function v6RuToSheet(v, fr, r, u) { const m = v.map; return { x: fr.tr.x0 + (r - m.R0) * m.S2 * fr.tr.s, y: fr.tr.y0 + (m.vh - (u - m.U0) * m.S2) * fr.tr.s, r: r, u: u }; }
  function v6SheetToRu(v, fr, x, y) { const m = v.map, px = (x - fr.tr.x0) / fr.tr.s, py = (y - fr.tr.y0) / fr.tr.s; return { r: px / m.S2 + m.R0, u: (m.vh - py) / m.S2 + m.U0 }; }
  function v6DimLoc(R, frames, n, ref) {
    const v = v6VOf(R, n), fr = frames[n]; if (!v || !fr || !ref || !v.map) return null;
    const id = dwIdOf(ref.uid), p = R.sc6.preps.find(function (q) { return q.b.id === id; }); if (!p) return null;
    const i = v6DimVert(p, ref.L); if (i < 0) return null;
    const m = v.map, c = m.ctr, D = m.D, x = p.W[3 * i] - c[0], y = p.W[3 * i + 1] - c[1], z = p.W[3 * i + 2] - c[2];
    return v6RuToSheet(v, fr, x * D.r[0] + y * D.r[1] + z * D.r[2], x * D.u[0] + y * D.u[1] + z * D.u[2]);
  }
  // is the reference still a vertex of the body as it is in the model now (no drawing needed)
  function v6RefValid(ref) {
    const b = S.bodies.find(function (x) { return x.uid === ref.uid; }); if (!b) return false;
    const P = b.geo.positions; let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], bd = Infinity;
    for (let i = 0; i < P.length; i += 3) {
      for (let k = 0; k < 3; k++) { if (P[i + k] < lo[k]) lo[k] = P[i + k]; if (P[i + k] > hi[k]) hi[k] = P[i + k]; }
      const dx = P[i] - ref.L[0], dy = P[i + 1] - ref.L[1], dz = P[i + 2] - ref.L[2], d = dx * dx + dy * dy + dz * dz; if (d < bd) bd = d;
    }
    const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
    return bd <= Math.pow(2e-4 * diag, 2) + 1e-12;
  }
  // where the dimension line runs and what it measures (mm), from its two ends on the sheet
  function v6DimGeom(v, fr, dm, A, B) {
    if (dm.t === 'h') return { val: Math.abs(A.r - B.r), P1: v6RuToSheet(v, fr, A.r, dm.o), P2: v6RuToSheet(v, fr, B.r, dm.o) };
    if (dm.t === 'v') return { val: Math.abs(A.u - B.u), P1: v6RuToSheet(v, fr, dm.o, A.u), P2: v6RuToSheet(v, fr, dm.o, B.u) };
    const dr = B.r - A.r, du = B.u - A.u, l = Math.hypot(dr, du) || 1, nr = -du / l, nu = dr / l;
    return { val: l, P1: v6RuToSheet(v, fr, A.r + nr * dm.o, A.u + nu * dm.o), P2: v6RuToSheet(v, fr, B.r + nr * dm.o, B.u + nu * dm.o) };
  }
  // where the text of a dimension sits: its centre (x, y), its angle and, when it was slid past an arrow, the piece of
  // line that runs on to it. s = offset along P1 -> P2 from the middle, mm in the view (v, fr: the view and its frame)
  function v6DimText(v, fr, P1, P2, s, tw, font) {
    const dx = P2.x - P1.x, dy = P2.y - P1.y, l = Math.hypot(dx, dy), ux = l > 1e-6 ? dx / l : 1, uy = l > 1e-6 ? dy / l : 0;
    const off = (s || 0) * (v && v.map ? v.map.S2 * fr.tr.s : 1), x = (P1.x + P2.x) / 2 + ux * off, y = (P1.y + P2.y) / 2 + uy * off;
    let ang = Math.atan2(dy, dx); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    const out = Math.abs(off) + tw / 2 > l / 2 + 0.2 * font;
    let ext = null;
    if (out) { const sg = off >= 0 ? 1 : -1, e0 = sg * l / 2, e1 = sg * (Math.abs(off) + tw / 2 + 0.3 * font), mx = (P1.x + P2.x) / 2, my = (P1.y + P2.y) / 2; ext = [mx + ux * e0, my + uy * e0, mx + ux * e1, my + uy * e1]; }
    return { x: x, y: y, ang: ang, ext: ext };
  }
  function v6DrawDims(c2, o, R, frames, font, lw, fnt, arrow, hits, W, H) {
    const list = (V6S.dims['6v'] || []).slice(), lost = [];
    if (V6S.dt && V6S.dt.tmp) list.push(V6S.dt.tmp);
    for (const dm of list) {
      const v = v6VOf(R, dm.view), fr = frames[dm.view]; if (!v || !fr) continue;
      const A = v6DimLoc(R, frames, dm.view, dm.a), B = v6DimLoc(R, frames, dm.view, dm.b), tmp = V6S.dt && dm === V6S.dt.tmp;
      c2.save(); c2.lineWidth = Math.max(1, lw * 0.55); c2.font = fnt; c2.textAlign = 'center'; c2.textBaseline = 'bottom';
      if (!A || !B) {
        // reference lost: never shown as if it were still right
        lost.push(dm.id);
        const la = dm.la || [0.5, 0.5, 0.55, 0.5], x1 = la[0] * W, y1 = la[1] * H, x2 = la[2] * W, y2 = la[3] * H;
        c2.strokeStyle = c2.fillStyle = '#d32f2f'; c2.setLineDash([lw * 3, lw * 2]);
        c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x2, y2); c2.stroke(); c2.setLineDash([]);
        c2.fillText('? ' + L('mất tham chiếu', 'reference lost'), (x1 + x2) / 2, (y1 + y2) / 2 - 0.3 * font);
        hits.push({ kind: 'dim', id: dm.id, lost: true, r: { x: Math.min(x1, x2) - font, y: Math.min(y1, y2) - 1.4 * font, w: Math.abs(x2 - x1) + 2 * font, h: Math.abs(y2 - y1) + 1.8 * font } });
        c2.restore(); continue;
      }
      const g = v6DimGeom(v, fr, dm, A, B), P1 = g.P1, P2 = g.P2;
      if (!tmp) { const r5 = function (x) { return Math.round(x * 1e5) / 1e5; }; dm.la = [r5(P1.x / W), r5(P1.y / H), r5(P2.x / W), r5(P2.y / H)]; }
      c2.strokeStyle = c2.fillStyle = tmp ? '#2f8cff' : '#111';
      const ext = function (S0, E) {
        const dx = E.x - S0.x, dy = E.y - S0.y, l = Math.hypot(dx, dy); if (l < 1e-6) return;
        const g0 = Math.min(0.4 * font, l * 0.3), ux = dx / l, uy = dy / l;
        c2.moveTo(S0.x + ux * g0, S0.y + uy * g0); c2.lineTo(E.x + ux * 0.5 * font, E.y + uy * 0.5 * font);
      };
      // the text slides along the dimension line (dm.s, mm in the view from the middle); outside the arrows the line
      // runs on to the text
      const txt = v6Txt(g.val, o.unit), tw = c2.measureText(txt).width, T = v6DimText(v, fr, P1, P2, dm.s, tw, font);
      c2.beginPath(); ext(A, P1); ext(B, P2); c2.moveTo(P1.x, P1.y); c2.lineTo(P2.x, P2.y);
      if (T.ext) { c2.moveTo(T.ext[0], T.ext[1]); c2.lineTo(T.ext[2], T.ext[3]); }
      c2.stroke();
      if (Math.hypot(P2.x - P1.x, P2.y - P1.y) > 1e-6) { arrow(P2.x, P2.y, P1.x, P1.y); arrow(P1.x, P1.y, P2.x, P2.y); }
      const mx = T.x, my = T.y;
      c2.translate(mx, my); c2.rotate(T.ang); c2.fillText(txt, 0, -0.25 * font);
      c2.restore();
      if (!tmp) {
        const hw = Math.abs(Math.cos(T.ang)) * tw / 2 + Math.abs(Math.sin(T.ang)) * 1.3 * font, hh = Math.abs(Math.sin(T.ang)) * tw / 2 + Math.abs(Math.cos(T.ang)) * 1.3 * font;
        const xs = [A.x, B.x, P1.x, P2.x, mx - hw, mx + hw], ys = [A.y, B.y, P1.y, P2.y, my - hh, my + hh];
        const x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
        hits.push({ kind: 'dim', id: dm.id, r: { x: x0, y: y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0 }, P1: P1, P2: P2 });
      }
    }
    R.lostDims = lost;
  }
  function v6DimVal(id) {
    const R = V6S.prev, dm = v6Dim(id); if (!R || !dm || !R.frames) return null;
    const A = v6DimLoc(R, R.frames, dm.view, dm.a), B = v6DimLoc(R, R.frames, dm.view, dm.b); if (!A || !B) return null;
    return v6DimGeom(v6VOf(R, dm.view), R.frames[dm.view], dm, A, B).val;
  }
  function v6Dim(id) { return (V6S.dims['6v'] || []).find(function (d) { return d.id === id; }); }
  // dimension tool: pick two points on one view, then place the line (its direction picks horizontal / vertical / aligned)
  function v6DimTool(on) {
    V6S.dt = on ? { a: null, b: null, view: null, hov: null, tmp: null, redo: null } : null;
    V6S.dsel = null;
    if (on && V6S.mode !== '6v') { V6S.dt = null; flash(L('Kích thước ghi trên các view của tab 6 Views', 'Dimensions go on the views of the 6 Views tab')); }
    $('v6Prev').style.cursor = V6S.dt ? 'crosshair' : 'default';
    v6Paint();
    if (typeof dwSyncRibbon === 'function') dwSyncRibbon();
  }
  function v6DimRef(q) {
    const p = V6S.prev.sc6.preps.find(function (x) { return x.b.id === q.b; }); if (!p) return null;
    return { uid: dwUidOf(q.b), L: [p.P[3 * q.i], p.P[3 * q.i + 1], p.P[3 * q.i + 2]] };
  }
  function v6DimPlace(t) {
    const dt = V6S.dt, R = V6S.prev, fr = R.frames[dt.view], v = v6VOf(R, dt.view);
    const A = v6DimLoc(R, R.frames, dt.view, dt.a), B = v6DimLoc(R, R.frames, dt.view, dt.b); if (!A || !B) return null;
    const M = v6SheetToRu(v, fr, t.x, t.y), r0 = Math.min(A.r, B.r), r1 = Math.max(A.r, B.r), u0 = Math.min(A.u, B.u), u1 = Math.max(A.u, B.u);
    const oU = M.u > u1 ? M.u - u1 : M.u < u0 ? u0 - M.u : 0, oR = M.r > r1 ? M.r - r1 : M.r < r0 ? r0 - M.r : 0;
    const dm = { id: dt.redo || 0, view: dt.view, a: dt.a, b: dt.b };
    if (oU > 0 && (oR === 0 || oU >= oR)) { dm.t = 'h'; dm.o = M.u; }
    else if (oR > 0) { dm.t = 'v'; dm.o = M.r; }
    else { const dr = B.r - A.r, du = B.u - A.u, l = Math.hypot(dr, du) || 1; dm.t = 'a'; dm.o = ((M.r - A.r) * -du + (M.u - A.u) * dr) / l; }
    return dm;
  }
  function v6DimSnap(t) {
    const R = V6S.prev, Ly = V6S.lay; if (!R || !R.snaps || !Ly) return null;
    const lim = 10 * Ly.dpr / Ly.s; let best = null, bd = lim * lim;
    for (const q of R.snaps) { if (V6S.dt && V6S.dt.a && q.view !== V6S.dt.view) continue; const d = (q.x - t.x) * (q.x - t.x) + (q.y - t.y) * (q.y - t.y); if (d < bd) { bd = d; best = q; } }
    return best;
  }
  function v6DimClick(t) {
    const dt = V6S.dt, q = dt.hov;
    if (!dt.a) { if (q) { dt.a = v6DimRef(q); dt.view = q.view; dt.ap = q; } }
    else if (!dt.b) { if (q && !(q.b === dt.ap.b && q.i === dt.ap.i)) { dt.b = v6DimRef(q); dt.tmp = v6DimPlace(t); } }
    else {
      const dm = v6DimPlace(t);
      if (dm) {
        if (dt.redo) { const old = v6Dim(dt.redo); Object.assign(old, dm, { id: dt.redo }); delete old.la; V6S.dt = null; $('v6Prev').style.cursor = 'default'; }
        else { dm.id = V6S.seq++; V6S.dims['6v'].push(dm); V6S.dt = { a: null, b: null, view: null, hov: null, tmp: null, redo: null }; }
        V6S.dsel = dm.id;
      }
    }
    v6Paint();
    if (typeof dwSyncRibbon === 'function') dwSyncRibbon();
  }
  function v6DelDim(id) { const L2 = V6S.dims['6v'], d = v6Dim(id || V6S.dsel); if (d) L2.splice(L2.indexOf(d), 1); V6S.dsel = null; v6Paint(); }
  // section tool (like Onshape): click a point on a view = where the cut goes; then move the mouse beside the view and click
  // where the section view goes: left / right of it = vertical cut (aligned horizontally), above / below = horizontal cut
  // (aligned vertically). Esc / right-click to stop
  function v6SecTool(on) {
    V6S.sct = on ? { a: null, hov: null, pl: null } : null;
    if (on && V6S.mode !== '6v') { V6S.sct = null; flash(L('Mặt cắt dùng trên các view của bản vẽ 6 Views', 'Section views go on the views of a 6 Views sheet')); }
    if (V6S.sct) { V6S.dt = null; V6S.rt = null; V6S.dsel = null; }
    $('v6Prev').style.cursor = V6S.sct ? 'crosshair' : 'default';
    v6Paint();
    if (typeof dwSyncRibbon === 'function') dwSyncRibbon();
  }
  // the point picked on a view: a vertex near the mouse (10 screen px) or the mouse itself
  function v6SecPoint(t) {
    const R = V6S.prev, Ly = V6S.lay; if (!R || !R.frames || !Ly) return null;
    // the view under the mouse, even below a dimension or a cutting line drawn over it
    let n = t.h && t.h.kind === 'view' ? t.h.n : null;
    if (!n) for (const h of (R.hits || [])) if (h.kind === 'view' && t.x >= h.r.x && t.x <= h.r.x + h.r.w && t.y >= h.r.y && t.y <= h.r.y + h.r.h) { n = h.n; break; }
    if (!n || !R.views[n] || !R.frames[n]) return null;
    const lim = 10 * Ly.dpr / Ly.s; let x = t.x, y = t.y, bd = lim * lim;
    for (const q of (R.snaps || [])) { if (q.view !== n) continue; const d = (q.x - t.x) * (q.x - t.x) + (q.y - t.y) * (q.y - t.y); if (d < bd) { bd = d; x = q.x; y = q.y; } }
    return { view: n, x: x, y: y, ru: v6SheetToRu(R.views[n], R.frames[n], x, y) };
  }
  // where the section view would go for the mouse at t (null while the mouse is over the parent view)
  function v6SecPlan(t) {
    const st = V6S.sct, R = V6S.prev; if (!st || !st.a || !R || !R.frames[st.a.view]) return null;
    const f = R.frames[st.a.view], ox = t.x < f.x ? f.x - t.x : t.x > f.x + f.w ? t.x - f.x - f.w : 0, oy = t.y < f.y ? f.y - t.y : t.y > f.y + f.h ? t.y - f.y - f.h : 0;
    if (!ox && !oy) return null;
    const pl = ox >= oy ? { ax: 'v', sd: t.x < f.x ? 'l' : 'r', p: t.x / V6S.lay.W } : { ax: 'h', sd: t.y < f.y ? 't' : 'b', p: t.y / V6S.lay.H };
    // size of the section view on the sheet (for the box shown while placing it), worked out once per side
    const key = st.a.view + pl.sd;
    if (!st.sz || st.sz.k !== key) {
      const D = v6SecDirs({ view: st.a.view, ax: pl.ax, sd: pl.sd, c: 0 }), rg = v6Ranges(R.sc6.preps, R.sc6.ctr, D.r, D.u), s2 = R.sc * R.k;
      st.sz = { k: key, w: (rg[1] - rg[0]) * s2, h: (rg[3] - rg[2]) * s2 };
    }
    pl.w = st.sz.w; pl.h = st.sz.h;
    return pl;
  }
  function v6SecClick(t) {
    const st = V6S.sct;
    if (!st.a) { const q = v6SecPoint(t); if (q) st.a = q; else flash(L('Bấm vào một hình chiếu để đặt đường cắt', 'Click a view to place the cutting line')); v6Paint(); return; }
    const pl = v6SecPlan(t); if (!pl) return;
    const sec = { id: V6S.seq++, n: v6SecLetter(), view: st.a.view, ax: pl.ax, c: Math.round((pl.ax === 'v' ? st.a.ru.r : st.a.ru.u) * 1000) / 1000, sd: pl.sd, p: pl.p };
    (V6S.secs['6v'] || (V6S.secs['6v'] = [])).push(sec);
    V6S.sct = null; V6S.vsel = 's:' + sec.id; $('v6Prev').style.cursor = 'default';
    v6Preview();
    if (typeof dwSyncRibbon === 'function') dwSyncRibbon();
    if (typeof dwRefresh === 'function') dwRefresh(true);
  }
  // look the other way (the cut stays, the section view moves to the other side of its parent)
  function v6SecFlip(id) {
    const sc = v6Sec(id), R = V6S.prev; if (!sc) return;
    const f = R && R.frames && R.frames[sc.view], o = { l: 'r', r: 'l', t: 'b', b: 't' };
    sc.sd = o[sc.sd];
    if (f) { if (sc.ax === 'v') sc.p = (2 * (f.x + f.w / 2) - sc.p * V6S.lay.W) / V6S.lay.W; else sc.p = (2 * (f.y + f.h / 2) - sc.p * V6S.lay.H) / V6S.lay.H; }
    v6Preview();
  }
  // one view at a time: delete it, or send it back to its automatic place
  function v6DelView(n) {
    if (String(n).slice(0, 2) === 'x:') {
      const id = +n.slice(2), L2 = V6S.xvs['6v'] || [], xv = v6Xv(id); if (xv) L2.splice(L2.indexOf(xv), 1);
      // details of this view go with it
      V6S.xvs['6v'] = L2.filter(function (x) { return x.par !== n; });
      V6S.dims['6v'] = (V6S.dims['6v'] || []).filter(function (d) { return d.view !== n; });
      V6S.vsel = null; v6Preview(); if (typeof dwRefresh === 'function') dwRefresh(true); return;
    }
    if (String(n).slice(0, 2) === 's:') {
      const L2 = V6S.secs['6v'] || [], sc = v6Sec(+n.slice(2)); if (sc) L2.splice(L2.indexOf(sc), 1);
      V6S.dims['6v'] = (V6S.dims['6v'] || []).filter(function (d) { return d.view !== n; });
      V6S.vsel = null; v6Preview(); if (typeof dwRefresh === 'function') dwRefresh(true); return;
    }
    if (n === 'iso') { $('v6Iso').checked = false; $('v6Iso').dispatchEvent(new Event('change', { bubbles: true })); }
    else { const c = document.querySelector('.v6v[data-v=' + n + ']'); if (c) { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); } }
    V6S.vsel = null; v6Preview();
  }
  function v6ViewAuto(n) {
    if (String(n).slice(0, 2) === 'x:') return;
    // a section view: back beside its parent, a gap of 4 text heights away
    if (String(n).slice(0, 2) === 's:') {
      const sc = v6Sec(+n.slice(2)), R = V6S.prev, f = sc && R && R.frames && R.frames[sc.view], g = R && R.frames && R.frames[n]; if (!f || !g) return;
      const gap = 4 * v6Metrics(R.o).font * R.k;
      if (sc.ax === 'v') sc.p = (sc.sd === 'l' ? f.x - gap - g.w / 2 : f.x + f.w + gap + g.w / 2) / V6S.lay.W;
      else sc.p = (sc.sd === 't' ? f.y - gap - g.h / 2 : f.y + f.h + gap + g.h / 2) / V6S.lay.H;
      v6Paint(); return;
    }
    if (n === 'iso') V6S.iso = null; else if (V6S.pos) delete V6S.pos[n]; v6Preview(); }
  // Auto Arrange (6 views): the views keep their size and stay on their projection lines; columns and rows are
  // spread so the gaps between them equal the gaps to the sheet border. Each box includes its view name and the
  // overall dimensions drawn beside it; the scale note at the bottom counts as the border. The iso picture takes the
  // free cell that leaves the widest gaps (top right first).
  function v6AutoEven() {
    const R = V6S.prev; if (!R || !R.frames || !R.o || R.o.exp) return false;
    const o = R.o, k = R.k || 1, F = R.frames, M = v6Metrics(o), f = M.font, W = o.W, H = o.H;
    const names = Object.keys(R.views).filter(function (n) { return F[n]; }), iso = !!(R.iso && F.iso);
    if (!names.length && !iso) return false;
    const fx = ['front', 'back', 'top', 'bottom'].find(function (n) { return F[n] && R.views[n]; });
    const fy = ['right', 'left'].find(function (n) { return F[n] && R.views[n]; });
    const fz = ['right', 'front', 'left', 'back'].find(function (n) { return F[n] && R.views[n]; });
    // box of an item around its picture centre: half sizes l, r, u, d (sheet px at full size)
    const box = function (n) {
      const w = F[n].w / k, h = F[n].h / k, b = { l: w / 2, r: w / 2, u: h / 2, d: h / 2 };
      if (o.lbl) b.u += 1.7 * f;
      if (o.dim && n !== 'iso') {
        if (n === fx || n === fy) b.d += 3 * f;
        if (n === fz || (!fy && n === 'top')) b.l += 2.7 * f;
      }
      return b;
    };
    const items = names.map(function (n) { return { n: n, c: V6_COL[n], r: V6_ROW[n], b: box(n) }; });
    const avH = H - (o.scn ? 2.6 * f : 0);
    const plan = function (list) {
      const cols = {}, rows = {};
      for (const it of list) {
        const c = cols[it.c] || (cols[it.c] = { l: 0, r: 0 }), r = rows[it.r] || (rows[it.r] = { u: 0, d: 0 });
        c.l = Math.max(c.l, it.b.l); c.r = Math.max(c.r, it.b.r); r.u = Math.max(r.u, it.b.u); r.d = Math.max(r.d, it.b.d);
      }
      const ck = Object.keys(cols).map(Number).sort(function (a, b) { return a - b; }), rk = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
      const sw = ck.reduce(function (s, c) { return s + cols[c].l + cols[c].r; }, 0), sh = rk.reduce(function (s, r) { return s + rows[r].u + rows[r].d; }, 0);
      const gx = (W - sw) / (ck.length + 1), gy = (avH - sh) / (rk.length + 1), cx = {}, cy = {};
      let x = gx; for (const c of ck) { cx[c] = x + cols[c].l; x += cols[c].l + cols[c].r + gx; }
      let y = gy; for (const r of rk) { cy[r] = y + rows[r].u; y += rows[r].u + rows[r].d + gy; }
      return { cx: cx, cy: cy, gx: gx, gy: gy };
    };
    let best = null;
    if (iso) {
      const used = {}; for (const it of items) used[it.r + ',' + it.c] = 1;
      const maxC = items.reduce(function (m, it) { return Math.max(m, it.c); }, -1);
      const cand = [[0, 2], [0, 3], [2, 2], [2, 3], [0, 0], [2, 0]];
      if (!items.some(function (it) { return it.r !== 1; })) cand.push([1, maxC + 1]);
      if (!items.length) cand.push([1, 1]);
      cand.forEach(function (rc, i) {
        if (used[rc[0] + ',' + rc[1]]) return;
        const it = { n: 'iso', c: rc[1], r: rc[0], b: box('iso') }, p = plan(items.concat([it])), sc = Math.min(p.gx, p.gy) - i * 1e-3 * Math.min(W, H);
        if (!best || sc > best.sc) best = { sc: sc, p: p, it: it };
      });
    }
    const p = best ? best.p : plan(items), fr = function (c, r) { return [(p.cx[c] !== undefined ? p.cx[c] : W / 2) / W, (p.cy[r] !== undefined ? p.cy[r] : avH / 2) / H]; };
    const ctr = fr(1, 1);
    V6S.pos = { front: ctr, left: fr(0, 1)[0], right: fr(2, 1)[0], back: fr(3, 1)[0], top: fr(1, 0)[1], bottom: fr(1, 2)[1] };
    V6S.iso = best ? fr(best.it.c, best.it.r) : null;
    return true;
  }
  // Auto Arrange (exploded): every part (with its name / material lines) keeps its size and is laid out in rows (height
  // order top to bottom, left to right inside a row) so the gaps in a row equal the gaps to the sides of its area and
  // the gaps between rows equal those to the top / bottom. The number of rows is the one that leaves the widest gaps.
  // Frames: a part inside or over a frame is laid out inside that frame; the other parts go into the largest free area
  // of the sheet that touches no frame (nor the totals box / scale note), so nothing lands on a frame.
  function v6Rows(list, A) {
    const W = A.x1 - A.x0, H = A.y1 - A.y0, byY = list.slice().sort(function (a, b) { return a.cy - b.cy || a.cx - b.cx; });
    const totW = list.reduce(function (s2, it) { return s2 + it.w; }, 0);
    let best = null;
    for (let nr = 1; nr <= list.length; nr++) {
      const rows = []; let cur = [], done = 0;
      for (let i = 0; i < byY.length; i++) {
        cur.push(byY[i]); done += byY[i].w;
        const left = byY.length - i - 1, need = nr - rows.length - 1;
        if (need > 0 && (left === need || done >= totW * (rows.length + 1) / nr)) { rows.push(cur); cur = []; }
      }
      if (cur.length) rows.push(cur);
      const rh = rows.map(function (r) { return Math.max.apply(null, r.map(function (it) { return it.h; })); });
      const gy = (H - rh.reduce(function (a, b) { return a + b; }, 0)) / (rows.length + 1);
      const gx = rows.map(function (r) { return (W - r.reduce(function (a, it) { return a + it.w; }, 0)) / (r.length + 1); });
      const sc = Math.min(gy, Math.min.apply(null, gx));
      if (!best || sc > best.sc + 1e-6) best = { sc: sc, rows: rows, rh: rh, gy: gy, gx: gx };
    }
    const out = [];
    let y = A.y0 + best.gy;
    best.rows.forEach(function (r, i) {
      r.sort(function (a, b) { return a.cx - b.cx; });
      let x = A.x0 + best.gx[i];
      for (const it of r) { out.push({ it: it, cx: x + it.w / 2, cy: y + best.rh[i] / 2 }); x += it.w + best.gx[i]; }
      y += best.rh[i] + best.gy;
    });
    return { sc: best.sc, out: out };
  }
  function v6AutoExp() {
    const R = V6S.prev; if (!R || !R.hits || !R.o || !R.o.exp) return false;
    const o = R.o, k = R.k || 1, M = v6Metrics(o), f = M.font, W = o.W, H = o.H;
    const items = [];
    for (const h of R.hits) {
      if (h.kind !== 'part' && h.kind !== 'label') continue;
      let it = items.find(function (x) { return x.id === h.id; });
      const r = { x0: h.r.x / k, y0: h.r.y / k, x1: (h.r.x + h.r.w) / k, y1: (h.r.y + h.r.h) / k };
      if (!it) { it = { id: h.id, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, pc: null }; items.push(it); }
      else { it.x0 = Math.min(it.x0, r.x0); it.y0 = Math.min(it.y0, r.y0); it.x1 = Math.max(it.x1, r.x1); it.y1 = Math.max(it.y1, r.y1); }
      if (h.kind === 'part') it.pc = [(h.r.x + h.r.w / 2) / k, (h.r.y + h.r.h / 2) / k];
    }
    if (!items.length) return false;
    items.forEach(function (it) { it.w = it.x1 - it.x0; it.h = it.y1 - it.y0; it.cx = (it.x0 + it.x1) / 2; it.cy = (it.y0 + it.y1) / 2; });
    // frames (full-size px) and what has to stay free
    const frames = (V6S.rects.exp || []).map(function (fr) {
      const lw = Math.max(1, (fr.lw || 0.5) * M.ppmm), tp = fr.title ? 1.4 * (fr.ts || 5) * M.ppmm : 0, at = fr.tp || 'otl';
      return { id: fr.id, x0: fr.x * W, y0: fr.y * H, x1: (fr.x + fr.w) * W, y1: (fr.y + fr.h) * H, lw: lw, tp: tp, out: at[0] === 'o', top: at[1] === 't', list: [] };
    });
    const out = [], placed = [];
    for (const it of items) {
      let bf = null, ba = 0;
      for (const fr of frames) {
        const a = Math.max(0, Math.min(it.x1, fr.x1) - Math.max(it.x0, fr.x0)) * Math.max(0, Math.min(it.y1, fr.y1) - Math.max(it.y0, fr.y0));
        if (a > ba) { ba = a; bf = fr; }
      }
      if (bf) bf.list.push(it); else out.push(it);
    }
    for (const fr of frames) if (fr.list.length) {
      const ti = fr.out ? 0 : fr.tp;                    // a name inside the frame keeps its strip free
      const r = v6Rows(fr.list, { x0: fr.x0 + fr.lw, y0: fr.y0 + fr.lw + (fr.top ? ti : 0), x1: fr.x1 - fr.lw, y1: fr.y1 - fr.lw - (fr.top ? 0 : ti) });
      r.out.forEach(v6ExpPut);
    }
    if (out.length) {
      const c = 0.6 * f, obs = frames.map(function (fr) { const to = fr.out ? fr.tp : 0; return { x0: fr.x0 - c, y0: fr.y0 - (fr.top ? to : 0) - c, x1: fr.x1 + c, y1: fr.y1 + (fr.top ? 0 : to) + c }; });
      // the total-mass box takes no room here: it goes into a free corner afterwards (below)
      if (o.scn) obs.push({ x0: W * 0.55, y0: H - 2.6 * f, x1: W, y1: H });
      const xs = [0, W], ys = [0, H];
      for (const b of obs) { xs.push(b.x0, b.x1); ys.push(b.y0, b.y1); }
      const ux = Array.from(new Set(xs.map(function (v) { return Math.max(0, Math.min(W, v)); }))).sort(function (a, b) { return a - b; });
      const uy = Array.from(new Set(ys.map(function (v) { return Math.max(0, Math.min(H, v)); }))).sort(function (a, b) { return a - b; });
      const need = out.reduce(function (s2, it) { return s2 + it.w * it.h; }, 0), wMax = Math.max.apply(null, out.map(function (it) { return it.w; })), hMax = Math.max.apply(null, out.map(function (it) { return it.h; }));
      let best = null;
      for (let a = 0; a < ux.length; a++) for (let b = a + 1; b < ux.length; b++) {
        if (ux[b] - ux[a] < wMax) continue;
        for (let p = 0; p < uy.length; p++) for (let q = p + 1; q < uy.length; q++) {
          const A = { x0: ux[a], x1: ux[b], y0: uy[p], y1: uy[q] };
          if (A.y1 - A.y0 < hMax || (A.x1 - A.x0) * (A.y1 - A.y0) < need) continue;
          if (obs.some(function (o2) { return o2.x0 < A.x1 - 1e-6 && o2.x1 > A.x0 + 1e-6 && o2.y0 < A.y1 - 1e-6 && o2.y1 > A.y0 + 1e-6; })) continue;
          const r = v6Rows(out, A);
          if (!best || r.sc > best.sc) best = r;
        }
      }
      // nothing free is big enough: the whole sheet, above the totals strip
      if (!best) best = v6Rows(out, { x0: 0, y0: 0, x1: W, y1: H - (o.scn ? 2.6 * f : 0) });
      best.out.forEach(v6ExpPut);
    }
    v6TotPlace(R, o, placed, frames, W, H, f, k);
    function v6ExpPut(q) {
      const it = q.it, pt = R.parts.find(function (x) { return x.id === it.id; }), P = R.plan;
      placed.push({ x0: q.cx - it.w / 2, y0: q.cy - it.h / 2, x1: q.cx + it.w / 2, y1: q.cy + it.h / 2 });
      if (!pt || !it.pc) return;
      const px = q.cx + (it.pc[0] - it.cx), py = q.cy + (it.pc[1] - it.cy);
      const ax = W / 2 + (pt.cx - P.bx) * R.sc, ay = H / 2 - (pt.cy - P.by) * R.sc;
      V6S.off[it.id] = [(px - ax) / W, (py - ay) / H];
    }
    return true;
  }
  // the total-mass box (lower right corner at V6S.tot, sheet fractions): the first corner of the sheet where it covers
  // no part, frame or scale note (bottom right, bottom left, top right, top left, then the middles of the long sides);
  // when every place is taken, the one it covers least
  function v6TotPlace(R, o, placed, frames, W, H, f, k) {
    const th = R.hits.find(function (h) { return h.kind === 'tot'; });
    V6S.tot = null;
    if (!th) return;
    const tw = th.r.w / k, thh = th.r.h / k, mx = 1.5 * f, myB = 1.2 * f + (o.scn ? 1.7 * f : 0), myT = 1.2 * f, g = 0.4 * f;
    const obs = placed.concat(frames.map(function (fr) { return { x0: fr.x0, y0: fr.y0 - (fr.out && fr.top ? fr.tp : 0), x1: fr.x1, y1: fr.y1 + (fr.out && !fr.top ? fr.tp : 0) }; }));
    if (o.scn) obs.push({ x0: W * 0.55, y0: H - 2.6 * f, x1: W, y1: H });
    const cand = [[W - mx, H - myB], [mx + tw, H - myB], [W - mx, myT + thh], [mx + tw, myT + thh], [(W + tw) / 2, H - myB], [(W + tw) / 2, myT + thh]];
    let best = null;
    for (let i = 0; i < cand.length; i++) {
      const c = cand[i], A = { x0: c[0] - tw - g, y0: c[1] - thh - g, x1: c[0] + g, y1: c[1] + g };
      let cov = 0;
      for (const b of obs) cov += Math.max(0, Math.min(A.x1, b.x1) - Math.max(A.x0, b.x0)) * Math.max(0, Math.min(A.y1, b.y1) - Math.max(A.y0, b.y0));
      if (!best || cov < best.cov - 1e-6) best = { cov: cov, i: i, c: c };
      if (cov <= 0) break;
    }
    if (best.i) V6S.tot = [best.c[0] / W, best.c[1] / H];
  }
  // default place of the iso picture: the free corner right of the Top view (or top right)
  function v6IsoDefault(o, R, pos) {
    const v = R.iso, W = o.W * (R.k || 1), H = o.H * (R.k || 1), x = Math.min(0.97 - v.w / 2 / W, Math.max(pos.right || 0.75, 0.62)), y = Math.max(0.03 + v.h / 2 / H, (pos.top !== undefined && o.views.top ? pos.top : 0.2));
    return [x, y];
  }

  // ---------- files
  const V6_CRC = (function () { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function v6Crc(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = V6_CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  async function v6Encode(cv, o) {
    const blob = await new Promise(function (res) { cv.toBlob(res, o.fmt === 'jpg' ? 'image/jpeg' : 'image/png', o.q); });
    const src = new Uint8Array(await blob.arrayBuffer());
    if (o.fmt === 'jpg') {      // JFIF density = DPI
      if (src[2] === 0xff && src[3] === 0xe0 && src[6] === 0x4a && src[7] === 0x46) { src[13] = 1; src[14] = o.dpi >> 8; src[15] = o.dpi & 255; src[16] = o.dpi >> 8; src[17] = o.dpi & 255; }
      return new Blob([src], { type: 'image/jpeg' });
    }
    const ppm = Math.round(o.dpi / 0.0254), ch = new Uint8Array(21), dv = new DataView(ch.buffer);   // PNG pHYs chunk after IHDR
    dv.setUint32(0, 9); ch.set([112, 72, 89, 115], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); ch[16] = 1; dv.setUint32(17, v6Crc(ch.subarray(4, 17)));
    const out = new Uint8Array(src.length + 21); out.set(src.subarray(0, 33)); out.set(ch, 33); out.set(src.subarray(33), 54);
    return new Blob([out], { type: 'image/png' });
  }
  function v6Sheet(o, R, k) {
    const cv = document.createElement('canvas'); cv.width = Math.round(o.W * k); cv.height = Math.round(o.H * k);
    const c2 = cv.getContext('2d');
    if (o.bg === 'w') { c2.fillStyle = '#fff'; c2.fillRect(0, 0, cv.width, cv.height); }
    R.k = k; v6Compose(c2, o, R, k);
    return cv;
  }
  async function v6Full(fmt) {
    const o = v6Sync(); if (fmt) { o.fmt = fmt; if (fmt === 'png') o.bg = $('v6Bg').value; }
    setBusy(true, L('Đang dựng bản vẽ…', 'Drawing the sheet…'));
    await new Promise(function (r) { setTimeout(r, 30); });
    try { const R = await v6Render(o, 1, o.ss); return { blob: await v6Encode(v6Sheet(o, R, 1), o), o: o }; }
    finally { setBusy(false); }
  }

  // ---------- panel
  function v6Size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function v6Sync() {
    const o = v6Opt(), px = $('v6Paper').value === 'px', exp = o.exp;
    document.querySelectorAll('.v6px').forEach(function (r) { r.style.display = px ? '' : 'none'; });
    document.querySelectorAll('.v6jpg').forEach(function (r) { r.style.display = o.fmt === 'jpg' ? '' : 'none'; });
    document.querySelectorAll('#pop_v6 .v6m6').forEach(function (r) { r.style.display = exp ? 'none' : ''; });
    document.querySelectorAll('#pop_v6 .v6mE').forEach(function (r) { r.style.display = exp ? '' : 'none'; });
    document.querySelectorAll('#pop_v6 .v6isorow').forEach(function (r) { r.style.display = exp || o.iso ? '' : 'none'; });
    $('v6ShT').textContent = exp ? 'Exploded view' : '6 view';
    document.querySelectorAll('#v6Seg button').forEach(function (b) { b.classList.toggle('on', b.dataset.k === V6S.mode); });
    document.querySelectorAll('#pop_v6 .v6isok').forEach(function (r) { r.style.display = !exp && o.iso ? '' : 'none'; });
    document.querySelectorAll('#pop_v6 .v6scc').forEach(function (r) { r.style.display = $('v6Scale').value === 'c' ? '' : 'none'; });
    ['v6DimW', 'v6DimD', 'v6DimH'].forEach(function (id) { $(id).parentNode.style.display = exp ? 'none' : ''; }); $('v6Unit').style.display = exp ? 'none' : ''; $('v6Lbl').parentNode.style.display = exp ? 'none' : '';
    $('v6Ori').style.display = px ? 'none' : ''; $('v6Bg').disabled = o.fmt === 'jpg';
    $('v6One').style.display = o.col === 'one' ? '' : 'none';
    $('v6Zm').disabled = $('v6ZmR').disabled = o.scale > 0;
    $('v6LwIn').textContent = '(' + (o.lw / 25.4).toFixed(3) + ' in)';
    v6PartRow();
    return o;
  }
  function v6PartRow() {
    const b = V6S.mode === 'exp' && S.bodies.find(function (x) { return x.id === V6S.psel; });
    document.querySelectorAll('#pop_v6 .v6part').forEach(function (r) { r.style.display = b ? '' : 'none'; });
    if (!b) return;
    if (document.activeElement !== $('v6PName')) $('v6PName').value = b.name;
    $('v6PMat').value = MATS.some(function (m) { return m[0] === b.material; }) ? b.material : '';
    $('v6PMass').textContent = v6Mass(b) || L('chưa có vật liệu', 'no material');
  }
  function v6MatOpts(sel) {
    sel.innerHTML = '';
    for (const m of MATS) { const op = document.createElement('option'); op.value = m[0]; op.textContent = (lang === 'en' ? m[2] : m[1]) + (m[3] && m[0] !== 'custom' ? ' (' + m[3] + ')' : ''); sel.appendChild(op); }
  }
  // body changes made here go to the body itself (and so to the body list and Properties)
  function v6SetName(b, n) {
    n = (n || '').trim();
    if (!n || n === b.name) return;
    pushUndo(); b.name = ''; b.name = uniqueName(safe(n)); refresh();
  }
  function v6SetMat(b, key) {
    const m = MATS.find(function (x) { return x[0] === key; }); if (!m || key === b.material) return;
    pushUndo(); b.material = m[0]; if (m[0] !== 'custom') b.density = m[3]; else if (!b.density) b.density = 1;
    refresh();
  }
  function v6Info(o, P, est) {
    const wm = o.W / o.dpi * 25.4, hm = o.H / o.dpi * 25.4, mp = (o.W * o.H / 1e6).toFixed(1);
    const row = function (k, v) { return '<div class="ir"><b>' + k + '</b><span>' + v + '</span></div>'; };
    let s = row(L('Khổ', 'Paper'), wm.toFixed(0) + ' × ' + hm.toFixed(0) + ' mm  |  ' + (wm / 25.4).toFixed(2) + ' × ' + (hm / 25.4).toFixed(2) + ' in') +
      row(L('Ảnh', 'Picture'), o.W + ' × ' + o.H + ' px · ' + o.dpi + ' dpi · ' + mp + ' Mpx' + (o.cut ? L(' (đã giới hạn)', ' (capped)') : ''));
    if (P) {
      const e = P.sc6.ext;
      s += row(L('Mô hình', 'Model'), e.map(function (v) { return v.toFixed(1); }).join(' × ') + ' mm  |  ' + e.map(function (v) { return (v / 25.4).toFixed(2); }).join(' × ') + ' in') +
        row(L('Tỉ lệ', 'Scale'), v6Ratio(P.sc, o) + (o.scale > 0 ? '' : L(' (vừa khổ)', ' (fit)')));
    }
    s += row(L('Dung lượng', 'Expected size'), '<span id="v6Est">' + (est ? '≈ ' + v6Size(est) + ' (' + o.fmt.toUpperCase() + ')' : '…') + '</span>');
    $('v6Info').innerHTML = s;
  }

  // ---------- preview
  // Every change shows at once: the sheet is laid out again from the pictures already made (v6Interim, next frame).
  // The new pictures follow a moment later (v6PreviewNow): only the parts a setting changed are redrawn (see v6View), the
  // page gets a turn between views, a render overtaken by a newer setting stops at the next view, and the views that
  // are ready are shown while the others are still coming (v6Mix).
  let v6Timer = 0, v6Busy = false, v6Again = false, v6IRaf = 0, v6EstT = 0, v6Wait0 = 0;
  function v6Preview() {
    V6S.gen++;
    // a short pause starts the render; a slider dragged on and on still gets one every quarter second
    const now = performance.now(); if (!v6Wait0) v6Wait0 = now;
    clearTimeout(v6Timer); v6Timer = setTimeout(function () { v6Wait0 = 0; v6PreviewNow(); }, now - v6Wait0 > 250 ? 0 : 90);
    clearTimeout(v6EstT);
    if (v6Act && !v6IRaf && V6S.prev) v6IRaf = requestAnimationFrame(function () {
      v6IRaf = 0;
      const o = v6Sync(), P = V6S.prev;
      if (!P || !P.o || JSON.stringify(P.o) === JSON.stringify(o)) return;      // nothing on the sheet changed (zoom, reopen)
      const M = v6Interim(o);
      if (M) { V6S.prev = M; v6Paint(); }
    });
  }
  // the sheet window is a viewport: the sheet sits at V6S.vz x the fitting size, shifted by V6S.vp (css px); zoom and pan only
  // repaint the pictures already rendered (scaled), a new render is made later and only when the zoom changed a lot
  function v6Layout(o) {
    const body = document.querySelector('#v6Sheet .v6body'), pc = $('v6Prev'), dpr = window.devicePixelRatio || 1;
    const bw = Math.max(100, body.clientWidth), bh = Math.max(80, body.clientHeight);
    if (pc.width !== Math.round(bw * dpr) || pc.height !== Math.round(bh * dpr)) { pc.width = Math.round(bw * dpr); pc.height = Math.round(bh * dpr); }
    pc.style.width = bw + 'px'; pc.style.height = bh + 'px'; pc.style.left = '0px'; pc.style.top = '0px';
    const fit = Math.min((bw - 16) / o.W, (bh - 16) / o.H), cw = o.W * fit * V6S.vz, ch = o.H * fit * V6S.vz;
    const x0 = (bw - cw) / 2 + V6S.vp[0], y0 = (bh - ch) / 2 + V6S.vp[1];
    return { dpr: dpr, bw: bw, bh: bh, x0: x0, y0: y0, cw: cw, ch: ch, kd: cw * dpr / o.W };
  }
  // render size of the preview: the screen size; after zooming in, 1.8x ahead so the next zoom steps need no new render
  function v6WantK(o, L, ahead) { return Math.min(L.kd * (ahead || 1), Math.sqrt(V6_PREVPX / (o.W * o.H))); }
  async function v6PreviewNow() {
    if (!v6Act) return;
    if (v6Busy) { v6Again = true; return; }
    v6Busy = true;
    const o = v6Sync(), pc = $('v6Prev'), gen = V6S.gen;
    live('v6', L('Đang dựng bản vẽ...', 'Drawing the sheet...'));
    try {
      const L = v6Layout(o), k = v6WantK(o, L, V6S.vz > 1.05 ? V6S.kx || 1 : 1), big = o.W * o.H * k * k, old = V6S.prev;
      let shown = performance.now(), views = 0;
      const quick = { tick: async function (part) {
        await v6Yield();
        if (!v6Act) throw V6_STALE;
        // settings changed before any view was drawn: start again with them. Once views come in, this render is finished
        // (shown as it goes) and the next one follows at once: the sheet keeps changing while a slider is dragged
        if (V6S.gen !== gen && !views) throw V6_STALE;
        if (part) views++;
        if (part && V6S.gen === gen && performance.now() - shown > 120) {          // show the views that are ready
          const M = v6Mix(part, old && old.mix === 'err' ? null : old, o, k);
          if (M) { V6S.prev = M; v6Paint(); shown = performance.now(); }
        }
      } };
      V6S.prev = Object.assign(await v6Render(o, k, big > 3e6 ? 1 : Math.min(2, o.ss), quick), { o: o, k: k });
      if (V6S.gen !== gen) {          // settings moved on meanwhile: show the new pictures laid out for the newest settings
        const M = v6Interim(v6Sync()); if (M) V6S.prev = M;
      }
      v6Paint(); V6S.nprev = (V6S.nprev || 0) + 1;      // finished previews (tests)
      $('v6Zoom').textContent = o.W + ' × ' + o.H + ' px';
      V6S.prev.k = k;
      v6Info(o, V6S.prev, V6S.est);
      // expected size: a small copy of the sheet encoded the same way, scaled up by area (larger pictures compress better);
      // encoded once the settings rest (encoding takes a while and changes nothing on screen)
      if (big <= 2.5e6 || !V6S.est) {
        const P0 = V6S.prev;
        clearTimeout(v6EstT);
        v6EstT = setTimeout(async function () {
          if (V6S.prev !== P0 || V6S.gen !== gen || !v6Act) return;
          const b = await new Promise(function (r) { v6Sheet(o, P0, k).toBlob(r, o.fmt === 'jpg' ? 'image/jpeg' : 'image/png', o.q); });
          if (V6S.prev !== P0 || !b) return;
          V6S.est = b.size * Math.pow(1 / (k * k), 0.76) + 2048;
          v6Info(o, P0, V6S.est);
        }, V6S.est ? 700 : 0);
      }
    } catch (e) {
      if (e === V6_STALE) return;     // a newer setting came in: the next render starts below
      const g = pc.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, pc.width, pc.height); g.fillStyle = '#a33'; g.font = '13px sans-serif'; g.fillText(e.message, 10, 22);
      V6S.prev = null; v6Info(o, null, 0);
    } finally { v6Busy = false; if (!v6Again || !v6Act) live('v6', null); if (v6Again) { v6Again = false; v6Preview(); } }
  }
  // Smooth preview: zoom, pan and hover only scale a cached bitmap of the composed sheet (drawn once at the render size)
  // and redraw the selection boxes; the sharp vector compose at screen resolution follows once the mouse rests.
  let v6Raf = 0, v6RafFull = false, v6RafHov, v6CrispT = 0;
  const v6Cache = { cv: null, gen: -1, q: null };
  function v6PaintFast() { v6Sched(false); }
  function v6PaintSoon(h) { v6RafHov = h; v6Sched(true); }
  function v6Sched(full) {
    v6RafFull = v6RafFull || full;
    if (v6Raf) return;
    v6Raf = requestAnimationFrame(function () { const f = v6RafFull; v6Raf = 0; v6RafFull = false; if (f) v6Paint(v6RafHov); else v6Paint(V6S.hov, true); });
  }
  function v6CacheGet(q, hs) {
    if (v6Cache.cv && v6Cache.gen === V6S.cgen && v6Cache.q === q) return v6Cache.cv;
    const o = q.o, w = Math.max(1, Math.round(o.W * q.k)), h = Math.max(1, Math.round(o.H * q.k));
    const cv = v6Cache.cv && v6Cache.cv.width === w && v6Cache.cv.height === h ? v6Cache.cv : document.createElement('canvas');
    cv.width = w; cv.height = h;
    // the cached copy must not change the drawing state (dimension label anchors are written while composing)
    const g = cv.getContext('2d'), hits = q.hits, dl = (V6S.dims[V6S.mode] || []).map(function (d) { return d.la; });
    V6S.hs = hs; v6Compose(g, o, q, q.k); V6S.hs = 0; q.hits = hits;
    (V6S.dims[V6S.mode] || []).forEach(function (d, i) { if (dl[i] === undefined) delete d.la; else d.la = dl[i]; });
    v6Cache.cv = cv; v6Cache.gen = V6S.cgen; v6Cache.q = q;
    return cv;
  }
  function v6Paint(hover, fast) {
    const q = V6S.prev, pc = $('v6Prev'); if (!q) return;
    if (hover === undefined) hover = V6S.hov;
    if (!fast) { V6S.cgen = (V6S.cgen || 0) + 1; clearTimeout(v6CrispT); }
    else if (!q.hits) fast = false;
    const c2 = pc.getContext('2d'), o = q.o, L = v6Layout(o), dpr = L.dpr, s = L.kd / q.k;
    const sx = L.x0 * dpr, sy = L.y0 * dpr, sw = L.cw * dpr, sh = L.ch * dpr;
    V6S.lay = { ox: sx, oy: sy, s: s, dpr: dpr, W: o.W * q.k, H: o.H * q.k };
    c2.setTransform(1, 0, 0, 1, 0, 0); c2.fillStyle = isLight() ? '#c9d0d9' : '#3a434f'; c2.fillRect(0, 0, pc.width, pc.height);
    c2.save(); c2.shadowColor = 'rgba(0,0,0,.5)'; c2.shadowBlur = 10 * dpr; c2.shadowOffsetY = 2 * dpr; c2.fillStyle = '#fff'; c2.fillRect(sx, sy, sw, sh); c2.restore();
    c2.save(); c2.beginPath(); c2.rect(sx, sy, sw, sh); c2.clip();
    if (o.bg !== 'w') {
      const t = Math.max(6, Math.round(12 * dpr)), x0 = Math.max(sx, 0), y0 = Math.max(sy, 0), x1 = Math.min(sx + sw, pc.width), y1 = Math.min(sy + sh, pc.height);
      c2.fillStyle = '#e9e9e9';
      for (let y = y0 - ((y0 - sy) % t); y < y1; y += t) for (let x = x0 - ((x0 - sx) % t); x < x1; x += t) if ((Math.round((x - sx) / t) + Math.round((y - sy) / t)) % 2) c2.fillRect(x, y, t, t);
    }
    c2.setTransform(s, 0, 0, s, sx, sy);
    if (fast) {
      const cv = v6CacheGet(q, 7 * dpr / s);
      c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = s > 1.5 ? 'low' : 'medium';
      c2.drawImage(cv, 0, 0, o.W * q.k, o.H * q.k);
      clearTimeout(v6CrispT); v6CrispT = setTimeout(function () { if (!V6S.pan && !V6S.drag) v6Paint(V6S.hov); }, v6Rest);
    } else {
      V6S.hs = 7 * dpr / s;
      q.hits = v6Compose(c2, o, q, q.k);
      V6S.hs = 0;
      // cached copy for the next zoom / pan, keeps the same generation as this compose
      v6Cache.gen = -1;
    }
    const u = dpr / s;
    const box = function (h, col, fill) {
      c2.save(); if (fill) { c2.fillStyle = fill; c2.fillRect(h.r.x - 4 * u, h.r.y - 4 * u, h.r.w + 8 * u, h.r.h + 8 * u); }
      c2.strokeStyle = col; c2.lineWidth = (fill ? 2.5 : 1.5) * u; c2.setLineDash(fill ? [] : [5 * u, 4 * u]); c2.strokeRect(h.r.x - 4 * u, h.r.y - 4 * u, h.r.w + 8 * u, h.r.h + 8 * u); c2.restore();
    };
    if (V6S.comb !== null) {
      // combine: the chosen part in blue, parts of the same mass light up in orange
      const cand = v6CombCands();
      for (const h of q.hits) if (h.kind === 'part') {
        if (h.id === V6S.comb) box(h, '#2f8cff', 'rgba(47,140,255,.10)');
        else if (cand.has(h.id)) box(h, hover && hover.id === h.id ? '#ff8a00' : '#f0a030', hover && hover.id === h.id ? 'rgba(255,150,0,.32)' : 'rgba(240,160,48,.18)');
      }
    } else for (const h of q.hits) {
      if ((h.kind === 'note' && (h.id === V6S.nsel || V6S.nsels.indexOf(h.id) >= 0)) || ((h.kind === 'part' || h.kind === 'label') && (h.id === V6S.psel || V6S.psels.indexOf(h.id) >= 0))) box(h, '#f0a030');
      else if (hover && h === hover) box(h, '#2f8cff');
    }
    if (V6S.comb === null) for (const h of q.hits) {
      if ((h.kind === 'view' && h.n === V6S.vsel) || (h.kind === 'iso' && V6S.vsel === 'iso') || (h.kind === 'sec' && h.n === V6S.vsel) || (h.kind === 'dim' && h.id === V6S.dsel)) box(h, '#f0a030');
    }
    // the picked frame: dashed outline + resize handle
    const fr0 = V6S.rsel !== null && (V6S.rects[V6S.mode] || []).find(function (f) { return f.id === V6S.rsel; });
    if (fr0) {
      const W2 = o.W * q.k, H2 = o.H * q.k;
      c2.save(); c2.strokeStyle = '#2f8cff'; c2.lineWidth = 1.5 * u; c2.setLineDash([5 * u, 4 * u]); c2.strokeRect(fr0.x * W2 - 4 * u, fr0.y * H2 - 4 * u, fr0.w * W2 + 8 * u, fr0.h * H2 + 8 * u);
      c2.setLineDash([]); c2.fillStyle = '#2f8cff'; c2.fillRect((fr0.x + fr0.w) * W2 - 5 * u, (fr0.y + fr0.h) * H2 - 5 * u, 10 * u, 10 * u); c2.restore();
    }
    if (V6S.snapG) {
      const W2 = o.W * q.k, H2 = o.H * q.k;
      c2.save(); c2.strokeStyle = '#2f8cff'; c2.lineWidth = 1 * u; c2.setLineDash([6 * u, 4 * u]); c2.beginPath();
      for (const x of V6S.snapG.x) { c2.moveTo(x * W2, 0); c2.lineTo(x * W2, H2); }
      for (const y of V6S.snapG.y) { c2.moveTo(0, y * H2); c2.lineTo(W2, y * H2); }
      c2.stroke(); c2.restore();
    }
    if (V6S.box && V6S.box.moved) {           // the pick box: blue left to right (wholly inside), green dashed right to left (touched)
      const B = V6S.box, cross = B.x1 < B.x0;
      c2.save(); c2.setLineDash(cross ? [6 * u, 4 * u] : []); c2.lineWidth = 1.5 * u;
      c2.strokeStyle = cross ? '#52d06a' : '#4f9bff'; c2.fillStyle = cross ? 'rgba(82,208,106,0.12)' : 'rgba(79,155,255,0.12)';
      c2.fillRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0); c2.strokeRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0); c2.restore();
    }
    if (V6S.rt && V6S.rt.a) {
      const a = V6S.rt.a, b = V6S.rt.b || a;
      c2.save(); c2.strokeStyle = $('v6Rc').value; c2.lineWidth = 1.5 * u; c2.setLineDash([6 * u, 4 * u]); c2.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); c2.restore();
    }
    if (V6S.dt) {
      const dot = function (q, fill) { c2.beginPath(); c2.arc(q.x, q.y, 5 * u, 0, Math.PI * 2); c2.lineWidth = 1.5 * u; c2.strokeStyle = '#ff7a00'; if (fill) { c2.fillStyle = '#ff7a00'; c2.fill(); } c2.stroke(); };
      if (V6S.dt.ap) dot(V6S.dt.ap, true);
      if (V6S.dt.hov) dot(V6S.dt.hov, false);
    }
    if (V6S.sct) v6SecGhost(c2, q, u);
    v6XOverlay(c2, q, u, hover);
    const isoH = q.hits.find(function (h) { return h.kind === 'isoR'; });
    if (isoH && hover && (hover.kind === 'iso' || hover.kind === 'isoR')) {
      c2.save(); c2.fillStyle = '#2f8cff'; c2.strokeStyle = '#fff'; c2.lineWidth = u;
      const r = isoH.r, a = r.w * 0.36; c2.fillRect(r.x + r.w / 2 - a, r.y + r.h / 2 - a, 2 * a, 2 * a); c2.strokeRect(r.x + r.w / 2 - a, r.y + r.h / 2 - a, 2 * a, 2 * a); c2.restore();
    }
    c2.restore(); c2.setTransform(1, 0, 0, 1, 0, 0);
  }
  // sheet (render) coordinates -> client rect, for the editor and tests
  function v6Scr(r) {
    const L = V6S.lay, pc = $('v6Prev'); if (!L) return null;
    const b = pc.getBoundingClientRect();
    return { x: b.left + (L.ox + r.x * L.s) / L.dpr, y: b.top + (L.oy + r.y * L.s) / L.dpr, w: r.w * L.s / L.dpr, h: r.h * L.s / L.dpr };
  }
  function v6Hit(e) {
    const q = V6S.prev, Ly = V6S.lay; if (!q || !q.hits || !Ly) return null;
    const pc = $('v6Prev'), r = pc.getBoundingClientRect();
    if (!r.width) return null;
    const x = ((e.clientX - r.left) * Ly.dpr - Ly.ox) / Ly.s, y = ((e.clientY - r.top) * Ly.dpr - Ly.oy) / Ly.s, m = 6 * Ly.dpr / Ly.s;
    let best = null;
    for (const h of q.hits) if (x >= h.r.x - m && x <= h.r.x + h.r.w + m && y >= h.r.y - m && y <= h.r.y + h.r.h + m) {
      // a part only where its picture shows the body (the empty corners of its box are empty sheet)
      if (h.kind === 'part' && !v6OnPart(q, h, x, y, m)) continue;
      // notes and labels over pictures
      const rank = { picS: 4.5, picX: 4.5, picY: 4.5, picR: 4.5, ldtip: 4.2, xvR: 4, isoR: 4, rectR: 4, note: 3, tot: 3, dim: 3, odim: 3, cut: 3.2, dcirc: 2.9, rect: 2.5, label: 2, pic: 1.5, part: 1, iso: 1, sec: 1, xv: 1, view: 0 };
      if (!best || rank[h.kind] >= rank[best.kind]) best = h;
    }
    return { h: best, x: x, y: y };
  }
  // is the sheet point (x, y) on the body of a part picture (body-number pixels, m sheet px of slack)?
  function v6OnPart(q, h, x, y, m) {
    const pt = (q.parts || []).find(function (p) { return p.id === h.id; }), tr = h.r.tr, M = pt && pt.map;
    if (!M || !M.ids || !tr) return true;
    const w = pt.cv.width, hh = pt.cv.height, ids = M.ids;
    if (ids.length !== w * hh) return true;
    const px = (x - tr.x0) / tr.s, py = (y - tr.y0) / tr.s, rr = Math.max(1, Math.ceil(m / tr.s)), st = Math.max(1, rr >> 2);
    for (let j = -rr; j <= rr; j += st) for (let i = -rr; i <= rr; i += st) {
      const X = Math.round(px + i), Y = Math.round(py + j);
      if (X >= 0 && Y >= 0 && X < w && Y < hh && ids[Y * w + X]) return true;
    }
    return false;
  }
  // picked parts (exploded view): V6S.psels, the last one picked is V6S.psel (the panel shows it)
  function v6PSel() {
    const ids = V6S.psels.slice(); if (V6S.psel !== null && V6S.psel !== undefined && V6S.psel >= 0 && ids.indexOf(V6S.psel) < 0) ids.push(V6S.psel);
    return ids;
  }
  function v6PClear() { V6S.psel = null; V6S.psels = []; }
  // the box dragged over empty sheet (sheet px): left to right takes what lies wholly inside, right to left what it touches
  function v6BoxPick(B) {
    const q = V6S.prev; if (!q || !q.hits) return;
    const cross = B.x1 < B.x0, l = Math.min(B.x0, B.x1), r = Math.max(B.x0, B.x1), t = Math.min(B.y0, B.y1), b = Math.max(B.y0, B.y1);
    const inBox = function (R) { return cross ? !(R.x + R.w < l || R.x > r || R.y + R.h < t || R.y > b) : R.x >= l && R.x + R.w <= r && R.y >= t && R.y + R.h <= b; };
    for (const h of q.hits) {
      if (!inBox(h.r)) continue;
      if (h.kind === 'part' && V6S.psels.indexOf(h.id) < 0) V6S.psels.push(h.id);
      if (h.kind === 'note' && V6S.nsels.indexOf(h.id) < 0) V6S.nsels.push(h.id);
    }
    if (V6S.psels.length) V6S.psel = V6S.psels[V6S.psels.length - 1];
    if (V6S.nsels.length) { V6S.nsel = V6S.nsels[V6S.nsels.length - 1]; v6NoteCtl(v6Note(V6S.nsel)); }
  }
  // ---------- zoom / pan of the preview
  function v6ZoomUI() { $('v6Vz').value = $('v6VzR').value = Math.round(V6S.vz * 100); }
  function v6ZoomTo(z, mx, my) {
    z = Math.max(0.25, Math.min(12, z));
    const f = z / V6S.vz; if (Math.abs(f - 1) < 1e-4) return;
    if (mx === undefined) { mx = 0; my = 0; }
    V6S.vp = [mx - (mx - V6S.vp[0]) * f, my - (my - V6S.vp[1]) * f];
    if (z <= 1.0001) V6S.vp = [V6S.vp[0] * Math.min(1, z), V6S.vp[1] * Math.min(1, z)];
    V6S.vz = z; v6ZoomUI(); v6PaintFast();
    v6ZoomCheck();
  }
  let v6ZTimer = 0;
  function v6ZoomCheck() {
    clearTimeout(v6ZTimer);
    v6ZTimer = setTimeout(function () {
      const q = V6S.prev; if (!q) return;
      const want = v6WantK(q.o, v6Layout(q.o));
      if (want > q.k * 1.2) { V6S.kx = 1.8; v6PreviewNow(); }
      else if (want < q.k * 0.3) { V6S.kx = 1; v6PreviewNow(); }
    }, v6Rest);
  }
  function v6Fit() { V6S.vz = 1; V6S.vp = [0, 0]; v6ZoomUI(); v6PaintFast(); v6ZoomCheck(); }
  // ---------- combine parts of the same mass into one picture (exploded view)
  function v6CombCands() {
    const q = V6S.prev, out = new Set(); if (!q || V6S.comb === null) return out;
    const lead = S.bodies.find(function (b) { return b.id === V6S.comb; }); if (!lead) return out;
    for (const pt of q.parts) if (pt.id !== lead.id && v6Same(pt.b, lead)) out.add(pt.id);
    return out;
  }
  function v6CombStart(id) { V6S.comb = id; V6S.psel = id; v6Paint(); if (!v6CombCands().size) { flash(L('Không có body nào cùng khối lượng', 'No body with the same mass')); V6S.comb = null; v6Paint(); } }
  function v6CombEnd() { if (V6S.comb === null) return; V6S.comb = null; v6Paint(); }
  function v6CombAdd(id) {
    const Ld = V6S.comb, g = (V6S.grp[Ld] || []).slice();
    for (const x of [id].concat(V6S.grp[id] || [])) if (g.indexOf(x) < 0 && x !== Ld) g.push(x);
    delete V6S.grp[id]; delete V6S.off[id]; V6S.grp[Ld] = g;
    // one render later the member is gone; stay in combine mode while other parts of that mass are left
    v6PreviewNow().then(function () { if (V6S.comb !== null && !v6CombCands().size) v6CombEnd(); });
  }
  function v6Uncomb(id) { delete V6S.grp[id]; v6Preview(); }
  function v6Note(id) { return V6S.notes[V6S.mode].find(function (n) { return n.id === id; }); }
  // inline editor over the sheet: a note's text, or a part's name + material
  function v6Edit(h) {
    const ed = $('v6Ed'), t = $('v6EdT'), ms = $('v6EdM'), br = document.querySelector('#v6Sheet .v6body').getBoundingClientRect(), sr = v6Scr(h.r);
    let b = null, n = null;
    let fr = null;
    if (h.kind === 'note') { n = v6Note(h.id); t.value = n.text; t.rows = Math.max(2, n.text.split('\n').length); ms.style.display = 'none'; }
    else if (h.kind === 'rect') { fr = v6Rect(h.id); if (!fr) return; t.value = fr.title || ''; t.rows = 1; ms.style.display = 'none'; }
    else { b = S.bodies.find(function (x) { return x.id === h.id; }); if (!b) return; t.value = b.name; t.rows = 1; v6MatOpts(ms); ms.value = MATS.some(function (m) { return m[0] === b.material; }) ? b.material : ''; ms.style.display = ''; }
    // several parts picked (and this one among them): one material for all of them, no name
    let bs = null;
    if (b && V6S.mode === 'exp') {
      const ids = v6PSel();
      if (ids.length > 1 && ids.indexOf(b.id) >= 0) bs = ids.map(function (id) { return S.bodies.find(function (x) { return x.id === id; }); }).filter(Boolean);
    }
    t.style.display = bs ? 'none' : '';
    $('v6EdN').style.display = bs ? '' : 'none';
    if (bs) $('v6EdN').textContent = L('Vật liệu cho ' + bs.length + ' linh kiện', 'Material for ' + bs.length + ' parts');
    ed.style.display = 'block';
    ed.style.left = Math.max(0, Math.min(br.width - 220, sr.x - br.left)) + 'px';
    ed.style.top = Math.max(0, Math.min(br.height - 110, sr.y + sr.h - br.top + 4)) + 'px';
    if (bs) ms.focus(); else { t.focus(); t.select(); }
    V6S.edit = { n: n, b: b, f: fr, bs: bs };
  }
  function v6EditDone(ok) {
    const E = V6S.edit; $('v6Ed').style.display = 'none'; V6S.edit = null;
    if (!E || !ok) return;
    if (E.f) { E.f.title = $('v6EdT').value.replace(/\n/g, ' ').trim(); v6Paint(); return; }
    if (E.n) { const v = $('v6EdT').value; if (v.trim()) E.n.text = v; else { const L2 = V6S.notes[V6S.mode]; L2.splice(L2.indexOf(E.n), 1); V6S.nsel = null; V6S.nsels = []; } v6Paint(); }
    else if (E.bs) { for (const b of E.bs) v6SetMat(b, $('v6EdM').value); v6PartRow(); v6Paint(); v6Preview(); }
    else if (E.b) { v6SetName(E.b, $('v6EdT').value.replace(/\n/g, ' ')); v6SetMat(E.b, $('v6EdM').value); v6PartRow(); v6Paint(); v6Preview(); }
  }
  $('v6EdOk').addEventListener('click', function () { v6EditDone(true); });
  $('v6EdNo').addEventListener('click', function () { v6EditDone(false); });
  $('v6EdM').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); v6EditDone(true); } else if (e.key === 'Escape') { e.preventDefault(); v6EditDone(false); }
    e.stopPropagation();
  });
  $('v6EdT').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (!V6S.edit || !V6S.edit.n || !e.shiftKey)) { e.preventDefault(); v6EditDone(true); }
    else if (e.key === 'Escape') { e.preventDefault(); v6EditDone(false); }
    e.stopPropagation();
  });
  (function () {
    const pc = $('v6Prev');
    pc.addEventListener('mousedown', function (e) {
      if (e.button === 1) { V6S.pan = { x: e.clientX, y: e.clientY, vp: V6S.vp.slice() }; e.preventDefault(); return; }
      if (e.button !== 0) return;
      const t = v6Hit(e); if (!t) return;
      const h = t.h;
      if (V6S.comb !== null) {
        const id = h && (h.kind === 'part' || h.kind === 'label') ? h.id : null;
        if (id !== null && v6CombCands().has(id)) v6CombAdd(id); else v6CombEnd();
        e.preventDefault(); return;
      }
      if (V6S.dt) { V6S.dt.hov = v6DimSnap(t); v6DimClick(t); e.preventDefault(); return; }
      if (V6S.sct) { v6SecClick(t); e.preventDefault(); return; }
      if (V6S.xt) { v6XClick(t, e); e.preventDefault(); return; }
      V6S.isel = h && /^pic/.test(h.kind) ? h.id : null;
      if (h && v6XDown(h, t, e)) { e.preventDefault(); return; }
      if (V6S.rt) { V6S.rt.a = [t.x, t.y]; V6S.rt.b = null; e.preventDefault(); return; }
      V6S.rsel = h && (h.kind === 'rect' || h.kind === 'rectR') ? h.id : null;
      if (V6S.rsel !== null) v6RectCtl();
      V6S.vsel = h && h.kind === 'view' ? h.n : h && (h.kind === 'iso' || h.kind === 'isoR') ? 'iso' : h && (h.kind === 'sec' || h.kind === 'cut') ? 's:' + h.id : null;
      V6S.dsel = h && h.kind === 'dim' ? h.id : null;
      if (h && h.kind === 'dim') { const d0 = v6Dim(h.id); V6S.drag = { h: h, x: t.x, y: t.y, dim: h.id, o0: d0 ? d0.o : 0, s0: d0 && d0.s || 0 }; v6Paint(h); e.preventDefault(); return; }
      if (h && h.kind === 'odim') { V6S.nsel = null; V6S.nsels = []; V6S.drag = { h: h, x: t.x, y: t.y, oo: (V6S.odo || {})[h.key] || 0, os: (V6S.ods || {})[h.key] || 0 }; v6Paint(h); e.preventDefault(); return; }
      if (V6S.edit) v6EditDone(true);
      // empty sheet: everything picked is dropped (Shift / Ctrl keep it), and a drag draws a box that picks
      // parts and notes (the middle mouse button, or Space + drag, moves the sheet)
      if (!h) {
        if (!e.shiftKey && !e.ctrlKey && !e.metaKey) { v6PClear(); V6S.nsel = null; V6S.nsels = []; }
        V6S.box = { x0: t.x, y0: t.y, x1: t.x, y1: t.y };
        v6RotUI();
      }
      // notes: each click on a note adds it to the picked set, a click on anything else clears it
      if (h && h.kind === 'note') { V6S.nsel = h.id; if (V6S.nsels.indexOf(h.id) < 0) V6S.nsels.push(h.id); }
      else if (h) { V6S.nsel = null; V6S.nsels = []; }
      // parts: each click adds the part to the picked set (Ctrl+click takes it out again); anything else clears the set
      if (h && (h.kind === 'part' || h.kind === 'label')) {
        const i = V6S.psels.indexOf(h.id);
        if ((e.ctrlKey || e.metaKey) && (i >= 0 || V6S.psel === h.id)) { if (i >= 0) V6S.psels.splice(i, 1); V6S.psel = V6S.psels.length ? V6S.psels[V6S.psels.length - 1] : null; }
        else { if (i < 0) V6S.psels.push(h.id); V6S.psel = h.id; }
        v6RotUI();
      } else if (h) { v6PClear(); v6RotUI(); }
      if (h && h.kind === 'note') v6NoteCtl(v6Note(h.id));
      v6PartRow(); v6Paint(h);
      v6PickToList(h);
      if (typeof dwRefresh === 'function') dwRefresh(false);
      if (!h) return;
      // section view: slides along its alignment line; its cutting line moves across the parent view
      if (h.kind === 'sec' || h.kind === 'cut') { const sc = v6Sec(h.id); if (sc) V6S.drag = { h: h, x: t.x, y: t.y, p0: sc.p, c0: sc.c }; e.preventDefault(); return; }
      // placements are taken over only when something is really moved (a click alone changes nothing)
      const pos0 = Object.assign({}, V6S.prev.pos, V6S.pos || {}), iso0 = V6S.iso || ((h.kind === 'iso' || h.kind === 'isoR') && V6S.prev.iso ? v6IsoDefault(V6S.prev.o, V6S.prev, pos0) : null);
      const tot0 = V6S.tot || (V6S.prev.totPos || [0.95, 0.95]).slice();
      if (h.kind === 'rect' || h.kind === 'rectR') {
        const f = v6Rect(h.id); V6S.drag = { h: h, x: t.x, y: t.y, rect: [f.x, f.y, f.w, f.h] }; e.preventDefault(); return;
      }
      if (h.kind === 'isoR') {
        const f = V6S.prev.hits.find(function (x) { return x.kind === 'iso'; }).r, c = [f.x + f.w / 2, f.y + f.h / 2];
        V6S.drag = { h: h, x: t.x, y: t.y, c: c, d0: Math.max(4, Math.hypot(t.x - c[0], t.y - c[1])), k0: V6S.prev.o.isoK, k: V6S.prev.o.isoK };
        if (!V6S.iso) V6S.iso = iso0;
        e.preventDefault(); return;
      }
      V6S.drag = { tot: tot0.slice(), h: h, x: t.x, y: t.y, pos: JSON.parse(JSON.stringify(pos0)), iso: iso0 && iso0.slice(), off: (V6S.off[h.id] || [0, 0]).slice(), note: h.kind === 'note' ? [v6Note(h.id).x, v6Note(h.id).y] : null, lof: ((V6S.loff || {})[h.id] || [0, 0]).slice(),
        notes: h.kind === 'note' ? v6NSel().map(function (n) { return [n, n.x, n.y]; }) : null,
        parts: h.kind === 'part' || h.kind === 'label' ? v6PSel().map(function (id) { return [id, (V6S.off[id] || [0, 0]).slice()]; }) : null };
      e.preventDefault();
    });
    pc.addEventListener('dblclick', function (e) { const t = v6Hit(e); if (t && t.h && (t.h.kind === 'note' || t.h.kind === 'label' || t.h.kind === 'part' || t.h.kind === 'rect')) v6Edit(t.h); else if (t && !t.h) v6Fit(); });
    // middle button or Space + left button: move the sheet
    let v6Space = false;
    window.addEventListener('keydown', function (e) { if (e.code === 'Space' && v6Act && !/INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target && e.target.tagName) || '')) { v6Space = true; if (!V6S.pan) pc.style.cursor = 'grab'; e.preventDefault(); } });
    window.addEventListener('keyup', function (e) { if (e.code === 'Space') { v6Space = false; if (!V6S.pan) pc.style.cursor = 'default'; } });
    pc.addEventListener('mousedown', function (e) { if (e.button === 0 && v6Space) { V6S.pan = { x: e.clientX, y: e.clientY, vp: V6S.vp.slice() }; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    pc.addEventListener('wheel', function (e) {
      if (!V6S.prev) return;
      e.preventDefault();
      const r = pc.getBoundingClientRect();
      v6ZoomTo(V6S.vz * Math.exp(-Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0018), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    }, { passive: false });
    pc.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      if (V6S.comb !== null) { v6CombEnd(); return; }
      const t = v6Hit(e), h = t && t.h;
      if (V6S.dt) { v6DimTool(false); return; }
      if (V6S.sct) { v6SecTool(false); return; }
      if (V6S.xt) { v6XTool(null); return; }
      if (h && v6XMenu(h, e)) return;
      if (h && (h.kind === 'sec' || h.kind === 'cut')) {
        const n = 's:' + h.id; V6S.vsel = n; v6Paint(h);
        showMenu([[L('Đảo hướng nhìn', 'Flip the viewing direction'), function () { v6SecFlip(h.id); }, 'dot'], [L('Về sát hình gốc', 'Back next to its parent'), function () { v6ViewAuto(n); }, 'home'],
          [L('Xoá mặt cắt', 'Delete section view'), function () { v6DelView(n); }, 'del']], e.clientX, e.clientY);
        return;
      }
      if (h && h.kind === 'dim') {
        V6S.dsel = h.id; v6Paint(h);
        showMenu([[L('Chữ về giữa', 'Text back to the middle'), function () { const d = v6Dim(h.id); if (d) { delete d.s; v6Paint(); } }, 'home'],
          [L('Chọn lại điểm', 'Pick the points again'), function () { v6DimTool(true); if (V6S.dt) V6S.dt.redo = h.id; }, 'edit'], [L('Xoá kích thước', 'Delete dimension'), function () { v6DelDim(h.id); }, 'del']], e.clientX, e.clientY);
        return;
      }
      if (h && h.kind === 'odim') {
        showMenu([[L('Chữ về giữa', 'Text back to the middle'), function () { if (V6S.ods) delete V6S.ods[h.key]; v6Paint(); }, 'home'],
          [L('Về vị trí mặc định', 'Back to the default place'), function () { if (V6S.ods) delete V6S.ods[h.key]; if (V6S.odo) delete V6S.odo[h.key]; v6Paint(); }, 'home']], e.clientX, e.clientY);
        return;
      }
      if (h && h.kind === 'note') {
        if (V6S.nsels.indexOf(h.id) < 0) V6S.nsels = [h.id];
        const n = v6Note(h.id); V6S.nsel = h.id; v6NoteCtl(n); v6Paint(h);
        const sel = v6NSel(), cnt = sel.length > 1 ? ' (' + sel.length + ')' : '';
        const al = function (a) { return function () { v6NoteAlign(sel, a); }; }, tg = function (k2) { return function () { const on = !n[k2]; sel.forEach(function (x) { x[k2] = on; }); v6NoteCtl(n); v6Paint(); }; };
        const ck = function (on, t) { return (on ? '✓ ' : '') + t; };
        showMenu([[L('Căn trái khổ giấy', 'Align to paper left') + cnt, al('left'), 'dot'], [L('Căn giữa khổ giấy', 'Centre on the paper') + cnt, al('center'), 'dot'], [L('Căn phải khổ giấy', 'Align to paper right') + cnt, al('right'), 'dot'], null,
          [L('Căn trên khổ giấy', 'Align to paper top') + cnt, al('top'), 'dot'], [L('Căn giữa theo chiều dọc', 'Centre vertically') + cnt, al('middle'), 'dot'], [L('Căn dưới khổ giấy', 'Align to paper bottom') + cnt, al('bottom'), 'dot'], null,
          [ck(n.bold, L('Đậm', 'Bold')), tg('bold'), 'dot'], [ck(n.italic, L('Nghiêng', 'Italic')), tg('italic'), 'dot'], [ck(n.under, L('Gạch chân', 'Underline')), tg('under'), 'dot'], null,
          [L('Sao chép', 'Copy') + '  Ctrl+C', function () { v6NoteCopy(); }, 'dot'], [L('Dán', 'Paste') + '  Ctrl+V', function () { v6NotePaste(); }, 'dot'],
          [L('Thêm leader (bấm điểm mũi tên)', 'Add a leader (click the arrow point)'), function () { v6XTool({ k: 'ld', n: n.id }); }, 'edit']].concat(n.ld && n.ld.length ? [[L('Xoá mọi leader', 'Delete every leader'), function () { delete n.ld; v6Paint(); }, 'del']] : []).concat([null,
          [L('Sửa chữ', 'Edit text'), function () { v6Edit(h); }, 'ren'], [L('Xoá ghi chú', 'Delete note') + cnt, function () { v6DelNote(); }, 'del']]), e.clientX, e.clientY);
        return;
      }
      if (h && (h.kind === 'rect' || h.kind === 'rectR')) {
        V6S.rsel = h.id; v6RectCtl(); v6Paint(h);
        const ht = V6S.prev.hits.find(function (x) { return x.kind === 'rect' && x.id === h.id && x.title; }) || h;
        showMenu([[L('Sửa tên khung', 'Rename frame'), function () { v6Edit(Object.assign({}, ht, { kind: 'rect' })); }, 'ren'], [L('Xoá khung', 'Delete frame'), function () { v6DelRect(); }, 'del']], e.clientX, e.clientY);
        return;
      }
      if (h && V6S.mode === '6v' && (h.kind === 'view' || h.kind === 'iso')) {
        const n = h.kind === 'iso' ? 'iso' : h.n; V6S.vsel = n; v6Paint(h);
        showMenu([[L('Xoá view', 'Delete view'), function () { v6DelView(n); }, 'del'], [L('Về vị trí tự động', 'Back to the automatic place'), function () { v6ViewAuto(n); }, 'home']], e.clientX, e.clientY);
        return;
      }
      if (!h || V6S.mode !== 'exp' || (h.kind !== 'part' && h.kind !== 'label')) return;
      if (V6S.psels.indexOf(h.id) < 0) V6S.psels = [h.id];
      V6S.psel = h.id; v6PartRow(); v6Paint(h);
      const items = v6PartMenu(h, e).concat([null, [L('Combine (gộp body cùng khối lượng)', 'Combine (bodies of the same mass)'), function () { v6CombStart(h.id); }, 'merge']]);
      if ((V6S.grp[h.id] || []).length) items.push([L('Tách ra', 'Uncombine'), function () { v6Uncomb(h.id); }, 'split']);
      showMenu(items, e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', function (e) {
      if (!V6S.prev) return;
      if (V6S.pan) { V6S.vp = [V6S.pan.vp[0] + e.clientX - V6S.pan.x, V6S.pan.vp[1] + e.clientY - V6S.pan.y]; pc.style.cursor = 'grabbing'; v6PaintFast(); return; }
      const t = v6Hit(e); if (!t) return;
      if (V6S.box) { V6S.box.x1 = t.x; V6S.box.y1 = t.y; V6S.box.moved = V6S.box.moved || Math.abs(t.x - V6S.box.x0) + Math.abs(t.y - V6S.box.y0) > 3 * V6S.lay.dpr / V6S.lay.s; pc.style.cursor = 'crosshair'; v6PaintFast(); return; }
      if (V6S.rt) { if (V6S.rt.a) { V6S.rt.b = [t.x, t.y]; v6PaintFast(); } if (e.target === pc) pc.style.cursor = 'crosshair'; return; }
      if (V6S.xt && !V6S.drag) { if (e.target !== pc) return; v6XMove(t); pc.style.cursor = 'crosshair'; v6PaintSoon(); return; }
      if (V6S.drag && V6S.drag.x2) { v6XDrag(V6S.drag, t, e); v6PaintSoon(V6S.drag.h); return; }
      if (V6S.sct && !V6S.drag) {
        if (e.target !== pc) return;
        const st = V6S.sct;
        if (!st.a) st.hov = v6SecPoint(t); else st.pl = v6SecPlan(t);
        st.t = [t.x, t.y]; pc.style.cursor = 'crosshair'; v6PaintSoon(); return;
      }
      if (V6S.dt && !V6S.drag) {
        if (e.target !== pc) return;
        V6S.dt.hov = v6DimSnap(t);
        if (V6S.dt.a && V6S.dt.b) V6S.dt.tmp = v6DimPlace(t);
        pc.style.cursor = 'crosshair'; v6PaintSoon(); return;
      }
      if (V6S.drag && V6S.drag.dim) {
        // a dimension follows the mouse both ways: across its line moves the line, along it slides the text (Shift: only
        // the larger of the two)
        const D = V6S.drag, dm = v6Dim(D.dim), R = V6S.prev, v = dm && v6VOf(R, dm.view), fr = dm && R.frames[dm.view];
        if (dm && v && fr && v.map) {
          const A = v6DimLoc(R, R.frames, dm.view, dm.a), B = v6DimLoc(R, R.frames, dm.view, dm.b);
          if (A && B) {
            const k = v.map.S2 * fr.tr.s, dr = (t.x - D.x) / k, du = -(t.y - D.y) / k;
            let nr, nu;
            if (dm.t === 'h') { nr = 0; nu = 1; } else if (dm.t === 'v') { nr = 1; nu = 0; } else { const ar = B.r - A.r, au = B.u - A.u, l = Math.hypot(ar, au) || 1; nr = -au / l; nu = ar / l; }
            const g = v6DimGeom(v, fr, Object.assign({}, dm, { o: D.o0 }), A, B), lx = g.P2.x - g.P1.x, ly = g.P2.y - g.P1.y, ll = Math.hypot(lx, ly) || 1;
            let po = dr * nr + du * nu, pa = ((t.x - D.x) * lx + (t.y - D.y) * ly) / ll / k;
            if (e.shiftKey) { if (Math.abs(po) >= Math.abs(pa)) pa = 0; else po = 0; }
            dm.o = D.o0 + po; dm.s = Math.round((D.s0 + pa) * 100) / 100; if (!dm.s) delete dm.s;
            D.moved = true;
          }
        }
        v6PaintSoon(D.h); return;
      }
      if (!V6S.drag) {
        if (e.target !== pc) return;
        const h = t.h;
        pc.style.cursor = V6S.comb !== null ? (h && v6CombCands().has(h.id) ? 'copy' : 'default') : !h ? 'default' : h.kind === 'isoR' || h.kind === 'rectR' ? 'nwse-resize' : h.kind === 'sec' || h.kind === 'cut' ? ((v6Sec(h.id) || {}).ax === 'v' ? 'ew-resize' : 'ns-resize') : h.kind === 'view' ? (h.n === 'front' ? 'move' : (h.n === 'top' || h.n === 'bottom') ? 'ns-resize' : 'ew-resize') : 'move';
        if (h !== V6S.hov) { V6S.hov = h; v6PaintFast(); }
        return;
      }
      const D = V6S.drag, h = D.h, dx = (t.x - D.x) / V6S.lay.W, dy = (t.y - D.y) / V6S.lay.H;
      if (Math.abs(t.x - D.x) + Math.abs(t.y - D.y) > 2 * V6S.lay.dpr / V6S.lay.s) D.moved = true;
      if (!D.moved && h.kind !== 'isoR') return;
      if (h.kind === 'view') {
        const P = JSON.parse(JSON.stringify(D.pos));
        if (h.n === 'front') { P.front = [P.front[0] + dx, P.front[1] + dy]; ['left', 'right', 'back'].forEach(function (k) { P[k] += dx; }); ['top', 'bottom'].forEach(function (k) { P[k] += dy; }); }
        else if (h.n === 'top' || h.n === 'bottom') P[h.n] += dy;
        else P[h.n] += dx;
        V6S.pos = P;
      } else if (h.kind === 'iso') V6S.iso = [D.iso[0] + dx, D.iso[1] + dy];
      else if (h.kind === 'label') { if (!V6S.loff) V6S.loff = {}; V6S.loff[h.id] = [D.lof[0] + dx, D.lof[1] + dy]; }      // the label moves, the part stays
      else if (h.kind === 'part') { for (const q of (D.parts || [[h.id, D.off]])) V6S.off[q[0]] = [q[1][0] + dx, q[1][1] + dy]; }   // the picked parts move together
      else if (h.kind === 'note') { for (const q of D.notes) { q[0].x = q[1] + dx; q[0].y = q[2] + dy; } }
      else if (h.kind === 'odim') {
        // overall size: across moves the line away from the part, along slides the text (Shift: only the larger)
        if (!V6S.odo) V6S.odo = {}; if (!V6S.ods) V6S.ods = {};
        let ax = h.t === 'h' ? t.y - D.y : D.x - t.x, al = h.t === 'h' ? t.x - D.x : t.y - D.y;
        if (e.shiftKey) { if (Math.abs(ax) >= Math.abs(al)) al = 0; else ax = 0; }
        V6S.odo[h.key] = Math.round(Math.max(h.min, (D.oo ? D.oo * h.pk : h.d0) + ax) / h.pk * 100) / 100;
        const sv = Math.round((D.os + al / h.pk) * 100) / 100; if (sv) V6S.ods[h.key] = sv; else delete V6S.ods[h.key];
      }
      else if (h.kind === 'tot') V6S.tot = [D.tot[0] + dx, D.tot[1] + dy];
      else if (h.kind === 'sec') { const sc = v6Sec(h.id); if (sc) sc.p = sc.ax === 'v' ? D.p0 + dx : D.p0 + dy; }
      else if (h.kind === 'cut') {
        const sc = v6Sec(h.id), R = V6S.prev, pv = sc && R.views[sc.view], fp = sc && R.frames[sc.view];
        if (pv && fp) { const ru = v6SheetToRu(pv, fp, t.x, t.y); sc.c = Math.round((sc.ax === 'v' ? ru.r : ru.u) * 1000) / 1000; }
      }
      else if (h.kind === 'rect') { const f = v6Rect(h.id); f.x = D.rect[0] + dx; f.y = D.rect[1] + dy; v6RectSnap(f, false); }
      else if (h.kind === 'rectR') { const f = v6Rect(h.id); f.w = Math.max(0.01, D.rect[2] + dx); f.h = Math.max(0.01, D.rect[3] + dy); v6RectSnap(f, true); }
      else if (h.kind === 'isoR') D.k = Math.max(0.1, Math.min(5, D.k0 * Math.hypot(t.x - D.c[0], t.y - D.c[1]) / D.d0));
      v6PaintSoon(h);
    });
    window.addEventListener('mouseup', function () {
      if (V6S.pan) { V6S.pan = null; pc.style.cursor = 'default'; }
      if (V6S.box) {
        const B = V6S.box; V6S.box = null; pc.style.cursor = 'default';
        if (B.moved) { v6BoxPick(B); v6RotUI(); v6PartRow(); if (typeof dwRefresh === 'function') dwRefresh(false); }
        v6Paint(V6S.hov); return;
      }
      if (V6S.rt && V6S.rt.a) { v6RectMake(V6S.rt.a, V6S.rt.b); return; }
      const D = V6S.drag; if (!D) return;
      V6S.drag = null; V6S.snapG = null;
      if (D.x2) { v6XUp(D); return; }
      if (D.h.kind === 'isoR' && D.k !== D.k0) { $('v6IsoK').value = $('v6IsoKR').value = Math.round(D.k * 100); v6Paint(V6S.hov); v6Preview(); return; }
      if (D.moved && (D.h.kind === 'sec' || D.h.kind === 'cut')) {
        // dragged past its parent: it looks from the other side now
        const sc = v6Sec(D.h.id), f = sc && V6S.prev && V6S.prev.frames[sc.view];
        if (sc && f && D.h.kind === 'sec') {
          const sd = sc.ax === 'v' ? (sc.p * V6S.lay.W < f.x + f.w / 2 ? 'l' : 'r') : (sc.p * V6S.lay.H < f.y + f.h / 2 ? 't' : 'b');
          if (sd !== sc.sd) { sc.sd = sd; v6Paint(V6S.hov); v6Preview(); return; }
        }
        if (D.h.kind === 'cut' && sc && sc.c !== D.c0) { v6Paint(V6S.hov); v6Preview(); return; }
      }
      v6Paint(V6S.hov);
    });
    pc.addEventListener('mouseleave', function () { if (!V6S.drag && V6S.hov) { V6S.hov = null; v6PaintFast(); } });
    window.addEventListener('keydown', function (e) {
      if (!v6Act || V6S.edit) return;
      if (V6S.comb !== null && e.key === 'Escape') { v6CombEnd(); e.preventDefault(); e.stopPropagation(); return; }
      if (V6S.xt && e.key === 'Escape') { v6XTool(null); e.preventDefault(); e.stopPropagation(); return; }
      if (V6S.sct && e.key === 'Escape') { if (V6S.sct.a) { V6S.sct.a = null; V6S.sct.pl = null; v6Paint(); } else v6SecTool(false); e.preventDefault(); e.stopPropagation(); return; }
      if (V6S.rt && e.key === 'Escape') { V6S.rt = null; $('v6Prev').style.cursor = 'default'; v6Paint(); e.preventDefault(); e.stopPropagation(); return; }
      if (V6S.dt && e.key === 'Escape') {
        if (V6S.dt.a && !V6S.dt.redo) { V6S.dt = { a: null, b: null, view: null, hov: null, tmp: null, redo: null }; v6Paint(); } else v6DimTool(false);
        e.preventDefault(); e.stopPropagation(); return;
      }
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape' && (v6PSel().length || V6S.nsels.length)) { v6PClear(); V6S.nsel = null; V6S.nsels = []; v6RotUI(); v6PartRow(); v6Paint(); e.preventDefault(); return; }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'c' || e.key === 'C') && v6NSel().length) { v6NoteCopy(); e.preventDefault(); e.stopPropagation(); return; }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'v' || e.key === 'V') && V6S.clip && V6S.clip.length) { v6NotePaste(); e.preventDefault(); e.stopPropagation(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (V6S.isel) v6PicDel(V6S.isel); else if (V6S.nsel) v6DelNote(); else if (V6S.rsel !== null) v6DelRect(); else if (V6S.dsel) v6DelDim(); else if (V6S.vsel && V6S.mode === '6v') v6DelView(V6S.vsel); else return;
        e.preventDefault(); e.stopPropagation();
      }
    }, true);
  })();
  // picked notes (the last one clicked is V6S.nsel, the style controls show it)
  function v6NSel() {
    const ids = V6S.nsels.slice(); if (V6S.nsel !== null && ids.indexOf(V6S.nsel) < 0) ids.push(V6S.nsel);
    return ids.map(v6Note).filter(Boolean);
  }
  function v6DelNote() { const L2 = V6S.notes[V6S.mode]; v6NSel().forEach(function (n) { L2.splice(L2.indexOf(n), 1); }); V6S.nsel = null; V6S.nsels = []; v6Paint(); }
  // align note boxes to the paper (margin = the one of the scale note); left / centre / right also align the lines
  function v6NoteAlign(list, a) {
    const q = V6S.prev; if (!q || !q.hits) return;
    const o = q.o, k = q.k || 1, M = v6Metrics(o), m = 1.5 * M.font, W = o.W, H = o.H;
    for (const n of list) {
      const h = q.hits.find(function (x) { return x.kind === 'note' && x.id === n.id; }); if (!h) continue;
      const w = (h.r.w - 6) / k, hh = (h.r.h - 6) / k;
      if (a === 'left') n.x = m / W; else if (a === 'center') n.x = (W - w) / 2 / W; else if (a === 'right') n.x = (W - m - w) / W;
      else if (a === 'top') n.y = m / H; else if (a === 'middle') n.y = (H - hh) / 2 / H; else if (a === 'bottom') n.y = (H - m - hh) / H;
      if (a === 'left' || a === 'center' || a === 'right') n.align = a;
    }
    const cur = v6Note(V6S.nsel); if (cur) v6NoteCtl(cur);
    v6Paint();
  }
  // Ctrl+C / Ctrl+V: the picked notes, pasted a little lower right each time (any sheet, any drawing type)
  function v6NoteCopy() { V6S.clip = JSON.parse(JSON.stringify(v6NSel())); V6S.clipN = 0; flash(L('Đã chép ', 'Copied ') + V6S.clip.length + L(' ghi chú', ' note(s)')); }
  function v6NotePaste() {
    if (!V6S.clip || !V6S.clip.length) return;
    V6S.clipN = (V6S.clipN || 0) + 1;
    const d = 0.02 * V6S.clipN, L2 = V6S.notes[V6S.mode] || (V6S.notes[V6S.mode] = []), ids = [];
    for (const c of V6S.clip) { const n = Object.assign({}, c, { id: V6S.seq++, x: Math.min(0.97, c.x + d), y: Math.min(0.97, c.y + d) }); L2.push(n); ids.push(n.id); }
    V6S.nsels = ids; V6S.nsel = ids[ids.length - 1]; v6NoteCtl(v6Note(V6S.nsel)); v6Paint();
  }
  $('v6AddT').addEventListener('click', function () {
    if (!V6S.prev) return;
    const n = Object.assign({ id: V6S.seq++, text: L('Ghi chú', 'Note'), x: 0.06, y: 0.06 }, v6NoteVals());
    V6S.notes[V6S.mode].push(n); V6S.nsel = n.id; V6S.nsels = [n.id]; v6Paint();
    const h = (V6S.prev.hits || []).find(function (x) { return x.kind === 'note' && x.id === n.id; });
    if (h) v6Edit(h);
  });
  $('v6DelT').addEventListener('click', v6DelNote);
  // note style: size, bold, font, alignment, italic, underline, colour (the picked note; the next note starts with them)
  function v6NoteVals() { return { size: v6Num('v6Ns', 4), bold: $('v6Nb').checked, font: $('v6Nf').value, align: $('v6Na').value, italic: $('v6Ni').checked, under: $('v6Nu').checked, color: $('v6Nc').value }; }
  function v6NoteCtl(n) {
    if (!n) return;
    $('v6Ns').value = $('v6NsR').value = n.size; $('v6Nb').checked = !!n.bold; $('v6Nf').value = n.font || 'Arial'; $('v6Na').value = n.align || 'left';
    $('v6Ni').checked = !!n.italic; $('v6Nu').checked = !!n.under; $('v6Nc').value = n.color || '#111111';
  }
  ['v6Ns', 'v6NsR', 'v6Nb', 'v6Nf', 'v6Na', 'v6Ni', 'v6Nu', 'v6Nc'].forEach(function (id) {
    const f = function () { const sel = v6NSel(); if (!sel.length) return; const v = v6NoteVals(); delete v.align; sel.forEach(function (n) { Object.assign(n, v); }); v6Paint(); };
    $(id).addEventListener('input', f); $(id).addEventListener('change', f);
  });
  // frames: drawn by dragging on the sheet with the Frame tool; edge / name drag to move, corner to resize
  function v6Rect(id) { return (V6S.rects[V6S.mode] || []).find(function (f) { return f.id === id; }); }
  // a moved / resized frame lines up with the edges of the other frames (within ~8 screen px); guides show the line
  function v6RectSnap(f, size) {
    const Ly = V6S.lay; V6S.snapG = null; if (!Ly) return;
    const tx = 8 * Ly.dpr / Ly.s / Ly.W, ty = 8 * Ly.dpr / Ly.s / Ly.H, others = (V6S.rects[V6S.mode] || []).filter(function (g) { return g !== f; });
    if (!others.length) return;
    const ex = [], ey = [];
    others.forEach(function (g) { ex.push(g.x, g.x + g.w); ey.push(g.y, g.y + g.h); });
    const near = function (vals, list, t) {
      let best = null;
      for (const v of vals) for (const e of list) { const d = e - v; if (Math.abs(d) <= t && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, at: e }; }
      return best;
    };
    const G = { x: [], y: [] };
    const bx = near(size ? [f.x + f.w] : [f.x, f.x + f.w], ex, tx), by = near(size ? [f.y + f.h] : [f.y, f.y + f.h], ey, ty);
    if (bx) { if (size) f.w = Math.max(0.01, f.w + bx.d); else f.x += bx.d; G.x.push(bx.at); }
    if (by) { if (size) f.h = Math.max(0.01, f.h + by.d); else f.y += by.d; G.y.push(by.at); }
    if (G.x.length || G.y.length) V6S.snapG = G;
  }
  function v6RectCtl() { const f = v6Rect(V6S.rsel); if (!f) return; $('v6Rc').value = f.color || '#e53935'; $('v6Rs').value = $('v6RsR').value = f.ts || 5; $('v6Rw').value = $('v6RwR').value = f.lw || 0.5; $('v6Rp').value = f.tp || 'otl'; if (typeof dwSyncRibbon === 'function' && typeof DW !== 'undefined') dwSyncRibbon(); }
  // where a frame's name sits: o / i = outside / inside the frame, t / b = top / bottom, l / r = left / right
  function v6RectTitle(f, x, y, w, h, lw, fp, tw) {
    const tp = f.tp || 'otl', out = tp[0] === 'o', top = tp[1] === 't', left = tp[2] === 'l', pad = 0.2 * fp;
    const tx = left ? x + pad : x + w - pad - tw, up = out === top;           // up: the text stands on the line (baseline at the bottom)
    const ty = top ? (out ? y - lw / 2 - 0.25 * fp : y + lw / 2 + 0.25 * fp) : (out ? y + h + lw / 2 + 0.25 * fp : y + h - lw / 2 - 0.25 * fp);
    return { x: tx, y: ty, base: up ? 'bottom' : 'top', box: { x: tx - pad, y: up ? ty - 1.3 * fp + 0.25 * fp : ty - 0.25 * fp, w: tw + 2 * pad, h: 1.3 * fp } };
  }
  function v6RectTool(on) {
    V6S.rt = on ? { a: null, b: null } : null;
    if (on) { V6S.dt = null; v6CombEnd(); }
    $('v6Prev').style.cursor = on ? 'crosshair' : 'default'; v6Paint();
  }
  function v6RectMake(a, b) {
    const Ly = V6S.lay; V6S.rt = null; $('v6Prev').style.cursor = 'default';
    if (!Ly) return;
    b = b || a;
    let x = Math.min(a[0], b[0]) / Ly.W, y = Math.min(a[1], b[1]) / Ly.H, w = Math.abs(b[0] - a[0]) / Ly.W, h = Math.abs(b[1] - a[1]) / Ly.H;
    if (Math.abs(b[0] - a[0]) * Ly.s / Ly.dpr < 8 || Math.abs(b[1] - a[1]) * Ly.s / Ly.dpr < 8) { w = 0.3; h = 0.25; x = Math.min(x, 0.98 - w); y = Math.min(y, 0.98 - h); }
    const L2 = V6S.rects[V6S.mode] || (V6S.rects[V6S.mode] = []);
    const f = { id: V6S.seq++, x: x, y: y, w: w, h: h, color: $('v6Rc').value, title: L('Cụm ', 'Group ') + (L2.length + 1), ts: v6Num('v6Rs', 5), lw: v6Num('v6Rw', 0.5), tp: $('v6Rp').value || 'otl' };
    L2.push(f); V6S.rsel = f.id; V6S.nsel = null; V6S.psel = null; v6Paint();
    const ht = (V6S.prev.hits || []).find(function (q) { return q.kind === 'rect' && q.id === f.id && q.title; });
    if (ht) v6Edit(ht);
  }
  function v6DelRect() { const L2 = V6S.rects[V6S.mode] || [], f = v6Rect(V6S.rsel); if (f) L2.splice(L2.indexOf(f), 1); V6S.rsel = null; v6Paint(); }
  $('v6AddR').addEventListener('click', function () { v6RectTool(!V6S.rt); });
  $('v6DelR').addEventListener('click', v6DelRect);
  ['v6Rc', 'v6Rs', 'v6RsR', 'v6Rw', 'v6RwR', 'v6Rp'].forEach(function (id) {
    const f = function () { const r = v6Rect(V6S.rsel); if (!r) return; r.color = $('v6Rc').value; r.ts = v6Num('v6Rs', 5); r.lw = v6Num('v6Rw', 0.5); r.tp = $('v6Rp').value || 'otl'; v6Paint(); };
    $(id).addEventListener('input', f); $(id).addEventListener('change', f);
  });
  // a part picked on the exploded sheet lights up in the body lists (and the other way round, see dwBodyPick)
  function v6PickToList(h) {
    if (typeof DW === 'undefined' || !DW.doc || V6S.mode !== 'exp') return;
    let u = null;
    if (h && (h.kind === 'part' || h.kind === 'label')) { const pt = V6S.prev.parts.find(function (x) { return x.id === h.id; }); u = pt && pt.b.uid; }
    else if (h || !v6PSel().length) u = null; else return;
    if (u === DW.bsel && u === V6S.hl) return;
    DW.bsel = u; V6S.hl = u; dwTreeSel();
  }
  // ---------- turning the picked parts on their own (exploded view): Turn / Tilt / Roll sliders (degrees) and 90° steps
  const V6_ROT = ['v6Pt', 'v6Pi', 'v6Pl'];
  function v6RotUI() {
    const ids = V6S.mode === 'exp' ? v6PSel() : [], a = ids.length ? V6S.prot[V6S.psel !== null && V6S.psel >= 0 ? V6S.psel : ids[0]] || [0, 0, 0] : [0, 0, 0];
    V6_ROT.forEach(function (id, i) { if (document.activeElement !== $(id)) { $(id).value = Math.round(a[i] * 10) / 10; } $(id + 'R').value = a[i]; $(id).disabled = $(id + 'R').disabled = !ids.length; });
    if (typeof dwSyncRibbon === 'function' && typeof DW !== 'undefined') dwSyncRibbon();
  }
  // wrap an angle into -180..180
  const v6Wrap = function (v) { v = ((v + 180) % 360 + 360) % 360 - 180; return Math.abs(v) < 1e-9 ? 0 : v; };
  function v6RotSet(axis, v, add) {
    const ids = v6PSel(); if (!ids.length || V6S.mode !== 'exp') return;
    for (const id of ids) {
      const a = (V6S.prot[id] || [0, 0, 0]).slice();
      a[axis] = v6Wrap(add ? a[axis] + v : v);
      if (!a[0] && !a[1] && !a[2]) delete V6S.prot[id]; else V6S.prot[id] = a;
    }
    v6RotUI(); v6Preview();
  }
  function v6RotReset() { for (const id of v6PSel()) delete V6S.prot[id]; v6RotUI(); v6Preview(); }
  V6_ROT.forEach(function (id, i) {
    $(id).addEventListener('input', function () { const v = parseFloat(this.value); if (isFinite(v)) v6RotSet(i, v, false); });
  });
  // part row in the panel: rename / material of the selected part, straight onto the body
  v6MatOpts($('v6PMat'));
  $('v6PName').addEventListener('change', function () { const b = S.bodies.find(function (x) { return x.id === V6S.psel; }); if (b) { v6SetName(b, this.value); v6PartRow(); v6Paint(); } });
  $('v6PName').addEventListener('keydown', function (e) { if (e.key === 'Enter') this.blur(); e.stopPropagation(); });
  $('v6PMat').addEventListener('change', function () {           // every picked part takes the material
    const v = this.value, bs = v6PSel().map(function (id) { return S.bodies.find(function (x) { return x.id === id; }); }).filter(Boolean);
    if (bs.length) { bs.forEach(function (b) { v6SetMat(b, v); }); v6PartRow(); v6Paint(); }
  });
  // the body list / Properties changed a name, material or what is shown: follow
  let v6Sig = '';
  setInterval(function () {
    if (!v6Act || !V6S.prev) return;
    const sig = S.bodies.map(function (b) { return b.id + ':' + b.name + ':' + b.material + ':' + b.density + ':' + (b.visible ? 1 : 0) + (S.sel.has(b) ? 1 : 0) + ':' + b.color.join(','); }).join('|');
    if (v6Sig && sig !== v6Sig) {
      const geoSig = function (s) { return s.split('|').map(function (x) { const p = x.split(':'); return p[0] + p[4].charAt(0) + p[5]; }).join('|'); };
      if (geoSig(sig) !== geoSig(v6Sig)) v6Preview(); else { v6PartRow(); v6Paint(); }
    }
    v6Sig = sig;
  }, 700);

  // the panel and the sheet window move by their title bars (the sheet also resizes from its corner)
  function v6Move(el, hd, key) {
    try { const s = JSON.parse(localStorage.getItem(key) || 'null'); if (s && s.l) { el.style.left = s.l; el.style.top = s.t; el.style.right = 'auto'; if (s.w) { el.style.width = s.w; el.style.height = s.h; } } } catch (e) { }
    let dr = null;
    hd.addEventListener('mousedown', function (e) {
      if (e.target.closest('button,input,select') || el.closest('#dws')) return;
      const r = el.getBoundingClientRect(), pr = el.offsetParent.getBoundingClientRect();
      dr = { x: e.clientX - r.left, y: e.clientY - r.top, pr: pr }; e.preventDefault();
    });
    window.addEventListener('mousemove', function (e) {
      if (!dr) return;
      el.style.right = 'auto';
      el.style.left = Math.max(0, Math.min(dr.pr.width - 60, e.clientX - dr.pr.left - dr.x)) + 'px';
      el.style.top = Math.max(0, Math.min(dr.pr.height - 30, e.clientY - dr.pr.top - dr.y)) + 'px';
    });
    const save = function () { try { localStorage.setItem(key, JSON.stringify({ l: el.style.left, t: el.style.top, w: el.style.width, h: el.style.height })); } catch (e) { } };
    window.addEventListener('mouseup', function () { if (dr) { dr = null; save(); } });
    return save;
  }
  $('tpop').parentNode.appendChild($('pop_v6')); $('tpop').parentNode.appendChild($('v6Sheet'));
  $('v6VzR').addEventListener('input', function () { $('v6Vz').value = this.value; v6ZoomTo(+this.value / 100); });
  $('v6Vz').addEventListener('input', function () { const v = parseFloat(this.value); if (isFinite(v) && v > 0) { $('v6VzR').value = v; v6ZoomTo(v / 100); } });
  ['v6VzR', 'v6Vz'].forEach(function (id) { $(id).addEventListener('keydown', function (e) { e.stopPropagation(); }); });
  $('v6VzFit').addEventListener('click', v6Fit);
  v6Move($('pop_v6'), document.querySelector('#pop_v6 .pophd'), 'mx.v6Pop');
  const v6SaveSheet = v6Move($('v6Sheet'), document.querySelector('#v6Sheet .v6hd'), 'mx.v6Sheet');
  if (window.ResizeObserver) {
    let last = '';
    new ResizeObserver(function () {
      const el = $('v6Sheet'), s = el.clientWidth + 'x' + el.clientHeight;
      if (!el.classList.contains('on') || s === last) return;
      last = s; v6Preview(); if (el.style.width) v6SaveSheet();
    }).observe($('v6Sheet'));
  }
  // shown / hidden by the Drawing Workspace
  function v6Activate(on) {
    v6Act = !!on;
    $('pop_v6').classList.toggle('on', v6Act); $('v6Sheet').classList.toggle('on', v6Act);
    if (!v6Act && V6S.edit) v6EditDone(false);
    if (!v6Act) { V6S.comb = null; v6VcDrop(); }        // the kept view pictures go with the closed sheet
    if (v6Act) v6Preview();
  }

  document.querySelectorAll('#pop_v6 input, #pop_v6 select').forEach(function (el) {
    if (/^v6(Ns|NsR|Nb|PName|PMat|Pt|PtR|Pi|PiR|Pl|PlR|Rp|SnOn|SnPos|SnS|SnSR|SnB|SnI|SnH)$/.test(el.id)) return;
    el.addEventListener('input', v6Preview); el.addEventListener('change', v6Preview);
  });
  // sheet name: only the sheet is drawn again, the views stay
  ['v6SnOn', 'v6SnPos', 'v6SnS', 'v6SnB', 'v6SnI', 'v6SnH'].forEach(function (id) { ['input', 'change'].forEach(function (ev) { $(id).addEventListener(ev, function () { if (v6Act && V6S.prev) v6Paint(); }); }); });
  V6_PAIRS.forEach(function (p) {
    const r = $(p[0]), n = $(p[1]);
    r.addEventListener('input', function () { n.value = r.value; n.dispatchEvent(new Event('input')); });
    n.addEventListener('input', function () { r.value = n.value; });
  });
  // views switched or the sheet changed: a hand placement would no longer fit
  // a view switched on gets its automatic place, the others stay where they were put
  ['v6Scale', 'v6ScA', 'v6ScB', 'v6ScR', 'v6Paper', 'v6Ori', 'v6DimW', 'v6DimD', 'v6DimH', 'v6Lbl', 'v6ScN', 'v6Zm', 'v6Fs'].forEach(function (id) { $(id).addEventListener('change', function () { V6S.pos = null; V6S.iso = null; }); });
  $('v6Iso').addEventListener('change', function () { V6S.iso = null; });
  $('v6Ex').addEventListener('change', function () { V6S.off = {}; });
  function v6Rot(M) {
    const R = V6S.R;
    V6S.R = [0, 1, 2].map(function (i) { return [0, 1, 2].map(function (j) { return M[i][0] * R[0][j] + M[i][1] * R[1][j] + M[i][2] * R[2][j]; }); });
    V6S.pos = null; V6S.iso = null; v6Preview();
  }
  $('v6RotZ').addEventListener('click', function () { v6Rot([[0, -1, 0], [1, 0, 0], [0, 0, 1]]); });
  $('v6RotZm').addEventListener('click', function () { v6Rot([[0, 1, 0], [-1, 0, 0], [0, 0, 1]]); });
  $('v6Tip').addEventListener('click', function () { v6Rot([[1, 0, 0], [0, 0, -1], [0, 1, 0]]); });
  $('v6Auto').addEventListener('click', function () {
    if (V6S.mode !== 'exp' && v6AutoEven()) { v6Preview(); return; }
    if (V6S.mode === 'exp' && v6AutoExp()) { v6Paint(); return; }
    V6S.pos = null; V6S.iso = null; V6S.off = {}; v6Preview();
  });
  // custom scale a : b — the slider runs on a log scale from 1:100 to 100:1
  function v6ScSync() { const a = parseFloat($('v6ScA').value) || 1, b = parseFloat($('v6ScB').value) || 1; $('v6ScR').value = Math.max(-2, Math.min(2, Math.log10(a / b))).toFixed(2); }
  $('v6ScR').addEventListener('input', function () {
    const r = Math.pow(10, +this.value), nice = function (v) { return v >= 10 ? Math.round(v) : Math.round(v * 10) / 10; };
    if (r >= 1) { $('v6ScA').value = nice(r); $('v6ScB').value = 1; } else { $('v6ScA').value = 1; $('v6ScB').value = nice(1 / r); }
  });
  ['v6ScA', 'v6ScB'].forEach(function (id) { $(id).addEventListener('input', v6ScSync); });
  // ---------- the two drawings (6 view / Exploded view): own settings, switched in the panel, saved with the session
  function v6Ctls() { return Array.from(document.querySelectorAll('#pop_v6 input, #pop_v6 select')).filter(function (el) { return el.type !== 'range' && !/^v6(Ns|Nb|Nf|Na|Ni|Nu|Nc|Rc|Rs|Rw|Rp|PName|PMat|Pt|Pi|Pl)$/.test(el.id); }); }
  function v6Key(el) { return el.id || (el.dataset.v ? 'v:' + el.dataset.v : ''); }
  function v6Snap() { const c = {}; v6Ctls().forEach(function (el) { const k = v6Key(el); if (k) c[k] = el.type === 'checkbox' ? el.checked : el.value; }); return c; }
  // settings saved before the overall size had three switches: the one Dimensions switch sets all three
  function v6CfgMig(c) { return c && 'v6Dim' in c && !('v6DimW' in c) ? Object.assign({}, c, { v6DimW: c.v6Dim, v6DimD: c.v6Dim, v6DimH: c.v6Dim }) : c; }
  function v6Apply(c) {
    c = v6CfgMig(c);
    v6Ctls().forEach(function (el) { const k = v6Key(el); if (!k || !(k in c)) return; if (el.type === 'checkbox') el.checked = !!c[k]; else el.value = c[k]; });
    V6_PAIRS.forEach(function (p) { $(p[0]).value = $(p[1]).value; }); v6ScSync();
  }
  function v6StGet() { return { R: V6S.R, pos: V6S.pos, iso: V6S.iso, off: V6S.off, prot: V6S.prot, tot: V6S.tot, grp: V6S.grp, odo: V6S.odo, ods: V6S.ods, loff: V6S.loff }; }
  function v6StSet(t) { t = t || {}; V6S.R = t.R || [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; V6S.pos = t.pos || null; V6S.iso = t.iso || null; V6S.off = t.off || {}; V6S.prot = t.prot || {}; V6S.tot = t.tot || null; V6S.grp = t.grp || {}; V6S.odo = t.odo || {}; V6S.ods = t.ods || {}; V6S.loff = t.loff || {}; }
  function v6SetMode(m) {
    if (V6S.edit) v6EditDone(false);
    V6S.dt = null; V6S.sct = null; V6S.xt = null; V6S.isel = null; V6S.dsel = null; V6S.vsel = null;
    V6S.comb = null;
    if (m !== V6S.mode) { V6S.cfg[V6S.mode] = v6Snap(); V6S.st[V6S.mode] = v6StGet(); V6S.mode = m; v6Apply(V6S.cfg[m]); v6StSet(V6S.st[m]); }
    V6S.nsel = null; V6S.nsels = []; V6S.psel = null; V6S.psels = []; V6S.rsel = null; V6S.rt = null; v6Sync(); v6Preview();
  }
  document.querySelectorAll('#v6Seg button').forEach(function (b) { b.addEventListener('click', function () { v6SetMode(b.dataset.k); }); });
  V6S.def = v6Snap(); V6S.cfg = { '6v': v6Snap(), exp: v6Snap() };
  // ---------- drawing state: one plain object (copy) per sheet; v6Grab reads it from the panel + V6S, v6Put writes it back
  function v6Grab() {
    V6S.cfg[V6S.mode] = v6Snap(); V6S.st[V6S.mode] = v6StGet();
    return JSON.parse(JSON.stringify({ mode: V6S.mode, cfg: V6S.cfg, st: V6S.st, notes: V6S.notes, rects: V6S.rects, seq: V6S.seq, dims: V6S.dims, secs: V6S.secs, xvs: V6S.xvs, pics: V6S.pics, hide: V6S.hide }));
  }
  function v6Blank() {
    return { mode: '6v', cfg: { '6v': Object.assign({}, V6S.def), exp: Object.assign({}, V6S.def) }, st: { '6v': {}, exp: {} }, notes: { '6v': [], exp: [] }, rects: { '6v': [], exp: [] }, seq: 1, dims: { '6v': [], exp: [] }, secs: { '6v': [], exp: [] }, xvs: { '6v': [], exp: [] }, pics: { '6v': [], exp: [] }, hide: [] };
  }
  function v6Put(d) {
    if (V6S.edit) v6EditDone(false);
    d = JSON.parse(JSON.stringify(d || v6Blank()));
    const cf = d.cfg || {}, sd = d.st || {};
    V6S.cfg = { '6v': Object.assign({}, V6S.def, v6CfgMig(cf['6v'])), exp: Object.assign({}, V6S.def, v6CfgMig(cf.exp)) };
    for (const m of ['6v', 'exp']) { const t = sd[m] || {}; V6S.st[m] = { R: t.R, pos: t.pos, iso: t.iso, tot: t.tot, off: t.off || {}, prot: t.prot || {}, grp: t.grp || {}, odo: t.odo || {}, ods: t.ods || {}, loff: t.loff || {} }; }
    const nt = d.notes || {};
    V6S.notes = { '6v': nt['6v'] || [], exp: nt.exp || [] };
    const rc = d.rects || {}; V6S.rects = { '6v': rc['6v'] || [], exp: rc.exp || [] };
    const dd = d.dims || {}; V6S.dims = { '6v': dd['6v'] || [], exp: dd.exp || [] };
    const ds = d.secs || {}; V6S.secs = { '6v': ds['6v'] || [], exp: [] };
    const dx = d.xvs || {}; V6S.xvs = { '6v': dx['6v'] || [], exp: [] };
    const dp = d.pics || {}; V6S.pics = { '6v': dp['6v'] || [], exp: dp.exp || [] };
    V6S.hide = Array.isArray(d.hide) ? d.hide.slice() : [];
    V6S.seq = Math.max(d.seq || 1, 1 + Math.max.apply(null, [0].concat(V6S.notes['6v'], V6S.notes.exp, V6S.rects['6v'], V6S.rects.exp, V6S.dims['6v'], V6S.secs['6v'], V6S.xvs['6v'], V6S.pics['6v'], V6S.pics.exp).map(function (n) { return n.id || 0; })));
    V6S.mode = d.mode === 'exp' ? 'exp' : '6v'; v6Apply(V6S.cfg[V6S.mode]); v6StSet(V6S.st[V6S.mode]);
    V6S.nsel = null; V6S.nsels = []; V6S.psel = null; V6S.psels = []; V6S.rsel = null; V6S.rt = null; V6S.prev = null; V6S.comb = null; V6S.dt = null; V6S.sct = null; V6S.xt = null; V6S.isel = null; V6S.dsel = null; V6S.vsel = null; v6Sync(); v6Preview();
  }
  // body references (hand placements, combined groups) through f: id -> other key (undefined = drop)
  function v6MapIds(d, f) {
    d = JSON.parse(JSON.stringify(d));
    for (const m of ['6v', 'exp']) {
      const t = (d.st || {})[m]; if (!t) continue;
      const off = {}, grp = {}, prot = {}, loff = {};
      for (const k in (t.off || {})) { const n = f(k); if (n !== undefined) off[n] = t.off[k]; }
      for (const k in (t.loff || {})) { const n = f(k); if (n !== undefined) loff[n] = t.loff[k]; }
      for (const k in (t.prot || {})) { const n = f(k); if (n !== undefined) prot[n] = t.prot[k]; }
      for (const k in (t.grp || {})) { const n = f(k); if (n !== undefined) grp[n] = t.grp[k].map(function (x) { return f(String(x)); }).filter(function (x) { return x !== undefined; }); }
      t.off = off; t.grp = grp; t.prot = prot; t.loff = loff;
    }
    return d;
  }
  // session: body ids change when a session is opened, so body references are kept by body order
  function v6IdToIdx() { const idx = new Map(S.bodies.map(function (b, i) { return [String(b.id), i]; })); return function (k) { return idx.get(String(k)); }; }
  function v6IdxToId() { const ids = S.bodies.map(function (b) { return b.id; }); return function (k) { return ids[+k]; }; }
  function v6Dump() { return v6MapIds(v6Grab(), v6IdToIdx()); }
  function v6Load(d) { v6Put(d ? v6MapIds(d, v6IdxToId()) : null); }
  $('v6Save').addEventListener('click', function () {
    v6Full().then(function (r) {
      download([r.blob], 'mrt_' + (r.o.exp ? 'exploded' : '6view') + '_' + r.o.dpi + 'dpi.' + r.o.fmt);
      flash(L('Đã lưu ảnh ', 'Saved the picture ') + r.o.W + ' × ' + r.o.H + ' px, ' + r.o.dpi + ' dpi, ' + v6Size(r.blob.size));
      const e = $('v6Est'); if (e) e.textContent = v6Size(r.blob.size) + ' (' + r.o.fmt.toUpperCase() + L(', đã lưu)', ', saved)');
    }).catch(showError);
  });
  // copy: a picture sized for an e-mail (long side ~2000 px, white background, lines at least ~1.3 px), whatever the
  // export settings are
  const V6_MAILPX = 2000;
  async function v6MailBlob() {
    const o = v6Sync(); o.fmt = 'png'; o.bg = 'w';
    const k = Math.min(1, V6_MAILPX / Math.max(o.W, o.H)), ppmm = o.dpi / 25.4;
    o.lw = Math.max(o.lw, 1.3 / (ppmm * k));
    const R = await v6Render(o, k, 2), cv = v6Sheet(o, R, k);
    return { blob: await new Promise(function (r) { cv.toBlob(r, 'image/png'); }), w: cv.width, h: cv.height };
  }
  $('v6Copy').addEventListener('click', function () {
    if (busy) return;
    setBusy(true, L('Đang chép ảnh…', 'Copying the picture…'));
    busyPaint().then(v6MailBlob).then(function (r) {
      setBusy(false);
      return navigator.clipboard.write([new ClipboardItem({ 'image/png': r.blob })]).then(function () { flash(L('Đã chép ảnh vào clipboard (', 'Picture copied to the clipboard (') + r.w + ' × ' + r.h + ' px)'); });
    }).catch(function (e) { setBusy(false); showError(e); });
  });
