# HƯỚNG DẪN CÀI ĐẶT, ĐỒNG BỘ CODE, DATABASE & VIDEO DEMO — PROTECHSTORE

Tài liệu hướng dẫn nhanh cho tất cả thành viên trong nhóm đồng bộ mã nguồn mới nhất, nạp đầy đủ Database (14.000+ sản phẩm, 5 chi nhánh), 3 video sản phẩm demo và bật gửi OTP Email thật.

---

## 1. Cách 1 — Chạy bằng Docker (Khuyên dùng — Đầy đủ MySQL 8.4)

### Bước 1: Kéo code mới nhất từ GitHub
Mở PowerShell / Terminal tại thư mục gốc dự án (cạnh `docker-compose.yml`) và chạy:
```powershell
git checkout main
git pull origin main
```

### Bước 2: Thêm file `.env` và thư mục `uploads` (gửi riêng qua Zalo / Messenger nhóm)
> *(Không đẩy `.env` lên GitHub để bảo mật mật khẩu ứng dụng Gmail `SMTP_PASSWORD`.)*
1. Đặt file `.env` vào **thư mục gốc dự án** (ngay cạnh `docker-compose.yml`).
2. *(Tùy chọn)* Chép các thư mục con (`avatars/`, `products/`, `shippers/`) từ file nén `uploads` vào `apps/api/uploads/`.

### Bước 3: Khởi chạy / Cập nhật Docker
- **Trường hợp A — Đã có Database cũ, chỉ muốn cập nhật code + tự động gắn 3 video demo (GIỮ NGUYÊN dữ liệu đang có):**
  ```powershell
  docker compose up -d --build
  ```
- **Trường hợp B — Muốn xóa sạch và nạp lại toàn bộ Database chuẩn mới nhất (`database/init/01_titan_silicon_db.sql.gz` — 14.000+ sản phẩm, 5 chi nhánh):**
  ```powershell
  docker compose down -v
  docker compose up -d --build
  ```

> **Lưu ý về 3 Video sản phẩm demo:**  
> Khi container `api` khởi động, hệ thống (`apps/api/main.py`) sẽ **tự động gắn sẵn 3 video** làm **Trang 1 (Slide 1)** cho các sản phẩm sau (không cần thao tác tay):
> - **Laptop gaming Acer Predator Helios 18 PH18-I71-975R** → `/videos/vd_review_laptop.mp4`
> - **Card màn hình Gigabyte AORUS GeForce RTX 5090 INFINITY 32G** → `/videos/rtx-5090-aorus-infinity.mp4`
> - **Laptop Lenovo Yoga Slim 7** (tất cả phiên bản) → `/videos/lenovo-yoga-slim-7.mp4`

---

## 2. Cách 2 — Chạy trực tiếp trên Windows không cần Docker (SQLite)

1. Kéo code mới nhất (`git pull origin main`) và đặt file `.env` vào thư mục gốc.
2. Đảm bảo đã cài **Python 3.11+** và **Node.js 18+**.
3. Nhấp đúp file **`start.bat`** tại thư mục gốc dự án (tự bật Backend cổng `8000` và Frontend cổng `3000`).

---

## 3. Đường dẫn 4 Cổng chạy song song (Cô lập phiên đăng nhập)

Trình duyệt Chrome / Edge tự phân giải `*.localhost` về máy cục bộ, cho phép mở 4 tab đăng nhập 4 vai trò cùng lúc mà không bị đè phiên:

| Vai trò | Đường dẫn truy cập |
| :--- | :--- |
| **Khách hàng (Storefront & Hồ sơ)** | `http://localhost:3000/` và `http://localhost:3000/profile` |
| **Quản lý cơ sở (Manager)** | `http://manager.localhost:3000/manager` |
| **Quản trị chuỗi (Admin)** | `http://admin.localhost:3000/admin` |
| **Tài xế giao hàng (Shipper)** | `http://shipper.localhost:3000/shipper` |
| **Backend API Docs (Swagger)** | `http://localhost:8000/docs` |

---

## 4. Tài khoản kiểm thử mặc định

| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| **ADMIN** | `admin@utetechstore.com` | `utetech2026` |
| **MANAGER Quận 1** | `manager.q1@utetechstore.com` | `123456` |
| **MANAGER Thủ Đức** | `manager.td@utetechstore.com` | `123456` |
| **USER mẫu** | `khachhang1@utetechstore.com` | `123456` |
| **SHIPPER** | `shipper@utetechstore.com` | `Shipper@123` |

---

## 5. Tài liệu kiểm thử & Kịch bản Demo bảo vệ
- **Checklist QA toàn diện (40 Test Case):** `docs/project/QA_TEST_CHECKLIST_FULL.md`
- **Kịch bản Demo từng vai trò:**
  - `docs/demo/DEMO_01_USER_GUEST.md`
  - `docs/demo/DEMO_02_MANAGER.md`
  - `docs/demo/DEMO_03_ADMIN.md`
