# UteTechStore — Nền Tảng Thương Mại Điện Tử Công Nghệ & Hạ Tầng Cloud

[![Next.js 14](https://img.shields.io/badge/Next.js-14%20App%20Router-black.svg)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.165+-green.svg)](https://fastapi.tiangolo.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4+-38bdf8.svg)](https://tailwindcss.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4+-blue.svg)](https://www.typescriptlang.org/)
[![Python](https://img.shields.io/badge/Python-3.12+-yellow.svg)](https://python.org/)
[![PostgreSQL / SQLite](https://img.shields.io/badge/Database-SQLite%20%7C%20PostgreSQL-indigo.svg)](https://www.postgresql.org/)

> **UteTechStore** là nền tảng thương mại điện tử thiết bị điện tử cao cấp (`Next.js 14` + `FastAPI` + `SQLAlchemy`), thiết kế theo phong cách tối giản, tươi sáng, tích hợp sẵn kiến trúc **Cloud-Native** (xử lý ảnh/tài liệu Thumbnail 16:9 & Watermark qua **S3 + SQS + Lambda/Worker**, cùng cơ sở dữ liệu **SQLite / RDS PostgreSQL**).

---

## 1. Tổng Quan Tính Năng Sản Phẩm

- **Giao diện Cửa hàng Tối giản (Minimalist Luxury):** Nền trắng sáng (`#FFFFFF`), bề mặt xám nhạt (`#F8F9FA`), viền mảnh (`#E5E7EB`), hiển thị danh mục thiết bị điện tử (Laptop, Smartphone, Tablet, Âm thanh Hi-Fi, Màn hình, Phụ kiện).
- **Tìm kiếm & Lọc Nâng cao:** Tìm kiếm nhiều từ khóa theo tên/SKU, lọc theo hãng, danh mục, khoảng giá (`min_price`, `max_price`) và sắp xếp theo giá/đánh giá.
- **Giỏ hàng & Thanh toán VietQR:** Hỗ trợ mã giảm giá (`UTEVIP`, `LUXURY`, `UTETECHSTORE`), tạo mã QR chuyển khoản tự động và tra cứu vận đơn (`ORD-2026-XXXXX`).
- **Công cụ Định giá Thu cũ Đổi mới (Trade-in):** Ước tính giá thu mua máy cũ theo dòng máy và tình trạng ngoại hình (`99%`, `95%`, `90%`) + trợ giá lên đời.
- **Xử lý Media & Tài liệu Cloud (`/documents`):** Hỗ trợ upload ảnh sản phẩm hoặc PDF Catalogue/Datasheet lên S3 để tự động tạo Thumbnail (`320×180`, `640×360`, `1280×720`) và đóng Watermark `UteTechStore`.

---

## 2. Data Sheet Dự Án Là Gì? Miêu Tả & Cách Build

### 2.1. Data Sheet của dự án là gì?
Trong **UteTechStore**, **Data Sheet (Dữ liệu sản phẩm & Thông số kỹ thuật)** là tập dữ liệu chuẩn hóa toàn bộ danh mục, thương hiệu, giá bán và bảng thông số kỹ thuật chi tiết của từng thiết bị điện tử, được tổ chức đồng bộ ở **3 lớp**:

1. **Lớp Nguồn nạp dữ liệu (Seed Script):** `scripts/seed_products.py`  
   Chứa 3 cấu trúc dữ liệu chính: `brands_data` (12 thương hiệu), `categories_data` (10 danh mục) và `products_list` (29 sản phẩm kèm mảng `specs` chi tiết).
2. **Lớp Cơ sở dữ liệu (Database Entities):** `apps/api/models/entities.py` (`titan_silicon.db` hoặc PostgreSQL)  
   - `brands`: `id`, `name`, `slug`, `logo_url`, `description`
   - `categories`: `id`, `name`, `slug`, `description`, `icon`
   - `products`: `id`, `brand_id`, `category_id`, `title`, `slug`, `sku`, `price`, `original_price`, `discount_percent`, `thumbnail`, `gallery` (JSON), `brief_desc`, `full_desc`, `stock`, `rating`, `review_count`, `is_featured`, `is_bundle`, `badge`
   - `product_specs` *(Bảng Datasheet kỹ thuật)*: `id`, `product_id`, `spec_group` (Nhóm thông số), `spec_key` (Tên thông số), `spec_value` (Giá trị), `order_index`
   - `reviews`, `orders`, `order_items`, `bundle_items`
3. **Lớp Dữ liệu Dự phòng Frontend (Zero-Downtime Fallback):** `apps/web/src/services/fallbackData.ts`  
   Chứa `FALLBACK_PRODUCTS` và `FALLBACK_CATEGORIES` khớp cấu trúc TypeScript (`apps/web/src/types/index.ts`) để web vẫn hiển thị đầy đủ khi chưa bật Backend.

### 2.2. Quy chuẩn miêu tả Data Sheet (Ít chữ — Rõ ràng — Hiệu quả)
Mỗi sản phẩm trong Data Sheet được miêu tả theo 4 quy tắc ngắn gọn:

| Trường dữ liệu | Quy chuẩn miêu tả | Ví dụ chuẩn |
| :--- | :--- | :--- |
| **`title`** | `[Hãng] + [Tên Model] + [Cấu hình chính]`, không chèn từ quảng cáo | `Apple MacBook Pro 16" M4 Max (48GB RAM, 1TB SSD)` |
| **`brief_desc`** | Đúng **1 câu (< 20 từ)** nêu điểm mạnh kỹ thuật cốt lõi | `Chip M4 Max 16-core, màn hình Liquid Retina XDR 120Hz, pin 24 giờ.` |
| **`full_desc`** | Tối đa **2–3 câu** súc tích, chuẩn xác | `Thiết kế nhôm Space Black nguyên khối chống bám vân tay. Tối ưu cho lập trình và dựng phim chuyên nghiệp.` |
| **`specs` (Datasheet)** | Gồm **4–5 dòng thông số cốt lõi nhất** theo cặp `(spec_group, spec_key, spec_value)` | `("Hiệu Năng", "Vi xử lý", "Apple M4 Max 16 CPU / 40 GPU")` |

### 2.3. Cách Build & Cập nhật Data Sheet (4 bước)
1. **Bước 1 — Chỉnh sửa dữ liệu gốc:** Mở `scripts/seed_products.py`, sửa/thêm/xóa sản phẩm hoặc bảng `specs` trong `products_list`.
2. **Bước 2 — Build lại Database (`titan_silicon.db`):** Chạy lệnh sau tại thư mục gốc để xóa dữ liệu cũ và nạp mới toàn bộ vào DB:
   ```powershell
   .\.venv\Scripts\python.exe scripts/seed_products.py
   ```
   *(Nếu dùng trên server Docker: `docker compose exec api python /scripts/seed_products.py`)*.
3. **Bước 3 — Đồng bộ sang Frontend Fallback:** Cập nhật tương ứng mảng `FALLBACK_PRODUCTS` trong `apps/web/src/services/fallbackData.ts`.
4. **Bước 4 — Kiểm tra kết quả:** Mở `http://localhost:8000/api/v1/products` (Swagger/JSON) và `http://localhost:3000` để xác nhận dữ liệu & bảng Datasheet hiển thị đúng.

---

## 3. Phân Công Công Việc & File Cần Sửa (2 Thành Viên)

Dự án hiện có **2 thành viên** phụ trách 2 mảng độc lập (Frontend/Data và Backend/API) để tránh xung đột code khi làm việc song song:

| Thành viên | Vai trò & Nhánh Git | File cần sửa / tạo mới | Nội dung thực hiện |
| :--- | :--- | :--- | :--- |
| **Huỳnh Hương** | **Web UI & Data Sheet**<br>`feature/web-ui-data-media` | • `scripts/seed_products.py`<br>• `apps/web/src/services/fallbackData.ts`<br>• `apps/web/src/app/page.tsx`<br>• `apps/web/src/components/Navbar.tsx`<br>• `apps/web/src/components/TradeInModal.tsx`<br>• `apps/web/src/app/documents/page.tsx` | • Tinh giản Data Sheet theo mục 2.2 (ít chữ, bỏ combo rườm rà) và chạy lại `seed_products.py`.<br>• Thêm bộ lọc khoảng giá nhanh trên `page.tsx`.<br>• Tạo `TradeInModal.tsx` (định giá máy cũ) và gắn nút mở trên `Navbar.tsx`.<br>• Tạo trang `/documents` upload ảnh/PDF và xem Gallery Thumbnail 16:9. |
| **Đăng Khoa** | **Backend API & Search/Pricing**<br>`feature/web-backend-search-pricing` | • `apps/api/routers/products.py`<br>• `apps/api/schemas/pricing.py`<br>• `apps/api/routers/pricing.py`<br>• `apps/api/models/entities.py`<br>• `apps/api/routers/documents.py`<br>• `apps/api/main.py`<br>• `apps/web/src/services/api.ts`<br>• `apps/web/src/types/index.ts` | • Nâng cấp `GET /api/v1/products`: tìm nhiều từ khóa (`ilike`), lọc `min_price`, `max_price`.<br>• Viết API `POST /api/v1/pricing/trade-in-estimate` & `GET /api/v1/pricing/budget-advisor`.<br>• Thêm model `SlideDocument` (`documents`), viết `/api/v1/documents/*` (upload, tìm kiếm, phân trang).<br>• Cập nhật `api.ts` và `types/index.ts` cho Frontend gọi trực tiếp. |

---

## 4. Kiến Trúc Hệ Thống & Hạ Tầng Cloud (Tham chiếu triển khai)

```mermaid
flowchart LR
    User["Người dùng"] -->|"HTTPS (Route 53 + ACM + WAF)"| CF["CloudFront CDN"]
    CF -->|"Static & Media"| S3["Amazon S3 (utetechstore-assets)"]
    CF -->|"Web & API"| ALB["Application Load Balancer"]
    ALB -->|"Private Subnet"| APP["Next.js (:3000) + FastAPI (:8000)"]
    APP -->|"SQLAlchemy DATABASE_URL"| DB["SQLite (Local) / RDS PostgreSQL (Cloud)"]
    APP -->|"Cache & Rate Limit"| REDIS["Redis / ElastiCache"]
    APP -->|"Presigned URL / Upload raw/"| S3
    S3 -->|"ObjectCreated Event"| SQS["Amazon SQS + DLQ"]
    SQS -->|"Trigger / Poll"| WORKER["Lambda / ECS Fargate Worker"]
    WORKER -->|"Lưu processed/"| S3
    WORKER -->|"Cập nhật status"| DB
    APP -.->|"JSON Logs & Metrics"| CW["CloudWatch Logs, Alarms + SNS"]
```

- **Mạng & Bảo mật:** VPC (`10.0.0.0/16`) chia Public/Private Subnet (2 AZs), Security Groups 3 lớp (`ALB-SG` $\rightarrow$ `App-SG` $\rightarrow$ `DB-SG`), IAM Least Privilege theo prefix `raw/*` & `processed/*`, Secrets Manager cho `DATABASE_URL` & `JWT_SECRET`.
- **Xử lý Media & Dự phòng:** S3 bật Block Public Access, SSE-S3, Versioning, Lifecycle Policy; SQS + DLQ (`maxReceiveCount = 3`) kèm Idempotency `(doc_id, s3_etag)`; chuyển đổi giữa SQLite và RDS PostgreSQL bằng 1 biến `DATABASE_URL`.

---

## 5. Hướng Dẫn Khởi Chạy Nhanh (Quick Start)

| Môi trường / Terminal | Lệnh thực thi | Ghi chú |
| :--- | :--- | :--- |
| **Windows PowerShell** | `.\start.ps1` | Tự động kích hoạt `.venv`, chạy Backend + Frontend & mở trình duyệt |
| **Windows (1-Click)** | Nhấp đúp `start.bat` hoặc `run_store.bat` | Khởi chạy nhanh 2 server trên Windows |
| **Python trực tiếp** | `python scripts/start_servers.py` | Chạy đồng thời Backend (`:8000`) & Frontend (`:3000`) |
| **Git Bash / Linux / macOS** | `./start.sh` | Tự nhận diện Docker Compose hoặc Local Native |
| **Docker Full-Stack** | `docker compose up -d --build` | Chạy Postgres, Redis, FastAPI và Next.js |

> [!NOTE]
> Trên **Windows PowerShell (`PS C:\...`)**, hãy chạy `.\start.ps1` hoặc `.\start.bat` (không dùng `./start.sh`).

### Truy cập sau khi chạy:
- **Website (Next.js 14):** [http://localhost:3000](http://localhost:3000)
- **API Docs (Swagger):** [http://localhost:8000/docs](http://localhost:8000/docs)
- **Health Check:** [http://localhost:8000/health](http://localhost:8000/health)

---

## 6. Cài Đặt Thủ Công & Quy Trình Git

### Cài đặt lần đầu
```powershell
# 1. Clone repo
git clone https://github.com/honhatmih2806/WEB_Cuoi_Ky.git
cd WEB_Cuoi_Ky

# 2. Backend (FastAPI + Python 3.12)
python -m venv .venv
.\.venv\Scripts\activate
pip install -r apps/api/requirements.txt
python scripts/seed_products.py

# 3. Frontend (Next.js 14)
cd apps/web
npm install
```

### Quy trình làm việc trên Git (2 thành viên)
```bash
# 1. Tạo nhánh riêng theo bảng phân công mục 3
git checkout -b feature/<ten-nhanh-cua-ban>

# 2. Code & kiểm tra chạy ổn định, sau đó commit & push
git add .
git commit -m "feat: mo ta ngan gon cong viec"
git push origin feature/<ten-nhanh-cua-ban>
```
Sau khi push, tạo **Pull Request (PR)** trên GitHub để review và merge vào `main`.
