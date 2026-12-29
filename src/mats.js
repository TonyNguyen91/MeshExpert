  // ================= own materials (Drawing: "+" beside the material of a part) =================
  // MD.bs = the parts the dialog was opened for, MD.ed = the material being changed (null: a new one)
  const MD = { bs: [], ed: null };
  // slider 0–1000 <-> 0.01–25 g/cm³ on a log scale: foam, plastics and metals all get a fair share of the travel
  function matR2D(r) { return +(0.01 * Math.pow(2500, r / 1000)).toPrecision(3); }
  function matD2R(d) { return Math.max(0, Math.min(1000, Math.round(1000 * Math.log(d / 0.01) / Math.log(2500)))); }
  function matStore() { try { localStorage.setItem('mx.mats', JSON.stringify(UMATS)); } catch (e) { /* no storage */ } }
  function matMsg(t) { $('matMsg').textContent = t || ''; }
  function matEdit(m) {
    MD.ed = m; $('matN').value = m ? m.n : ''; $('matD').value = m ? m.d : 1; $('matDR').value = matD2R(m ? m.d : 1);
    matMsg(''); matDraw(); $('matN').focus(); $('matN').select();
  }
  function matDraw() {
    const n = MD.bs.length, box = $('matList');
    $('matSetB').style.display = n ? '' : 'none'; $('matSave').classList.toggle('primary', !n);
    $('matSetB').textContent = n > 1 ? L('Lưu và gán cho ' + n + ' linh kiện', 'Save and set on ' + n + ' parts') : L('Lưu và gán cho ', 'Save and set on ') + (n ? MD.bs[0].name : '');
    $('matNew').style.display = MD.ed ? '' : 'none';
    box.textContent = '';
    if (!UMATS.length) { const d = document.createElement('div'); d.className = 'none'; d.textContent = L('Chưa có vật liệu nào.', 'None yet.'); box.appendChild(d); }
    UMATS.forEach(function (m) {
      const r = document.createElement('div'), b = document.createElement('button'), a = document.createElement('span'), s = document.createElement('small'), x = document.createElement('button');
      r.className = 'matIt'; b.className = 'licIt' + (m === MD.ed ? ' on' : ''); a.textContent = m.n; s.textContent = m.d + ' g/cm³'; b.append(a, s);
      b.addEventListener('click', function () { matEdit(m); });
      x.textContent = '✕'; x.title = L('Xoá khỏi danh sách; linh kiện đang dùng vẫn giữ vật liệu này', 'Delete from the list; parts that use it keep it');
      x.addEventListener('click', function () { UMATS.splice(UMATS.indexOf(m), 1); matStore(); matSync(); if (MD.ed === m) matEdit(null); else matDraw(); });
      r.append(b, x); box.appendChild(r);
    });
  }
  function matDlg(bs) { matLoad(); MD.bs = (bs || []).slice(); $('matdlg').style.display = 'flex'; matEdit(null); }
  function matClose() { $('matdlg').style.display = 'none'; }
  // set: also give the material to the parts the dialog was opened for
  function matSave(set) {
    const n = $('matN').value.replace(/\s+/g, ' ').trim(), d = +(+$('matD').value).toPrecision(6);
    if (!n) { matMsg(L('Nhập tên vật liệu.', 'Type a name.')); $('matN').focus(); return; }
    if (!(d >= 0.001 && d <= 100)) { matMsg(L('Khối lượng riêng phải từ 0,001 đến 100 g/cm³.', 'The density must be 0.001 to 100 g/cm³.')); $('matD').focus(); return; }
    if (UMATS.some(function (m) { return m !== MD.ed && m.n.toLowerCase() === n.toLowerCase(); })) { matMsg(L('Đã có vật liệu tên này: bấm vào nó trong danh sách để sửa.', 'There is a material with this name: click it in the list to change it.')); $('matN').focus(); return; }
    const key = matKey(n, d), old = MD.ed && matKey(MD.ed.n, MD.ed.d);
    if (MD.ed) { MD.ed.n = n; MD.ed.d = d; } else UMATS.push({ n: n, d: d });
    matStore();
    // bodies that take it: the parts it is set on, and those that used the material before it was changed (one undo step)
    const to = S.bodies.filter(function (b) { return b.material !== key && ((old && b.material === old) || (set && MD.bs.indexOf(b) >= 0)); });
    if (to.length) { pushUndo(); to.forEach(function (b) { b.material = key; b.density = d; }); refresh(); }
    matSync(); v6PartRow(); if (V6S.prev) v6Paint();
    if (set || !MD.bs.length && !MD.ed) matClose(); else matEdit(null);
  }
  $('matDR').addEventListener('input', function () { $('matD').value = matR2D(+this.value); matMsg(''); });
  $('matD').addEventListener('input', function () { if (+this.value > 0) $('matDR').value = matD2R(+this.value); matMsg(''); });
  $('matN').addEventListener('input', function () { matMsg(''); });
  $('matSetB').addEventListener('click', function () { matSave(true); });
  $('matSave').addEventListener('click', function () { matSave(false); });
  $('matNew').addEventListener('click', function () { matEdit(null); });
  $('matX').addEventListener('click', matClose);
  window.addEventListener('keydown', function (e) {               // no app shortcut runs behind the dialog
    if ($('matdlg').style.display !== 'flex') return;
    if (e.key === 'Escape') matClose();
    else if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); matSave(MD.bs.length > 0); }
    e.stopPropagation();
  }, true);
