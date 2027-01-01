# KỊCH BẢN DEMO 01 — VAI TRÒ GUEST & USER (KHÁCH HÀNG)

> **Dự án:** UteTechStore — Hệ thống Thương mại Điện tử Chuỗi Thiết bị Công nghệ Cao cấp  
> **Thời lượng trình bày dự kiến:** 5 – 7 phút  
> **Đường dẫn demo:** `http://localhost:3000` (hoặc `http://shop.localhost:3000`)  
> **Tài khoản User mẫu (nếu không đăng ký mới):** `khachhang1@utetechstore.com` / `123456`

---

## 1. Chuẩn bị trước khi Demo
- Mở sẵn hệ thống bằng file `start.bat` (đảm bảo Backend `http://127.0.0.1:8000` và Frontend `http://localhost:3000` đang chạy).
- Mở trình duyệt ở **Chế độ ẩn danh (Incognito)** để bắt đầu từ trạng thái **Guest (Khách vãng lai)**.
- Chuẩn bị sẵn 1 ảnh/video ngắn (< 15MB) trên máy để demo phần **Đánh giá sản phẩm kèm hình ảnh/video**.

---

## 2. Kịch bản Demo từng bước

### Bước 1: Trải nghiệm Khách vãng lai (Guest) — `http://localhost:3000`
1. **Trang chủ & Bộ sưu tập 20 sản phẩm/trang (phân trang):**
   - Cuộn xuống mục **Bộ Sưu Tập (20 SP/Trang)** → bấm lần lượt 4 tab:
     - **🔥 Bán chạy (>10 lượt)** *(sắp xếp số lượng bán từ lớn đến nhỏ)*
     - **✨ Mới nhất**
     - **⭐ Đánh giá cao nhất**
     - **♥ Yêu thích nhất**
   - Bấm chuyển **Trang 1 → Trang 2** ở thanh phân trang phía dưới.
2. **Tìm kiếm, lọc danh mục, thương hiệu, mức giá & chọn chi nhánh:**
   - Trên thanh **CHI NHÁNH MUA HÀNG**, bấm chuyển giữa **Toàn chuỗi hệ thống**, **UteTechStore Thủ Đức**, **UteTechStore Quận 1**, **UteTechStore Hà Nội** để thấy tồn kho cập nhật theo từng cơ sở.
   - Gõ từ khóa `Acer Predator` hoặc `RTX 5090` vào ô tìm kiếm.
3. **Xem chi tiết sản phẩm (Video + Ảnh + Thông số + Hỏi đáp/Đánh giá):**
   - Mở sản phẩm **Laptop gaming Acer Predator Helios 18 PH18-I71-975R**:
     - **Trang 1 (`1/5 · ▶ Video sản phẩm`):** Bấm phát video review thực tế của laptop ngay trong khung ảnh.
     - **Vuốt / bấm mũi tên `›` sang Trang 2, 3, 4, 5:** Xem các góc ảnh tĩnh độ phân giải cao.
     - Chuyển qua các tab **Thông số kỹ thuật**, **Mô tả sản phẩm**, **Đánh giá & Hỏi đáp (Q&A)** theo chi nhánh.
4. **Tư vấn cấu hình AI theo kho thực tế (`SynergyAdvisorModal`):**
   - Bấm nút **Tư vấn cấu hình** trên thanh Navbar → chọn nhu cầu (VD: **AI / Machine Learning & Dữ Liệu** hoặc **Gaming Hiệu Năng Cao**) + ngân sách (**40 – 80 Triệu**) → bấm **Phân Tích & Đề Xuất Cấu Hình Phù Hợp**.
   - Bấm **Chi Tiết Cấu Hình & Giá** để mở bảng báo giá từng linh kiện + thông số + ước tính giảm giá `UTEVIP (-5%)`.

> **Lời thuyết trình gợi ý:** *"Ở vai trò Guest, khách hàng có thể duyệt toàn bộ 1.000+ sản phẩm đã phân loại chuẩn 8 danh mục, xem video review trực tiếp ở slide đầu, lọc tồn kho theo từng chi nhánh và dùng bộ Tư vấn cấu hình AI ghép đúng linh kiện còn hàng."*

---

### Bước 2: Đăng ký OTP Email, Đăng nhập & Quên mật khẩu
1. **Đăng ký tài khoản mới có gửi mã OTP qua Email:**
   - Bấm **Đăng nhập** → chọn **Tạo tài khoản mới** → nhập Họ tên, SĐT (10 số VN hợp lệ, kiểm tra trùng SĐT), Email thật, Mật khẩu (≥ 8 ký tự, được hash an toàn trong DB).
   - Bấm **Đăng ký và gửi OTP** → mở hộp thư lấy mã OTP 6 số → nhập xác thực kích hoạt tài khoản.
2. **Quên mật khẩu có gửi OTP qua Email:**
   - Bấm **Quên mật khẩu?** → nhập Email → nhận mã OTP 6 số → đặt mật khẩu mới.
3. **Kiểm tra phân quyền bảo mật:**
   - Thử gõ thẳng `http://localhost:3000/admin` hoặc `http://localhost:3000/analytics` bằng tài khoản User → hệ thống **chặn 403**, không lộ dữ liệu quản trị.

---

### Bước 3: Thích sản phẩm, Sản phẩm đã xem & Giỏ hàng lưu trên Database
1. **Thích sản phẩm (Wishlist):** Bấm biểu tượng tim `♡ → ♥` trên 2–3 thẻ sản phẩm.
2. **Sản phẩm đã xem (Recently Viewed):** Xem chi tiết 1–2 sản phẩm → cuộn xuống dưới trang chủ thấy dải **Sản phẩm bạn vừa xem gần đây**.
3. **Giỏ hàng lưu trên Database (`cart_items`):**
   - Bấm **Thêm vào giỏ hàng** cho 1 sản phẩm → nhấn **F5** tải lại trang (hoặc mở tab khác cùng tài khoản) → giỏ hàng vẫn giữ nguyên vì đã đồng bộ trực tiếp trên Database.

---

### Bước 4: Quản lý Sổ địa chỉ & Đặt hàng thông minh (Geo-Routing + Nhà vận chuyển + Mã giảm giá)
1. **Tạo Sổ nhiều địa chỉ nhận hàng (`/profile`):**
   - Bấm vào tên tài khoản trên góc phải → vào `http://localhost:3000/profile` → mở tab **Sổ Địa Chỉ**.
   - Thêm 2 địa chỉ khác nhau (VD: 1 ở **TP. Thủ Đức, TP.HCM**, 1 ở **Quận Cầu Giấy, Hà Nội**), thử nút **Đặt mặc định**.
   - Kiểm tra thêm tab **Yêu Thích & Đã Xem** và tab **Thông Tin Tài Khoản** (đổi ảnh đại diện Avatar, cập nhật thông tin, đổi mật khẩu).
2. **Thanh toán Checkout (`CheckoutModal`):**
   - Quay về trang chủ → mở **Giỏ hàng** → bấm **Tiến hành đặt hàng**.
   - Chọn địa chỉ nhận hàng (hoặc chọn nhanh từ **Sổ Địa Chỉ**) → chỉ cho giáo viên thấy **Định tuyến khoảng cách Haversine** tự động tính số `km` và đề xuất chi nhánh gần nhất còn đủ hàng (tự fallback sang chi nhánh kế tiếp nếu chi nhánh gần nhất hết hàng).
   - Chọn **Đơn vị vận chuyển** (`Giao Hàng Nhanh`, `GHTK`, `Viettel Post`, `J&T Express`) và mức độ giao (**Tiêu chuẩn** / **Hỏa tốc**).
   - Chọn **Mã khuyến mãi** (`UTEVIP` giảm 5% sản phẩm hoặc `FREESHIP50` giảm 50% phí ship).
   - Chọn phương thức thanh toán **Chuyển khoản VietQR** hoặc **COD đồng kiểm** → bấm **Xác Nhận Đặt Hàng**.
   - Ghi lại **Mã đơn hàng (`ORD-2026-...`)** và thử tính năng **Tra cứu đơn hàng** trên Navbar.

---

### Bước 5: Quản lý lịch sử đơn hàng, Hủy đơn, Trả hàng - Hoàn tiền & Đánh giá ≥50 ký tự kèm ảnh/video
1. Vào `http://localhost:3000/profile` → tab **Đơn Hàng Đã Đặt**:
   - Bấm lọc theo từng trạng thái: `Tất cả`, `Đơn mới`, `Đã xác nhận`, `Đang giao`, `Đã giao`, `Trả hàng - Hoàn tiền`, `Đã hủy`.
2. **Test Hủy đơn (`PENDING`):**
   - Với đơn vừa đặt đang ở trạng thái **Chờ xác nhận**, bấm **Hủy Đơn Hàng** → nhập lý do → xác nhận (tồn kho tự động cộng trả lại về chi nhánh).
3. **Test Đánh giá sản phẩm đã mua (tối thiểu 50 ký tự + ảnh/video):**
   - Với 1 đơn đã đặt/đã giao, bấm nút **`★ Đánh giá`**:
     - Thử gõ bình luận ngắn (< 50 ký tự) → hệ thống hiện bộ đếm màu đỏ và chặn không cho gửi.
     - Nhập bình luận chi tiết **≥ 50 ký tự**, chọn **5 sao**, đính kèm **ảnh/video thực tế** → bấm **Gửi Đánh Giá**.
     - Mở lại sản phẩm đó ở trang chủ → tab **Đánh giá** thấy bình luận + ảnh/video hiển thị kèm nhãn **Đã xác thực mua hàng**.
4. **Test Yêu cầu Trả hàng - Hoàn tiền (`DELIVERED`):**
   - Với đơn ở trạng thái **Đã giao**, bấm **Yêu Cầu Trả Hàng - Hoàn Tiền** → nhập lý do → đơn chuyển sang `RETURN_REQUESTED` chờ Manager duyệt.
5. *(Tùy chọn)* Demo nộp hồ sơ **Ứng tuyển làm Shipper** ngay từ tài khoản User (kèm ảnh chân dung, CCCD, biển số xe) để chuyển tiếp sang phần demo của Manager/Admin.

---

## 3. Checklist tiêu chí đề bài phần Guest & User đã chứng minh
- [x] Đăng ký OTP Email, Đăng nhập JWT, Quên mật khẩu OTP Email, Hash mật khẩu
- [x] Guest xem sản phẩm bán chạy (>10 lượt, sắp xếp lớn → nhỏ), tìm kiếm & lọc đa tiêu chí
- [x] User: 4 bộ sưu tập 20 SP/trang phân trang, Video + Ảnh chi tiết sản phẩm
- [x] Giỏ hàng lưu Database, Thích sản phẩm, Sản phẩm đã xem, Sổ nhiều địa chỉ nhận hàng
- [x] Thanh toán COD & VietQR, chọn Nhà vận chuyển, chọn Mã giảm giá, định tuyến kho gần nhất
- [x] Lịch sử đơn theo đủ trạng thái (gồm Hủy & Trả hàng - Hoàn tiền), Đánh giá ≥50 ký tự kèm ảnh/video
