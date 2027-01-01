# Bộ Kịch Bản Kiểm Thử Toàn Diện Hệ Thống UteTechStore (QA Full Checklist — Bản Cập Nhật Sau Rà Soát)

> **Tài liệu dành cho các thành viên nhóm kiểm thử toàn bộ chức năng, luồng nghiệp vụ, phân quyền và các ràng buộc bảo mật trước khi nộp / bảo vệ.**
> - Đánh dấu `[x]` sau khi kiểm thử đạt (PASS). Nếu phát hiện lỗi (FAIL), ghi lại ở **Phần 10 — Mẫu Báo Cáo Lỗi** kèm ảnh chụp màn hình và đường dẫn trang.

---

## Phần 0 — Thông Tin Môi Trường, Đường Dẫn 4 Cổng & Tài Khoản Kiểm Thử

### 0.1. Đường dẫn 4 cổng chạy song song (Không cần đăng xuất khi chuyển luồng)
Trình duyệt Chrome / Edge tự phân giải `*.localhost` về máy cục bộ và cô lập phiên đăng nhập (`localStorage`) hoàn toàn giữa 4 cổng:

| STT | Luồng / Vai trò | Đường dẫn truy cập | Chức năng chính |
| :-: | :--- | :--- | :--- |
| 1 | **Khách hàng (Storefront & Hồ sơ)** | `http://localhost:3000/` & `http://localhost:3000/profile` | Mua sắm, lọc sản phẩm, đặt hàng, đặt trước, hồ sơ 7 mục, đánh giá, hỏi đáp |
| 2 | **Quản lý cơ sở (Manager)** | `http://manager.localhost:3000/manager` | Doanh thu CN, duyệt đơn, kho CN, phiếu nhập, đặt trước, hỏi đáp, duyệt Shipper CN |
| 3 | **Quản trị chuỗi (Admin)** | `http://admin.localhost:3000/admin` | Doanh thu toàn chuỗi, Kho Tổng 3 tab, điều phối CN, chuỗi cửa hàng, phân quyền, duyệt Shipper |
| 4 | **Tài xế giao hàng (Shipper)** | `http://shipper.localhost:3000/shipper` | Đăng ký ứng tuyển Shipper, xem hồ sơ, nhận đơn & xác nhận giao hàng |
| 5 | **Backend API Docs (Swagger)** | `http://localhost:8000/docs` | Kiểm tra trực tiếp API nếu cần debug |

### 0.2. Tài khoản kiểm thử có sẵn trong Database

| Vai trò | Email đăng nhập | Mật khẩu | Ghi chú chi nhánh |
| :--- | :--- | :--- | :--- |
| **ADMIN** | `admin@utetechstore.com` | `utetech2026` | Toàn chuỗi hệ thống |
| **MANAGER (Quận 1)** | `manager.q1@utetechstore.com` | `123456` | `UteTechStore Quận 1 (CN-Q1)` |
| **MANAGER (Thủ Đức)** | `manager.td@utetechstore.com` | `123456` | `UteTechStore Thủ Đức (CN-THUDUC)` |
| **MANAGER (Hà Nội)** | `tranphongdangkhoa123@gmail.com` | *(theo tài khoản đã tạo)* | `UteTechStore Hà Nội (CN-HANOI)` |
| **USER (Khách hàng 1)** | `khachhang1@utetechstore.com` | `123456` | Tài khoản khách hàng mẫu |
| **USER (Khách hàng 2)** | `trankhoa152006@gmail.com` | *(theo tài khoản đã tạo)* | Tài khoản có email thật để test OTP / Email đặt trước |
| **SHIPPER 1** | `shipper@utetechstore.com` | `Shipper@123` | Shipper hệ thống |
| **SHIPPER 2** | `kurokun2806@gmail.com` | *(theo tài khoản đã tạo)* | Gán tại `CN-THUDUC` |

### 0.3. Dữ liệu hỗ trợ test nhanh
- **5 chi nhánh đang hoạt động:** `CN-Q1` (Quận 1), `CN-THUDUC` (Thủ Đức), `CN-Q2` (Quận 2), `CN-HANOI` (Hà Nội), `CN-CT-NK-01` (Cần Thơ).
- **Mã giảm giá đang bật trong DB:**
  - `UTEVIP`: Giảm **5%** giá sản phẩm.
  - `TECH10`: Giảm **10%** giá sản phẩm (đơn từ 10Tr).
  - `FREESHIP50`: Giảm **50%** phí vận chuyển.
- **Đơn vị vận chuyển:** `JT` (22.000đ), `GHTK` (25.000đ), `VTP` (28.000đ), `GHN` (30.000đ).
- **Video mẫu có sẵn trong mã nguồn:** `/videos/vd_review_laptop.mp4` (có thể gắn vào sản phẩm qua Admin → `Media & Thông số` để test phát video Slide 1).

### 0.4. Checklist kiểm tra cô lập phiên 4 cổng
- [ ] **TC-001:** Mở đồng thời 4 tab trình duyệt tương ứng 4 subdomain (`localhost:3000`, `manager.localhost:3000/manager`, `admin.localhost:3000/admin`, `shipper.localhost:3000/shipper`), đăng nhập 4 vai trò khác nhau cùng lúc.
  - **Kỳ vọng:** Cả 4 tab giữ phiên độc lập, F5 bất kỳ tab nào đều không bị văng hay ghi đè tài khoản của tab khác.

---

## Phần 1 — Luồng Xác Thực, Bảo Mật OTP & Phân Quyền (Auth, OTP, RBAC)

- [ ] **TC-101 — Đăng ký tài khoản mới hợp lệ:** Mở `http://localhost:3000/` → Đăng nhập/Đăng ký → tạo tài khoản mới với Email chưa tồn tại, SĐT VN hợp lệ (10 số bắt đầu bằng `03/05/07/08/09`), mật khẩu hợp lệ.
  - **Kỳ vọng:** Đăng ký thành công, mật khẩu trong DB được mã hóa hash (không lưu plaintext), yêu cầu xác thực OTP Email.
- [ ] **TC-102 — Ràng buộc 1 Email & 1 SĐT chỉ tạo 1 tài khoản:**
  - Thử đăng ký bằng Email đã tồn tại (VD: `khachhang1@utetechstore.com`).
  - Thử đăng ký bằng Email mới nhưng dùng SĐT đã thuộc tài khoản khác (VD: `0973974721`).
  - **Kỳ vọng:** Hệ thống chặn lại (`409`) và hiển thị cảnh báo tiếng Việt rõ ràng, không tạo tài khoản trùng.
- [ ] **TC-103 — Validate & Chuẩn hóa SĐT Việt Nam (kể cả dán đầu `+84`):**
  - Thử nhập `09123abc`, `0912-345-678`, `09123` (thiếu số).
  - Thử **dán (Ctrl+V)** chuỗi **`+84912345678`** vào ô SĐT ở Đăng ký / Checkout / Hồ sơ / Shipper.
  - **Kỳ vọng:** Chuỗi `+84912345678` tự chuẩn hóa chuẩn xác thành **`0912345678`** (đủ 10 số hợp lệ); các chuỗi sai bị báo lỗi tiếng Việt.
- [ ] **TC-104 — Quên mật khẩu OTP & Bảo mật OTP nâng cao:**
  - Bấm `Quên mật khẩu?` → nhập Email thật → kiểm tra nhận mã OTP 6 số qua Email (response API **không** lộ `dev_otp`).
  - Bấm gửi lại ngay lập tức trong vòng 60 giây → **Kỳ vọng:** bị chặn cooldown 60 giây (`429 ERR_OTP_COOLDOWN`).
  - Thử nhập sai OTP **5 lần liên tiếp** → **Kỳ vọng:** báo số lần thử còn lại ở lần 1–4, đến lần 5 trả `429 ERR_OTP_LOCKED` và tự hủy mã OTP cũ.
  - Không thể lấy OTP quên mật khẩu nộp vào `/auth/verify-otp` để đăng nhập không cần mật khẩu (tách riêng mục đích `REGISTER` vs `RESET_PASSWORD`).
- [ ] **TC-105 — Cô lập phân quyền giao diện USER vs MANAGER vs ADMIN vs SUPERADMIN:**
  - Đăng nhập `USER` → vào `http://localhost:3000/profile`: **KHÔNG** hiện nút `Trang Manager`, `Trang Admin` hay `Cổng Shipper`.
  - Đăng nhập `MANAGER`, `ADMIN` hoặc `SUPERADMIN` trên `http://manager.localhost:3000/manager`: đều đăng nhập được hợp lệ; tài khoản `USER` bị từ chối.
- [ ] **TC-106 — Bảo mật Tra cứu đơn hàng (Bắt buộc đăng nhập):**
  - Ở trạng thái **chưa đăng nhập (Guest)**, bấm `Tra cứu đơn hàng` trên thanh header.
  - **Kỳ vọng:** Yêu cầu đăng nhập mới được xem thông tin đơn hàng; không lộ tên, SĐT hay địa chỉ của khách hàng khác.
- [ ] **TC-107 — Cô lập giỏ hàng theo từng tài khoản:**
  - Tài khoản A thêm 2 sản phẩm vào giỏ → Đăng xuất → Đăng nhập tài khoản B.
  - **Kỳ vọng:** Giỏ hàng của tài khoản B độc lập hoàn toàn, không bị lẫn sản phẩm của tài khoản A.

---

## Phần 2 — Luồng Cửa Hàng Khách Hàng (Storefront, Tìm Kiếm, Bộ Lọc, Chi Tiết Sản Phẩm)

### 2.1. Giao diện chung, Thanh tìm kiếm & Bộ lọc
- [ ] **TC-201 — Kiểm tra giao diện & tiện ích toàn trang:**
  - Kiểm tra bảng màu **Obsidian-Plum-Rose** (`#1A1A1D` / `#3B1C32` / `#6A1E55` / `#A64D79`) và font **Be Vietnam Pro** hiển thị sắc nét, độ tương phản tốt.
  - Bấm nút **`Tải lại`** trên header → trang tải lại dữ liệu mới.
  - Khi xuất hiện banner thông báo thành công/lỗi → bấm nút **`×`** → thông báo đóng ngay.
- [ ] **TC-202 — Tìm kiếm sản phẩm ổn định (không timeout):**
  - Gõ từ khóa vào ô tìm kiếm (VD: `iphone`, `asus`, `macbook`, `rtx 5090`, `logitech`).
  - **Kỳ vọng:** Trả kết quả đúng từ API thật nhanh chóng, **không** bật banner vàng `Chế độ danh mục dự phòng`.
- [ ] **TC-203 — Thu gọn / Mở rộng khung Bộ lọc & Sắp xếp `Đánh giá cao nhất`:**
  - Bấm `Bộ lọc & Chi nhánh` để thu gọn / mở rộng khung lọc; kết hợp lọc Danh mục + Chi nhánh + Hãng + Mức giá + Bộ sưu tập.
  - Chọn bộ sưu tập **`⭐ Đánh giá cao nhất`**:
    - **Kỳ vọng:** Các sản phẩm **đã có đánh giá sao thật (`review_count > 0`)** xếp trên các sản phẩm mới chưa có lượt đánh giá nào (`rating = 0.0`, `review_count = 0`).

### 2.2. Trạng thái sản phẩm đồng nhất trên `ProductCard` & `ProductDetailModal`
- [ ] **TC-204 — Phân biệt 5 trạng thái kho & kinh doanh (Khớp 100% giữa Thẻ SP và Chi tiết SP):**
  1. **Còn hàng tại CN đang chọn:** Hiện `Còn hàng (N)` màu xanh + nút `Thêm vào giỏ hàng`.
  2. **Hết hàng ở 1 CN nhưng CN khác còn hàng:** Khi lọc vào CN hết hàng đó, **cả `ProductCard` lẫn `ProductDetailModal`** đều hiện **`Còn tại CN khác (N)`** và cho phép **`Thêm vào giỏ hàng`** (KHÔNG hiện chữ đỏ `Hết hàng` hay nút Đặt trước).
  3. **Hết hàng tại TẤT CẢ các chi nhánh (`chain_stock = 0`):** Hiện **`Hết hàng toàn chuỗi`** + nút màu vàng **`Đặt trước (Hết hàng)`**.
  4. **Admin gỡ bỏ khỏi toàn bộ các chi nhánh (hoặc trạng thái `PAUSED`):** Hiện **`Tạm ngưng bán`** (nút bị khóa, **không** nhầm sang `Hết hàng` hay `Đặt trước`).
  5. **Ngừng kinh doanh (`DISCONTINUED`):** Hiện **`Ngừng kinh doanh`** (nút bị khóa).
- [ ] **TC-205 — Fallback ảnh nguồn ngoài bị lỗi:**
  - Lướt qua nhiều trang sản phẩm: các ảnh nguồn ngoài bị lỗi/chặn tự chuyển sang ảnh placeholder gọn đẹp, không vỡ khung.

### 2.3. Chi tiết sản phẩm (`ProductDetailModal`), Video/Ảnh, Thông số & Đánh giá theo Chi nhánh
- [ ] **TC-206 — Trình xem Gallery Ảnh + Video đồng thời & Nút chuyển Slide:**
  - Mở 1 sản phẩm có nhiều ảnh (và 1 sản phẩm đã gắn video `/videos/vd_review_laptop.mp4` hoặc video upload qua Admin → `Media & Thông số`).
  - Kiểm tra bộ đếm `1 / N · Video sản phẩm / Ảnh sản phẩm`, nút mũi tên `<` / `>`, thumbnail bên dưới, nút `Xem Video`, phát `<video controls>`.
- [ ] **TC-207 — Tab Thông số kỹ thuật & Mô tả sản phẩm:**
  - Xem `Thông số kỹ thuật trọng tâm` → bấm **`Mở bảng thông số đầy đủ`** → tìm kiếm thông số & lọc theo nhóm.
  - Chuyển sang tab **`Mô tả sản phẩm`** → kiểm tra hiển thị mô tả đầy đủ.
- [ ] **TC-208 — Tab Đánh giá & Hỏi đáp theo chi nhánh + Chống spam sao & upload file giả mạo:**
  - Dropdown chọn chi nhánh hiển thị điểm sao trung bình riêng từng chi nhánh.
  - **Khách CHƯA mua (hoặc đơn chưa giao thành công):** Chỉ gửi được **Bình luận / Hỏi đáp**, không chấm sao vàng.
  - **Khách ĐÃ MUA và ĐÃ GIAO HÀNG THÀNH CÔNG tại CN X:** Mặc định chọn sẵn CN X, gửi được **1 lượt đánh giá 1–5 sao vàng** (+ ảnh/video thật `.jpg/.png/.webp/.mp4`).
  - **Thử đánh giá sao lần 2** cho cùng sản phẩm tại cùng chi nhánh: **Kỳ vọng:** Bị chặn `409 ERR_REVIEW_DUP` (vẫn cho gửi thêm bình luận Hỏi đáp không chấm sao).
  - **Thử tải tệp không hợp lệ** (VD file `.html` hoặc `.svg` đổi Content-Type): **Kỳ vọng:** Bị chặn `400 ERR_MEDIA_TYPE`.

---

## Phần 3 — Luồng Giỏ Hàng, Định Vị Chi Nhánh Gần Nhất (Geo-Routing) & Thanh Toán

- [ ] **TC-301 — Thao tác Giỏ hàng (`CartDrawer`) & Giới hạn số lượng theo tồn kho / tối đa 99:**
  - Thêm sản phẩm vào giỏ, bấm `+` tăng số lượng tới mức tồn kho khả dụng (hoặc 99).
  - **Kỳ vọng:** Nút `+` tự vô hiệu hóa khi chạm trần `min(99, tồn khả dụng)`, bấm thêm sản phẩm ngoài trang chủ hiện toast báo đã đạt mức tối đa, không phát sinh lỗi 422 ở API giỏ hàng.
- [ ] **TC-302 — Validation SĐT & Địa chỉ giao hàng tiếng Việt (Chính xác & không chặn nhầm địa chỉ thật):**
  - Nhập SĐT sai hoặc địa chỉ vô nghĩa (`asdfghjkl`, `test`, `12345`) → **bị chặn** kèm thông báo tiếng Việt rõ ràng.
  - Nhập các địa chỉ thật dễ bị lọc nhầm trước đây:
    - **`1111 Cách Mạng Tháng 8`** (số nhà 4 số lặp)
    - **`KTX Khu A ĐHQG`** / **`TTTM Gigamall`** / **`Công ty TNHH ...`** (viết tắt phổ biến)
    - **`Huyện M'Đrắk`** / **`Huyện Ea H'leo`** (địa danh có dấu nháy)
    - Dán SĐT **`+84912345678`** → tự chuẩn hóa thành `0912345678`.
  - **Kỳ vọng:** Tất cả địa chỉ thật và SĐT hợp lệ trên đều **qua kiểm tra mượt mà**, không báo lỗi oan.
- [ ] **TC-303 — Đề xuất Chi nhánh gần nhất theo Vị trí địa lý (Geo-Routing):**
  - Chọn địa chỉ ở **Quận 1, TP.HCM** (sản phẩm còn hàng ở CN-Q1) → tự đề xuất `UteTechStore Quận 1 (CN-Q1)` kèm khoảng cách `~km` và `★ Gần nhất`.
  - Chọn địa chỉ ở **Quận 1** với sản phẩm mà **CN-Q1 hết hàng** còn **CN-THUDUC còn hàng** → tự nhảy sang đề xuất `CN-THUDUC` kèm giải thích; CN-Q1 bị làm mờ không bấm được.
  - Chủ động đổi sang CN khác còn đủ hàng → được phép đổi và có nút `Chọn lại kho gần nhất`.
- [ ] **TC-304 — Phí ship hiển thị chuẩn, Mã giảm giá & Đặt hàng thành công:**
  - Kiểm tra thẻ **`Giao Tiêu Chuẩn (NORMAL)`** hiển thị đúng phí ĐVVC thực tế (VD: `22.000 ₫` với J&T / `25.000 ₫` với GHTK — **KHÔNG** ghi `Miễn phí`).
  - Thử đổi ĐVVC → phí trên thẻ NORMAL và tổng thanh toán đồng bộ ngay lập tức.
  - **Kiểm tra ràng buộc mã giảm giá:**
    - Mã `UTEVIP` đang bật → giảm 5% hợp lệ. Nếu Admin tắt `is_active = False` cho `UTEVIP` → thử áp mã sẽ bị chặn `400 ERR_VOC_001` (không còn giảm cứng ngầm).
    - Mã khuyến mãi do Manager CN-Q1 tạo → chỉ dùng được khi đặt tại CN-Q1, áp cho đơn CN-THUDUC bị chặn `400 ERR_VOC_STORE`.
  - Đặt hàng thành công → sinh mã đơn đúng năm hiện tại (`ORD-2027-XXXXX`, chống trùng), trừ đúng tồn kho chi nhánh đã chọn.

---

## Phần 4 — Luồng Hồ Sơ Khách Hàng (`/profile`) & Tra Cứu Đơn Hàng

- [ ] **TC-401 — Menu dọc bên trái (`7 mục`) & 3 chế độ thu gọn:**
  - Truy cập `http://localhost:3000/profile`: hiển thị **Danh Mục Tài Khoản (`7 mục`)** dạng dọc bên trái (`01` → `07`), không còn thanh tab ngang bị cắt chữ.
  - Test thu gọn icon rail (76px), ẩn hoàn toàn (hiện nút `Hiện Menu` trên header), mở lại và nhấn `F5` xác nhận vẫn giữ đúng chế độ đã chọn.
- [ ] **TC-402 — `01. Đơn Hàng Đã Đặt`, Nút `★ Đánh giá` & Nhảy thẳng về sản phẩm:**
  - Lọc các trạng thái đơn hàng; bấm vào **tên sản phẩm trong đơn / trong Tra cứu đơn** → tự chuyển về cửa hàng và mở đúng chi tiết sản phẩm tương ứng.
  - Nút **`★ Đánh giá`** trên đơn `Đã giao thành công`: hiển thị nền đặc màu plum-rose chữ trắng sắc nét dễ đọc; mở modal đánh giá cho sản phẩm khác không bị sót ảnh/video đính kèm cũ.
  - Hủy đơn `PENDING` → tự hoàn tồn kho chi nhánh **và trừ lại `sold_count`**.
  - Gửi yêu cầu Trả hàng / Hoàn tiền cho đơn `DELIVERED`.
- [ ] **TC-403 — `03. Hỏi Đáp & Phản Hồi`:**
  - Xem danh sách câu hỏi & đánh giá đã gửi kèm phản hồi từ Manager / Admin, lọc `Đã phản hồi / Chờ trả lời`.
- [ ] **TC-404 — `04. Sổ Địa Chỉ`, `05. Yêu Thích & Đã Xem`, `06. Thông Tin Tài Khoản`, `07. Đổi Mật Khẩu`:**
  - Thêm mới địa chỉ: client chặn ngay nếu SĐT hoặc số nhà/tên đường không hợp lệ; thử đặt mặc định & xóa địa chỉ.
  - Thả tim sản phẩm & kiểm tra mục `Yêu Thích & Đã Xem`.
  - Ở `06. Thông Tin Tài Khoản`: nếu tài khoản đã có SĐT, thử **xóa trắng SĐT rồi Lưu** → **Kỳ vọng:** bị chặn cả phía client lẫn backend (`400 ERR_PHONE_REQUIRED`), không cho xóa SĐT về trống.
  - Test đổi **Ảnh đại diện (Avatar Upload / Gỡ ảnh)** trên cả User, Manager, Admin.
  - Test đổi mật khẩu ở mục `07`.

---

## Phần 5 — Luồng Đặt Trước 3 Cấp (Pre-Order), Giữ Suất Kho, Bảo Vệ Tồn & Hạn 7 Ngày

> **Luồng trọng tâm nối tiếp qua 3 cổng:** Khách hàng (`localhost:3000`) ↔ Manager (`manager.localhost:3000`) ↔ Admin (`admin.localhost:3000`).

### 5.1. Kịch bản chính (Đặt trước → Hàng về kho → Giữ suất → Thanh toán)
- [ ] **TC-501 — Điều kiện bật Đặt trước:** Chọn 1 sản phẩm hết hàng tại **toàn bộ các chi nhánh** (`chain_stock = 0`, vẫn đang `ACTIVE`) → trang chủ hiện `Hết hàng toàn chuỗi` + nút vàng **`Đặt trước (Hết hàng)`**.
- [ ] **TC-502 — Khách tạo đơn Đặt trước (có validate SĐT):**
  - Bấm `Đặt trước (Hết hàng)` → chọn chi nhánh (VD: `CN-THUDUC`), số lượng `1`, nhập SĐT hợp lệ → Gửi yêu cầu (nếu SĐT sai định dạng bị chặn).
  - **Kỳ vọng:** Xuất hiện ở `Profile → 02. Đặt Trước`, chuông Manager Thủ Đức nhảy số, ghi log `PREORDER_REQUEST`.
- [ ] **TC-503 — Manager duyệt chuyển Admin → Admin duyệt hẹn ngày ETA:**
  - Manager duyệt chuyển Kho Tổng → Admin nhận thông báo chuông → Admin duyệt báo ngày dự kiến:
    - Nếu Kho Tổng còn hàng: gắn thẻ **`[NGUỒN: KHO TỔNG]`** (dự kiến ngắn, VD 2–3 ngày).
    - Nếu Kho Tổng hết hàng: gắn thẻ **`[NGUỒN: NHÀ CUNG CẤP]`** (dự kiến dài, VD 7–10 ngày).
  - Manager duyệt gửi thông báo ngày dự kiến cho Khách (Web + Email).
- [ ] **TC-504 — Admin xác nhận Hàng đã về chi nhánh & KIỂM TRA GIỮ SUẤT + BẢO VỆ TỒN KHO:**
  - Admin bấm **`Xác nhận hàng đã về chi nhánh`** (nếu là `[NGUỒN: KHO TỔNG]` mà Kho Tổng không đủ hàng sẽ bị chặn `409 ERR_WAREHOUSE_STOCK`, không tự sinh tồn ảo; nếu là `[NGUỒN: NHÀ CUNG CẤP]` cộng thẳng vào CN không trừ nhầm Kho Tổng) → ghi log `PREORDER_ARRIVED` ở cả Admin & Manager.
  - **Kiểm tra 1 (Ẩn khỏi bán tự do):** Ra trang chủ tìm sản phẩm đó khi khách **chưa thanh toán** → **KHÔNG hiện `Còn hàng (1)`**, người lạ không mua mất suất.
  - **Kiểm tra 2 (Chống ghi đè suất giữ):** Thử vào Admin giảm tồn CN đó xuống `0` hoặc bấm `Bỏ chọn toàn cơ sở`, hoặc vào Manager đổi sang `PAUSED` / giảm tồn về `0` → **Kỳ vọng:** Hệ thống chặn ngay với lỗi **`409 ERR_PREORDER_RESERVED`**!
- [ ] **TC-505 — Manager gửi Link Thanh Toán (Đếm ngược 7 ngày) & Khách thanh toán qua Link:**
  - Manager bấm `Gửi Link Thanh Toán cho Khách` → Khách nhận thông báo chuông + Email có link `/?preorder=PRE-...` và mốc hạn **7 ngày**.
  - Khách mở link:
    - `CheckoutModal` tự mở với khung chi nhánh **`Đã khóa chi nhánh`** (không bấm đổi sang CN khác được; API cũng chặn `ERR_PREORDER_STORE_LOCKED` và chặn sửa sản phẩm/số lượng `ERR_PREORDER_ITEMS_MISMATCH`).
    - Thử **đóng `CheckoutModal`** không thanh toán → kiểm tra thanh địa chỉ URL **tự xóa tham số `?preorder=...`** (F5 không tự bật lại modal).
    - Mở lại từ `Profile → 02. Đặt Trước → Thanh Toán Ngay` → đặt hàng thành công, chuyển thành đơn hàng thật.

### 5.2. Kịch bản Hủy & Quá hạn 7 ngày
- [ ] **TC-506 — Khách tự hủy đặt trước khi hàng đã về kho:**
  - Khách bấm Hủy đặt trước ở trạng thái `READY_TO_PAY` → suất giữ lập tức **nhả lại về bán tự do** (`Còn hàng (1)` trên trang chủ), Manager nhận thông báo chuông + ghi log kho.
- [ ] **TC-507 — Ràng buộc 7 ngày (Chặn thanh toán quá hạn & Manager hủy quá hạn):**
  - **Chưa quá 7 ngày:** Manager không thể bấm hủy quá hạn (`400 ERR_PREORDER_NOT_OVERDUE`).
  - **Đã quá 7 ngày không thanh toán:**
    - Khách bấm vào link thanh toán cũ → bị chặn **`400 ERR_PREORDER_EXPIRED`** ở cả mở link lẫn submit checkout.
    - Manager bấm **`Hủy (Quá hạn 7 ngày)`** → khách nhận thông báo Web + Email báo hủy quá hạn, suất hàng tự động nhả về bán tự do trên cửa hàng và ghi log kho.

---

## Phần 6 — Luồng Quản Lý Cơ Sở (`http://manager.localhost:3000/manager` — 9 Mục)

- [ ] **TC-601 — Menu dọc 9 mục, Badge Đặt trước chính xác, Thu gọn/Ẩn & Avatar Manager:**
  - Vào trang Manager: kiểm tra badge số đơn Đặt trước cần xử lý trên mục `05. Đặt Trước` hiện **đúng ngay lúc mới tải trang** (không bị hiện `0` giả).
  - Test thu gọn icon rail / ẩn / `Hiện Menu`, nút `Tải lại`, đổi Avatar.
- [ ] **TC-602 — `01. Biểu Đồ Doanh Thu` (Storytelling Dashboard & Cô lập chi nhánh):**
  - Kiểm tra tiêu đề **`Thống Kê Kinh Doanh`** và **`KPI`**; doanh thu loại trừ cả đơn `CANCELLED` lẫn `RETURNED` và khớp với tổng danh mục.
  - Kiểm tra Manager CN Quận 1 **không thể** xem thống kê của CN Thủ Đức (nếu gọi API kèm `?store_id=<CN-THUDUC>` bị chặn `403`).
- [ ] **TC-603 — `02. Duyệt Đơn Hàng` (Máy trạng thái chặt chẽ & Phân công Shipper):**
  - Duyệt đơn theo đúng luồng: `PENDING → PROCESSING → SHIPPED → DELIVERED`.
  - **Kiểm tra chống nhảy cóc / nhân bản kho:** Không thể mở lại đơn `CANCELLED` hay `RETURNED`; không thể lùi `DELIVERED → PROCESSING → CANCELLED`.
  - Khi đơn đã `DELIVERED`, `CANCELLED` hoặc `RETURNED` → dropdown phân công Shipper tự ẩn (API cũng chặn `400 ERR_ORD_STATE`).
  - Duyệt `RETURN_REQUESTED → RETURNED` → kiểm tra tồn kho chi nhánh tự cộng trả lại và `sold_count` tự giảm tương ứng.
- [ ] **TC-604 — `03. Kho Hàng Cơ Sở` (Sản phẩm hết hàng + Cô lập trạng thái + Khóa tự tăng tồn + Log kho cơ sở):**
  - Tab con **`Sản phẩm hết hàng`** (đỏ) liệt kê đúng các mã tồn = 0 của chi nhánh kèm nút `Yêu cầu nhập`.
  - Đổi 1 SP ở CN Thủ Đức sang `PAUSED`/`DISCONTINUED` → chi nhánh khác **không bị ảnh hưởng lây**.
  - Manager không thể tự gõ tăng tồn kho; xem mục **Nhật ký nhập/xuất kho cơ sở** hiển thị đầy đủ lịch sử yêu cầu, nhận hàng và đặt trước.
- [ ] **TC-605 — `04. Phiếu Nhập Hàng` (Restock 2 bước với ETA):**
  - Gửi phiếu yêu cầu nhập → Admin duyệt ETA → xác nhận hàng về kho → tồn chi nhánh tăng đúng số lượng, ghi log ở cả Manager & Admin.
- [ ] **TC-606 — `06. Khách Hàng`, `07. Đánh Giá & Hỏi Đáp`, `08. Danh Mục/KM/Vận Chuyển (Cô lập quyền)`, `09. Duyệt Shipper Chi Nhánh`:**
  - `07`: Chỉ thấy đánh giá/câu hỏi của CN mình; trả lời Hỏi đáp; xóa bình luận vẫn **giữ nguyên số sao vàng**.
  - `08`: Manager chỉ được tạo/sửa/xóa **khuyến mãi gắn riêng cho chi nhánh mình** (mức giảm `<= 100%`, `max_discount > 0`); **bị chặn `403`** nếu cố sửa/xóa Danh mục, Nhà vận chuyển hoặc Khuyến mãi toàn chuỗi của Admin.
  - `09`: Mở tab `09. Duyệt Shipper Chi Nhánh` → tải nhanh & ổn định (không spam API); bấm `Xem hồ sơ` (CCCD, biển số xe, ảnh chân dung) → duyệt/từ chối; không có quyền đổi chi nhánh của Shipper.
  - Manager CN Quận 1 **không thể** xem hoặc sửa trạng thái đơn của CN Thủ Đức qua `/shipper/*` (`403`).

---

## Phần 7 — Luồng Quản Trị Chuỗi (`http://admin.localhost:3000/admin` — 8 Mục)

- [ ] **TC-701 — Menu dọc 8 mục, Badge Đặt trước chính xác, Thu gọn/Ẩn & Avatar Admin:**
  - Kiểm tra badge Đặt trước trên sidebar & subtab hiển thị đúng ngay lúc mới mở trang; test thu gọn / ẩn / `Hiện Menu`, nút `Tải lại`, đổi Avatar.
- [ ] **TC-702 — `01. Doanh Thu & Biểu Đồ` (Storytelling Toàn Chuỗi & Khớp số liệu):**
  - Kiểm tra Tổng doanh thu khớp chính xác với tổng doanh thu các danh mục (đã tách phí ship & loại trừ đơn `CANCELLED` + `RETURNED`).
  - Bấm các nút hành động trên thẻ Insight (VD: `Mở Kho Hàng xử lý ngay`, `Vào Duyệt Nhập Hàng`) → nhảy đúng subtab `Kho Tổng (Hết hàng)` hoặc `Phiếu yêu cầu nhập` tương ứng.
- [ ] **TC-703 — `02. Kho Hàng` (Hub 3 tab + Media/Video/Thông số + Đồng bộ Kho Tổng + Bội số của 10):**
  - **Thêm mới (`+ Nhập Sản Phẩm Mới`) & Chỉnh sửa (`Media & Thông số`):**
    - Tải **đồng thời Ảnh + Video** (hoặc dán `/videos/vd_review_laptop.mp4`), nhập Thông số kỹ thuật & Mô tả chi tiết → kiểm tra hiển thị ngoài cửa hàng.
    - Thử **xóa toàn bộ ảnh cũ** khi sửa sản phẩm (chỉ giữ ảnh mới hoặc video) → ảnh cũ không bị tự động khôi phục lại.
    - Sản phẩm mới tạo mặc định `rating = 0.0` (không tự cho `5.0`).
  - **Gán cơ sở Manager:** Cấp thêm tự trừ Kho Tổng (chặn âm kho); thu hồi / **`Bỏ chọn toàn cơ sở`** tự hoàn về Kho Tổng và chuyển sản phẩm trên storefront thành **`Tạm ngưng bán`** (nếu không có đơn Đặt trước đang giữ suất).
  - **Mục Thiếu hàng Kho Tổng (Bội số của 10 tính theo `shortage_qty`):**
    - VD: Kho Tổng còn `18`, Manager xin `20` (thiếu `2` máy) → hệ thống gợi ý nhập về Kho Tổng là **`10`** (bội số của 10 theo đúng lượng thiếu, không phải 20).
    - VD: Kho Tổng còn `0`, Manager xin `18` (thiếu `18` máy) → gợi ý nhập **`20`**.
  - **Tab Nhật ký Kho (`Inventory Logs`):** Ghi nhận đủ mọi thao tác nhập, cấp phát, thu hồi, restock, đặt trước.
- [ ] **TC-704 — `03. Đơn Hàng Khách Đặt`:**
  - Dropdown đổi trạng thái bị khóa với đơn đã `CANCELLED` / `RETURNED`; không cho chuyển ngược trạng thái nhân bản kho; dropdown gán Shipper ẩn với đơn đã `DELIVERED` / `CANCELLED` / `RETURNED`.
- [ ] **TC-705 — `04. Chuỗi Cửa Hàng` & Điều hành trực tiếp cơ sở (Chế độ Admin điều hành Manager):**
  - Nút **`+ Thêm Chi Nhánh Mới`** bấm mới mở form; chọn địa điểm thật + tự sinh Mã chi nhánh chuẩn; cập nhật địa chỉ/SĐT chi nhánh cũng được validate tiếng Việt.
  - Bấm **`Vào Quản Lý Cửa Hàng`** trên 1 chi nhánh → mở `/manager?store_id=...` dưới chế độ `Chế độ Admin điều hành cơ sở`.
  - Ở Tab `01. Biểu Đồ Doanh Thu` trong chế độ này, bấm **`Mở Kho Hàng xử lý ngay`** → nhảy thẳng sang Tab `03. Kho Hàng Cơ Sở (Sản phẩm hết hàng)` (**không bị trắng màn hình**).
- [ ] **TC-706 — `05. Quản Lý User & Manager` (Xem chi tiết hồ sơ & Xóa tài khoản an toàn):**
  - Mở tab `05. Quản Lý User & Manager` ở màn hình `1280px`: xác nhận đủ 4 nút **`Xem` · `Lưu` · `Khóa` · `Xóa`** hiển thị rõ ràng, **không bị tràn/cắt ngang mép phải**.
  - Bấm bộ lọc **`Admin`** và nhập từ khóa vào ô tìm kiếm → danh sách lọc đúng theo từ khóa.
  - Bấm tên/avatar hoặc nút **`Xem`** trên từng vai trò (`Admin`, `Manager`, `Shipper`, `User`) → modal **Hồ Sơ Tài Khoản** hiển thị đủ số liệu theo vai trò (đơn hàng/chi tiêu/địa chỉ với User; chi nhánh/đơn/doanh thu/log với Manager; CCCD/biển số xe/giao hàng/COD với Shipper; thao tác kho/duyệt hồ sơ với Admin).
  - Kiểm tra bảo vệ xóa: dòng Admin đang đăng nhập (`Bạn`) ẩn nút `Xóa` và báo không thể tự xóa; xóa `Shipper` đang giữ đơn `SHIPPED` bị chặn (`400`); xóa `Manager` vẫn **bảo toàn phiếu nhập `IN_TRANSIT`** (`manager_id = NULL`); tạo tài khoản tạm rồi bấm **`Xóa`** → hiện hộp thoại xác nhận → xóa sạch và tự đá phiên đang đăng nhập của tài khoản đó (`403`).
- [ ] **TC-707 — `06. Đánh Giá Toàn Chuỗi`, `07. Danh Mục/KM/Vận Chuyển`, `08. Duyệt Hồ Sơ Shipper`:**
  - `07`: Admin có toàn quyền CRUD Danh mục, Nhà vận chuyển và Khuyến mãi toàn chuỗi (bao gồm cấu hình `app_commission_rate = 0%`).
  - `08`: Mở tab `08. Duyệt Hồ Sơ Shipper` → kiểm tra hiển thị ổn định, **không lặp API vô hạn**; bấm `Xem hồ sơ` (CCCD, biển số xe, ảnh chân dung), duyệt/từ chối và thử **chuyển kho chi nhánh** cho Shipper (chặn nếu Shipper còn đơn `SHIPPED` chưa giao xong).
- [ ] **TC-708 — Bảo mật nâng cao & Chống sai lệch số liệu (Audit vòng 2):**
  - **Thu hồi JWT & chống brute-force login:** Đổi mật khẩu trên `/profile` → token cũ ở tab/thiết bị khác lập tức bị từ chối (`401 ERR_AUTH_REVOKED`), phiên hiện tại tự nhận token mới; nhập sai mật khẩu 5 lần liên tiếp → khóa tạm 5 phút (`429 ERR_AUTH_LOCKED`).
  - **Reflected XSS & Multi-Subdomain:** Truy cập `http://admin.localhost:3000/profile?x="><script>alert(1)</script>` → không thực thi JS, trả header `X-Content-Type-Options: nosniff`.
  - **Bảo toàn Kho Tổng ở chế độ Admin điều hành cơ sở:** Khi Admin tăng tồn chi nhánh tại `/manager?store_id=...` → tự trừ Kho Tổng (báo `409` nếu Kho Tổng không đủ); giảm tồn chi nhánh → tự hoàn về Kho Tổng.
  - **Pre-Order 0 cơ sở & hạn 7 ngày Admin:** Sản phẩm bị gỡ khỏi toàn bộ cơ sở (0 chi nhánh gán) → `POST /preorders` bị chặn (`400`); đơn `READY_TO_PAY` còn trong hạn 7 ngày → cả Manager lẫn Admin đều bị chặn từ chối sớm (`400 ERR_PREORDER_NOT_OVERDUE`).
  - **Khớp Doanh thu 4 chiều & Video LayerShell:** Kiểm tra Doanh thu ở `Analytics` == `Admin Dashboard` == tổng `by_status` hoạt động == tổng doanh thu các chi nhánh (mã `FREESHIP50` không trừ nhầm vào doanh thu tiền hàng); mở sản phẩm có video Slide 1 (`Lenovo Yoga Slim 7`) → bấm **`Mở bảng thông số đầy đủ`** → ảnh thu nhỏ hiển thị ảnh sản phẩm thật (không vỡ `.mp4`); kiểm tra đánh giá trên `/profile` giữ trạng thái **`✓ Đã đánh giá`** sau khi F5 và chỉ yêu cầu tối thiểu **3 ký tự**.

---

## Phần 8 — Luồng Shipper (`http://shipper.localhost:3000/shipper`)

- [ ] **TC-801 — Đăng ký ứng tuyển Shipper (Luồng riêng biệt):**
  - Mở `http://shipper.localhost:3000/shipper` (chưa đăng nhập) → tab **Đăng ký ứng tuyển Shipper** → nhập Họ tên, Email, SĐT (10 số), Mật khẩu, **Chọn chi nhánh**, **Số CCCD**, **Biển số xe**, tải **Ảnh chân dung** → Gửi hồ sơ.
  - Khi chưa được duyệt: thử đăng nhập báo rõ `đang chờ Admin hoặc Quản lý chi nhánh xét duyệt` (`403`).
- [ ] **TC-802 — Hồ sơ cá nhân Shipper sau khi được duyệt:**
  - Đăng nhập thành công → vào mục **Hồ sơ Shipper** xem đầy đủ CCCD, biển số xe, ảnh chân dung, chi nhánh đang làm việc (không tự đổi được kho được gán).
- [ ] **TC-803 — Nhận đơn & Chuyển trạng thái giao hàng đúng quy trình:**
  - Chỉ cho chuyển đúng luồng `PROCESSING → SHIPPED → DELIVERED` (hoặc `RETURNED` khi giao thất bại/hoàn trả — tự hoàn kho chi nhánh).
  - Không thể nhảy cóc `PENDING → DELIVERED` hay lùi `DELIVERED → SHIPPED` (`400 ERR_ORD_STATE`).
  - Sau khi xác nhận `DELIVERED`: bên Khách hàng mở khóa nút `★ Đánh giá` 5 sao vàng.

---

## Phần 9 — Luồng Chuông Thông Báo Điều Hướng Toàn Hệ Thống (`NotificationBell`)

- [ ] **TC-901 — Bấm bất kỳ vị trí nào trên thẻ thông báo đều điều hướng chính xác & lưu trạng thái đã đọc:**
  - Kiểm tra trên cả **4 cổng** (Khách hàng, Manager, Admin, Shipper):
    - Bấm vào tiêu đề/nội dung thẻ thông báo → đánh dấu đã đọc (`keepalive: true`, không bị mất trạng thái đã đọc khi chuyển trang), nhảy đúng tab/subtab, cuộn đến & highlight đúng bản ghi.
    - **Kiểm tra chéo cổng:** Khi Admin đang đứng ở `/manager?store_id=...` hoặc `/profile` mà bấm thông báo dành cho `/admin?...` (hoặc link thanh toán `/?preorder=...`) → điều hướng thẳng về đúng cổng đích, **không bị giữ kẹt lại ở cổng hiện tại**.

---

## Phần 10 — Phân Công Kiểm Thử & Mẫu Báo Cáo Lỗi Cho Nhóm

### Gợi ý chia việc cho 4 thành viên test song song
| Thành viên | Phần phụ trách |
| :--- | :--- |
| **TV 1** | Phần 0 + Phần 1 (Auth, OTP cooldown/5-try, RBAC) + Phần 2 (Storefront, Tìm kiếm, Video/Ảnh, Thông số, Đánh giá/chống spam) |
| **TV 2** | Phần 3 (Giỏ hàng cap tồn/99, Validation `+84`/`1111`/`KTX`/`M'Đrắk`, Geo-Routing, Phí ship, Voucher) + Phần 4 (Profile 7 mục, Avatar, Tra cứu đơn) |
| **TV 3** | Phần 5 (Toàn bộ Đặt trước 3 cấp, Giữ suất & Bảo vệ tồn 409, Khóa CN, Hủy & Quá hạn 7 ngày) + Phần 9 (Chuông thông báo đa cổng) |
| **TV 4** | Phần 6 (Manager 9 mục + cô lập phân quyền) + Phần 7 (Admin 8 mục, Kho Tổng bội số 10, Media/Specs, Chuỗi CN) + Phần 8 (Shipper) |

### Mẫu ghi nhận lỗi (Bug Report) khi test thấy bất thường
| Mã TC | Trang / Cổng | Tài khoản test | Các bước tái hiện lỗi | Kết quả thực tế | Kết quả kỳ vọng | Ảnh chụp / Ghi chú |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| *VD: TC-504* | `admin.localhost:3000` | `admin@...` | *1. Vào Kho Hàng → bấm Bỏ chọn toàn cơ sở...* | *...* | *...* | *Đính kèm ảnh* |
