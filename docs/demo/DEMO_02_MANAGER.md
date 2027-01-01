# KỊCH BẢN DEMO 02 — VAI TRÒ MANAGER (QUẢN LÝ CHI NHÁNH)

> **Dự án:** UteTechStore — Cổng Quản lý Cơ sở / Chi nhánh  
> **Thời lượng trình bày dự kiến:** 5 – 7 phút  
> **Đường dẫn demo:** `http://localhost:3000/manager` (hoặc `http://manager.localhost:3000`)  
> **Tài khoản Manager Thủ Đức:** `manager.td@utetechstore.com` / `123456`  
> **Tài khoản Manager Quận 1:** `manager.q1@utetechstore.com` / `123456`

---

## 1. Mục tiêu cần chứng minh với Giáo viên
- Manager chỉ được quản lý **đúng chi nhánh mình phụ trách** (cô lập dữ liệu chặt chẽ ở Backend — không thể xem/sửa đơn, kho hay doanh thu của chi nhánh khác).
- Nắm trọn quy trình vận hành cửa hàng: **Duyệt đơn → Phân công Shipper → Duyệt Trả hàng/Hoàn tiền → Quản lý kho & phiếu nhập → Quản lý Danh mục/KM/Vận chuyển → Trả lời Đánh giá/Q&A → Duyệt hồ sơ Shipper → Xem Biểu đồ Doanh thu riêng chi nhánh**.

---

## 2. Kịch bản Demo từng bước

### Bước 1: Đăng nhập & Kiểm tra Cô lập Chi nhánh (`http://localhost:3000/manager`)
1. Đăng nhập tài khoản **Manager Thủ Đức** (`manager.td@utetechstore.com` / `123456`).
2. Quan sát Header hiển thị rõ: **Chi nhánh đang quản lý: UteTechStore Thủ Đức (`CN-THUDUC`)**.
3. **Chứng minh bảo mật phân quyền:**
   - Thử sửa URL sang `http://localhost:3000/admin` → hệ thống **chặn quyền (403)**.
   - Manager không có dropdown chuyển sang chi nhánh Quận 1 hay Hà Nội (chỉ Admin mới có quyền này).

---

### Bước 2: Tab `01. Duyệt Đơn Hàng` — Xử lý vòng đời đơn & Phân công Shipper
1. **Xem 4 thẻ KPI thời gian thực:**
   - **CHỜ DUYỆT (`PENDING`)** (có cảnh báo riêng các đơn **HỎA TỐC** ưu tiên xếp lên đầu danh sách).
   - **ĐANG ĐÓNG GÓI / GIAO**, **HOÀN TẤT / ĐÃ HỦY**, và **DOANH THU CHI NHÁNH** *(không tính đơn đã hủy)*.
2. **Tìm kiếm & lọc đơn:**
   - Bấm các nút lọc trạng thái (`Chờ duyệt`, `Đang đóng gói`, `Đang giao`, `Hoàn tất`, `Đã hủy`) hoặc bấm **⚡ Chỉ Đơn Hỏa Tốc**.
   - Gõ mã đơn `ORD-2026-...` hoặc tên/SĐT khách hàng vào ô tìm kiếm.
3. **Xử lý 1 đơn hàng thực tế:**
   - Chọn 1 đơn đang ở trạng thái **Chờ xác nhận (`PENDING`)** → bấm **Xác nhận & Đóng gói (`PROCESSING`)**.
   - Tại dropdown **`🚚 Giao Shipper`**, chọn **Nguyễn Văn Giao (Shipper)** để phân công giao đơn.
   - Chuyển tiếp trạng thái sang **Đang giao (`SHIPPED`)** → **Đã giao thành công (`DELIVERED`)**.
4. **Duyệt yêu cầu Trả hàng - Hoàn tiền (`RETURN_REQUESTED`):**
   - Tìm 1 đơn có trạng thái **Yêu cầu trả hàng - Hoàn tiền** → bấm nút **`✓ Duyệt Trả Hàng - Hoàn Tiền`** → đơn chuyển sang `RETURNED`.

> **Lời thuyết trình gợi ý:** *"Danh sách đơn của Manager được sắp xếp ưu tiên đơn Chờ duyệt và đơn Hỏa tốc lên đầu. Khi Manager hủy đơn, hệ thống tự động hoàn tồn kho nguyên tử (`SELECT ... FOR UPDATE`) về đúng kho chi nhánh để tránh sai lệch tồn kho khi có nhiều giao dịch đồng thời."*

---

### Bước 3: Tab `02. Kho Hàng Cơ Sở` & Tab `03. Phiếu Nhập Hàng`
1. Mở tab **`02. Kho Hàng Cơ Sở`**:
   - Tìm kiếm 1 sản phẩm → chỉnh sửa trực tiếp **Số lượng tồn kho** hoặc đổi **Trạng thái kinh doanh** (`ACTIVE` / `PAUSED` tạm ngưng bán tại riêng chi nhánh này).
2. Mở tab **`03. Phiếu Nhập Hàng`**:
   - Tạo 1 **Phiếu yêu cầu nhập thêm hàng (Restock Request)** gửi lên Kho Tổng Admin (chọn sản phẩm sắp hết hàng, nhập số lượng yêu cầu + ghi chú) → phiếu hiện trạng thái `PENDING` chờ Admin duyệt ở phần demo tiếp theo.

---

### Bước 4: Tab `04. Khách Hàng Chi Nhánh`
1. Mở tab **`04. Khách Hàng Chi Nhánh`**:
   - Xem danh sách khách hàng đã phát sinh giao dịch tại chi nhánh Thủ Đức, số đơn đã đặt, tổng chi tiêu và tìm kiếm nhanh theo tên/email/SĐT.

---

### Bước 5: Tab `05. Danh Mục · KM · Vận Chuyển` (CRUD đầy đủ theo yêu cầu đề bài)
1. **Quản Lý Danh Mục:** Xem danh sách 8 danh mục và số sản phẩm từng danh mục; thử tạo 1 danh mục mới (VD: `Thiết bị SmartHome`) rồi xóa thử *(hệ thống chặn xóa danh mục đang có sản phẩm để đảm bảo toàn vẹn dữ liệu)*.
2. **Khuyến Mãi & Chiết Khấu App:**
   - Xem các mã đang chạy (`UTEVIP`, `FREESHIP50`, `TECH10`) kèm cột **Chiết khấu App (%)**.
   - Tạo thử 1 mã mới (VD: `THUDUC10` — giảm `10%` giá sản phẩm hoặc giảm `50%` phí vận chuyển, chiết khấu app `5%`) → bật/tắt trạng thái `Đang bật / Đã tắt`.
3. **Nhà Vận Chuyển & Phí Ship:**
   - Xem 4 đơn vị vận chuyển (`GHN`, `GHTK`, `Viettel Post`, `J&T Express`) kèm phí tiêu chuẩn, phí hỏa tốc và thời gian giao dự kiến.
   - Thử thêm mới 1 nhà vận chuyển (VD: `NINJA` — Ninja Van, phí `24.000đ`) hoặc bật/tắt.

---

### Bước 6: Quản lý Đánh giá / Q&A & Duyệt Hồ sơ Shipper
1. Mở phần **Đánh giá & Hỏi đáp (Reviews / Q&A)** của chi nhánh → xem bình luận khách hàng và gửi phản hồi chính thức từ cửa hàng.
2. Mở phần **Hồ sơ ứng tuyển Shipper** → bấm xem chi tiết ảnh chân dung, CCCD, biển số xe của ứng viên và thực hiện duyệt hồ sơ *(lưu ý: chỉ Admin mới có quyền điều chuyển chi nhánh trực thuộc của Shipper)*.

---

### Bước 7: Biểu đồ Doanh thu & Lợi nhuận riêng Chi nhánh (`http://localhost:3000/analytics`)
1. Bấm nút **Biểu Đồ Doanh Thu** trên header Manager → mở `/analytics`:
   - **Chỉ rõ phạm vi:** Header ghi `Phạm vi: UteTechStore Thủ Đức · Vai trò: MANAGER` (không có dropdown xem toàn chuỗi hay chi nhánh khác).
   - **Đối chiếu số liệu:** Doanh thu thuần (~19,9 tỷ / 395 đơn), Lợi nhuận gộp (~4,08 tỷ, biên lợi nhuận ~20.5%), Biểu đồ đường 30 ngày kèm đường TB ngày, Donut Chart 5 nhóm danh mục, Top sản phẩm bán chạy và Top sản phẩm đánh giá cao của riêng chi nhánh Thủ Đức.
   - Đổi bộ lọc thời gian **`7 ngày` / `30 ngày` / `90 ngày`** và di chuột lên từng ngày để xem chi tiết.

---

## 3. Checklist tiêu chí đề bài phần Manager đã chứng minh
- [x] Cô lập dữ liệu chặt chẽ theo từng chi nhánh (`store_id`)
- [x] Quản lý đơn hàng theo đủ trạng thái (gồm Hỏa tốc, Hủy, Trả hàng - Hoàn tiền) & phân công Shipper
- [x] Quản lý kho sản phẩm cơ sở, tạo phiếu xin nhập hàng từ Kho tổng
- [x] Tìm kiếm & quản lý khách hàng chi nhánh
- [x] CRUD Danh mục, CRUD Khuyến mãi (giảm % SP / giảm % phí ship) & Chiết khấu App, CRUD Nhà vận chuyển
- [x] Quản lý Đánh giá/Q&A, Duyệt hồ sơ Shipper & Biểu đồ Doanh thu / Lợi nhuận riêng chi nhánh
