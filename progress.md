# MeshExpert — bàn giao tiến độ

Cập nhật: 02/01/2027 · Phiên bản hiện tại: **v1.36.0** (v1.36.0: phím tắt cho mọi lệnh, cả trên chuột; v1.35.0: làm lại đo khoảng cách và đo góc; v1.34.0: Quick cut; v1.33.0: Extrude to plane; v1.32.0: ổ khóa body; v1.31.0: nhóm Modify: Chọn mesh và Sculpt; v1.30.1: khối mở từ file STEP xuất lại được STEP; v1.30.0: export ghi thẳng vào thư mục đã chọn, tự ghi đè file trùng tên; v1.29.0: vật liệu tùy ý trong Drawing; v1.28.0: progress cho mọi lệnh chạy lâu; v1.27.0: Revert HS và icon ẩn / hiện body trong Drawing; v1.26.0: Mặt cắt kiểu Onshape; v1.25.0: Draw, vẽ lên màn hình 3D và chép ảnh kèm hình vẽ; v1.24.3: nút Back to Original Mesh ngoài cùng bên phải tab Xử lý Mesh; v1.24.2: Tách body một lần ra hết shell kín; v1.24.1: sửa đơ khi Snap mặt cắt trên mesh Dynamesh; v1.24.0: đo bán kính kiểu rê chuột, R min / R max kèm vector; v1.23.0: Smooth / Polish cả body và cọ bôi trong tab Xử lý Mesh; v1.22.0: Cài đặt ▸ Giới thiệu ▸ Giấy phép; v1.21.1: thông báo lỗi ra khung nổi có nút ✕; v1.21.0: STP → STL trong tab Xử lý Mesh; v1.19.2: cập nhật không tự tải lại khi còn tab phiên chưa lưu; v1.19.1: cập nhật tự ghi đè file đang mở + tự tải lại; nhiều tab phiên trong 3D; v1.17.3: Mesh → STEP: mesh thành solid mặt giải tích, sửa tay theo vùng Segment, so sánh mesh | solid; v1.16.0: nút kiểm tra / cập nhật app) ( nhánh `main`, repo `TonyNguyen91/MeshExpert`)

## Quy ước dự án (bắt buộc)
- App là **một file `index.html` chạy offline** (máy công ty không có mạng): không tải gì từ internet hay mạng nội bộ. Ngoại lệ duy nhất (v1.16.0): nút Kiểm tra cập nhật gọi `raw.githubusercontent.com` (CSP connect-src chỉ mở địa chỉ này), chỉ khi người dùng bấm.
- Sửa code trong `src/`, rồi build bằng `python3 src/build.py`. Lệnh này sinh lại `index.html` (và `src/core.js`, file không commit).
- **Mỗi bản vá tăng số phiên bản:** `APP_VER` trong `src/app2.js`, kèm số phiên bản trong các test và dòng mới trong *Nhật ký thay đổi* của `README.md`.
  - Bản vá tăng số cuối (1.8.2 → 1.8.3). Đợt tính năng mới tăng số giữa (1.7.x → 1.8.0).
- **Làm xong là commit và push luôn**, không cần chờ nhắc. Commit dưới tên `TonyNguyen91` (email lấy từ `git log`). Dòng mô tả bắt đầu bằng số phiên bản, ví dụ `v1.8.3 ...`.
- **Không để lại dấu vết Claude trong app hay file dự án:** không ghi tên Claude, không thêm dòng Co-Authored-By.
- Giao diện: mọi thông số số đều có **thanh kéo trái phải** kèm ô nhập số. Không có chữ hướng dẫn trên giao diện. Có hai ngôn ngữ: chữ tiếng Việt và thuộc tính `data-en`.
- Trả lời người dùng bằng tiếng Việt.

## Chạy test
- v1.36.0: `tests/ui78.py [index] [thư mục ảnh]` (tự tạo mesh).
- v1.35.0: `tests/ui77.py [index] [thư mục ảnh]` (tự tạo mesh).
- v1.34.0: `node src/test_qcut.js`, `tests/ui76.py [index] [thư mục ảnh]`.
- v1.33.0: `tests/ui75.py tests/fixtures [index] [thư mục ảnh]` và `node src/test_ext.js`.
- v1.31.0: `tests/ui73.py [index] [thư mục ảnh]` (tự tạo mesh) và `node src/test_sculpt.js`.
- v1.30.1: `tests/ui72.py tests/fixtures [index] [thư mục ảnh]`. `b.geo.step` = chữ STEP của khối (tọa độ body), có ở khối Mesh → STEP và khối mở từ STEP; `b.geo.stepOpen` = khối hở. `brOut(b)` cho biết body xuất STEP được không. **Lệnh nào tạo geo mới mà giữ `g.brep = true` thì phải giữ hoặc biến đổi luôn `g.step`** (`stepMoved(text, m)`). Worker mở STEP ghi chữ STEP từng khối ở bước cuối, sau khi mọi lưới đã gửi đi, để lõi dừng ở một khối không làm mất các khối đã mở. Không giữ khi chỉ đổi STP → STL (`q.chord`).
- v1.30.0: `tests/ui71.py tests/fixtures [index] [thư mục ảnh]`. Đường ghi file chung ở `src/out.js`: **mọi lệnh export mới dùng `outDir()` + `outSave()`, không gọi `download()` trực tiếp.** `const dir = await outDir(); if (dir === false) return;` phải là việc đầu tiên sau cú bấm (trình duyệt cần cử chỉ người dùng để mở hộp chọn thư mục / xin quyền), rồi mới tính; cuối cùng `flash(chữ + await outSave(dir, [[tên, [dữ liệu]], …]))`. `dir === null` = trình duyệt không có File System Access, `outSave` tự tải về. Handle thư mục lưu ở IndexedDB `mx-update`, khoá `out`. Test chờ `expect_download` phải thêm `pg.add_init_script('delete window.showDirectoryPicker')`.
- v1.28.0: `tests/ui69.py tests/fixtures [index] [thư mục ảnh]` (tự tạo 2 quả cầu 400 nghìn tam giác). Toàn bộ phần progress nằm ở `src/busy.js`. **Lệnh mới có thể chạy lâu thì bắt buộc hiện progress:**
  - Chạy trong worker: `setBusy(true, chữ)` … `run(cmd, payload, setProgress)` … `setBusy(false)`; hàm lõi nhận `prog(0..1)`.
  - Chạy ngay trên trang: sau `setBusy(true)` phải `await busyPaint()` rồi mới tính, trong vòng lặp gọi `await busyStep(p, chữ)`. Lệnh thường nhanh, chỉ lâu khi mesh lớn: `busyDo(trisOf(list), chữ, fn)` (dưới `HEAVY` = 300 nghìn tam giác thì chạy thẳng, không hiện khung).
  - Nhiều việc nối nhau: `busyRange(a, b)` chia thanh. Không có phần trăm thì thôi, thanh vẫn chạy và hiện giây.
  - Việc nền không chặn thao tác: `live(khoá, chữ)`, xong gọi `live(khoá, null)`.
  - Ánh sáng chạy trên thanh là animation `transform`, trình duyệt vẫn vẽ khi trang đang bị chặn; giữ `aria-busy` ở `#bar b` vì Pico tắt animation khi Windows tắt hiệu ứng động.
  - `busyHold` / `busyDrawn` trong `frame()`: khung hình nào phải tạo buffer mới cho mesh lớn thì khung chờ lên trước rồi mới vẽ. `setBusy(false)` để khung lại tới khi vẽ xong khung hình đó.
- v1.27.0: `tests/ui68.py tests/fixtures [index] [thư mục ảnh]`. `b.noDrw` = body bị loại khỏi Drawing ở mọi Sheet (icon trong danh sách body 3D), tách khỏi `b.visible` và khỏi danh sách ẩn riêng của Sheet (`hide`). `dwBodies` / `dwHideOf` tính cả hai. Muốn hiện body `noDrw` ở một Sheet thì gọi `dwDrwOn(uids, sheetId)`: bỏ cờ và thêm body vào `hide` của các Sheet khác để chúng không đổi. Revert HS: `#bRevHS` trong `src/app2.js`.
- v1.26.0: `tests/ui67.py [index] [thư mục ảnh]` (tự tạo STL mẫu). Mặt cắt 3D nằm hết ở `src/sec.js`; `S.sec = secNew()` có `planes[]`, `cur`, `mode` std | int, `xmode` ex | in, `items` (uid); `S.sec.n / d / s / flip / axis` là truy cập tới mặt đang chọn.
  - Shader dùng chung `SEC_GLSL` (`secCut`): std = nằm trước MỘT mặt bất kỳ thì bỏ, int = nằm trước TẤT CẢ mới bỏ. Lệnh nào vẽ theo body bằng `prog` phải gọi `secBody(b)` trước (body bị Exclude không cắt), hình khác gọi `secBody(null)`.
  - Mặt bịt vẽ bằng card đồ họa (`secCaps`): đếm stencil mặt trước / sau của mặt cắt trong framebuffer riêng rồi phủ hatch + viền, không cắt mesh trên CPU nên mesh triệu tam giác vẫn kéo được. Mesh hở không có mặt bịt ở chỗ không xác định được trong / ngoài. Bấm trúng mặt cắt: `secCapAt`.
  - Hướng hatch: `secHatch(b)` tô màu đồ thị theo hộp bao chạm nhau. Mặt phẳng lệch vào phía giữ lại 2e-5 bán kính cảnh để mặt trùng mặt cắt không nhấp nháy.
- v1.24.3: `tests/ui65.py tests/fixtures [index] [thư mục ảnh]`. `backToOriginal` (`src/app2.js`) trả `b.geo` về `b.orig`. Lệnh nào đổi hình và đặt lại `b.matrix` phải đặt luôn `b.orig = b.geo`; `setGeo(b, geo, true)` tự làm việc này cho khối solid.
- v1.24.2: `node src/test_split.js` và `tests/ui5.py`. Nút Tách body chạy thẳng `SPLIT_TOPO` (phương án 3). `shellLabels` lặp `shellPass` tới khi không tách thêm được; `shellPass` gộp lại mảnh kín nào sẽ bị thủng nếu tách (số mặt lẻ tại cạnh chung).
- v1.24.1: `tests/ui64.py tests/fixtures [index] [thư mục ảnh]`. Mặt đang rê của Snap mặt cắt / Sketch vẽ bằng WebGL (`drawSkFace` trong `src/geo.js`, buffer ở `geo.gl.hl`): không tô tam giác mesh bằng path 2D trên overlay, mặt Dynamesh có hàng trăm nghìn tam giác sẽ treo trang. Công cụ rê chuột dùng `featSoon(b)` (null khi body lớn chưa nhận diện xong, tự chạy nền) thay cho `featOf(b)` (tính ngay trên trang, vài giây với mesh vài triệu tam giác).
- v1.24.0: `tests/ui63.py [index] [thư mục ảnh]` (tự tạo mesh) và `node src/test_curv.js`. Lõi `src/core_curv.js` (`curvAt`): lấy các đỉnh quanh điểm theo vòng tam giác, fit mặt tròn xoay có biên dạng tròn (đúng tuyệt đối với phẳng / trụ / nón / cầu / xuyến), k > 0 là lõm. Giao diện `src/rad.js`: `radCurv` dùng R của mặt trụ / cầu đã nhận diện chỉ khi đỉnh nằm thật sát mặt (`radExact`), còn lại fit tại chỗ. Số đo ghim là type 'radius' có thêm `m.cv` (r = 0 nghĩa là thẳng / ∞).
- v1.23.0: `tests/ui62.py [index] [thư mục ảnh]` (tự tạo quả cầu nhám, không cần fixtures) và `node src/test_smooth.js`. Lõi ở `src/core_smooth.js`: `smooth` (cả body, chạy trong worker; Smooth = Laplace + bước lùi Taubin, dải giữ 0.02; Polish = lọc pháp tuyến bilateral rồi kéo đỉnh theo), `smPrep` / `smDab` (cọ, sửa thẳng mảng vị trí), `refitBVH`. Giao diện ở `src/smooth.js`: một nét cọ dùng geo mới nhưng lấy lại buffer GPU của geo cũ (`smStart` / `smEnd`), `smGpu` chỉ gửi các đỉnh đã đổi, kể cả bản tô bóng `g.zs` (đổi cách tính pháp tuyến ở `zsBuild` thì phải đổi cả ở đây).
- v1.21.1: `tests/ui60.py tests/fixtures` kiểm tra khung báo lỗi `#errBox` (chữ ở `#msg`, tắt bằng `#errX`). Mọi lỗi đi qua `showError`; `showError(null)` ẩn khung.
- v1.20.0: `tests/ui58.py tests/fixtures` kiểm tra nút máy ảnh của Sheet. Cờ `sheet.noExp` (chỉ có khi tắt) trong `src/dws.js`: `dwCamSet`, `dwExpSheets` (danh sách Sheet được xuất, dùng cho Từng Sheet và PDF gộp), lưu / đọc ở `dwDump` / `dwLoad`.
- v1.19.0: `tests/ui57.py tests/fixtures` kiểm tra tab phiên. Mã ở `src/stabs.js`: phiên đang mở vẫn nằm trong `S` / `hist` / `mainCam` / `DW`; phiên khác cất nguyên tham chiếu ở `tab.st` (`tbStash` / `tbRestore`, không chép mesh). **Thêm trạng thái mới theo phiên vào `S` thì phải thêm tên vào `TB_KEYS` và đặt lại trong `tbBlank`.** `S.clip` dùng chung mọi tab. Card đồ hoạ giữ tối đa `TB_GPU` tam giác của các tab không mở. Đổi tab bị chặn khi app đang bận hoặc đang So sánh mesh.
- v1.16.0: `tests/ui53.py` (không cần fixtures) giả máy chủ GitHub bằng page.route: không gọi mạng lúc mở app, offline báo nhẹ, cùng bản / bản mới, ghi đè qua File System Access (handle lưu IndexedDB `mx-update`), tải về khi không có FSA. Từ v1.19.1: thấy bản mới là gọi updNow luôn; showOpenFilePicker + kiểm tra tên trùng file đang chạy (location.pathname) và có `<title>MeshExpert`; ghi xong location.reload() sau 0,9 s. Từ v1.19.2: updReload() kiểm TB.list.filter(tbModified) (src/stabs.js), còn phiên chưa lưu thì hiện #updReload, bấm thì confirm. Mã ở `src/upd.js` (cuối chuỗi MODEL trong build.py); `build.py` thay `<!--VER-->` trong head.html bằng APP_VER và sinh `version.txt`.
- v1.12.0: `tests/ui49.py <thư mục tạm>` tự tạo quả cầu 160k tam giác, kiểm tra Edges mờ khi xa / rõ khi gần, thanh kéo Làm mờ cạnh dày (`wFade`) và Độ đậm (`wDark`), lưu ở `localStorage['mx.wire']`. Shader: chế độ uMode 1 dùng `uWire` (ngưỡng px, độ đậm, px/đơn vị) và thuộc tính `aLen` (độ dài cạnh TB tại đỉnh, buffer `lenB` trong `ensureLines`).
- v1.15.0: `tests/ui52.py tests/fixtures`. Mã mới ở `src/v6x.js` (thêm vào build.py sau v6.js): ảnh `V6S.pics[mode]`, leader `note.ld`, view thêm / detail `V6S.xvs['6v']` (tên 'x:<id>', render bằng `o.win` = cửa sổ mm trong view, `o.wcirc` cho detail), nhãn part `V6S.loff` (trong st, map id body), tên trên bản vẽ `sheet.snt`. Công cụ chung `V6S.xt`, kéo `V6S.drag.x2`.
- v1.14.0: `tests/ui51.py tests/fixtures` kiểm tra kéo kích thước hai hướng (dm.s = chữ trượt mm trong view, V6S.ods = chữ trượt của kích thước bao, mm giấy) và Mặt cắt (V6S.secs['6v'] = {id, n, view, ax 'v'|'h', c, sd 'l'|'r'|'t'|'b', p}). Mã: `v6SecDirs` / `v6SecPut` / `v6SecTool` trong `src/v6.js`; shader cắt bằng uniform `uCut` (bỏ phần trước mặt cắt, gạch chéo mặt trong lộ ra, đánh dấu alpha ảnh độ sâu → `v6CutLine` vẽ viền); hình cắt tên view 's:<id>' (`v6VOf`).
- v1.13.0: `tests/ui50.py tests/fixtures` kiểm tra tên Sheet trong bản vẽ: 4 góc, đậm, nền đen, cỡ chữ, dùng chung mọi Sheet, có trong PDF, giữ qua file phiên. Mã: `v6SheetName` trong `src/v6.js` (vẽ lúc compose, đọc thẳng ô `v6Sn*` của panel nên đổi thiết lập chỉ vẽ lại tờ giấy), đồng bộ chung trong `dwFxSync` (`DW_SN`, `DW.doc.sn`) ở `src/dws.js`.
- v1.8.5: `tests/ui45.py` kiểm tra All in 1 PDF / PDF từng Sheet (4 Sheet, có Exploded) xong dưới 90 s. Lưu ý: ui26, ui27, ui28 đã hỏng từ trước v1.8.5 (mặc định DPI giờ là 600, ribbon đổi), chưa sửa.
- Test trình duyệt: `python3 tests/uiNN.py tests/fixtures`. Dùng Playwright và `/usr/bin/google-chrome`, kết quả in `FAILS 0` hoặc `ALL OK`.
- Bộ đang dùng cho SLA: `ui15 ui32 ui33 ui34 ui36 ui37 ui38 ui39 ui40 ui41 ui42 ui43 ui44`. Toàn bộ đều qua ở v1.8.4. Segment: `ui46` + `node src/test_seg.js`.
- Test lõi: `node src/test_*.js`.
- Từ v1.8.0 bảng SLA chia tab. Test phải bấm tab trước khi bấm nút, ví dụ `.slaTabs [data-t=sup]`.

## Module SLA (đợt 1.7.0 → 1.8.3) — mã nằm trong `src/sla.js`
Mục tiêu của người dùng: tạo support giống Voxeldance (phần mềm support SLA đang dùng) và **xuất file SLC đúng định dạng Voxeldance**, vì máy in chỉ nhận định dạng này.

### Môi trường SLA (v1.8.0)
- Nút "SLA control panel" trên ribbon đưa vào **môi trường riêng**, giống Drawing. Nút ✕ của bảng đưa về môi trường thiết kế.
- Hai môi trường độc lập: vị trí body, lịch sử Lùi/Tiến, góc nhìn.
- Hàm chính: `slaEnter`, `slaLeave`, `slaStash`. Trạng thái SLA lưu trong `S.sla.ws` gồm vị trí theo `uid`, các body phụ (khối chắn `SLA_guard_1/2`, support `SLA_sup_<tên part>`), lịch sử Lùi riêng, camera và thông số bàn in.
- Trạng thái SLA được lưu cả vào file phiên `.mrtl`: `slaSession`, `slaSessionLoad`, cờ `sla:1` trên body. `clearAll` gọi `slaReset`.
- Part bị sửa hình hoặc bị xóa thì vẫn giữ chỗ trên bàn nhưng bỏ support của nó.
- Khi ở SLA, ribbon chỉ còn dùng được các nhóm Hiển thị, Hướng nhìn, Bàn in, Chụp (class `sla-ok`, CSS `body.sla-on`). Góc trên có nhãn `#slaBadge`.
- `S.sla.last` là **mảng uid**; dùng `slaLast()` để lấy ra body.

### Bảng SLA: 3 tab
- **Bàn in:** kích thước bàn, xếp tự động, nâng, xoay nghiêng, khối chắn.
- **Support:** nút *Nạp cấu hình Voxeldance (.vdssf)* và *Mặc định*. Thông số được lưu ở `localStorage mx.supOpt`.
- **Xuất SLC:** bề dày lớp, bù tia, Package ghi trong tiêu đề.
- **Hình minh họa** (`supFig`, SVG vẽ theo số đang nhập) chỉ hiện khi rê chuột hoặc đang gõ vào một dòng thông số. Hình đặt cạnh bảng, ngang với dòng đó (`supFigShow`).

### Cấu hình Voxeldance (.vdssf)
- File là QDataStream `QMap<QString,QVariant>`, big-endian. Các kiểu: 1 bool, 2 int, 38/6 double, 10 chuỗi. Hàm đọc: `vdssfRead`.
- Bảng ánh xạ sang ô nhập: `SUP_NUM`, `SUP_BOOL`, `SUP_SEL`. Test `ui41` tự tạo file .vdssf mẫu (không để file gốc của Voxeldance trong repo).
- Nghĩa đã xác nhận qua ảnh bảng cài đặt Voxeldance:
  - `lowestPtsInterval` = **Reinforce height** 2 mm.
  - `lowestPointinfluenceRadius` = **Lowest anchor distance** 1.5 mm.
  - `contourType 0` = **Cross**, tức ô vuông giằng chéo X (giá trị `q` trong app).

### Thuật toán support (`supPoints`, `supBuild`)
- **Điểm tiếp xúc:**
  - Mặt overhang có góc so với mặt ngang nhỏ hơn *Góc cần đỡ* (35°), gom thành vùng; bỏ vùng nhỏ hơn *Diện tích tối thiểu*.
  - Điểm dọc mép vùng cách nhau `supD`, lùi vào `supBO`.
  - Lưới lục giác bên trong bước `supD`, giữ cách hàng mép ít nhất `supBD`. Trong vùng thấp (cao không quá `supLowI` trên điểm thấp nhất của vùng) bước giảm còn `supLowR`.
  - Thêm điểm cho vùng chưa có điểm nào và cho các điểm thấp cục bộ.
- **Support là vách phẳng không bề dày** (`quad`/`strip`/`cross`, lưu ở `geo.walls`).
  - Hiển thị dạng mặt (`supSurface`).
  - Xuất STL thì làm dày thành tấm kín `supWall` (`exportMesh` → `supSlabs`).
  - `holesOf` bỏ qua `geo.walls` để không tô đỏ cạnh hở.
- **Cụm và cột:**
  - Các điểm gom theo ô của lưới đều: xoay `supRot` (15°), bước `supDW` (6 mm).
  - Mỗi ô là một cột **ô vuông mặt giằng chéo X**. Ô cạnh nhau dùng chung vách: map `faces`/`posts`, dựng một lần trong `sharedWalls()`.
  - Chân là **dải vách đặc liền** cao `supFootH` (2 mm).
  - **Lưới nối chân (v1.8.4, `links()` trong `supBuild`):** mọi chân đứng trên bàn (`feet`: cột ô vuông / chữ thập, support đơn) được nối bằng dải vách cao bằng chân, theo đồ thị láng giềng tương đối trong bán kính `supLinkD` (12 mm). Bỏ cặp ô lưới đã chung vách/góc, dải dừng ở mép ô vuông, bỏ dải cắt qua part. Tắt bằng `supLinkOn`.
  - Đỉnh ô thu nhọn. Từ đỉnh, mỗi điểm có một nhánh (chữ thập, Ø 1.3 → 1.0) rồi một đầu côn thẳng đứng (Ø 1.0 → 0.25, dài 2, ngập 0.1).
  - Cột không đặt được vào ô lưới thì thử đặt lệch ra 8 hướng với nhánh xiên. Không được nữa thì chia đôi cụm, cuối cùng dùng support đơn.
- **Điểm có phía dưới là chính part:**
  - Cột đứng trên part chỉ được dựng khi **cả 9 điểm chân** đều chạm mặt part dốc không quá 60° (`downN`, `FLAT`). Chân cột có đầu côn nhỏ chạm part (`supBotPen`, `supBotTip`).
  - Mặt dốc hơn thì thử cột lệch ra ngoài. Không được thì dùng support đơn tựa lên mặt đó.
  - Chỉ bỏ những điểm nằm ngay trên vách thẳng đứng.

### Xuất SLC (`slcPart`, `slcSupport`, `slcMerge`, `slcWrite`, `slcExport`)
- Mỗi part ra `tên.slc` (TYPE PART) và `tên_s.slc` (TYPE SUPPORT). Có từ hai file trở lên thì gói thành zip.
- **Định dạng** (đọc từ file mẫu `tên_shell_0.slc` / `_s.slc` của Voxeldance 4.1.6.18):
  - Tiêu đề `-SLCVER 2.0 -UNIT MM -TYPE … -PACKAGE … -EXTENTS x0,x1 y0,y1 z0,z1`, mỗi số 12 chữ số thập phân, kết thúc bằng `0D 0A 1A`.
  - 256 byte dự trữ: byte đầu 0x20, còn lại 0.
  - Bảng lấy mẫu 1 dòng: z thấp nhất, bề dày lớp, bù tia, 0.
  - Mỗi lớp: z, số boundary; mỗi boundary: số điểm, số gap (0), các cặp x, y float32.
  - Kết thúc bằng z lớp cuối + bề dày, rồi 0xFFFFFFFF. Toàn bộ little endian.
  - File part: đường bao kín (điểm đầu lặp lại ở cuối), bao ngoài ngược chiều kim đồng hồ, lỗ thuận chiều. Lớp đầu đúng ở đáy part. Số lớp = floor((zmax − zmin) / t) + 1.
  - File support: chỉ gồm đoạn 2 điểm. Các đoạn thẳng hàng chạm nhau được gộp lại (lưới chân ra đường dài liền như file mẫu).
- Package mặc định là `MeshExpert x.y.z`. Người dùng gõ được `VoxeldanceAdditive 4.1.6.18` nếu máy in đòi.

### Tài liệu liên quan trong Project
`claude/slc-voxeldance-v1.7.3.md` (định dạng SLC và cấu trúc support), `claude/support-sla-v1.7.0.md`.

## Segment tool (v1.9.0) — `src/core_seg.js` (lõi, chạy worker lệnh `segment`) + `src/seg.js` (giao diện)
Yêu cầu: công cụ giống Auto Segment / Region của Geomagic Design X, đặt ngay dưới Decimate ở khung trái; kết quả là các body mesh mặt hở.
- **Thuật toán `core.segment(mesh, {sens, rough, minPct, planes, mask}, prog)`** → `{labels, regions[{type, fit, tris, area, rms}], tol, nTol}`:
  1. Pháp tuyến tam giác làm mượt (lọc song phương, không qua cạnh > 30°), số lượt theo *Độ nhám*.
  2. Độ cong mỗi tam giác = tốc độ đổi pháp tuyến tới láng giềng; ước lượng nhiễu (`sig`).
  3. Loang vùng từ tam giác phẳng nhất: cạnh không gãy (`cosSharp` theo độ nhạy), độ cong gần nhau (`kRel`, `kFloor`).
  4. Gộp vùng cùng một mặt (`segSame`), gộp freeform qua cạnh mượt. 4b) trong vùng freeform: fit-and-grow (mảnh hạt → fit → loang theo sai lệch `tol` + pháp tuyến, fit lại khi lớn gấp đôi). 4c) gộp cặp vùng kề nếu hợp lại vẫn là một mặt đơn (sửa mặt trụ bị lát bằng dải phẳng); plane không được nuốt mảnh cong.
  5. Primitive loang vào mảnh freeform nằm trên mặt nó. 6) tùy chọn gộp mặt phẳng đồng phẳng. 7) vùng < *Vùng nhỏ nhất* trả cho láng giềng; đảo rời → vùng có mặt khớp nhất; làm phẳng mép răng cưa. 8) fit cuối, đánh số theo diện tích.
  - `segClassify`: plane nếu rms ≤ 0.35·tol; ngược lại so cyl / sphere / cone (cone ×1.4 phạt); plane vẫn thắng trừ khi mặt cong khớp rõ hơn (rms hoặc lệch pháp tuyến). rms bỏ điểm > 2.5·rms (đầu nhọn, cạnh vỡ).
  - Tham số: `segParams(sens, rough, diag, noise)`. Mesh mẫu `seg_part.stl` (khối bo R4, lỗ R6, trụ R5, chốt côn): 31 vùng (ideal 29–30), 1,5 s; 200k tam giác ~6 s.
- **Giao diện** (`#segSec`): thanh kéo Độ nhạy / Độ nhám mesh / Vùng nhỏ nhất / Cỡ bút; danh sách vùng `#segList`; chế độ chuột `S.seg.mode` pick / paint / cut (bắt sự kiện canvas ở pha capture như rd.js, chỉ khi bấm trúng body); Gộp, Tách rời, Tách lại (mask), Nới, Thu, Hòa vào vùng kề, Kiểu mặt + Gán (`segFit` force), ↶ (lịch sử riêng `S.seg.hist`).
  - Vẽ: VAO màu từng tam giác (uMode 2, polygon offset) + đường ranh giới (uMode 3) — `drawSegSel` trong render, `drawSeg` (vòng bút, đường cắt) trong overlay.
  - Theo body bằng `uid` (Undo toàn app tạo object body mới); geo đổi → xoá vùng.
  - **Tạo surface**: mỗi vùng → `addBody` ngay sau body gốc, `geo.surf = true` → `holesOf` bỏ qua (không tô đỏ cạnh hở); phiên `.mrtl` lưu cờ `surf`.
- Test: `src/test_seg.js`, `tests/ui46.py` (hook `__mrt.segCut(a, b)`). Mesh mẫu tạo bằng `tests/make_seg_meshes.py` (cần scikit-image).
- Chưa có: torus, extrusion / revolution; surface là mesh (chưa fit NURBS / B-rep); bút bôi chưa có tẩy.

## Đang chờ người dùng
- **Thử nạp file SLC do MeshExpert xuất vào máy in thật.** Chưa có phản hồi máy có nhận hay không, và có cần đổi Package hoặc đặt tên kiểu `…_shell_0.slc` không.
- Người dùng chạy thử support v1.8.4 trên part Pie rồi gửi ảnh để so tiếp mật độ, bước lưới và lưới nối chân.

## Việc còn mở / gợi ý tiếp theo
0. **Segment tool**: chờ anh thử trên mesh scan thật; có thể thêm torus / extrusion, chuyển vùng plane / cyl / sphere / cone thành surface B-rep chính xác (dùng lại rd.js), tẩy cho bút bôi.
1. **Bước lưới:** file mẫu có chỗ lưới 3 mm, chỗ thưa 6 mm; MeshExpert dùng bước 6 mm (= `supDW`). Có thể cho lưới con 3 mm ở vùng dày.
2. **Lỗ thoát resin (perforation):** chưa làm vì file mẫu không cho thấy hình lỗ. Ô *Đục lỗ thoát resin* hiện chưa có tác dụng.
3. **Cluster length / h2wRatio:** mới dùng để chỉnh độ nghiêng nhánh và nới rộng cột lệch lưới, chưa chắc đúng nghĩa Voxeldance.
4. **Khóa thêm công cụ ở thanh bên trái** (Decimate, sửa lưới…) khi ở môi trường SLA. Hiện mới khóa ribbon.
5. Vùng sát đáy part quá thấp nên dùng que đơn (giống ảnh mẫu). Chưa có "No support zone" như Voxeldance.
6. Hiệu năng với part rất lớn (1–2 triệu tam giác) khi tạo support và cắt SLC chưa đo. Với bát mẫu 5k tam giác, tạo support mất khoảng 0.3 s.

## File thử
- `tests/fixtures/sla_bowl.stl`: bát nghiêng 35°, giống chi tiết Pie.

## Hiệu ứng chung / riêng Sheet (v1.10.0) — `src/dws.js`
- `DW.doc.fx` = giá trị hiệu ứng chung (13 ô `DW_FX`); Sheet có `fxOwn` giữ giá trị riêng. `dwCapture` gọi `dwFxSync`: hiệu ứng của Sheet đang mở chép sang kiểu bản vẽ còn lại của nó, và nếu Sheet dùng chung thì sang mọi Sheet dùng chung. Sheet mới lấy `DW.doc.fx`.
- Nút Chung / Riêng Sheet: `DW_ACT.fxCom` / `fxOwn` → `dwFxMode`. Lưu trong `meta.drawDoc` (`fx`, `sheets[].fxOwn`); phiên cũ không có `fx`: Sheet đang mở làm chung, Sheet khác giá trị thành riêng. Test `tests/ui47.py`.

## Dynamesh (v1.11.0) — `src/core_dyna.js` (lõi, lệnh worker `dynamesh`) + `src/dyna.js` (giao diện `#dynSec`, giữa Decimate và Segment)
- `core.dynamesh(meshes[{positions, indices, g}], {res | h, op 'union'|'sub'|'and', sharp, smooth}, prog)` → `{positions, indices, h, quads}`.
- Không dùng lưới voxel đặc: bắn tia dọc 3 trục theo các đường lưới, đếm winding từng nhóm (g = 0 / 1) → cạnh lưới nào đổi trong/ngoài, vị trí cắt chính xác + pháp tuyến tam giác. Mesh quay ngược (thể tích âm) tự lật. Gốc lưới lệch số lẻ của h để tia không trúng cạnh / đỉnh.
- Mặt đối ngẫu (surface nets): mỗi cạnh đổi dấu → 1 quad → 2 tam giác theo đường chéo ngắn. Mỗi ô: một đỉnh cho mỗi nhóm góc "trong" nối qua cạnh khối → hai lớp mặt trong một ô vẫn manifold (lưới kín). Giữ cạnh sắc = QEF (giao các mặt phẳng) kéo nhẹ về trọng tâm, kẹp trong ô. Làm mượt = Taubin λ 0.5 / μ −0.53.
- Giao diện: Độ phân giải (số ô theo cạnh dài nhất, như ZBrush) ↔ Cỡ ô lưới mm; Làm mượt; Ghép body: Từng body riêng (setGeo, theo hệ toạ độ body, h chia hệ số scale) / Add / Sub (body đầu trừ các body sau) / Giao → body mới `…_Dynamesh` (toạ độ thế giới), ẩn body gốc.
- Test: `node src/test_dyna.js`, `tests/ui48.py`. Hiệu năng: cầu 200k tam giác, độ phân giải 400 → 1,5 triệu tam giác ~1,5 s (node).
- Chưa có: Project (chiếu về mesh gốc), Blur trường voxel, bề dày cho mặt hở (mesh hở cho kết quả sai / rỗng), Groups.

## Mesh → STEP (v1.17.0) — `brep/src/recon.rs` (lõi wasm, lệnh `reconstruct`) + `src/m2s.js` (giao diện `#m2sSec`, ngay dưới Segment tool)
- Lõi: bộ fit Untessellator trong crate `feature-mesh-fit` của SolidCraft (`untessellator::paint::auto_paint` → `brep::build` → `solidcraft_kernel::solid_from_faces`), cách nối giống `crates/doc/src/mesh_reconstruct.rs` của SolidCraft. `{op:'reconstruct', pos, tri, tol, groups?}` → body id + `{owner (nhóm của từng tam giác, -1 không có), groups[{kind plane|cyl|cone|sphere|torus|free, dev, kept, n}], tol, surface, facet, maxDev}`. Có `groups` ([{tris, kind auto|plane|…|free}]) thì dùng nhóm của người dùng (`fit_region_as`, `type_final_group` cho auto, rồi `join_neighbours`). Nhóm "kept" = có mặt B-rep cùng `fit` (Surface có PartialEq). Mesh phải kín, hướng nhất quán, một body. Trong wasm chạy một luồng.
- Build wasm: thêm `solidcraft-feature-mesh-fit = { workspace = true, features = ["solidcore"] }` và `features = ["solidcore"]` cho kernel trong `brep/Cargo.toml`; các bước khác như `brep/README.md` (Rust 1.99.1, wasm-bindgen-cli 0.2.129, profile mrtw3). Thêm `--remap-path-prefix=<thư mục SolidCraft>=solidcraft` để không lộ đường dẫn.
- Giao diện: `brepRecon(job)` (brep.js) chạy trong worker của STEP (nhánh `q.recon`: reconstruct → mesh display → step → free), trả `{done, stop}`; nút `#busyStop` trên hộp chờ. Kết quả: body `…_solid` (geo.brep, brepE, **geo.step** = text STEP, toạ độ thế giới, ma trận đơn vị); `exportStep` đọc lại geo.step bằng `stepImport` + `transform` theo ma trận body. Phiên `.mrtl` lưu `step` + `brepE` của body.
- Bản đồ mặt = vùng Segment trên mesh gốc (`S.seg.labels = owner`, `S.seg.byType` → `segCompact` tô màu theo loại bằng `m2sColor`). Segment có thêm kiểu Torus (core không fit torus: chỉ đặt type / forced). **Dựng theo vùng**: kind = `forced` || type (free → auto).
- Hiển thị `#m2sView` map / cad / split. Split: `m2sSplitOn()` + `m2sDrawSplit` trong `render()` (scissor: trái mesh + vùng Segment, phải solid, cùng một camera), tay nắm `#m2sDivH` trong `#main` + thanh kéo `#m2sDivR`.
- Giới hạn `M2S_MAX` 150 000 tam giác. v1.17.1: chỉ nhận đúng một body mesh tick (solid của tool thay bằng mesh gốc), thông báo ghi tên body. v1.17.2: `m2sCheck` (cạnh hở, cạnh lỗi, số khối rời) từ chối ngay trước khi gọi lõi; `#m2sMaxT` thời gian tối đa (mặc định 180 s) → `job.stop()`. Mesh scan (seg_part 22k tam giác) chạy hơn 10 s; lõi chậm với mặt cong tự do, chữ nổi. v1.17.3: kernel vá bằng `brep/solidcraft-kernel.patch` → `solid_from_faces_or_bad` (đọc STEP bằng `step_import_unchecked`, không chạy SMLib check / heal; trả chỉ số mặt bị "left out"); `recon.rs` hạ các nhóm có mặt đó thành facet rồi dựng lại (tối đa 8 vòng; không chỉ ra được mặt nào thì hạ mọi mặt cong một lần). So với Cutaway (Open CASCADE, máy chủ) trên chi tiết người dùng: Cutaway 4,5 s, 596 mặt (gộp facet đồng phẳng); MeshExpert 22,8 s, 1 118 mặt (facet từng tam giác). Việc tiếp: gộp facet đồng phẳng thành một mặt, tăng tốc bước paint. MeshExpert mở lại file STEP của chính nó rất chậm (import chạy SMLib check). Test `tests/ui54.py` (`tests/fixtures/m2s_part.stl` từ `tests/make_m2s_meshes.py`: 6 mặt, 640 tam giác).
- Chưa có: tiến độ theo giai đoạn (lõi chạy một lệnh dài, thanh chờ chỉ ước lượng), mặt freeform / NURBS (vùng không nhận ra thành mặt lưới), sửa lưới tự động trước khi chuyển (dùng công cụ vá lỗ sẵn có), kiểu Tube như Cutaway.

## Tab Xử lý Mesh (v1.18.0, hộp thoại từ v1.18.1) — `src/head.html` (`#rtabs [data-tab=mesh]`, `.rpage[data-page=mesh]`, `.mpop`), `src/feat.js` (`showTab`, khối kéo `.mpop`)
- 4 công cụ là hộp thoại nổi `#pop_dec`, `#pop_dyn`, `#pop_seg`, `#pop_m2s` (con của `#main`), nội dung nằm trong `#decSec`, `#dynSec`, `#segSec`, `#m2sSec` (giữ id cũ). Nút ribbon `.mtb.popb[data-pop]` mở/đóng qua `openPop`.
- Kéo theo tiêu đề, bấm đúp về chỗ mặc định, vị trí lưu localStorage `mx.mpop.<id>`; hộp được bấm sau lên trên (z-index). CSS ẩn `.mpop` khi body không có class `tabMesh`. Tab nhớ trong `mrt_tab` (home | mesh).
- Test ui55; ui2, ui3, ui46, ui48, ui54 bấm tab Mesh rồi nút mở hộp trước khi dùng.

## STP → STL (v1.21.0) — `src/s2m.js`, hộp thoại `#pop_s2m`
- Dùng lại `stepRead(buffer, onMsg, {chord, ctl})` (brep.js): `chord` = dung sai mm (không có thì dung sai hiển thị như khi mở STEP), `ctl.stop()` kết thúc worker. Worker báo thêm `{kind:'stage', name:'read'|'finish'}`. Không build lại wasm. Không dùng `setBusy`: màn hình 3D vẫn dùng được.
- Thời gian còn lại: `s2guess` (số `ADVANCED_FACE` + dung lượng × hệ số máy `s2k`, lưu localStorage `mx.s2m.k`) trộn với tốc độ thật theo số khối xong (`s2left`). Lõi chỉ báo tiến độ theo khối: file một khối thì chỉ dựa vào ước tính. `S2_TAIL`, `S2_FIN` = phần lõi kiểm tra và ghép sau khối cuối (đo trên cụm 205 khối, 15 MB: 1 phút 50 s).
- Kết quả giữ ở `S2.out.bodies`; `s2parts()` gộp theo file hoặc từng khối; body mở ra là mesh thường (không có `geo.brep`). Header STL là "MeshExpert" (tên bắt đầu bằng "solid" làm phần mềm khác tưởng STL dạng chữ).
- Test `tests/ui59.py` (`stp_part.step`, `stp_asm.step` tạo bằng CadQuery, thể tích đúng 24226,5 và 14545 mm³).

## Giấy phép (v1.22.0) — `src/lic.js`, `src/licenses.json`, `THIRD-PARTY-LICENSES.txt`
- Cài đặt ▸ Giới thiệu ▸ **Giấy phép** (`#licdlg`): 66 thành phần của bên thứ ba kèm nguyên văn giấy phép, ô tìm, thanh kéo cỡ chữ (`mx.licFs`), Lưu .txt. `build.py` nhúng `licenses.json` vào app và sinh `THIRD-PARTY-LICENSES.txt`.
- **Build lại lõi B-rep hoặc đổi thư viện thì phải chạy lại `src/mk_licenses.py`** (danh sách crate lấy bằng `cargo tree`, cách làm ở đầu file; dừng nếu gặp GPL / SSPL / BUSL). Danh sách cũ thiếu 20 crate vì không chạy lại sau v1.17.0.
- Tên lấy từ file (body, geometry, phiên) đưa vào `innerHTML` phải qua `esc()` (app2.js): file .mrtl / STEP lạ có thể chứa mã.
- Không đưa file mẫu của hãng khác (Voxeldance…) hay tên chi tiết của công ty vào repo: repo công khai. Test `tests/ui61.py`.

## Draw (v1.25.0) — `src/draw.js`, canvas `#mk`, hộp `#pop_draw`
- Hình vẽ là danh sách item (`MK.sh.items`), không phải ảnh điểm; item không sửa tại chỗ nên mỗi bước Lùi chỉ là danh sách cũ. Toạ độ theo pixel của góc nhìn lúc bắt đầu, `mkTf` đổi sang màn hình theo target / zoom hiện tại (camera trực giao). `mkSync()` ở cuối `render()`: góc xoay đổi, đổi tab phiên hoặc mở Drawing thì tự đóng Draw và cất hình.
- Tẩy = nét `er` gắn vào từng item (đi theo khi dời item). Đổ màu = loang trên ảnh `viewPic()`, lưu thành ảnh mặt nạ.
- `viewPic()` (`src/app2.js`) = ảnh màn hình 3D + hình vẽ khi Draw mở; `shot()` chép ảnh đó. Phím tắt 3D bị chặn khi Draw mở (Delete không xoá body).
- `#pop_draw` là `.mpop` nhưng hiện ở mọi tab ribbon. Test `tests/ui66.py tests/fixtures [index] [thư mục ảnh]`.

## Vật liệu tùy ý (v1.29.0) — `src/mats.js` (hộp `#matdlg`), danh sách ở `src/app2.js` cạnh `MATS`
- `UMATS` = `[{n, d}]`, localStorage `mx.mats`. `b.material` của vật liệu tự nhập là khoá `u:<khối lượng riêng>:<tên>` (`matKey` / `matOwn`): mang đủ tên + khối lượng riêng nên phiên .mrtl mở ở máy khác vẫn đúng mà không cần danh sách.
- Tra vật liệu bằng `matFind(key)`, liệt kê bằng `matAll()` (có sẵn + tự nhập + loại chỉ body đang mở có), đừng đọc thẳng `MATS`. `matOpts(sel, add)` dựng danh sách chọn (`add` = thêm dòng `+ Vật liệu mới…`, giá trị `+`); `matSync()` dựng lại các danh sách khi vật liệu hoặc ngôn ngữ đổi.
- Sửa vật liệu: body trong phiên đang mở có khoá cũ được đổi theo (một bước Lùi); tab phiên khác giữ giá trị cũ. Test `tests/ui70.py tests/fixtures [index] [thư mục ảnh]`.

## Modify: Chọn mesh và Sculpt (v1.31.0) — `src/core_sculpt.js` (lõi), `src/msel.js`, `src/sculpt.js`
- Tự viết, không lấy code SculptForge: dự án đó là **GPLv3**, chép vào là app phải theo GPL.
- **Sculpt**: nét cọ dùng chung khung với cọ Smooth (`smStart` / `smTouched` / `smEnd`, `SM.st`); `core.scDab` cho mọi cọ, riêng Move là `scGrab` + `scPull`. `smTouch` (core_smooth.js) lấy đỉnh dưới cọ. BVH trong lúc kéo là mặt trước nét cọ, `scNow` đổi sang chỗ hiện tại. Đối xứng qua giữa body lúc nặn lần đầu (`SC.cen`).
- **Vùng chọn** giữ theo mảng `geo.indices` (`MS.sel`, 1 byte mỗi tam giác): còn nguyên khi chỉ đỉnh dịch, tự mất khi lưới đổi, Lùi thì hiện lại. Không lưu trong file phiên. Lệnh mới sửa mesh mà giữ nguyên tam giác thì giữ luôn mảng `indices`.
- Chỉ một công cụ chuột chạy một lúc: `msSet(null)`, `scSet(null)`, `smBrushSet(false)`, `segSetMode(null)`.
- Mesh từ 300 nghìn tam giác: `smReady` chuẩn bị sau khung progress khi bật cọ.
- Chưa có: tự chia nhỏ tam giác dưới cọ (kiểu Sculptris Pro), alpha, layer.

## Ổ khóa body (v1.32.0) — `b.lock`, hàm ở `src/app2.js` ngay trước `blocked()`
- **Lệnh mới nào dời, sửa hoặc xoá body đều phải qua khóa**: `needEdit()` = body đang tick trừ body khóa (thay cho `needSel()`); `lockSkip(list)` bỏ body khóa ra và báo; `lockStop(list)` = true (đã báo) thì dừng, dùng khi lệnh cần đủ mọi body (Boolean, Gộp, xếp bàn in SLA) hoặc chỉ có một body. `setGeo` / `removeBody` không tự kiểm tra vì Lùi, đổi môi trường SLA và mở phiên cũng dùng chúng.
- Không khóa: màu, độ trong, ẩn / hiện, tên, vật liệu, và lệnh chỉ tạo body mới (nhân bản, Pattern / Mirror giữ bản gốc, Segment surface, Dynamesh gộp).
- Khóa là một bước Lùi, lưu trong .mrtl (`lock: 1`). Body phụ của SLA (support, khối chặn) không có ổ khóa. Mesh → STEP chạy lại khi khối cũ đang khóa thì tạo khối mới bên cạnh. Sửa sketch thì khối đang khóa giữ hình cũ.
- Test `tests/ui74.py tests/fixtures [index] [thư mục ảnh]`.

## Extrude to plane (v1.33.0) — `src/core_ext.js` (lõi, lệnh worker `extrudePlane`), `src/ext.js` (hộp `#pop_ext`)
- Hình cần dựng = mọi điểm của body rơi thẳng xuống mặt phẳng, có draft thì loe thành nón nửa góc = draft (tổng Minkowski của body với nón, cắt ở mặt phẳng). Đây là một mặt độ cao: phần mặt có `n.z > sin(draft)` giữ nguyên, từ đường bao (đúng chỗ `n.z = sin(draft)`, nội suy trên pháp tuyến mượt, trọng số Max) dựng thành phẳng xuống mặt phẳng. Góc lồi: hai thành giao nhau thành cạnh sắc (tới khoảng 100°, nhọn hơn thì bo nón). Gờ / mũi nhọn dốc hơn draft ở cả hai bên được xử lý riêng.
- Lõi chia tam giác (nhìn từ trên) thành các lớp không chồng, không chạm nhau, mỗi lớp thành một khối kín; `mfUnion` (`src/feat.js`, trong worker Manifold) hợp lại và bỏ vụn rời. Không đưa khối tự chồng vào Manifold.
- Mesh nhám: nhiều đường bao thì làm mượt pháp tuyến rồi cắt lại (`relax`); đảo nhỏ nằm trọn trong nón của điểm khác bị bỏ (`hidden`).
- **B-rep** (`exBrep`): đọc chữ STEP để lấy độ cao chính xác (`exHeights`: mặt phẳng, cầu, xuyến đứng, trụ nằm) và biên dạng tiết diện (`exCaps`: đoạn thẳng, cung tròn). Phần body trên mức thấp nhất + `extrude` / `extrudeTapered` tiết diện ở từng mức, hợp lại. Cắt body tại đúng mức rồi mới hợp, vì hợp hai mặt tiếp xúc nhau dễ lỗi. Kết quả phải khớp kết quả mesh (thể tích 0,4 %, khoảng cách 0,5 % cỡ khối), không thì dùng mesh và báo.
- Chưa có với B-rep: đường bao không nằm ngang (trụ nằm có draft, body nghiêng), elip / spline.
- Xem trước tới `EX_PRE` = 60 nghìn tam giác. Công cụ bấm mặt: `S.tool = 'extpick'`, dùng chung `secSnapEnt` với Mặt cắt.

## Phím tắt bàn phím và chuột (v1.36.0) — `src/keys.js`
- Danh sách lệnh `CMDS` đọc từ các nút trên trang (ribbon, `#tools`, `#sktools`, Draw, ribbon Drawing): **nút mới có `id`, `data-tool`, `data-pop`… tự có dòng trong bảng**, không cần khai báo. Lệnh không có nút thêm bằng `add(...)`. Phím mặc định ở `KB_DEF` (`id: [phím, chuột]`).
- `ctx`: `g` mọi nơi, `v` góc nhìn (3D + sketch), `3d`, `sk`, `mk` (Draw), `dw` (Drawing). Cùng một phím chỉ trùng nhau khi hai lệnh có lúc cùng hoạt động (`kbMeet`).
- Phím đi qua `kbKey(e)`, gọi từ `modelKey`, `sketchKey`, bộ nghe phím của Draw và Drawing. Esc, Enter, Delete, Backspace, Space, Tab là cố định, nằm ở từng công cụ. Lùi theo chỗ đang làm: `kbUndo`.
- Chuột: `Mouse2` phải, `Mouse3` giữa, `Mouse4` Back, `Mouse5` Forward, `WheelUp` / `WheelDown`; nút phải và lăn chỉ nhận khi kèm Ctrl / Alt / Shift. Nút bên luôn bị chặn `preventDefault` để trình duyệt không rời trang. Trình duyệt không thấy nút DPI, nên phải gán phím cho nó trong G HUB.
- Lưu `localStorage mx.keys` = chỉ những lệnh người dùng đã đổi, nên đổi mặc định vẫn tới được người dùng; `mrt_keys` cũ được đọc một lần. Chú thích nút: không ghi phím trong `title`, `tipKeys()` tự thêm `[phím]`.
- Test `tests/ui78.py [index] [thư mục ảnh]`.

## Đo khoảng cách / góc (v1.35.0) — `src/meas.js`
- Tên hàm bắt đầu bằng `mz`, trạng thái `MZ` (`ms` / `MS` đã thuộc về Chọn mesh ở `src/msel.js`). Chỉ chạy khi `S.tool` là `dist` hoặc `angle` (`mzOn()`); Radius và Bề dày vẫn như cũ.
- `mzEnt(px, py, alt)` = thứ dưới chuột: trọng tâm, đỉnh, tâm / trung điểm (`mzCentre`), Geometry, rồi `entityAt`. `e.free` = không bắt được gì, `e.wait` = body lớn đang được nhận diện (dùng `featSoon`, không gọi `featOf` khi rê chuột). Trung điểm chỉ bắt từ lần chọn thứ hai để cú bấm đầu vào giữa cạnh vẫn lấy cả cạnh.
- `S.tmp` giữ các lần chọn: điểm có `.e` (đối tượng) và `.g` (điểm / đường / mặt). `mzCalc(E)` tính kết quả mà không ghi vào danh sách, dùng chung cho xem trước (`MZ.prev`) và khi bấm.
- Phép đo `dist`: `pts` / `v` như trước; thêm `mn` (thành gần nhất), `mx`, `cd` (tâm), `ax` (pts là khoảng cách tâm / trục), `show` (`min` | `cen` | `max`), `an` (chỗ đã bấm). Luôn đọc qua `measAlts(m)` / `measMain(m)`. Phiên cũ mở bình thường.
- Mặt sáng vẽ bằng card đồ họa: `hlTris(body, tris, màu, slot)`; slot 0 sketch / mặt cắt, 1 đang rê, 2 trở đi là đã chọn.
- Tạo thủ công: `mzMan(loại, một lần)`, `mzMake`; `mzFit` = mặt phẳng bình phương nhỏ nhất theo diện tích quanh chuột.

## Quick cut (v1.34.0) — `src/core_qcut.js` (lõi), `src/qcut.js` (hộp `#pop_qct`)
- Biên dạng nằm trên mặt phẳng nhìn: `QC.V` = góc nhìn lúc vẽ, điểm là `[u, v]` mm, nên đi theo zoom / dời. `qcSync()` ở đầu `render()` giữ nguyên góc nhìn khi đang có nét vẽ (bật *Khóa góc nhìn*); chưa vẽ gì thì vẫn chọn được góc nhìn khác.
- Mọi nét đổi thành các đường bao kín cùng chiều (`qcContours`): cọ = chuỗi hình con nhộng chồng nhau, biên dạng hở = kéo thẳng hai đầu ra ngoài rồi vòng một phía (`qcKnife`). Hợp lại bằng `CrossSection` NonZero của Manifold.
- Mesh kín: `qcSolid` (chạy trong worker Manifold, thông điệp `{ qc }`) đùn biên dạng theo phương nhìn rồi `split`; có mặt bịt. Độ sâu tính từ điểm gần mắt nhất của từng body trong biên dạng.
- Mesh hở / lỗi / surface: `core.qcTrim` (lệnh worker `qcTrim`) cắt tam giác đúng theo nét, điểm trên cạnh chung dùng chung cho hai tam giác nên không nứt; không bịt.
- `qcSolid` được nhúng vào worker bằng `toString()`: không dùng biến bên ngoài trong hàm này.
- Kết quả là mesh gốc mới (`b.orig`); khối CAD thành mesh và có báo. Body khóa được bỏ qua. Không tick body nào = mọi body đang hiện nằm dưới biên dạng.
