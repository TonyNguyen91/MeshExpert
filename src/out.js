  // ================= where exported files go =================
  // A page cannot write over a file through a download: the browser makes "name (1).pdf". So every export writes into one
  // chosen folder (File System Access) and a file of the same name there is replaced without asking. The folder is asked
  // for once, kept in IndexedDB and changed with the folder buttons (.outBtn). Browsers without folder access download.
  // A command: const d = await outDir(); if (d === false) return;   <- first thing after the click (needs the user gesture)
  //            ... build ...; flash(text + await outSave(d, [[name, parts], ...]));
  const OUT = { h: null, ask: false };
  function outShow() {
    document.querySelectorAll('.outBtn').forEach(function (b) {
      b.style.display = window.showDirectoryPicker ? '' : 'none';
      b.querySelector('.outNm').textContent = OUT.h ? OUT.h.name : L('Chọn thư mục', 'Choose folder');
    });
  }
  // null = no folder access in this browser, false = cancelled
  async function outPick() {
    if (!window.showDirectoryPicker) return null;
    if (OUT.ask) return false;
    OUT.ask = true;
    try {
      const o = { id: 'mxout', mode: 'readwrite' }; if (OUT.h) o.startIn = OUT.h;
      OUT.h = await window.showDirectoryPicker(o);
      try { await updHandle(OUT.h, 'out'); } catch (e) { /* kept for this run only */ }
      outShow(); return OUT.h;
    } catch (e) { if (e && e.name === 'AbortError') return false; throw e; }
    finally { OUT.ask = false; }
  }
  function outGone() { OUT.h = null; outShow(); }
  async function outDir() {
    if (!window.showDirectoryPicker) return null;
    if (OUT.ask) return false;
    const h = OUT.h; if (!h) return outPick();
    OUT.ask = true;
    try {
      if (h.queryPermission && await h.queryPermission({ mode: 'readwrite' }) !== 'granted' && await h.requestPermission({ mode: 'readwrite' }) !== 'granted') {
        flash(L('Chưa được phép ghi vào thư mục ', 'No permission to write into ') + h.name, true); return false;
      }
      try { for await (const k of h.keys()) { void k; break; } }                          // moved or deleted since?
      catch (e) { if (e && e.name === 'NotFoundError') outGone(); else throw e; }
    } finally { OUT.ask = false; }
    return OUT.h || outPick();
  }
  function outName(n) { return n.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').trim() || 'file'; }
  // files: [[name, parts or a function giving them], ...]; step(i): called before each file. Gives the end of the message:
  // folder and how many files were replaced
  async function outSave(dir, files, step) {
    const parts = function (f) { return typeof f[1] === 'function' ? f[1]() : f[1]; };
    if (!dir) {
      for (let i = 0; i < files.length; i++) { if (i) await new Promise(function (r) { setTimeout(r, 350); }); download(parts(files[i]), files[i][0]); }
      return '';
    }
    let over = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i]; if (step) await step(i);
      const n = outName(f[0]); let had = true;
      try { await dir.getFileHandle(n); } catch (e) { if (e && e.name === 'NotFoundError') had = false; else throw e; }
      try {
        const w = await (await dir.getFileHandle(n, { create: true })).createWritable();
        try { await w.write(new Blob(parts(f))); } catch (e) { try { await w.abort(); } catch (x) { /* closed already */ } throw e; }
        await w.close();                                       // the old file is replaced only here
      } catch (e) {
        if (e && e.name === 'NotFoundError') outGone();
        throw new Error(L('Không ghi được ' + n + ' (file đang mở ở app khác, hoặc thư mục không ghi được): ', 'Could not write ' + n + ' (open in another app, or the folder is read-only): ') + (e.message || e));
      }
      if (had) over++;
    }
    return ' → ' + dir.name + (over ? L(' · ghi đè ' + over + ' file', ' · ' + over + ' file(s) replaced') : '');
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.outBtn')) outPick().catch(showError); });
  if (window.showDirectoryPicker) updHandle(null, 'out').then(function (h) { if (h && !OUT.h) { OUT.h = h; outShow(); } }).catch(function () { /* no store: asked again */ });
