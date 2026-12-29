  // ================= Kiểm tra / cập nhật app (chỉ gọi mạng khi người dùng bấm nút) =================
  const UPD_RAW = 'https://raw.githubusercontent.com/TonyNguyen91/MeshExpert/main/';
  const UPD = { ver: '', busy: false, reload: 0, done: '' };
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
    let go = false;
    try {
      const v = (await (await updGet('version.txt', true)).text()).trim();
      if (!/^\d+(\.\d+)*$/.test(v)) throw new Error(L('không đọc được số phiên bản', 'could not read the version number'));
      UPD.ver = v;
      if (updCmp(v, APP_VER) > 0) {
        updSay('Có bản mới v' + v + ' (đang dùng v' + APP_VER + ').', 'New version v' + v + ' available (you have v' + APP_VER + ').', 'ok');
        go = true;
      } else updSay('Đang dùng bản mới nhất (v' + APP_VER + ').', 'You have the latest version (v' + APP_VER + ').');
    } catch (e) {
      if (e.offline) updOffline(); else updSay('Không kiểm tra được: ' + e.message, 'Could not check: ' + e.message, 'warn');
    } finally { UPD.busy = false; }
    if (go) await updNow();
  }
  function updDb() {
    return new Promise(function (ok, no) {
      const q = indexedDB.open('mx-update', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('h'); };
      q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); };
    });
  }
  async function updHandle(set, key) {
    const db = await updDb();
    return new Promise(function (ok, no) {
      const t = db.transaction('h', set ? 'readwrite' : 'readonly'), s = t.objectStore('h');
      const q = set ? s.put(set, key || 'index') : s.get(key || 'index');
      t.oncomplete = function () { db.close(); ok(set || q.result || null); }; t.onerror = function () { db.close(); no(t.error); };
    });
  }
  // file đang chạy: đường dẫn lấy từ địa chỉ trang (file:///D:/…/index.html)
  function updSelf() {
    let path = '', name = 'index.html';
    try { path = decodeURIComponent(location.pathname).replace(/^\/([A-Za-z]:)/, '$1'); name = path.split('/').pop() || name; } catch (e) { /* ignore */ }
    if (/^[A-Za-z]:/.test(path)) path = path.replace(/\//g, '\\');
    return { path: path, name: name };
  }
  // file chọn phải là MeshExpert và cùng tên với file đang chạy
  async function updIsSelf(h) {
    const me = updSelf();
    if (h.name !== me.name) return false;
    try { const t = await (await h.getFile()).slice(0, 65536).text(); return /<title>MeshExpert/.test(t); } catch (e) { return false; }
  }
  // handle của file đang chạy: lưu trong IndexedDB, chỉ phải chỉ file một lần (trình duyệt không cho trang tự ghi vào ổ đĩa)
  async function updTarget() {
    let h = null;
    try { h = await updHandle(); } catch (e) { h = null; }
    if (h) {
      try {
        let p = await h.queryPermission({ mode: 'readwrite' });
        if (p !== 'granted') p = await h.requestPermission({ mode: 'readwrite' });
        if (p === 'granted' && await updIsSelf(h)) return h;
      } catch (e) { if (e && e.name === 'SecurityError') throw e; }
    }
    const me = updSelf();
    updSay('Xác nhận file app đang mở: ' + me.path, 'Confirm the open app file: ' + me.path);
    let hs;
    try { hs = await window.showOpenFilePicker({ id: 'mxupd', types: [{ description: 'MeshExpert', accept: { 'text/html': ['.html', '.htm'] } }] }); }
    catch (e) { if (e && e.name === 'AbortError') return null; throw e; }
    h = hs[0];
    if (!await updIsSelf(h)) throw new Error(L('hãy chọn đúng file ' + me.path, 'pick the file ' + me.path));
    if (await h.requestPermission({ mode: 'readwrite' }) !== 'granted') return null;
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
    UPD.busy = true; $('updNow').style.display = 'none';
    try {
      let h = null;
      if (window.showOpenFilePicker) {
        try { h = await updTarget(); }
        catch (e) {
          // hết hiệu lực cú bấm chuột (trình duyệt đòi người dùng bấm): để người dùng bấm Cập nhật ngay
          if (e && e.name === 'SecurityError') { updSay('Có bản mới v' + UPD.ver + '. Bấm Cập nhật ngay.', 'New version v' + UPD.ver + '. Press Update now.', 'ok'); $('updNow').style.display = ''; return; }
          throw e;
        }
        if (!h) { updSay('Đã huỷ cập nhật.', 'Update cancelled.'); $('updNow').style.display = ''; return; }
      }
      const blob = await updDownload();
      const head = await blob.slice(0, 4096).text(), m = /name="mx-version" content="([\d.]+)"/.exec(head);
      if (!/^<!DOCTYPE html>/i.test(head) || !m) throw new Error(L('file tải về không phải MeshExpert', 'the downloaded file is not MeshExpert'));
      if (h) {
        const w = await h.createWritable(); await w.write(blob); await w.close();
        UPD.done = m[1]; updReload();
      } else {
        const a = document.createElement('a'), u = URL.createObjectURL(blob);
        a.href = u; a.download = updSelf().name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
        updSay('Đã tải ' + updSelf().name + ' v' + m[1] + '. Chép đè lên ' + updSelf().path + ' rồi mở lại app.', 'Downloaded ' + updSelf().name + ' v' + m[1] + '. Copy it over ' + updSelf().path + ' and open the app again.', 'ok');
      }
    } catch (e) {
      if (e.offline || (e.name === 'TypeError' && /fetch|network/i.test(e.message))) updOffline();
      else { updSay('Không cập nhật được: ' + (e.message || e), 'Could not update: ' + (e.message || e), 'warn'); $('updNow').style.display = ''; }
    } finally { UPD.busy = false; }
  }
  // tải lại sau khi ghi: phiên nào chưa lưu thì không tự tải lại (tải lại là mất các tab phiên)
  function updUnsaved() { try { return TB.list.filter(tbModified).map(tbName); } catch (e) { return []; } }
  function updReload(ask) {
    const un = updUnsaved();
    if (!un.length || (ask && confirm(L('Các phiên chưa lưu sẽ mất: ' + un.join(', ') + '. Vẫn tải lại?', 'Unsaved sessions will be lost: ' + un.join(', ') + '. Reload anyway?')))) {
      updSay('Đã cập nhật lên v' + UPD.done + '. Đang tải lại…', 'Updated to v' + UPD.done + '. Reloading…', 'ok');
      $('updReload').style.display = 'none';
      UPD.reload = setTimeout(function () { location.reload(); }, ask ? 0 : 900);
      return;
    }
    updSay('Đã cập nhật lên v' + UPD.done + '. Còn ' + un.length + ' phiên chưa lưu (' + un.join(', ') + '): lưu xong rồi bấm Tải lại để dùng bản mới.',
      'Updated to v' + UPD.done + '. ' + un.length + ' unsaved session(s) (' + un.join(', ') + '): save them, then press Reload to use the new version.', 'warn');
    $('updReload').style.display = '';
  }
  $('updReload').addEventListener('click', function () { updReload(true); });
  $('updCheck').addEventListener('click', updCheck);
  $('updNow').addEventListener('click', updNow);
  $('appVer').addEventListener('click', function () {
    const el = $('setdlg'); if (el.style.display !== 'block') $('bSet').click();
    const tb = document.querySelector('#setTabs button[data-k="gen"]'); if (tb) tb.click();
    updCheck();
  });
