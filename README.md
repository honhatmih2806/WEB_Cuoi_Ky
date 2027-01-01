# ProtechStore — Hệ Thống Thương Mại Điện Tử & Quản Trị Chuỗi Thiết Bị Công Nghệ

> **Bảo vệ trải nghiệm công nghệ của bạn** — Nền tảng bán lẻ thiết bị điện tử, laptop, màn hình, linh kiện PC & AI đa chi nhánh với thông số kỹ thuật minh bạch, định vị chi nhánh gần nhất (Geo-Routing), đặt hàng trước 3 cấp (Pre-Order) và 4 cổng phân quyền độc lập.

---

## 1. Kiến trúc & Công nghệ

```text
Crawler & Preprocess → MySQL 8.4 (14.522 sản phẩm sạch ảnh) + Redis 7
                                ↓
                    FastAPI (REST API, JWT RBAC, Gmail OTP)
                                ↓
       Next.js 14 + Tailwind CSS (4 Cổng Subdomain Độc Lập)
```

- **Frontend (`apps/web`):** Next.js 14 (App Router), React, TypeScript, Tailwind CSS, font **Be Vietnam Pro**, bảng màu **Obsidian–Plum–Rose** (`#1A1A1D` / `#3B1C32` / `#6A1E55` / `#A64D79`).
- **Backend (`apps/api`):** FastAPI, SQLAlchemy, PyMySQL, JWT Auth + Gmail SMTP OTP, Redis cache, giao dịch khóa hàng (`FOR UPDATE`).
- **Database (`database/`):** MySQL 8.4 (nạp tự động qua `database/init/01_titan_silicon_db.sql.gz`) + hỗ trợ dự phòng SQLite.
- **Triển khai cục bộ (`docker-compose.yml`):** 4 container (`mysql`, `redis`, `api`, `web`).

---

## 2. Chức năng nổi bật theo 4 vai trò

| Cổng / Vai trò | Đường dẫn truy cập | Chức năng chính |
| :--- | :--- | :--- |
| **1. Khách hàng (Storefront & Hồ sơ)** | http://localhost:3000 & http://localhost:3000/profile | Tìm kiếm & lọc đa chiều (Danh mục, Chi nhánh, Hãng, Mức giá, Bộ sưu tập), Video review + Gallery, Bảng thông số có tìm nhanh, Tư vấn cấu hình theo ngân sách, Giỏ hàng cô lập theo tài khoản, Thanh toán Geo-Routing gợi ý chi nhánh gần nhất, Sổ địa chỉ, Yêu thích, Đánh giá/Hỏi đáp theo chi nhánh, Đặt trước (Pre-order), Tra cứu đơn hàng |
| **2. Quản lý cơ sở (Manager)** | http://manager.localhost:3000/manager | Thống kê doanh thu chi nhánh, Duyệt đơn theo máy trạng thái & phân công Shipper, Kho hàng cơ sở & lọc hàng hết kho, Gửi phiếu yêu cầu nhập hàng, Xử lý Đặt trước (Pre-order), Quản lý khuyến mãi riêng chi nhánh, Phản hồi Đánh giá/Hỏi đáp, Duyệt hồ sơ Shipper chi nhánh |
| **3. Quản trị toàn chuỗi (Admin)** | http://admin.localhost:3000/admin | Dashboard Doanh thu toàn chuỗi (Cột cửa hàng, Xu hướng theo ngày, Donut 3 miền, Top sản phẩm, Danh mục), Kho Tổng 3 tab + Nhật ký kho (`Inventory Logs`) + Trình sửa ảnh/video/thông số, Điều phối chuỗi cửa hàng, Duyệt phiếu nhập & Đặt trước, Phân quyền User/Manager/Shipper, CRUD Danh mục/KM/Vận chuyển |
| **4. Giao hàng (Shipper)** | http://shipper.localhost:3000/shipper | Đăng ký ứng tuyển Shipper (CCCD, biển số xe, ảnh chân dung, chọn chi nhánh), Xem hồ sơ cá nhân, Nhận đơn & cập nhật trạng thái giao vận (`Đang đóng gói → Đang giao → Đã giao thành công`) |
| **Backend API Docs (Swagger)** | http://localhost:8000/docs | Tài liệu API tương tác đầy đủ |

> **Cô lập phiên 4 cổng:** Chrome/Edge tự phân giải `*.localhost` về máy cục bộ và tách riêng `localStorage`, cho phép mở đồng thời cả 4 vai trò trên 4 tab mà không cần đăng xuất qua lại.

---

## 3. Hướng dẫn chạy nhanh bằng Docker (Khuyên dùng)

### Bước 1: Cấu hình biến môi trường (tùy chọn cho gửi Email OTP thật)
Copy file `.env.example` thành `.env` ở thư mục gốc (cạnh `docker-compose.yml`) và điền `SMTP_USER`, `SMTP_PASSWORD` (App Password Gmail). *(File `.env` đã được `.gitignore` chặn để không lộ mật khẩu lên Git).*

### Bước 2: Khởi chạy toàn bộ 4 container
```powershell
docker compose up -d --build
```
*(Nếu máy đã từng chạy bản DB cũ và muốn nạp lại bản snapshot MySQL mới nhất `01_titan_silicon_db.sql.gz`:)*
```powershell
docker compose down -v
docker compose up -d --build
```

MySQL sẽ tự động giải nén và nạp đầy đủ **14.522 sản phẩm đã kiểm tra ảnh**, chuỗi chi nhánh, tài khoản mẫu, khuyến mãi và đơn vị vận chuyển trong ~15–30 giây.

---

## 4. Tài khoản kiểm thử có sẵn

| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| **Admin toàn chuỗi** | `admin@utetechstore.com` | `utetech2026` |
| **Manager Quận 1** | `manager.q1@utetechstore.com` | `123456` |
| **Manager Thủ Đức** | `manager.td@utetechstore.com` | `123456` |
| **Khách hàng mẫu** | `khachhang1@utetechstore.com` | `123456` |
| **Shipper mẫu** | `shipper@utetechstore.com` | `Shipper@123` |

---

## 5. Tài liệu dự án, Kịch bản Demo & Kiểm thử

- **Phân công nhóm:** [docs/project/TEAM_TASKS.md](docs/project/TEAM_TASKS.md)
- **Checklist kiểm thử toàn diện (QA):** [docs/project/QA_TEST_CHECKLIST_FULL.md](docs/project/QA_TEST_CHECKLIST_FULL.md)
- **Kịch bản demo bảo vệ theo 4 vai trò:**
  1. [docs/demo/DEMO_01_USER_GUEST.md](docs/demo/DEMO_01_USER_GUEST.md) — Khách hàng & Mua sắm
  2. [docs/demo/DEMO_02_MANAGER.md](docs/demo/DEMO_02_MANAGER.md) — Quản lý chi nhánh
  3. [docs/demo/DEMO_03_ADMIN.md](docs/demo/DEMO_03_ADMIN.md) — Quản trị toàn chuỗi
  4. [docs/demo/DEMO_04_SHIPPER.md](docs/demo/DEMO_04_SHIPPER.md) — Tài xế giao hàng (Shipper)
- **Hướng dẫn nạp & sao lưu Database:** [database/README.md](database/README.md)
