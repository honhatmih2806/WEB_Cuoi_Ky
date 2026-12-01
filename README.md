# UteTechStore — Hệ Thống Thương Mại Điện Tử & Quản Lý Kho Hàng Thực Chiến

[![Next.js 14](https://img.shields.io/badge/Next.js-14%20App%20Router-black.svg)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.165+-green.svg)](https://fastapi.tiangolo.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4+-38bdf8.svg)](https://tailwindcss.com/)
[![PostgreSQL / SQLite](https://img.shields.io/badge/Database-SQLite%20%7C%20PostgreSQL-indigo.svg)](https://www.postgresql.org/)

> **UteTechStore** là hệ thống web bán hàng điện tử hoàn chỉnh (`Next.js 14` + `FastAPI` + `SQLite/PostgreSQL`), tích hợp sẵn **Cổng Quản Lý Kho & Bán Hàng (`/admin`)** vận hành bằng thuật toán sắp xếp/tìm kiếm kho hàng thực tế để chủ cửa hàng theo dõi tồn kho, nhập hàng, xử lý đơn và tạo doanh thu ngay lập tức.

---

## 1. Tính Năng Kinh Doanh Thực Tế

### 🛒 Phía Khách Hàng (Storefront `/`)
- **Catalog Thiết Bị Điện Tử Cao Cấp:** Giao diện tối giản chuẩn Nhật Bản (nền trắng sáng, tập trung thông số kỹ thuật, không rối mắt).
- **Tìm kiếm & Lọc Đa Tầng:** Tìm nhiều từ khóa theo tên/SKU, lọc theo hãng, danh mục và **khoảng giá** (`Dưới 20 triệu`, `20 - 50 triệu`, `Trên 50 triệu`).
- **Giỏ Hàng & Thanh Toán VietQR / COD:** Tự động tính khuyến mãi (`UTEVIP`, `LUXURY`, `UTETECHSTORE`), xuất mã VietQR chuyển khoản đúng số tiền và tra cứu đơn hàng (`ORD-2026-XXXXX`).
- **Tư vấn Cấu hình Thông minh:** Đề xuất thiết bị phù hợp theo nhu cầu sử dụng và ngân sách.

### 📦 Phía Chủ Cửa Hàng (Admin & Warehouse `/admin`)
- **Đăng nhập Bảo mật JWT:** Tài khoản mặc định `admin` / `utetech2026` *(có thể đổi qua biến môi trường `ADMIN_USERNAME` / `ADMIN_PASSWORD`)*.
- **Tổng Quan Doanh Thu & Cảnh Báo Sắp Hết Hàng (`Min-Heap Priority Queue`):**
  - Theo dõi **Tổng doanh thu**, **Số đơn chờ xử lý**, **Tổng máy tồn kho**, **Tổng giá trị kho**.
  - Tự động xếp hạng ưu tiên các mặt hàng sắp hết / hết hàng bằng thuật toán **Min-Heap** (`O(log n)`).
- **Quản Lý Nguồn Hàng & Tồn Kho (`Merge Sort` + `Binary Search SKU`):**
  - Sắp xếp kho theo tồn kho ít/nhiều, giá trị kho, mã SKU hoặc giá bán bằng **Merge Sort** (`O(n log n)`).
  - Tra cứu tức thì theo mã SKU bằng **Binary Search** (`O(log n)`).
  - Cập nhật nhanh **Số lượng tồn kho** & **Giá bán**, thêm sản phẩm mới hoặc xóa sản phẩm ngay trên giao diện.
- **Quản Lý Đơn Hàng Thực Tế:** Xem chi tiết đơn khách đặt và cập nhật trạng thái (`PENDING` $\rightarrow$ `PROCESSING` $\rightarrow$ `SHIPPED` $\rightarrow$ `DELIVERED` / `CANCELLED`).

*(Các thuật toán sắp xếp, tìm kiếm SKU và hàng đợi ưu tiên kho trong `apps/api/services/warehouse_dsa.py` được tham khảo ý tưởng từ repo [ecommerce-warehouse-dsa](https://github.com/nguyenkhang310/ecommerce-warehouse-dsa)).*

---

## 2. Hướng Dẫn Khởi Chạy Nhanh

| Môi trường / Terminal | Lệnh thực thi | Ghi chú |
| :--- | :--- | :--- |
| **Windows PowerShell** | `.\start.ps1` | Tự kích hoạt `.venv`, chạy Backend + Frontend & mở trình duyệt |
| **Windows (1-Click)** | Nhấp đúp `start.bat` hoặc `run_store.bat` | Khởi chạy nhanh 2 server trên Windows |
| **Python trực tiếp** | `python scripts/start_servers.py` | Chạy đồng thời Backend (`:8000`) & Frontend (`:3000`) |
| **Docker Compose** | `docker compose up -d --build` | Chạy đồng bộ Postgres, Redis, FastAPI và Next.js |

### Đường dẫn sử dụng:
- **Trang bán hàng (Khách):** [http://localhost:3000](http://localhost:3000)
- **Trang quản lý Kho & Đơn hàng (Chủ shop):** [http://localhost:3000/admin](http://localhost:3000/admin)
- **Tài liệu API (Swagger):** [http://localhost:8000/docs](http://localhost:8000/docs)

---

## 3. Hướng Dẫn Deploy Lên Internet Để Bán Hàng

1. **Backend (`apps/api`):**
   - Deploy lên **Render / Railway / VPS** bằng `apps/api/Dockerfile` hoặc lệnh `uvicorn main:app --host 0.0.0.0 --port 8000`.
   - Cấu hình biến môi trường: `DATABASE_URL` (PostgreSQL), `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `JWT_SECRET`.
2. **Frontend (`apps/web`):**
   - Deploy lên **Vercel** (chọn Root Directory là `apps/web`).
   - Thêm biến môi trường: `NEXT_PUBLIC_API_URL=https://<domain-backend-cua-ban>/api/v1`.

---

## 4. Phân Công Nhóm (2 Thành Viên)

| Thành viên | Vai trò & Nhánh Git | Khu vực phụ trách |
| :--- | :--- | :--- |
| **Huỳnh Hương** | Frontend & Dữ liệu (`feature/web-ui-data-media`) | Tinh giản Data Sheet (`scripts/seed_products.py`, `fallbackData.ts`), giao diện cửa hàng & trang `/admin`. |
| **Đăng Khoa** | Backend API & Kho hàng (`feature/web-backend-search-pricing`) | API tìm kiếm/lọc giá (`products.py`), API kho & đơn hàng (`admin.py`, `warehouse_dsa.py`), `orders.py`. |
