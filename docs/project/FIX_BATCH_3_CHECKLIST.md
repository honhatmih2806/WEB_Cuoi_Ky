# Checklist Đợt Fix 3 — Hiệu Năng (Phân Trang Server-Side) & Trải Nghiệm UI

> **Ngày hoàn thành:** 26/12/2026  
> **Trạng thái:** **HOÀN TẤT & ĐÃ KIỂM THỬ THỰC TẾ TRÊN WEB (`/` + `/manager` + `/admin`)**

---

## 1. Phân trang Server-Side trên cả 3 cổng (`/`, `/manager`, `/admin`)

- [x] **Trang chủ `/` ([page.tsx](../../apps/web/src/app/page.tsx), [api.ts](../../apps/web/src/services/api.ts)):**
  - Hiển thị tổng số sản phẩm thực tế từ MySQL (`14.611 sản phẩm` thay vì chỉ hiện `24`).
  - Hỗ trợ `page` & `page_size=24` trực tiếp từ Backend (`GET /api/v1/products`), tự động reset về trang 1 khi đổi bộ lọc/chi nhánh/tìm kiếm.
  - Thanh phân trang đầy đủ (`← Trước`, số trang + dấu `…`, `Sau →`, tự cuộn mượt về `#catalog-section`).
  - Đồng bộ danh mục trên [Navbar.tsx](../../apps/web/src/components/Navbar.tsx) khớp 100% với 8 danh mục thật trong MySQL (thêm **`RAM & Bộ nhớ`** với 2.105 SP, bỏ 2 mục rỗng `Máy chơi game` và `Combo ưu đãi`).
- [x] **Cổng Manager `/manager` ([manager.py](../../apps/api/routers/manager.py), [manager/page.tsx](../../apps/web/src/app/manager/page.tsx)):**
  - Nâng cấp `GET /api/v1/manager/inventory` hỗ trợ **phân trang & tìm kiếm phía server** (`page`, `page_size=50`, `query`, `status`) thay vì tải cả 14.610 dòng về trình duyệt.
  - Trả kèm `store_code`, `store_name` và hiển thị **`UteTechStore Thủ Đức (CN-THUDUC)`** thay cho mã UUID thô.
  - Bảng `Phiếu Yêu Cầu Nhập Hàng Đã Gửi` join trực tiếp `Product` để hiển thị **`SKU — Tên sản phẩm`** thay vì UUID.
- [x] **Cổng Admin `/admin` Tab `02. Kho Hàng` ([admin.py](../../apps/api/routers/admin.py), [chain_admin.py](../../apps/api/routers/chain_admin.py), [admin/page.tsx](../../apps/web/src/app/admin/page.tsx)):**
  - Nâng cấp `GET /api/v1/admin/warehouse` hỗ trợ **phân trang phía server** (`page`, `page_size=50`), tải tức thì chỉ 50 dòng/trang trên tổng 14.611 sản phẩm.
  - Sửa Tab `06. Lịch Sử Nhập Kho`: hiển thị badge đỏ **`Biến động > 10%`** thay vì in boolean trống.
  - Nâng cấp Tab `07. Duyệt Nhập Hàng`: hiển thị rõ **Tên chi nhánh (`store_code`)**, **Tên sản phẩm (`SKU`)** và **Tồn kho tổng hiện tại** thay vì chuỗi UUID thô.

---

## 2. Viết lại Tư Vấn Cấu Hình theo Ngân Sách & Danh Mục Thực Tế

- [x] **Backend Advisor ([advisor.py](../../apps/api/routers/advisor.py)):**
  - Viết lại hoàn toàn, truy vấn sản phẩm thật còn hàng (`stock > 0`, `ACTIVE`) từ toàn bộ hãng và danh mục trong MySQL.
  - Hỗ trợ **5 nhu cầu thực tế** (`Học Tập/Lập Trình`, `AI/ML & Dữ Liệu`, `Đồ Họa/Dựng Phim`, `Gaming/eSports`, `Hệ Sinh Thái Di Động`) và **4 mức ngân sách hoạt động thật** (`Dưới 20 Triệu`, `20 – 40 Triệu`, `40 – 80 Triệu`, `Trên 80 Triệu`).
  - Lọc tiêu đề chuẩn xác theo từng nhóm thiết bị (loại trừ `RAM Laptop` khi chọn Laptop, loại trừ `Card màn hình` khi chọn Màn hình...).
  - Tính tổng giá thực tế + mức tiết kiệm sau mã `UTEVIP (-5%)` trực tiếp từ sản phẩm khớp kho.
- [x] **Frontend Modal ([SynergyAdvisorModal.tsx](../../apps/web/src/components/SynergyAdvisorModal.tsx)):**
  - Hiển thị 5 nhu cầu, 4 phân khúc ngân sách, thông tin hãng/danh mục/tồn kho thực tế và nút **`Thêm Cả Bộ Vào Giỏ`**.

---

## 3. Hoàn thiện Trải nghiệm UI: HeroBanner, Thanh Tiến Độ, Giỏ Hàng & Footer

- [x] **HeroBanner ([page.tsx](../../apps/web/src/app/page.tsx)):** nút `"Xem toàn bộ sản phẩm"` & `"Khám phá laptop"` đổi danh mục và cuộn mượt xuống `#catalog-section`.
- [x] **Giỏ hàng `localStorage` & Thanh tiến độ đơn hàng động:** đã hoạt động đồng bộ (giữ giỏ sau F5; thanh 4 bước đổi động theo `PENDING / PROCESSING / SHIPPED / DELIVERED / CANCELLED`).
- [x] **Xử lý triệt để 5 link chết ở Footer ([Footer.tsx](../../apps/web/src/components/Footer.tsx)):**
  - Biến toàn bộ 5 liên kết (`Điều khoản`, `Bảo mật`, `Vận chuyển`, `Bảo hành & Đổi trả 30 ngày`, `Giới thiệu UteTechStore`) thành nút mở **Modal Chính Sách Chi Tiết** có nội dung thật, đóng/mở mượt mà.
  - Đồng bộ danh sách chi nhánh hiển thị ở Footer với 3 chi nhánh thật (`CN-Q1`, `CN-THUDUC`, `CN-HANOI`).

---

## 4. Kết quả Kiểm thử Trực tiếp trên Web

| Hạng mục kiểm thử | Kết quả | Chi tiết xác nhận |
| :--- | :---: | :--- |
| TypeScript (`npx tsc --noEmit`) | **PASS** | `0` lỗi TypeScript. |
| Phân trang Trang chủ (`/`) | **PASS** | Hiện `14.611 sản phẩm`, chuyển Trang 1 → Trang 2 (`25 – 48`, `Trang 2/609`) tải đúng sản phẩm khác nhau; Navbar có `RAM & Bộ nhớ`. |
| HeroBanner cuộn xuống danh mục | **PASS** | Bấm `Khám phá laptop` lọc đúng `1.254 sản phẩm` và cuộn tới khu vực danh mục. |
| Tư vấn cấu hình (`Dưới 20tr` vs `40–80tr`) | **PASS** | Trả về đúng sản phẩm thật khớp ngân sách thực tế, khác biệt rõ theo từng mức đầu tư. |
| 5 link chính sách ở Footer | **PASS** | Mở Modal chính sách đầy đủ nội dung & đóng sạch sẽ, không còn link chết `#`. |
| Phân trang `/manager` & tên chi nhánh | **PASS** | Hiện `UteTechStore Thủ Đức (CN-THUDUC)`, 50 dòng/trang (`Trang 1 / 293` → `Trang 2 / 293`). |
| Phân trang `/admin` Tab `02. Kho Hàng` | **PASS** | Tải tức thì 50 dòng/trang (`1 / 293` → `2 / 293`), hết hoàn toàn tình trạng đơ trình duyệt. |
