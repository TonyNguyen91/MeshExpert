  // ================= Kiểm tra / cập nhật app (chỉ gọi mạng khi người dùng bấm nút) =================
  const UPD_RAW = 'https://raw.githubusercontent.com/TonyNguyen91/MeshExpert/main/';
  const UPD = { ver: '', busy: false };
  function updCmp(a, b) {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
    return 0;
  }
  function updSay(vi, en, kind) {
    const el = $('updMsg'); if (!el) return;
    el.textContent = L(vi, en); el.className = 'updMsg' + (kind ? ' ' + kind : '');
  }
  function updOffline() { updSay('Không kết nối được mạng. Kiểm tra lại kết nối rồi thử lại.', 'Could not reach the network. Check the connection and try again.', 'warn'); }
  async function updGet(path, noCache) {
    if (navigator.onLine === false) throw Object.assign(new Error('offline'), { offline: true });
    let r;
    try { r = await fetch(UPD_RAW + path + (noCache ? '?t=' + Date.now() : ''), { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch (e) { throw Object.assign(new Error('offline'), { offline: true }); }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r;
  }
  // phiên bản mới nhất: version.txt (vài byte) trên nhánh main
  async function updCheck() {
    if (UPD.busy) return;
    UPD.busy = true; $('updNow').style.display = 'none';
    updSay('Đang kiểm tra…', 'Checking…');
    try {
      const v = (await (await updGet('version.txt', true)).text()).trim();
      if (!/^\d+(\.\d+)*$/.test(v)) throw new Error(L('không đọc được số phiên bản', 'could not read the version number'));
      UPD.ver = v;
      if (updCmp(v, APP_VER) > 0) {
        updSay('Có bản mới v' + v + ' (đang dùng v' + APP_VER + ').', 'New version v' + v + ' available (you have v' + APP_VER + ').', 'ok');
        $('updNow').style.display = '';
      } else updSay('Đang dùng bản mới nhất (v' + APP_VER + ').', 'You have the latest version (v' + APP_VER + ').');
    } catch (e) {
      if (e.offline) updOffline(); else updSay('Không kiểm tra được: ' + e.message, 'Could not check: ' + e.message, 'warn');
    } finally { UPD.busy = false; }
  }
  // file index.html đang chạy: handle lưu trong IndexedDB để lần sau ghi đè không cần chọn lại
  function updDb() {
    return new Promise(function (ok, no) {
      const q = indexedDB.open('mx-update', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('h'); };
      q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); };
    });
  }
  async function updHandle(set) {
    const db = await updDb();
    return new Promise(function (ok, no) {
      const t = db.transaction('h', set ? 'readwrite' : 'readonly'), s = t.objectStore('h');
      const q = set ? s.put(set, 'index') : s.get('index');
      t.oncomplete = function () { db.close(); ok(set || q.result || null); }; t.onerror = function () { db.close(); no(t.error); };
    });
  }
  async function updTarget() {
    let h = null;
    try { h = await updHandle(); } catch (e) { h = null; }
    if (h) {
      try {
        let p = await h.queryPermission({ mode: 'readwrite' });
        if (p !== 'granted') p = await h.requestPermission({ mode: 'readwrite' });
        if (p === 'granted') return h;
      } catch (e) { /* handle cũ không dùng được: chọn lại */ }
    }
    try { h = await window.showSaveFilePicker({ suggestedName: 'index.html', types: [{ description: 'MeshExpert', accept: { 'text/html': ['.html'] } }] }); }
    catch (e) { if (e && e.name === 'AbortError') return null; throw e; }
    try { await updHandle(h); } catch (e) { /* vẫn ghi được lần này */ }
    return h;
  }
  async function updDownload() {
    const r = await updGet('index.html', true);
    const rd = r.body && r.body.getReader();
    if (!rd) return await r.blob();
    const parts = []; let got = 0;
    for (;;) {
      const c = await rd.read(); if (c.done) break;
      parts.push(c.value); got += c.value.length;
      const mb = (got / 1048576).toFixed(1);
      updSay('Đang tải bản mới… ' + mb + ' MB', 'Downloading the new version… ' + mb + ' MB');
    }
    return new Blob(parts, { type: 'text/html' });
  }
  async function updNow() {
    if (UPD.busy || !UPD.ver) return;
    UPD.busy = true;
    try {
      const fsa = !!window.showSaveFilePicker;
      let h = null;
      if (fsa) {
        updSay('Chọn file index.html của app để ghi đè (chỉ cần chọn lần đầu).', 'Pick the app\'s index.html to write over (only the first time).');
        h = await updTarget();
        if (!h) { updSay('Đã huỷ cập nhật.', 'Update cancelled.'); return; }
      }
      const blob = await updDownload();
      const head = await blob.slice(0, 4096).text(), m = /name="mx-version" content="([\d.]+)"/.exec(head);
      if (!/^<!DOCTYPE html>/i.test(head) || !m) throw new Error(L('file tải về không phải MeshExpert', 'the downloaded file is not MeshExpert'));
      if (h) {
        const w = await h.createWritable(); await w.write(blob); await w.close();
        updSay('Đã cập nhật lên v' + m[1] + '. Tải lại trang để dùng bản mới.', 'Updated to v' + m[1] + '. Reload the page to use it.', 'ok');
        $('updNow').style.display = 'none'; $('updReload').style.display = '';
      } else {
        const a = document.createElement('a'), u = URL.createObjectURL(blob);
        a.href = u; a.download = 'index.html'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
        updSay('Đã tải index.html v' + m[1] + '. Chép đè lên file index.html cũ rồi mở lại app.', 'Downloaded index.html v' + m[1] + '. Copy it over the old index.html and open the app again.', 'ok');
      }
    } catch (e) {
      if (e.offline || (e.name === 'TypeError' && /fetch|network/i.test(e.message))) updOffline();
      else updSay('Không cập nhật được: ' + (e.message || e), 'Could not update: ' + (e.message || e), 'warn');
    } finally { UPD.busy = false; }
  }
  $('updCheck').addEventListener('click', updCheck);
  $('updNow').addEventListener('click', updNow);
  $('updReload').addEventListener('click', function () { location.reload(); });
  $('appVer').addEventListener('click', function () {
    const el = $('setdlg'); if (el.style.display !== 'block') $('bSet').click();
    const tb = document.querySelector('#setTabs button[data-k="gen"]'); if (tb) tb.click();
    updCheck();
  });
