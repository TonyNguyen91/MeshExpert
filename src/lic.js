  // ================= Giới thiệu + giấy phép (Cài đặt ▸ Giới thiệu) =================
  // LIC = src/licenses.json (mk_licenses.py): items [{g group, n name, v version, l licence, u address, t [text numbers]}], texts
  const LIC = /*LICENSES*/null;
  const LIC_G = { me: ['Ứng dụng', 'Application'], app: ['Thư viện trong app', 'Libraries in the app'], brep: ['Lõi B-rep', 'B-rep engine'], crate: ['Thư viện Rust trong lõi B-rep', 'Rust libraries in the B-rep engine'] };
  const LIC_ME = { g: 'me', n: 'MeshExpert', v: APP_VER, l: '© 2026 MrT', u: '', t: [] };
  const LIC_TM = ['Tên sản phẩm và nhãn hiệu của bên thứ ba (ZBrush, Voxeldance, CATIA, SolidWorks, Fusion, Onshape, Geomagic, FreeCAD…) thuộc về chủ sở hữu tương ứng, chỉ được nhắc tới để nói về khả năng tương thích. MeshExpert không liên kết với các hãng này và không được các hãng này bảo trợ.',
    'Third-party product names and trademarks (ZBrush, Voxeldance, CATIA, SolidWorks, Fusion, Onshape, Geomagic, FreeCAD…) belong to their owners and are mentioned only to describe compatibility. MeshExpert is not affiliated with or endorsed by them.'];
  const LIC_ALL = [LIC_ME].concat(LIC.items);
  let licSel = 0;
  function licText(it) {
    if (it === LIC_ME) return 'MeshExpert v' + APP_VER + '\n© 2026 MrT\n\n' + L(LIC_TM[0], LIC_TM[1]);
    return it.n + (it.v ? ' ' + it.v : '') + '\n' + L('Giấy phép: ', 'Licence: ') + it.l + '\n' + it.u + '\n\n' + it.t.map(function (k) { return LIC.texts[k]; }).join('\n\n' + '-'.repeat(72) + '\n\n');
  }
  function licShow(i) {
    licSel = i; $('licTxt').textContent = licText(LIC_ALL[i]); $('licTxt').scrollTop = 0;
    document.querySelectorAll('#licList .licIt').forEach(function (e) { e.classList.toggle('on', +e.dataset.i === i); });
  }
  function licList() {
    const box = $('licList'), q = $('licFind').value.trim().toLowerCase(); let g = '';
    box.textContent = '';
    LIC_ALL.forEach(function (it, i) {
      if (q && (it.n + ' ' + it.l).toLowerCase().indexOf(q) < 0) return;
      if (it.g !== g) { g = it.g; const h = document.createElement('div'); h.className = 'licG'; h.textContent = L(LIC_G[g][0], LIC_G[g][1]); box.appendChild(h); }
      const d = document.createElement('button'), a = document.createElement('span'), b = document.createElement('small');
      d.className = 'licIt' + (i === licSel ? ' on' : ''); d.dataset.i = i; a.textContent = it.n + (it.v ? ' ' + it.v : ''); b.textContent = it.l;
      d.append(a, b); d.addEventListener('click', function () { licShow(i); }); box.appendChild(d);
    });
  }
  function licSize(v, save) {
    v = Math.max(9, Math.min(20, +v || 12)); $('licFs').value = v; $('licFsV').textContent = v + ' px'; $('licTxt').style.fontSize = v + 'px';
    if (save) try { localStorage.setItem('mx.licFs', v); } catch (e) { /* no storage */ }
  }
  function licClose() { $('licdlg').style.display = 'none'; }
  $('licOpen').addEventListener('click', function () { $('licdlg').style.display = 'flex'; $('licFind').value = ''; licList(); licShow(licSel); });
  $('licClose').addEventListener('click', licClose);
  $('licFind').addEventListener('input', licList);
  $('licFs').addEventListener('input', function () { licSize(this.value, true); });
  $('licFs').addEventListener('dblclick', function () { licSize(12, true); });
  $('licSave').addEventListener('click', function () { download([LIC_ALL.map(licText).join('\n\n' + '='.repeat(72) + '\n\n') + '\n'], 'MeshExpert-licenses.txt'); });
  window.addEventListener('keydown', function (e) { if ($('licdlg').style.display === 'flex') { if (e.key === 'Escape') licClose(); e.stopPropagation(); } }, true);
  $('abVer').textContent = 'v' + APP_VER;
  { let v = 12; try { v = localStorage.getItem('mx.licFs') || 12; } catch (e) { /* no storage */ } licSize(v); }
