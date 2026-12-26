# Checklist Đợt Fix 2 — Luồng Mua Hàng Chuẩn, Khóa Tồn Kho Đồng Thời & Hồ Sơ User

> **Ngày hoàn thành:** 26/12/2026  
> **Trạng thái:** **HOÀN TẤT & ĐÃ KIỂM THỬ THỰC TẾ (Backend Concurrency 5 luồng + TypeScript + Trình duyệt E2E 8/8)**

---

## 1. Database & Backend APIs

- [x] **Mở rộng bảng `orders` & `order_items` ([entities.py](../../apps/api/models/entities.py), [main.py](../../apps/api/main.py)):**
  - Thêm cột `shipping_priority` (`NORMAL` | `EXPRESS`), `cancelled_at`, `cancel_reason` vào `orders` (có migration idempotent tự chạy khi khởi động API).
  - Nới rộng `order_items.product_title` từ `VARCHAR(255)` lên `VARCHAR(512)` khớp với `products.title`.
- [x] **Checkout chuẩn với khóa mức dòng `SELECT ... FOR UPDATE` ([orders.py](../../apps/api/routers/orders.py)):**
  - Gộp sản phẩm trùng và sắp xếp `product_id` tăng dần trước khi lock `.with_for_update()` trên `store_inventories` để chống **overselling** và **deadlock**.
  - Trạng thái khởi tạo đơn đổi từ `PROCESSING` về chuẩn **`PENDING`** (đồng bộ với thống kê "Đơn chờ xử lý" của Admin).
  - Lưu `shipping_priority` (`NORMAL` / `EXPRESS`) và `store_id`.
  - `db.commit()` trước khi gửi email xác nhận SMTP để không giữ khóa DB trong lúc gửi mail.
  - Chuẩn hóa công thức Voucher duy nhất (`UTEVIP`/`TITANVIP` 5% tối đa 2tr; `LUXURY`/`SYNERGY` 10% tối đa 5tr; `UTETECHSTORE` 1tr cho đơn ≥ 20tr).
- [x] **API Hủy đơn hàng & Hoàn kho nguyên tử ([orders.py](../../apps/api/routers/orders.py), [admin.py](../../apps/api/routers/admin.py)):**
  - Thêm `POST /api/v1/orders/{order_id}/cancel` (kiểm tra quyền chủ đơn hoặc Admin, chỉ cho hủy khi `PENDING`, khóa `.with_for_update()` hoàn lại `store_inventories.stock`, chặn hủy lặp 2 lần).
  - Bổ sung hoàn kho tương tự khi Admin chuyển trạng thái đơn sang `CANCELLED` trên `PATCH /api/v1/admin/orders/{order_id}/status`.
- [x] **Tồn kho & trạng thái theo chi nhánh ([products.py](../../apps/api/routers/products.py)):**
  - Hỗ trợ `store_id` trên `GET /api/v1/products` và `GET /api/v1/products/{slug}` để hiển thị đúng tồn kho và trạng thái (`ACTIVE` / `PAUSED` / `DISCONTINUED`) của chi nhánh đang chọn.
- [x] **API Hồ sơ & Đổi mật khẩu ([auth.py](../../apps/api/routers/auth.py)):**
  - Mở rộng `GET /api/v1/auth/me` (trả thêm `username`, `created_at`).
  - Thêm `PATCH /api/v1/auth/profile` (cập nhật họ tên, SĐT) và `POST /api/v1/auth/change-password`.

---

## 2. Frontend Storefront, Checkout, Tracking & `/profile`

- [x] **Lưu giỏ hàng vào `localStorage['utetech_cart']` ([page.tsx](../../apps/web/src/app/page.tsx)):** tải lại trang (F5) không bị mất sản phẩm trong giỏ; xóa sạch sau khi đặt hàng thành công.
- [x] **Chọn Chi nhánh mua hàng trên trang chủ ([page.tsx](../../apps/web/src/app/page.tsx)):** tải danh sách chi nhánh từ `GET /api/v1/stores`, lưu `localStorage['utetech_store_id']`, tự tải lại tồn kho & trạng thái sản phẩm theo chi nhánh.
- [x] **Hiển thị rõ `Ngừng kinh doanh` / `Tạm ngưng bán`:** trên [ProductCard.tsx](../../apps/web/src/components/ProductCard.tsx) và [ProductDetailModal.tsx](../../apps/web/src/components/ProductDetailModal.tsx), đồng thời sửa cuộn mượt HeroBanner & reset `priceRange`.
- [x] **Đồng bộ Voucher & sửa toàn bộ lỗi [CheckoutModal.tsx](../../apps/web/src/components/CheckoutModal.tsx):**
  - Xóa toàn bộ thông tin mặc định hardcode (`Nguyễn Văn Hùng`...), tự điền từ tài khoản `authUser` / `/auth/me`.
  - Reset biên lai (`confirmedOrder = null`) mỗi khi đóng/mở modal.
  - Dùng chung hàm `calculateVoucherDiscount` ([api.ts](../../apps/web/src/services/api.ts)) trên cả [CartDrawer.tsx](../../apps/web/src/components/CartDrawer.tsx) và `CheckoutModal.tsx`, hiển thị đúng `Tổng thanh toán thực tế` đã trừ voucher.
  - Thêm chọn chi nhánh xuất kho + gợi ý chuyển 1-click sang chi nhánh khác khi hết hàng (`409 ERR_STOCK_ROUTING`).
  - Thêm lựa chọn **`Giao Tiêu Chuẩn (NORMAL)` / `Giao Hỏa Tốc (EXPRESS)`**.
- [x] **Sửa thanh tiến độ đơn hàng động & tích hợp `my-orders` ([OrderStatusProgress.tsx](../../apps/web/src/components/OrderStatusProgress.tsx), [OrderTrackingModal.tsx](../../apps/web/src/components/OrderTrackingModal.tsx)):**
  - Thanh tiến độ 4 bước chạy động theo đúng `PENDING` / `PROCESSING` / `SHIPPED` / `DELIVERED` và hiển thị banner hủy hoàn kho khi `CANCELLED`.
  - Hiển thị danh sách đơn hàng gần đây của người dùng đã đăng nhập ngay trong modal tra cứu + hỗ trợ hủy đơn `PENDING`.
- [x] **Tạo trang Hồ sơ User `/profile` ([profile/page.tsx](../../apps/web/src/app/profile/page.tsx)) & nâng cấp [Navbar.tsx](../../apps/web/src/components/Navbar.tsx):**
  - Navbar tách rõ nút tên người dùng → `/profile` và nút `Thoát` riêng.
  - Trang `/profile` có 3 tab: **Đơn Hàng Đã Đặt** (kèm thanh tiến độ động + nút **Hủy Đơn Hàng** hoàn kho), **Thông Tin Tài Khoản**, **Đổi Mật Khẩu**.

---

## 3. Kết quả Kiểm thử Xác nhận

| Hạng mục kiểm thử | Kết quả | Chi tiết |
| :--- | :---: | :--- |
| TypeScript (`npx tsc --noEmit`) | **PASS** | `0` lỗi TypeScript. |
| Test đặt hàng đồng thời 5 luồng (`stock = 1`) | **PASS** | Kết quả `[201, 409, 409, 409, 409]` — đúng 1 đơn thắng (`PENDING`, `EXPRESS`), tồn kho về đúng `0` (không âm). |
| Test hủy đơn hoàn kho & chặn hủy lặp | **PASS** | Hủy đơn trả `200 CANCELLED`, tồn kho tự cộng lại từ `0 → 1`; hủy lần 2 bị chặn `400`. |
| Trình duyệt E2E 8 kịch bản (`http://localhost:3000`, `/profile`) | **PASS** | Chọn chi nhánh Thủ Đức, F5 giữ nguyên giỏ hàng `localStorage`, áp `UTEVIP` giảm `-2.000.000 ₫` khớp FE/BE, không còn tên mặc định `Nguyễn Văn Hùng`, đặt đơn `EXPRESS` thành công, xem & hủy đơn hoàn kho ngay trên `/profile`, 3 tab `/profile` sạch lỗi. |

---

## 4. Bổ sung Quản lý User, Nâng quyền `USER → MANAGER` & Gán Kho cho Manager (Admin)

- [x] **Backend API ([chain_admin.py](../../apps/api/routers/chain_admin.py)):**
  - `GET /api/v1/admin/users`: danh sách tài khoản kèm vai trò, kho phụ trách (`store_code`, `store_name`), trạng thái khóa & OTP, lọc theo role/từ khóa.
  - `POST /api/v1/admin/users`: Admin tạo mới tài khoản `MANAGER` / `USER` / `ADMIN` và gán ngay kho hàng (tự động kích hoạt & xác thực).
  - `PATCH /api/v1/admin/users/{user_id}/role`: nâng quyền `USER → MANAGER`, đổi vai trò, gán/đổi/gỡ kho, khóa/mở khóa tài khoản (chặn tự khóa/tự hạ quyền chính mình).
  - `PATCH /api/v1/admin/stores/{store_id}/assign-manager`: gán Manager (hoặc chọn `USER` để tự động nâng lên `MANAGER`) cho từng kho — **đảm bảo quy tắc 1 Manager – 1 Kho**.
  - `PATCH /api/v1/admin/stores/{store_id}`: mở/đóng chi nhánh; sửa `POST /admin/stores` trả `409 Conflict` khi trùng mã.
- [x] **Frontend `/admin` ([admin/page.tsx](../../apps/web/src/app/admin/page.tsx)):**
  - **Tab `05. Chuỗi Cửa Hàng`:** hiển thị `MANAGER PHỤ TRÁCH KHO`, dropdown gán/nâng/gỡ Manager + nút `Gán kho`, nút `Đóng / Mở lại` chi nhánh và chọn Manager ngay trong form thêm chi nhánh mới.
  - **Tab mới `08. Quản Lý User & Manager`:** 4 thẻ KPI, bộ lọc vai trò, ô tìm kiếm, nút `+ Tạo Tài Khoản Manager / User` (modal tạo mới), nút nhanh `↑ Nâng lên Manager`, dropdown gán kho phụ trách, nút `Lưu phân quyền` và `Khóa / Mở khóa`.
  - **Phân trang Tab `02. Kho Hàng`:** 50 sản phẩm/trang (tránh render 14.610 dòng cùng lúc gây đơ trình duyệt).
- [x] **Kiểm thử xác nhận (`PASS`):**
  - Backend E2E (`7/7`): Tạo User → Nâng lên Manager & gán `CN-HANOI` → Manager mới đăng nhập và đọc kho `/manager/inventory` (`200 OK`) → Store `CN-HANOI` cập nhật đúng Manager → Gỡ gán kho sạch sẽ.
  - Trình duyệt `http://localhost:3000/admin`: Tab `05`, Tab `08` và Modal tạo Manager/User hiển thị & vận hành mượt mà, `0` lỗi TypeScript/console/API.

