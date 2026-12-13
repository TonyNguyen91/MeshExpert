# Kết nối MeshExpert với Onshape

MeshExpert vẫn chạy offline như cũ: bản thân `index.html` không kết nối mạng (CSP `connect-src 'none'` giữ nguyên).
Phần kết nối Onshape nằm ở một **trang cầu nối riêng** `onshape.html`, mở trong cửa sổ khác khi bấm nút **Onshape**
trên thanh trên cùng. Hai cửa sổ chuyển file cho nhau trong máy (postMessage), không qua máy chủ nào.

```
MeshExpert (offline)  <-- file -->  onshape.html (GitHub Pages)  <-->  Cloudflare Worker  <-->  Onshape API
                                                                       (giữ Client Secret)
```

Vì sao cần Worker:
- Onshape đổi mã đăng nhập lấy token bằng **Client Secret**. Secret không được nằm trong trang web công khai.
- Trình duyệt chặn trang web gọi thẳng API Onshape từ domain khác (CORS). Worker chuyển tiếp và thêm header cho phép.

Worker không lưu gì: token trả về trang cầu nối (lưu trong trình duyệt của bạn), mỗi lần gọi API trang gửi kèm token.
Mỗi lần gọi API tính vào hạn mức API Onshape của tài khoản.

## Bước 1 · Tạo Cloudflare Worker (gói miễn phí)

1. Đăng ký / đăng nhập https://dash.cloudflare.com.
2. Menu trái **Compute (Workers)** ▸ **Workers & Pages** ▸ **Create** ▸ **Create Worker** (mẫu "Hello World").
3. Đặt tên `meshexpert-onshape` ▸ **Deploy**. Ghi lại địa chỉ dạng `https://meshexpert-onshape.<tên-bạn>.workers.dev`.
4. **Edit code** ▸ xóa hết code mẫu ▸ dán toàn bộ nội dung `onshape/worker.js` ▸ **Deploy**.

## Bước 2 · Đăng ký OAuth app trong Onshape

1. Mở https://dev-portal.onshape.com (đăng nhập tài khoản Onshape) ▸ **OAuth applications** ▸ **Create new OAuth application**.
2. Điền:
   - **Name**: `MeshExpert`
   - **Primary format**: `com.tonynguyen91.meshexpert` (không đổi được sau này)
   - **Summary**: `MeshExpert mesh tool`
   - **Redirect URLs**: `https://meshexpert-onshape.<tên-bạn>.workers.dev/callback` (địa chỉ Worker ở bước 1 + `/callback`)
   - **OAuth URL**: `https://tonynguyen91.github.io/MeshExpert/onshape.html`
   - **Type**: Connected Cloud App
   - **Permissions**: tick **Read profile information**, **Read documents**, **Write to documents**
3. **Create application** ▸ cửa sổ hiện **Client ID** và **Client Secret**. Chép cả hai ngay: secret chỉ hiện **một lần**
   (mất thì vào tab *Keys and secret* tạo secret mới).

## Bước 3 · Điền thông số cho Worker

Cloudflare ▸ Worker `meshexpert-onshape` ▸ **Settings** ▸ **Variables and Secrets** ▸ **Add**:

| Tên | Loại | Giá trị |
|---|---|---|
| `ONSHAPE_CLIENT_ID` | Text | Client ID ở bước 2 |
| `ONSHAPE_CLIENT_SECRET` | **Secret** | Client Secret ở bước 2 |
| `ALLOWED_ORIGINS` | Text | `https://tonynguyen91.github.io` |

Bấm **Deploy** (hoặc Save) để áp dụng.

## Bước 4 · Dùng thử

1. Mở MeshExpert (https://tonynguyen91.github.io/MeshExpert/ hoặc file `index.html` trên máy) ▸ bấm **Onshape**.
2. Lần đầu: bấm ⚙ ▸ dán địa chỉ Worker ▸ **Lưu** (trình duyệt nhớ lại).
3. **Kết nối Onshape** ▸ cửa sổ đăng nhập Onshape ▸ **Allow** ▸ cửa sổ tự đóng, dòng trên cùng hiện tên tài khoản.
4. **Lấy part**: chọn document ▸ mỗi part có nút **STEP** (khối chính xác B-rep) và **STL** (lưới); nút *Cả Part Studio (STEP)*
   lấy mọi part. File mở thẳng trong MeshExpert như khi kéo thả.
5. **Gửi lên Onshape**: tick body trong MeshExpert ▸ trong cửa sổ Onshape bấm **Lấy body đang tick trong MeshExpert**
   (khối solid dựng từ sketch đi dạng STEP, các body khác đi dạng STL) ▸ chọn document ▸ **Tải lên document đang chọn**.
   Onshape tạo một Part Studio mới, có link mở ngay.

Muốn khỏi nhập địa chỉ Worker: sửa hằng `DEFAULT_WORKER` trong `onshape.html`.

## Kiểm thử (không cần Internet)

`python3 tests/ui46.py tests/fixtures` chạy `tests/onshape_mock.mjs`: file tĩnh, chính code `onshape/worker.js` chạy
bằng Node, và một Onshape giả. Kiểm tra đăng nhập, danh sách document / part, lấy STEP và STL, gửi STEP / STL lên,
làm mới token, chặn trang web khác, secret không bao giờ tới trình duyệt và CSP của MeshExpert vẫn chặn mạng.
