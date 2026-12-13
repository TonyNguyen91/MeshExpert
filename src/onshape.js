  // ================= Onshape bridge =================
  // MeshExpert itself makes no network connection (CSP connect-src 'none'). The "Onshape" button opens the bridge
  // page onshape.html in its own window; that page signs in to Onshape through the Worker (onshape/worker.js) and
  // trades files with this window by postMessage:
  //   bridge -> app  {mrtOnshape:1, type:'file', name, buffer}   a STEP / STL taken from Onshape: opened like a dropped file
  //   bridge -> app  {mrtOnshape:1, type:'want'}                  asks for the ticked bodies
  //   app -> bridge  {mrtOnshape:1, type:'out', name, buffer} or {type:'out', error}
  const OS_BRIDGE = 'https://tonynguyen91.github.io/MeshExpert/onshape.html';
  let osWin = null, osOrigin = '';
  function osBridgeUrl() { return location.protocol === 'file:' ? OS_BRIDGE : new URL('onshape.html', location.href).href; }
  $('bOnshape').addEventListener('click', function () {
    if (osWin && !osWin.closed) { osWin.focus(); return; }
    const u = osBridgeUrl(); osOrigin = new URL(u).origin;
    osWin = window.open(u, 'mrtOnshape', 'width=760,height=820');
    if (!osWin) flash(L('Trình duyệt chặn cửa sổ Onshape: cho phép pop-up rồi bấm lại', 'The browser blocked the Onshape window: allow pop-ups and click again'), true);
  });
  // bodies to send: ticked B-rep solids as STEP, otherwise the ticked bodies as one STL
  async function osOut() {
    const l = selBodies();
    if (!l.length) return { error: L('Chưa tick body nào trong MeshExpert', 'No body is ticked in MeshExpert') };
    const st = await stepOfSel(l);
    if (st) return { name: st.name, buffer: new TextEncoder().encode(st.txt).buffer };
    const stl = l.length === 1 ? core.writeSTL(exportMesh(l[0]), l[0].name) : core.writeSTL(concatMeshes(l), 'merged');
    const buf = stl instanceof ArrayBuffer ? stl : await new Blob([stl]).arrayBuffer();
    return { name: (l.length === 1 ? safe(l[0].name) : 'merged') + '.stl', buffer: buf };
  }
  window.addEventListener('message', async function (ev) {
    const m = ev.data;
    if (!osWin || ev.source !== osWin || ev.origin !== osOrigin || !m || m.mrtOnshape !== 1) return;
    if (m.type === 'file' && m.buffer instanceof ArrayBuffer && typeof m.name === 'string') {
      flash(L('Nhận từ Onshape: ', 'From Onshape: ') + m.name);
      handleFiles([new File([m.buffer], m.name)]);
    } else if (m.type === 'want') {
      let r;
      try { r = await osOut(); } catch (e) { r = { error: String(e && e.message || e) }; }
      osWin.postMessage(Object.assign({ mrtOnshape: 1, type: 'out' }, r), osOrigin, r.buffer ? [r.buffer] : []);
    }
  });
