
  // ===================== Section view of the 3D workspace, the way Onshape does it =====================
  // S.sec = { on, mode: 'std' | 'int', planes: [..], cur, xmode: 'ex' | 'in', items: [body uid] }
  //   std: a point is cut away when it is in front of ANY plane; int: only where it is in front of ALL of them (the region the planes share).
  //   plane = { axis, nPick, nView, n (unit normal), d (dot(n, p) = d), flip, u (direction the hatch is counted from), c (where the arrow stands),
  //             s (slider 0..1), fs (d still follows s), wait (added, no face picked yet: does not cut), tu / tv / base (the two tilt sliders) }
  // S.sec.flip / axis / n / s / d ... read and write the current plane.
  // The cut faces are drawn by the graphics card (stencil count of the surfaces before and behind the plane), so the mesh is never sliced.
  const SEC_MAX = 6;
  function secPlane(o) {
    return Object.assign({ axis: 'pick', flip: false, n: [0, 0, 1], s: 0.5, fs: true, d: 0, min: -1, max: 1, nView: [0, 0, 1], nPick: [0, 0, 1], u: null, c: null, wait: false, tu: 0, tv: 0, base: null }, o || {});
  }
  function secNew(o) {
    const sc = { on: false, mode: 'std', planes: [secPlane()], cur: 0, xmode: 'ex', items: [] };
    ['axis', 'flip', 'n', 's', 'd', 'min', 'max', 'nView', 'nPick'].forEach(function (k) {
      Object.defineProperty(sc, k, { get: function () { return sc.planes[sc.cur][k]; }, set: function (v) { const p = sc.planes[sc.cur]; p[k] = v; if (k === 's') p.fs = true; if (k !== 'flip') p.wait = false; } });
    });
    if (o && o.planes && o.planes.length) {
      sc.on = !!o.on; sc.mode = o.mode === 'int' ? 'int' : 'std'; sc.xmode = o.xmode === 'in' ? 'in' : 'ex'; sc.items = (o.items || []).slice();
      sc.planes = o.planes.slice(0, SEC_MAX).map(secPlane); sc.cur = Math.max(0, Math.min(sc.planes.length - 1, o.cur | 0));
    } else if (o) for (const k of ['on', 'flip', 'axis', 'nView', 'nPick', 's']) if (o[k] !== undefined) sc[k] = o[k];   // sessions up to v1.24
    return sc;
  }
  const clipOn = function () { return S.sec.on && !(S.cmp && S.cmp.split); };
  // the planes that cut: { p, n, w, i }, cut side = dot(n, x) > w. A hair inside the kept side, so that a face lying exactly
  // on the plane (Section snapped to it) is always on the same side
  function secClips() {
    const out = [], e = Math.max(mainCam.radius, 1e-6) * 2e-5;
    S.sec.planes.forEach(function (p, i) { if (!p.wait) out.push({ p: p, i: i, n: p.flip ? V.mul(p.n, -1) : p.n, w: (p.flip ? -p.d : p.d) - e }); });
    return out;
  }
  function secCutAt(cl, x) {
    if (!cl.length) return false;
    const all = S.sec.mode === 'int';
    for (const c of cl) if ((V.dot(c.n, x) > c.w) !== all) return !all;
    return all;
  }
  // is x, a point of plane k, on the border of what is cut away?
  function secOnCap(cl, k, x) {
    const all = S.sec.mode === 'int';
    for (let j = 0; j < cl.length; j++) if (j !== k && (V.dot(cl[j].n, x) > cl[j].w) !== all) return false;
    return true;
  }
  function secHits(b) {                                      // is this body cut? (an empty list cuts everything)
    const sc = S.sec;
    return !sc.items.length || (sc.items.indexOf(b.uid) >= 0) === (sc.xmode === 'in');
  }
  // uniforms of SEC_GLSL for the program in use; b: the body drawn next (null: anything else)
  function secUniforms(u) {
    const cl = secClips(), a = new Float32Array(4 * SEC_MAX);
    cl.forEach(function (c, i) { a[4 * i] = c.n[0]; a[4 * i + 1] = c.n[1]; a[4 * i + 2] = c.n[2]; a[4 * i + 3] = c.w; });
    gl.uniform4fv(u.uClip, a); gl.uniform1i(u.uClipN, cl.length); gl.uniform1i(u.uClipAll, S.sec.mode === 'int' ? 1 : 0);
  }
  const secFor = function (b) { return clipOn() && (!b || secHits(b)) ? 1 : 0; };
  function secBody(b) { gl.uniform1f(U.uClipOn, secFor(b)); }

  // ---------- the planes and the bodies they cross
  function secRange(p) {
    let mn = Infinity, mx = -Infinity;
    for (const b of visibleBodies()) {
      const bb = bodyBox(b, true);
      for (let c = 0; c < 8; c++) {
        const v = V.dot(p.n, [c & 1 ? bb.max[0] : bb.min[0], c & 2 ? bb.max[1] : bb.min[1], c & 4 ? bb.max[2] : bb.min[2]]);
        if (v < mn) mn = v; if (v > mx) mx = v;
      }
    }
    return mx > mn ? [mn, mx] : null;
  }
  function secBasis(p) {                                     // p.u stays put while the plane turns, so the hatch does not jump
    let u = p.u ? V.sub(p.u, V.mul(p.n, V.dot(p.u, p.n))) : [0, 0, 0];
    if (V.len(u) < 0.05) { const a = Math.abs(p.n[0]) < 0.9 && Math.abs(p.n[2]) > 0.5 ? [1, 0, 0] : Math.abs(p.n[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]; u = V.cross(a, p.n); }
    p.u = V.norm(u);
    return [p.u, V.norm(V.cross(p.n, p.u))];
  }
  function updateSection() {
    const sc = S.sec;
    for (const p of sc.planes) {
      p.n = p.axis === 'x' ? [1, 0, 0] : p.axis === 'y' ? [0, 1, 0] : p.axis === 'z' ? [0, 0, 1] : p.axis === 'view' ? p.nView : p.nPick;
      const r = secRange(p);
      p.min = r ? r[0] : -1; p.max = r ? r[1] : 1;
      if (p.fs) { p.d = p.min + p.s * (p.max - p.min); if (sc.on && r && !p.wait) p.fs = false; }   // from now on the plane stays where it is in space
      else { const s = Math.max(0, Math.min(1, (p.d - p.min) / (p.max - p.min))); if (Math.abs(s - p.s) > 1e-9) p.s = s; }
      secBasis(p);
    }
    secUI(); dirty = true;
  }
  // where the arrow of a plane stands: the picked point (or the middle of the scene) brought onto the plane
  function secPos(p) { const c = p.c || mainCam.center; return V.add(c, V.mul(p.n, p.d - V.dot(c, p.n))); }
  function secSetN(p, n, keep) {                             // turn the plane about its arrow
    const c = secPos(p);
    p.c = c; p.n = p.nPick = V.norm(n); p.axis = 'pick'; p.d = V.dot(p.n, c); p.fs = false; p.wait = false;
    if (!keep) { p.base = null; p.tu = p.tv = 0; }
    updateSection();
  }
  function secTilt(k, deg) {
    const p = S.sec.planes[S.sec.cur];
    if (!p.base) { const B = secBasis(p); p.base = { n: p.n.slice(), u: B[0], v: B[1] }; p.tu = p.tv = 0; }
    p[k] = deg;
    const B = p.base, a = p.tu * Math.PI / 180, b = p.tv * Math.PI / 180;
    const n1 = V.add(V.mul(B.n, Math.cos(a)), V.mul(B.u, Math.sin(a)));
    if (!S.sec.on) { S.sec.on = true; updateSection(); }
    p.u = B.u.slice(); secSetN(p, V.add(V.mul(n1, Math.cos(b)), V.mul(B.v, Math.sin(b))), true);
  }

  // ---------- hatch: two bodies that touch (their boxes meet) never get the same direction
  let secHat = null;
  function secHatch(b) {
    if (secHat && secHat.has(b.uid)) return secHat.get(b.uid);
    secHat = new Map();
    const e = Math.max(mainCam.radius, 1e-6) * 2e-3, L0 = S.bodies.map(function (x) { return { u: x.uid, b: bodyBox(x, false), k: 0 }; });
    L0.forEach(function (x, i) {
      const used = new Set(), p = x.b;
      for (let j = 0; j < i; j++) {
        const q = L0[j].b;
        if (p.min[0] <= q.max[0] + e && q.min[0] <= p.max[0] + e && p.min[1] <= q.max[1] + e && q.min[1] <= p.max[1] + e && p.min[2] <= q.max[2] + e && q.min[2] <= p.max[2] + e) used.add(L0[j].k);
      }
      while (used.has(x.k)) x.k++;
      secHat.set(x.u, x.k);
    });
    return secHat.get(b.uid) || 0;
  }

  // ---------- look: sliders of the panel, kept for next time
  const SEC_LOOK0 = { gap: 9, ink: 70, edge: 2 }, SECL = Object.assign({}, SEC_LOOK0);
  try { const o = JSON.parse(localStorage.getItem('mx.secLook') || 'null'); if (o) for (const k in SEC_LOOK0) if (isFinite(o[k])) SECL[k] = +o[k]; } catch (e) { /* no storage */ }

  // ---------- drawing the cut faces
  let SG = null;
  const SEC_BVS = '#version 300 es\nin vec3 aPos;uniform mat4 uM;uniform mat3 uR;uniform vec3 uT;uniform vec3 uS;out vec3 vW;' +
    'void main(){vec3 w=(uM*vec4(aPos,1.0)).xyz;vW=w;gl_Position=vec4((uR*(w-uT))*uS,1.0);}';
  const SEC_BFS = '#version 300 es\nprecision highp float;in vec3 vW;uniform vec4 uPl;out vec4 o;void main(){if(dot(uPl.xyz,vW)<=uPl.w)discard;o=vec4(0.0);}';
  const SEC_QVS = '#version 300 es\nuniform vec3 uC;uniform vec3 uA;uniform vec3 uB;uniform mat3 uR;uniform vec3 uT;uniform vec3 uS;out vec3 vW;' +
    'void main(){vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.0-1.0;vec3 w=uC+uA*q.x+uB*q.y;vW=w;gl_Position=vec4((uR*(w-uT))*uS,1.0);}';
  const SEC_QFS = '#version 300 es\nprecision highp float;in vec3 vW;uniform vec4 uCol;uniform vec4 uId;uniform int uMe;' + SEC_GLSL +
    'layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;' +
    'void main(){for(int j=0;j<uClipN;j++)if(j!=uMe&&(dot(uClip[j].xyz,vW)>uClip[j].w)!=(uClipAll==1))discard;o0=uCol;o1=uId;}';
  // hatch and outline, from the picture of the cut faces (colour, who it is, depth)
  const SEC_FFS = '#version 300 es\nprecision highp float;uniform sampler2D uTc;uniform sampler2D uTi;uniform highp sampler2D uTd;uniform mat3 uR;uniform vec3 uT;uniform vec3 uS;' +
    'uniform vec3 uPU[' + SEC_MAX + '];uniform vec3 uPV[' + SEC_MAX + '];uniform float uGap;uniform float uInk;uniform float uEdge;uniform float uLw;uniform int uHot;out vec4 o;' +
    'const float ANG[10]=float[10](45.0,135.0,15.0,105.0,75.0,165.0,0.0,90.0,30.0,120.0);' +
    'void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 id=texelFetch(uTi,p,0);if(id.a==0.0)discard;' +
    'float d=texelFetch(uTd,p,0).r;ivec2 sz=textureSize(uTi,0);vec2 f=vec2(sz);' +
    'vec3 v=vec3((gl_FragCoord.xy/f*2.0-1.0)/uS.xy,(2.0*d-1.0)/uS.z);vec3 W=v*uR+uT;' +
    'int k=int(id.a*255.0+0.5)-1,pi=int(id.b*255.0+0.5);vec3 pu=uPU[pi],pv=uPV[pi];' +
    'float a=radians(ANG[k%10]);float sp=uGap*(k<10?1.0:k<20?0.6:1.6);vec3 h=(pv*cos(a)-pu*sin(a))/sp;' +
    // how fast the hatch runs across the screen: exact, from the plane itself
    'vec3 n=uR*cross(pu,pv);n.z=abs(n.z)<1e-4?1e-4:n.z;vec3 hv=uR*h;vec2 g=vec2((hv.x-hv.z*n.x/n.z)*2.0/(uS.x*f.x),(hv.y-hv.z*n.y/n.z)*2.0/(uS.y*f.y));' +
    'float hg=max(length(g),1e-9);float t=dot(W-uT,h)+dot(uT,h);float ds=abs(fract(t)-0.5)/hg;' +
    'float c=clamp(uLw*0.5+0.5-ds,0.0,1.0);c=mix(c,min(uLw*hg,1.0),smoothstep(0.25,0.5,hg));' +
    'vec3 b=texelFetch(uTc,p,0).rgb;if(pi==uHot)b=mix(b,vec3(1.0,0.78,0.52),0.6);b*=0.8+0.2*abs(n.z);' +
    'vec3 q=mix(b,b*0.12,c*uInk);' +
    'if(uEdge>0.0){int r=int(ceil(uEdge));float m=99.0;for(int y=-r;y<=r;y++)for(int x=-r;x<=r;x++){' +
    'vec4 i2=texelFetch(uTi,clamp(p+ivec2(x,y),ivec2(0),sz-1),0);if(i2!=id)m=min(m,length(vec2(float(x),float(y))));}' +
    'q=mix(q,vec3(0.02,0.025,0.03),clamp(uEdge-m+1.0,0.0,1.0));}' +
    'o=vec4(q,1.0);gl_FragDepth=max(0.0,d-1e-6);}';
  function secGL() {
    if (SG) return SG.bad ? null : SG;
    SG = { bad: true };
    const cam3 = ['uR', 'uT', 'uS'];
    const b = zsProgram(SEC_BVS, SEC_BFS, ['uM', 'uPl'].concat(cam3), ['aPos']);
    const q = zsProgram(SEC_QVS, SEC_QFS, ['uC', 'uA', 'uB', 'uCol', 'uId', 'uMe', 'uClip', 'uClipN', 'uClipAll'].concat(cam3));
    const f = zsProgram(ZS_QVS, SEC_FFS, ['uTc', 'uTi', 'uTd', 'uPU', 'uPV', 'uGap', 'uInk', 'uEdge', 'uLw', 'uHot'].concat(cam3));
    if (!b || !q || !f) return null;
    SG = { bad: false, b: b, q: q, f: f, vao: gl.createVertexArray(), fb: null, w: 0, h: 0, key: '', n: 0 };
    return SG;
  }
  function secTargets(G, w, h) {
    if (G.fb && G.w === w && G.h === h) return true;
    if (G.fb) { gl.deleteFramebuffer(G.fb); G.tex.forEach(function (t) { gl.deleteTexture(t); }); }
    G.fb = gl.createFramebuffer(); G.w = w; G.h = h; G.key = '';
    gl.activeTexture(gl.TEXTURE4); gl.bindFramebuffer(gl.FRAMEBUFFER, G.fb);
    const tex = function (inner, fmt, type, at) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, t, 0); return t;
    };
    G.tex = [tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.COLOR_ATTACHMENT0), tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.COLOR_ATTACHMENT1), tex(gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8, gl.DEPTH_STENCIL_ATTACHMENT)];
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
    if (!ok) SG = { bad: true };
    return ok;
  }
  function secCam(u) {
    const R = cam.R;
    gl.uniformMatrix3fv(u.uR, false, [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
    gl.uniform3f(u.uT, cam.target[0], cam.target[1], cam.target[2]);
    gl.uniform3f(u.uS, 1 / (cam.zoom * cam.w / H), 1 / cam.zoom, -1 / depthRange());
  }
  // the bodies with a cut face: shown, cut, closed, crossed by a plane
  function secCapBodies() { return S.bodies.filter(function (b) { return b.visible && !S.ghostHide.has(b) && !b.geo.surf && !b.geo.walls && b.geo.indices.length && secHits(b); }); }
  function secCaps(pw, ph) {
    if (!gl || !clipOn()) return;
    const cl = secClips(), G = cl.length ? secGL() : null, dpr = window.devicePixelRatio || 1;
    if (!G || !secTargets(G, pw, ph)) return;
    const list = secCapBodies(), w = viewer();
    // nothing moved since the last picture: only the hatch is laid again
    const key = [cam.R, cam.target, cam.zoom, cam.center, cam.radius, S.sec.mode, cl.map(function (c) { return c.n.concat(c.w, c.i); }).join('|'),
      list.map(function (b) { return tbGeoId(b.geo) + ',' + dispMatrix(b) + ',' + b.color + ',' + (S.sel.has(b) ? 1 : 0) + ',' + secHatch(b); }).join('|')].join(';');
    if (key !== G.key) { G.key = key; secStencil(G, cl, list, w, pw, ph); }
    if (!G.n) { gl.useProgram(prog); return; }
    const u = G.f.u, PU = new Float32Array(3 * SEC_MAX), PV = new Float32Array(3 * SEC_MAX);
    cl.forEach(function (c, i) { const B = secBasis(c.p); PU.set(B[0], 3 * i); PV.set(B[1], 3 * i); });
    gl.useProgram(G.f.p); secCam(u); gl.bindVertexArray(G.vao);
    [['uTc', 0], ['uTi', 1], ['uTd', 2]].forEach(function (t) { gl.activeTexture(gl.TEXTURE4 + t[1]); gl.bindTexture(gl.TEXTURE_2D, G.tex[t[1]]); gl.uniform1i(u[t[0]], 4 + t[1]); });
    gl.uniform3fv(u.uPU, PU); gl.uniform3fv(u.uPV, PV);
    gl.uniform1f(u.uGap, SECL.gap * Math.pow(2, Math.round(Math.log2(2 * cam.zoom / H))));   // fixed on the part, doubled / halved with the zoom
    gl.uniform1f(u.uInk, SECL.ink / 100); gl.uniform1f(u.uEdge, SECL.edge * dpr); gl.uniform1f(u.uLw, 1.1 * dpr);
    gl.uniform1i(u.uHot, secManOn() ? cl.findIndex(function (c) { return c.i === S.sec.cur; }) : -1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE4 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null); gl.useProgram(prog);
  }
  // A point of the plane is inside a body when the surfaces behind it do not cancel out, and those before it neither (an open
  // mesh would otherwise leak). Bit 7 keeps the first answer, bits 0-6 count.
  function secStencil(G, cl, list, w, pw, ph) {
    G.n = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.fb); gl.viewport(0, 0, pw, ph); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.stencilMask(255);
    gl.clearColor(0, 0, 0, 0); gl.clearStencil(0x80); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST); gl.enable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.frontFace(gl.CCW);
    const ub = G.b.u, uq = G.q.u, size = (mainCam.radius + V.len(V.sub(cam.target, cam.center))) * 3;
    gl.useProgram(G.b.p); secCam(ub); gl.useProgram(G.q.p); secCam(uq); secUniforms(uq);
    cl.forEach(function (c, i) {
      const f = V.dot(c.n, w);
      if (Math.abs(f) < 1e-3) return;                        // seen edge-on: nothing to show
      const B = secBasis(c.p), at = V.add(cam.center, V.mul(c.n, c.w - V.dot(c.n, cam.center)));
      gl.useProgram(G.q.p); gl.uniform3fv(uq.uC, at); gl.uniform3fv(uq.uA, V.mul(B[0], size)); gl.uniform3fv(uq.uB, V.mul(B[1], size)); gl.uniform1i(uq.uMe, i);
      for (const b of list) {
        const bb = bodyBox(b, true); let mn = Infinity, mx = -Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let k = 0; k < 8; k++) {
          const p = [k & 1 ? bb.max[0] : bb.min[0], k & 2 ? bb.max[1] : bb.min[1], k & 4 ? bb.max[2] : bb.min[2]], v = V.dot(c.n, p), s = project(p);
          mn = Math.min(mn, v); mx = Math.max(mx, v); x0 = Math.min(x0, s[0]); x1 = Math.max(x1, s[0]); y0 = Math.min(y0, s[1]); y1 = Math.max(y1, s[1]);
        }
        if (mn >= c.w || mx <= c.w) continue;
        const k = pw / W, sx = Math.max(0, Math.floor(x0 * k) - 2), sy = Math.max(0, Math.floor((H - y1) * k) - 2), ex = Math.min(pw, Math.ceil(x1 * k) + 2), ey = Math.min(ph, Math.ceil((H - y0) * k) + 2);
        if (ex <= sx || ey <= sy) continue;
        gl.scissor(sx, sy, ex - sx, ey - sy);
        const count = function (side) {
          gl.useProgram(G.b.p); gl.uniformMatrix4fv(ub.uM, false, dispMatrix(b));
          gl.uniform4f(ub.uPl, c.n[0] * side, c.n[1] * side, c.n[2] * side, c.w * side);
          gl.stencilMask(0x7f); gl.stencilFunc(gl.ALWAYS, 0, 255);
          gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
          gl.bindVertexArray(ensureGL(b.geo).vao); gl.drawElements(gl.TRIANGLES, b.geo.indices.length, gl.UNSIGNED_INT, 0);
        };
        const quad = function () { gl.useProgram(G.q.p); gl.bindVertexArray(G.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
        gl.colorMask(false, false, false, false); gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
        gl.stencilMask(255); gl.clearStencil(0x80); gl.clear(gl.STENCIL_BUFFER_BIT);
        count(1);
        gl.stencilMask(255); gl.stencilFunc(gl.EQUAL, 0, 0x7f); gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO); quad();
        gl.stencilMask(0x7f); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT);
        count(-1);
        gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
        gl.stencilFunc(gl.LESS, 0x80, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        const no = S.bodies.indexOf(b) + 1, col = S.sel.has(b) ? [1, 0.6, 0.16] : [b.color[0] / 255, b.color[1] / 255, b.color[2] / 255];
        gl.useProgram(G.q.p); gl.uniform4f(uq.uCol, col[0], col[1], col[2], 1);
        gl.uniform4f(uq.uId, (no & 255) / 255, (no >> 8 & 255) / 255, i / 255, (1 + secHatch(b) % 30) / 255);
        quad(); G.n++;
      }
    });
    gl.stencilMask(255); gl.disable(gl.STENCIL_TEST); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, pw, ph);
  }

  // ---------- picking a cut face: { i: plane, body, p } or null
  function secInside(b, p, dir, far) {                       // the same count as on the graphics card, along one line
    const dm = dispMatrix(b), mi = M.inv(dm), g = b.geo, bvh = ensureBVH(g), P = g.positions, I = g.indices;
    const go = function (d) {
      const o = M.point(mi, p), v = M.vec(mi, d); let t = 0, n = 0;
      for (let k = 0; k < 400; k++) {
        const h = core.raycast(bvh, o, v, t, Infinity); if (!h) break;
        const a = 3 * I[3 * h.tri], q = 3 * I[3 * h.tri + 1], r = 3 * I[3 * h.tri + 2];
        const N = V.cross([P[q] - P[a], P[q + 1] - P[a + 1], P[q + 2] - P[a + 2]], [P[r] - P[a], P[r + 1] - P[a + 1], P[r + 2] - P[a + 2]]);
        n += V.dot(N, v) > 0 ? 1 : -1; t = h.t + far * 1e-7;
      }
      return n;
    };
    return go(dir) !== 0 && go(V.mul(dir, -1)) !== 0;
  }
  function secCapAt(px, py) {
    if (!clipOn()) return null;
    const cl = secClips(), ray = screenRay(px, py), hits = [];
    cl.forEach(function (c, k) {
      const dn = V.dot(ray.d, c.n); if (Math.abs(dn) < 1e-3) return;
      const t = (c.w - V.dot(ray.o, c.n)) / dn, p = V.add(ray.o, V.mul(ray.d, t));
      if (secOnCap(cl, k, p)) hits.push({ i: c.i, t: t, p: p });
    });
    if (!hits.length) return null;
    hits.sort(function (a, b) { return a.t - b.t; });
    const m = pick(px, py), list = secCapBodies();
    for (const h of hits) {
      if (m && m.t < h.t - ray.big * 1e-6) return null;      // the kept part of a body is in front
      for (const b of list) {
        const bb = bodyBox(b, true), e = ray.big * 1e-6;
        if ([0, 1, 2].some(function (k) { return h.p[k] < bb.min[k] - e || h.p[k] > bb.max[k] + e; })) continue;
        if (secInside(b, h.p, ray.d, ray.big)) return { i: h.i, body: b, p: h.p };
      }
    }
    return null;
  }

  // ---------- the arrow on the plane: circle (slide it on the plane), arrow (push the plane, click = other side), ball and arcs (turn it)
  S.secMan = false; S.secItem = false; S.secHov = null;
  const secPopOn = function () { return $('pop_section').classList.contains('on'); };
  function secManOn() { return clipOn() && !S.secHide && !S.sk && !S.cmp && !S.secItem && (S.secMan || secPopOn()) && boxAllowed() && !(S.od || S.fd); }
  const SEC_L = 84;                                          // px
  function secHandles(p) {
    const k = 2 * cam.zoom / H, Lw = SEC_L * k, B = secBasis(p), n = p.flip ? V.mul(p.n, -1) : p.n, c = secPos(p);
    const arc = function (u) { const q = []; for (let i = -6; i <= 6; i++) { const a = i / 6 * 0.3; q.push(project(V.add(c, V.add(V.mul(n, Math.cos(a) * Lw), V.mul(u, Math.sin(a) * Lw))))); } return q; };
    return { c: c, n: n, B: B, Lw: Lw, q: project(c), tip: project(V.add(c, V.mul(n, Lw))), arcs: [arc(B[0]), arc(B[1])] };
  }
  function secDraw() {
    S.secGiz = [];
    if (!secManOn()) return;
    S.sec.planes.forEach(function (p, i) {
      if (p.wait) return;
      const g = secHandles(p), me = i === S.sec.cur, hv = drag && drag.type === 'sec' ? drag : S.secHov, on = function (k) { return hv && hv.i === i && hv.k === k; };
      const col = function (k) { return on(k) ? '#ffb02e' : '#ffffff'; };
      g.i = i; S.secGiz.push(g);
      ctx.globalAlpha = me ? 1 : 0.62;
      const dx = g.tip[0] - g.q[0], dy = g.tip[1] - g.q[1], l = Math.hypot(dx, dy), at = function (t) { return [g.q[0] + dx * t, g.q[1] + dy * t]; };
      gpoly(g.arcs[0], col('u'), on('u') ? 3.5 : 2, false); gpoly(g.arcs[1], col('v'), on('v') ? 3.5 : 2, false);
      if (l > 14) { gline(at(8 / l), at(0.62), col('ax'), on('ax') ? 3.5 : 2, false); arrow2(g.q, at(1 - 7 / l), col('ax'), Math.min(24, l * 0.32), 9.5, 'rgba(8,10,14,0.88)'); }
      const ring = function (q, r, k) { ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 6.2832); ctx.fillStyle = 'rgba(20,24,30,0.35)'; ctx.fill(); ctx.strokeStyle = 'rgba(8,10,14,0.88)'; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = col(k); ctx.lineWidth = on(k) ? 3.2 : 2.2; ctx.stroke(); };
      ring(g.q, 7, l > 14 ? 'c' : 'ax'); if (l > 14) ring(g.tip, 5.5, 'ball');
      ctx.globalAlpha = 1;
      const names = { ax: L('Kéo để dời, bấm để đảo phía', 'Drag to move, click for the other side'), ball: L('Kéo để xoay tự do', 'Drag to turn freely'), u: L('Kéo để nghiêng', 'Drag to tilt'), v: L('Kéo để nghiêng', 'Drag to tilt'), c: L('Kéo để dời tâm xoay', 'Drag to move the centre') };
      if (hv && hv.i === i) tag(g.tip[0], g.tip[1] - 24, hv.txt || names[hv.k], '#ffffff', '#ffb02e');
      else if (S.sec.planes.length > 1) tag(g.tip[0], g.tip[1] - 24, String(i + 1), '#ffffff', 'rgba(255,255,255,0.5)');
    });
  }
  function secManHit(px, py) {
    if (!secManOn()) return null;
    const near = function (q, r) { return Math.hypot(px - q[0], py - q[1]) < r; };
    const seg = function (a, b) { const x = b[0] - a[0], y = b[1] - a[1], l2 = x * x + y * y, t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - a[0]) * x + (py - a[1]) * y) / l2)) : 0; return Math.hypot(px - a[0] - t * x, py - a[1] - t * y); };
    const G = S.sec.planes.map(function (p, i) { return { i: i, p: p }; }).filter(function (o) { return !o.p.wait; });
    G.sort(function (a, b) { return (b.i === S.sec.cur) - (a.i === S.sec.cur); });
    for (const o of G) {
      const g = secHandles(o.p), l = Math.hypot(g.tip[0] - g.q[0], g.tip[1] - g.q[1]);
      if (l > 14 && near(g.tip, 9)) return { i: o.i, k: 'ball' };
      if (near(g.q, 10)) return { i: o.i, k: l > 14 ? 'c' : 'ax' };
      for (let a = 0; a < 2; a++) for (let j = 0; j < 12; j++) if (seg(g.arcs[a][j], g.arcs[a][j + 1]) < 6) return { i: o.i, k: a ? 'v' : 'u' };
      if (l > 14 && seg(g.q, g.tip) < 8) return { i: o.i, k: 'ax' };
    }
    return null;
  }
  function secHover(px, py) {
    const h = secManHit(px, py), a = S.secHov;
    if ((h && h.i + h.k) !== (a && a.i + a.k)) { S.secHov = h; dirty = true; }
    return !!h;
  }
  function secDown(px, py) {
    const h = secManHit(px, py); if (!h) return null;
    S.sec.cur = h.i; S.secMan = true;
    const p = S.sec.planes[h.i], g = secHandles(p); secUI(); dirty = true;
    return { type: 'sec', i: h.i, k: h.k, x0: px, y0: py, cam: cam, moved: false, d0: p.d, c0: g.c, g: g, flip: p.flip, w: viewer(), sg: V.dot(g.n, viewer()) >= 0 ? 1 : -1, txt: '' };
  }
  function secDrag(dr, px, py, shift) {
    const p = S.sec.planes[dr.i], g = dr.g, k = 2 * cam.zoom / H, dx = px - dr.x0, dy = py - dr.y0;
    if (!p || (!dr.moved && Math.hypot(dx, dy) < 3)) return;
    dr.moved = true;
    if (dr.k === 'ax') {
      const a = [g.tip[0] - g.q[0], g.tip[1] - g.q[1]], l = Math.hypot(a[0], a[1]);
      let s = l > 14 ? (dx * a[0] + dy * a[1]) / l * g.Lw / l : -dy * k;
      if (dr.flip) s = -s;
      let d = dr.d0 + s; if (shift) d = dr.d0 + Math.round(s);
      p.d = Math.max(p.min, Math.min(p.max, d)); p.fs = false; p.c = secPos(p);
      dr.txt = f2(p.d) + ' mm  (' + (p.d >= dr.d0 ? '+' : '') + f2(p.d - dr.d0) + ')'; updateSection(); return;
    }
    if (dr.k === 'c') {
      const ray = screenRay(g.q[0] + dx, g.q[1] + dy), dn = V.dot(ray.d, p.n);
      if (Math.abs(dn) > 0.02) p.c = V.add(ray.o, V.mul(ray.d, (p.d - V.dot(ray.o, p.n)) / dn));
      dirty = true; return;
    }
    // the tip runs on a ball about the circle and follows the mouse
    let x = (g.tip[0] + dx - g.q[0]) * k, y = -(g.tip[1] + dy - g.q[1]) * k, r = Math.hypot(x, y), z = 0;
    if (r > g.Lw) { x *= g.Lw / r; y *= g.Lw / r; } else z = dr.sg * Math.sqrt(g.Lw * g.Lw - r * r);
    let v = V.norm(V.add(V.add(V.mul(right(), x), V.mul(up(), y)), V.mul(dr.w, z)));
    if (dr.k !== 'ball') {
      const u = g.B[dr.k === 'u' ? 0 : 1], X = V.dot(v, g.n), Y = V.dot(v, u);
      if (Math.hypot(X, Y) < 0.05) return;
      let a = Math.atan2(Y, X); if (shift) a = Math.round(a * 36 / Math.PI) * Math.PI / 36;   // Shift: steps of 5 degrees
      v = V.add(V.mul(g.n, Math.cos(a)), V.mul(u, Math.sin(a))); dr.txt = f2(a * 180 / Math.PI, 1) + '°';
    } else dr.txt = f2(Math.acos(Math.max(-1, Math.min(1, V.dot(v, g.n)))) * 180 / Math.PI, 1) + '°';
    p.c = dr.c0; p.u = g.B[0].slice(); secSetN(p, dr.flip ? V.mul(v, -1) : v);
  }
  function secUp(dr) {
    if (!dr.moved && dr.k === 'ax') { const p = S.sec.planes[dr.i]; p.flip = !p.flip; updateSection(); }
    S.secHov = null; dirty = true;
  }
  // a click in the view, after the tools: the cut face under the mouse shows its arrow. true = taken
  function secClick(px, py) {
    const k = secCapAt(px, py);
    if (k) { S.sec.cur = k.i; S.sec.planes[k.i].c = k.p; S.secMan = true; updateSection(); flash(L('Kéo mũi tên để dời mặt cắt, cung / chấm tròn để xoay; bấm mũi tên để đảo phía', 'Drag the arrow to move the section, the arcs / ball to turn it; click the arrow for the other side')); return true; }
    if (S.secMan) { S.secMan = false; dirty = true; }
    return false;
  }

  // ---------- Exclude / Include
  function secItemMode(on) {
    if (on && S.tool !== 'select') setTool('select');
    S.secItem = !!on; $('secItems').classList.toggle('act', S.secItem); canvas.style.cursor = on ? 'crosshair' : toolCursor(); dirty = true;
    if (on) flash(L('Bấm các body trên màn hình để thêm / bớt khỏi danh sách. Esc để xong', 'Click bodies in the view to add / remove them. Esc when done'), true); else flash('');
  }
  function secItemToggle(b) {
    const l = S.sec.items, i = l.indexOf(b.uid);
    if (i < 0) l.push(b.uid); else l.splice(i, 1);
    updateSection();
  }
  function secItemClick(px, py) {
    const c = secCapAt(px, py), h = c || pick(px, py);
    if (h) secItemToggle(h.body); else flash(L('Không trúng body nào', 'No body under the cursor'), true);
  }

  // ---------- Snap: a flat or curved face of a mesh, a Geometry plane or a base plane
  function secSnapEnt(px, py) {
    const e = skPlaneEnt(px, py);
    if (e && !e.bad) return e;
    const h = e && e.hit;                                    // a curved face, or a big body still being recognised: the triangle itself
    return h ? { n: h.normal.slice(), o: h.point.slice(), tris: [], text: L('Mặt trên mesh', 'Mesh face') } : null;
  }
  function secSnapClick(px, py) {
    const e = secSnapEnt(px, py);
    if (!e) { flash(L('Ở đây không có mặt mesh hay plane nào', 'No mesh face or plane here')); return; }
    const sc = S.sec, p = sc.planes[sc.cur];
    p.nPick = V.norm(e.n); p.axis = 'pick'; p.flip = false; p.d = V.dot(p.nPick, e.o); p.fs = false; p.wait = false; p.c = e.o.slice(); p.u = null; p.base = null; p.tu = p.tv = 0;
    sc.on = true; S.secMan = true; S.skHov = null; updateSection(); setTool('select');
    flash(L('Mặt cắt theo: ', 'Section on: ') + e.text + L('. Kéo mũi tên để dời / xoay.', '. Drag the arrow to move / turn it.'), false);
  }

  // ---------- the panel
  function secPop(show) {                                    // opened: straight to Snap, unless a section is on already
    if (show) { if (!S.sec.on && !S.cmp && !S.sk) { S.sec.planes[S.sec.cur].axis = 'pick'; updateSection(); setTool('secpick'); } }
    else { S.secMan = false; if (S.secItem) secItemMode(false); if (S.tool === 'secpick') setTool('select'); }
    dirty = true;
  }
  function secUI() {
    const sc = S.sec, p = sc.planes[sc.cur], act = document.activeElement;
    const put = function (id, v) { const e = $(id); if (e !== act || e.type === 'range') e.value = v; };
    $('secOn').checked = sc.on; $('secFlip').checked = p.flip; put('secAx', p.axis);
    put('secPos', Math.round(p.s * 1000)); $('secV').value === f2(p.d) || put('secV', +f2(p.d));
    put('secTu', Math.round(p.tu)); put('secTv', Math.round(p.tv)); put('secTuV', +f2(p.tu, 1)); put('secTvV', +f2(p.tv, 1));
    $('secStd').classList.toggle('on', sc.mode === 'std'); $('secInt').classList.toggle('on', sc.mode === 'int'); put('secX', sc.xmode);
    $('secAdd').disabled = sc.planes.length >= SEC_MAX;
    const sig = JSON.stringify([lang, sc.cur, sc.xmode, sc.planes.map(function (q) { return [q.flip, q.wait]; }), sc.items.map(function (u) { const b = S.bodies.find(function (x) { return x.uid === u; }); return [u, b ? b.name : '']; })]);
    if (sig === $('secList').dataset.sig) return;            // a drag calls this for every move of the mouse
    $('secList').dataset.sig = sig; $('secList').innerHTML = ''; $('secItems').innerHTML = '';
    const btn = function (t, tip, fn) { const b = document.createElement('button'); b.textContent = t; b.title = tip; b.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); return b; };
    sc.planes.forEach(function (q, i) {
      const r = document.createElement('div'), t = document.createElement('span');
      r.className = 'secRow' + (i === sc.cur ? ' on' : ''); t.className = 'grow';
      t.textContent = L('Mặt cắt ', 'Section plane ') + (i + 1) + (q.wait ? L(' (chưa chọn mặt)', ' (no face picked)') : '');
      r.appendChild(t);
      r.appendChild(btn('⇅', L('Đảo phía hiển thị của mặt cắt này', 'Show the other side of this plane'), function () { q.flip = !q.flip; updateSection(); }));
      if (sc.planes.length > 1) r.appendChild(btn('✕', L('Bỏ mặt cắt này', 'Remove this plane'), function () { sc.planes.splice(i, 1); sc.cur = Math.min(sc.cur > i ? sc.cur - 1 : sc.cur, sc.planes.length - 1); if (S.tool === 'secpick') setTool('select'); updateSection(); }));
      r.addEventListener('click', function () { sc.cur = i; if (q.wait) setTool('secpick'); updateSection(); });
      $('secList').appendChild(r);
    });
    const its = sc.items.map(function (u) { return S.bodies.find(function (x) { return x.uid === u; }); }).filter(Boolean);
    if (!its.length) { const s = document.createElement('span'); s.className = 'hint'; s.textContent = sc.xmode === 'ex' ? L('Body không bị cắt: bấm vào đây rồi chọn', 'Items to exclude: click here, then pick') : L('Chỉ cắt các body này: bấm vào đây rồi chọn', 'Items to include: click here, then pick'); $('secItems').appendChild(s); }
    for (const b of its) { const s = document.createElement('span'); s.className = 'secChip'; s.textContent = b.name; s.appendChild(btn('✕', L('Bỏ khỏi danh sách', 'Remove from the list'), function () { secItemToggle(b); })); $('secItems').appendChild(s); }
  }
  $('secOn').addEventListener('change', function () { S.sec.on = this.checked; if (!this.checked) S.secMan = false; updateSection(); });
  $('secFlip').addEventListener('change', function () { S.sec.flip = this.checked; updateSection(); });
  $('secAx').addEventListener('change', function () {
    const p = S.sec.planes[S.sec.cur]; p.axis = this.value;
    if (this.value === 'pick') { setTool('secpick'); return; }
    if (this.value === 'view') p.nView = viewer();
    p.fs = true; p.wait = false; p.c = null; p.u = null; p.base = null; p.tu = p.tv = 0;
    if (S.tool === 'secpick') setTool('select');
    updateSection();
  });
  $('secPos').addEventListener('input', function () { const p = S.sec.planes[S.sec.cur]; S.sec.s = +this.value / 1000; S.sec.on = true; p.fs = true; updateSection(); });
  $('secV').addEventListener('change', function () { const p = S.sec.planes[S.sec.cur]; if (!isFinite(+this.value) || this.value === '') { updateSection(); return; } p.d = +this.value; p.fs = false; p.wait = false; S.sec.on = true; updateSection(); });
  [['secTu', 'tu'], ['secTv', 'tv']].forEach(function (t) {
    $(t[0]).addEventListener('input', function () { secTilt(t[1], +this.value); });
    $(t[0]).addEventListener('dblclick', function () { secTilt(t[1], 0); });
    $(t[0] + 'V').addEventListener('change', function () { secTilt(t[1], Math.max(-90, Math.min(90, +this.value || 0))); });
  });
  $('bSecPick').addEventListener('click', function () { setTool('secpick'); });
  [['secStd', 'std'], ['secInt', 'int']].forEach(function (t) { $(t[0]).addEventListener('click', function () { S.sec.mode = t[1]; updateSection(); }); });
  $('secAdd').addEventListener('click', function () {
    if (S.sec.planes.length >= SEC_MAX) return;
    const w = S.sec.planes.findIndex(function (p) { return p.wait; });
    if (w < 0) S.sec.planes.push(secPlane({ wait: true }));
    S.sec.cur = w < 0 ? S.sec.planes.length - 1 : w; updateSection(); setTool('secpick');
  });
  $('secX').addEventListener('change', function () { S.sec.xmode = this.value; updateSection(); });
  $('secItems').addEventListener('click', function () { secItemMode(!S.secItem); });
  $('secTick').addEventListener('click', function () {
    const l = selBodies(); if (!l.length) { flash(L('Hãy tick chọn body trước', 'Tick a body first')); return; }
    for (const b of l) if (S.sec.items.indexOf(b.uid) < 0) S.sec.items.push(b.uid);
    updateSection();
  });
  $('secClr').addEventListener('click', function () { S.sec.items = []; updateSection(); });
  function secLookUI() { for (const k in SECL) { $('secL_' + k).value = SECL[k]; $('secLv_' + k).value = SECL[k]; } }
  for (const k in SECL) {
    const set = function (v) { SECL[k] = v; try { localStorage.setItem('mx.secLook', JSON.stringify(SECL)); } catch (e) { /* no storage */ } secLookUI(); dirty = true; };
    $('secLv_' + k).addEventListener('change', function () { const e = $('secL_' + k); set(Math.max(+e.min, Math.min(+e.max, +this.value || 0))); });
    $('secL_' + k).addEventListener('input', function () { set(+this.value); }); $('secL_' + k).addEventListener('dblclick', function () { set(SEC_LOOK0[k]); });
  }
  secLookUI(); secUI();
