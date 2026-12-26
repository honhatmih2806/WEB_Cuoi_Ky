# Checklist Đợt Fix 1 — Bảo Mật, Phân Quyền (RBAC), Email OTP Thật & Quên Mật Khẩu

> **Ngày hoàn thành:** 26/12/2026  
> **Trạng thái:** **HOÀN TẤT & ĐÃ KIỂM THỬ THỰC TẾ (Backend + TypeScript + Gmail SMTP + Trình duyệt)**

---

## 1. Hợp nhất Token & Xóa luồng đăng nhập Admin cũ

- [x] **Xóa endpoint đăng nhập hardcode cũ `POST /api/v1/admin/login`** và hàm `verify_admin_token` trong [apps/api/routers/admin.py](../../apps/api/routers/admin.py).
- [x] **Chuyển toàn bộ API `/api/v1/admin/*`** sang sử dụng `Depends(require_admin)` xác thực trực tiếp từ bảng `users` trong MySQL ([apps/api/routers/admin.py](../../apps/api/routers/admin.py)).
- [x] **Xóa hàm `adminLogin` cũ** trong [apps/web/src/services/api.ts](../../apps/web/src/services/api.ts).
- [x] **Hợp nhất lưu phiên về 1 key duy nhất `localStorage['utetech_auth']`**, loại bỏ hoàn toàn `utetech_admin_token` trên:
  - [apps/web/src/app/page.tsx](../../apps/web/src/app/page.tsx)
  - [apps/web/src/app/admin/page.tsx](../../apps/web/src/app/admin/page.tsx)
  - [apps/web/src/app/manager/page.tsx](../../apps/web/src/app/manager/page.tsx)
- [x] **Sửa lỗi đăng xuất ở `/admin` tự đăng nhập lại khi F5:** nút `Đăng Xuất` xóa sạch cả `utetech_auth` và `utetech_admin_token` cũ.

---

## 2. Chặn phân quyền chặt chẽ (`Guest` / `USER` / `MANAGER` / `ADMIN`)

- [x] **Ẩn liên kết quản trị trên thanh điều hướng ([apps/web/src/components/Navbar.tsx](../../apps/web/src/components/Navbar.tsx)):**
  - `Guest` và `USER`: **không thấy** link `/admin` hay `/manager`.
  - `MANAGER`: chỉ thấy link **`Quản lý Chi nhánh`** (`/manager`).
  - `ADMIN` / `SUPERADMIN`: chỉ thấy link **`Quản trị Hệ thống`** (`/admin`).
- [x] **Màn hình chặn `403 · KHÔNG CÓ QUYỀN TRUY CẬP` khi truy cập trực tiếp URL:**
  - [apps/web/src/app/admin/page.tsx](../../apps/web/src/app/admin/page.tsx): chặn `USER` và `MANAGER`, hiển thị nút quay về trang phù hợp hoặc `Đăng xuất & đổi tài khoản`.
  - [apps/web/src/app/manager/page.tsx](../../apps/web/src/app/manager/page.tsx): chặn `USER`, hiển thị nút `Về Trang Cửa Hàng` hoặc `Đăng xuất & đổi tài khoản`.
- [x] **Khóa lỗ hổng lộ đơn hàng công khai (`GET /api/v1/orders`):** yêu cầu `Depends(require_admin)` trong [apps/api/routers/orders.py](../../apps/api/routers/orders.py).
- [x] **Tối ưu hiệu năng API Manager ([apps/api/routers/manager.py](../../apps/api/routers/manager.py)):** sửa lỗi truy vấn N+1 (14.610 câu SELECT lẻ gây treo đăng nhập) thành 1 câu `JOIN` duy nhất trên `GET /api/v1/manager/inventory`.

---

## 3. Cấu hình gửi Email OTP thật qua Gmail SMTP & Docker

- [x] **Sửa cấu hình Docker ([docker-compose.yml](../../docker-compose.yml)):**
  - Mount thư mục `./data:/data` cho cả `api` và `web` (sửa lỗi build `Module not found: products_dataset.json`).
  - Thêm `PYTHONPATH=/app` cho `api` để chạy script seed ổn định.
  - Truyền đầy đủ biến môi trường `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` từ `.env` vào container `api`.
  - Bỏ thuộc tính `version: '3.8'` đã lỗi thời.
- [x] **Cấu hình tài khoản Gmail SMTP (App Password 16 ký tự)** trong file `.env` cục bộ *(được `.gitignore` bảo vệ, không commit lên GitHub)*.
- [x] **Nâng cấp [apps/api/services/email_service.py](../../apps/api/services/email_service.py):**
  - Hỗ trợ `STARTTLS` chuẩn với Gmail SMTP (`smtp.gmail.com:587`).
  - Trả về `bool` (`email_sent: True/False`) rõ ràng; khi gửi thật thành công thì `dev_otp = None` (không lộ mã test trên giao diện).
  - Bổ sung mẫu email riêng cho OTP đăng ký, xác nhận đơn hàng và OTP đặt lại mật khẩu.

---

## 4. Hoàn thiện Luồng Đăng ký, Xác thực OTP & `AuthModal`

- [x] **Kiểm tra `is_verified` khi đăng nhập ([apps/api/routers/auth.py](../../apps/api/routers/auth.py)):**
  - Tài khoản chưa xác thực OTP bị chặn với mã `403 ERR_AUTH_UNVERIFIED` và Frontend tự chuyển sang màn hình nhập OTP.
  - Cho phép đăng ký lại / cấp lại OTP nếu email trước đó đăng ký dở dang (`is_verified = False`).
  - Chuẩn hóa `.strip().lower()` cho email đăng nhập/đăng ký.
- [x] **Bổ sung endpoint gửi lại OTP:** `POST /api/v1/auth/resend-otp` ([apps/api/routers/auth.py](../../apps/api/routers/auth.py), [apps/api/schemas/dtos.py](../../apps/api/schemas/dtos.py)).
- [x] **Viết lại [apps/web/src/components/AuthModal.tsx](../../apps/web/src/components/AuthModal.tsx):**
  - Tự reset toàn bộ state về màn `Đăng nhập` mỗi khi đóng/mở modal (hết lỗi kẹt màn OTP).
  - Có nút **`Gửi lại mã OTP`** kèm đếm ngược 30 giây và nút **`← Quay lại đăng nhập`**.

---

## 5. Bổ sung Chức năng Quên mật khẩu qua OTP (Username hoặc Email)

- [x] **Backend API ([apps/api/routers/auth.py](../../apps/api/routers/auth.py), [apps/api/schemas/dtos.py](../../apps/api/schemas/dtos.py)):**
  - `POST /api/v1/auth/forgot-password`: tra cứu tài khoản theo **`identifier`** (**tên tài khoản `username`** hoặc **`email`**), sinh OTP 6 số có hạn 10 phút, gửi về email của tài khoản đó qua Gmail SMTP và trả về `masked_email` (VD: `fi***67@gmail.com`).
  - `POST /api/v1/auth/reset-password`: xác thực `identifier` + `otp_code` 6 số + `new_password` (tối thiểu 8 ký tự), băm mật khẩu mới và xóa mã OTP đã dùng.
- [x] **API Client ([apps/web/src/services/api.ts](../../apps/web/src/services/api.ts)):** thêm `resendOtp`, `requestPasswordReset`, `confirmPasswordReset`.
- [x] **Giao diện trên cả 3 cổng đăng nhập:**
  - Cửa hàng (`/`): tích hợp trực tiếp chế độ `Quên mật khẩu` & `Đặt lại mật khẩu` vào [AuthModal.tsx](../../apps/web/src/components/AuthModal.tsx).
  - Cổng Manager (`/manager`) & Admin (`/admin`): tạo component dùng chung [ForgotPasswordModal.tsx](../../apps/web/src/components/ForgotPasswordModal.tsx) và gắn nút **`Quên mật khẩu?`** vào [manager/page.tsx](../../apps/web/src/app/manager/page.tsx) và [admin/page.tsx](../../apps/web/src/app/admin/page.tsx).

---

## 6. Kết quả Kiểm thử Xác nhận (Verification Log)

| Hạng mục kiểm thử | Kết quả | Chi tiết xác nhận |
| :--- | :---: | :--- |
| TypeScript check (`npx tsc --noEmit`) | **PASS** | `0` lỗi TypeScript trên toàn bộ `apps/web`. |
| Khóa API `GET /api/v1/orders` | **PASS** | Guest → `401`, USER → `403`, ADMIN → `200`. |
| Xóa API `POST /api/v1/admin/login` | **PASS** | Trả về `404 Not Found`. |
| Chặn `USER` gọi `/api/v1/admin/dashboard` | **PASS** | Trả về `403 Forbidden`. |
| Gửi OTP đăng ký & gửi lại OTP qua Gmail thật | **PASS** | `[SMTP SENT]` thành công (`email_sent: True`, `dev_otp: None`). |
| Đăng nhập khi chưa xác thực OTP | **PASS** | Trả về `403 ERR_AUTH_UNVERIFIED`. |
| Quên mật khẩu bằng **Username** & **Email** + Đổi mật khẩu | **PASS** | Gửi OTP thật về email tương ứng, từ chối OTP sai (`400`), đổi mật khẩu thành công (`200`), mật khẩu cũ bị từ chối (`401`), mật khẩu mới đăng nhập được (`200`). |
| Trình duyệt (`http://localhost:3000`, `/manager`, `/admin`) | **PASS** | Guest/USER không thấy link admin; USER vào `/admin` bị chặn `403`; Admin đăng xuất F5 không tự login lại; nút `Quên mật khẩu?` và `AuthModal` reset state hoạt động sạch trên cả 3 trang. |
