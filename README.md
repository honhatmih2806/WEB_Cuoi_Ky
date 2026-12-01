# UteTechStore — Nền Tảng Thương Mại Điện Tử Công Nghệ & Hạ Tầng Cloud

[![Next.js 14](https://img.shields.io/badge/Next.js-14%20App%20Router-black.svg)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.165+-green.svg)](https://fastapi.tiangolo.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4+-38bdf8.svg)](https://tailwindcss.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4+-blue.svg)](https://www.typescriptlang.org/)
[![Python](https://img.shields.io/badge/Python-3.12+-yellow.svg)](https://python.org/)
[![PostgreSQL / SQLite](https://img.shields.io/badge/Database-SQLite%20%7C%20PostgreSQL-indigo.svg)](https://www.postgresql.org/)
[![AWS Cloud](https://img.shields.io/badge/Cloud-S3%20%7C%20SQS%20%7C%20Lambda%20%7C%20RDS-orange.svg)](#2-kiến-trúc-hệ-thống--hạ-tầng-cloud)

> **UteTechStore** là nền tảng thương mại điện tử thiết bị điện tử cao cấp (`Next.js 14` + `FastAPI` + `SQLAlchemy`), thiết kế theo phong cách tối giản, tươi sáng và tích hợp sẵn kiến trúc **Cloud-Native** (tự động tạo Thumbnail 16:9 & đóng Watermark cho ảnh sản phẩm và Catalogue/Datasheet PDF thông qua **S3 + SQS + Lambda/Worker**).

---

## 1. Tổng Quan Tính Năng Sản Phẩm

- **Giao diện Cửa hàng Tối giản (Minimalist Luxury):** Nền trắng sáng (`#FFFFFF`), bề mặt xám nhạt (`#F8F9FA`), viền mảnh (`#E5E7EB`), hiển thị danh mục thiết bị điện tử (Laptop, Smartphone, Tablet, Âm thanh Hi-Fi, Màn hình, Phụ kiện).
- **Tìm kiếm & Lọc Nâng cao:** Tìm kiếm nhiều từ khóa theo tên/SKU, lọc theo hãng, danh mục, khoảng giá (`min_price`, `max_price`) và sắp xếp theo giá/đánh giá.
- **Giỏ hàng & Thanh toán VietQR:** Hỗ trợ mã giảm giá (`UTEVIP`, `LUXURY`, `UTETECHSTORE`), tạo mã QR chuyển khoản tự động và tra cứu vận đơn (`ORD-2026-XXXXX`).
- **Công cụ Định giá Thu cũ Đổi mới (Trade-in):** Ước tính giá thu mua máy cũ theo dòng máy và tình trạng ngoại hình (`99%`, `95%`, `90%`) + trợ giá lên đời.
- **Kho Tài liệu & Xử lý Media Tự động (`/documents`):** Upload ảnh sản phẩm hoặc PDF Catalogue/Datasheet lên Object Storage để tự động tạo Thumbnail (`320×180`, `640×360`, `1280×720`) và đóng Watermark `UteTechStore`.

---

## 2. Kiến Trúc Hệ Thống & Hạ Tầng Cloud

Hệ thống sử dụng kiến trúc tách lớp **Web + Event-Driven Media Processing**, chạy đồng nhất giữa Local (Docker / LocalStack) và môi trường Cloud (AWS):

```mermaid
flowchart LR
    User["Người dùng"] -->|"HTTPS (Route 53 + ACM + WAF)"| CF["CloudFront CDN"]
    CF -->|"Static & Media"| S3["Amazon S3 (utetechstore-assets)"]
    CF -->|"Web & API"| ALB["Application Load Balancer"]
    ALB -->|"Private Subnet"| APP["Next.js (:3000) + FastAPI (:8000)"]
    APP -->|"SQLAlchemy DATABASE_URL"| DB["SQLite (Local) / RDS PostgreSQL (Cloud)"]
    APP -->|"Cache & Rate Limit"| REDIS["Redis / ElastiCache"]
    APP -->|"Presigned URL / Upload raw/"| S3
    S3 -->|"ObjectCreated Event"| SQS["Amazon SQS + Dead Letter Queue (DLQ)"]
    SQS -->|"Trigger / Poll"| WORKER["AWS Lambda / ECS Fargate Worker"]
    WORKER -->|"Lưu processed/"| S3
    WORKER -->|"Cập nhật status"| DB
    APP -.->|"JSON Logs & Metrics"| CW["CloudWatch Logs, Alarms + SNS"]
```

### Các Điểm Thiết Kế Kỹ Thuật Cốt Lõi
- **Mạng & Bảo mật:**
  - **VPC (`10.0.0.0/16`)** chia 2 tầng Public Subnet (ALB, NAT Gateway) và Private Subnet (App EC2/ECS, DB RDS/Redis) trên 2 Availability Zones (`ap-southeast-1a`, `1b`).
  - **Security Groups 3 lớp (`ALB-SG` $\rightarrow$ `App-SG` $\rightarrow$ `DB-SG`)**, cô lập hoàn toàn Database khỏi Internet.
  - **IAM Least Privilege & Secrets Manager:** Dùng IAM Role theo đúng prefix S3 (`raw/*`, `processed/*`), không hardcode key; lưu `DATABASE_URL`, `JWT_SECRET` trong Secrets Manager.
- **Lưu trữ S3 & Xử lý Bất đồng bộ:**
  - **Amazon S3 (`utetechstore-assets`):** Bật Block Public Access, SSE-S3 Encryption, Versioning, Lifecycle Policy (`raw/` chuyển Standard-IA sau 30 ngày) và CloudFront OAC.
  - **SQS + DLQ + Idempotency:** S3 Event đẩy vào SQS (`maxReceiveCount = 3` sang DLQ); Worker dùng khóa `(doc_id, s3_etag)` để tránh xử lý trùng.
  - **Hybrid Worker:** File ảnh & PDF thông thường chạy qua **AWS Lambda**; file PDF lớn (`> 200 trang` hoặc `> 50MB`) chuyển sang **ECS Fargate Worker**.
- **Vận hành & Khôi phục:**
  - **Database:** Dùng chung 1 schema quan hệ qua SQLAlchemy (`titan_silicon.db` ở Local, nâng cấp lên **RDS PostgreSQL Multi-AZ** trên Cloud qua biến `DATABASE_URL`).
  - **Giám sát & DR:** FastAPI xuất JSON Logs về **CloudWatch**, cảnh báo lỗi `5xx` / `DLQ > 0` qua **SNS**; bật RDS Automated Backups / PITR (mục tiêu `RTO <= 15 phút`, `RPO <= 5 phút`).

---

## 3. Phân Công Công Việc & File Cần Sửa (4 Thành Viên)

Mỗi thành viên làm việc trên một nhánh Git riêng và sở hữu nhóm file độc lập để không bị xung đột code:

| Thành viên | Vai trò & Nhánh Git | File cần sửa / tạo mới | Nội dung thực hiện |
| :--- | :--- | :--- | :--- |
| **Ngọc Huy** | **Cloud Storage & Lambda**<br>`feature/cloud-s3-lambda` | • `cloud/lambda_watermark/handler.py`<br>• `cloud/lambda_watermark/requirements.txt`<br>• `apps/api/services/s3_service.py`<br>• `apps/api/core/config.py`<br>• `apps/api/requirements.txt` | • Thêm biến `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ENDPOINT_URL`, `CLOUDFRONT_DOMAIN` vào `config.py`.<br>• Viết `s3_service.py` (`boto3`) upload vào `raw/` & lấy URL/Presigned URL từ `processed/`.<br>• Viết Lambda handler (`PyMuPDF` + `Pillow`) tạo Thumbnail (`320×180`, `640×360`, `1280×720`) và đóng Watermark giữ nguyên text tìm kiếm được. |
| **Trọng Sơn** | **Cloud Infra & Deploy**<br>`feature/cloud-infra-deploy` | • `docker-compose.yml`<br>• `cloud/localstack/init-aws.sh`<br>• `.env.example`<br>• `apps/api/main.py` *(logging & `/health`)* | • Đổi tên container sang `utetechstore-*`, thêm service `localstack` (`s3,sqs,lambda,logs`) vào `docker-compose.yml`.<br>• Viết `init-aws.sh` tự tạo bucket `utetechstore-assets`, SQS+DLQ & gắn trigger Lambda.<br>• Bổ sung Structured JSON Logging và kiểm tra kết nối DB + S3 trong `GET /health`. |
| **Huỳnh Hương** | **Web UI, Data & Media**<br>`feature/web-ui-data-media` | • `scripts/seed_products.py`<br>• `apps/web/src/services/fallbackData.ts`<br>• `apps/web/src/app/page.tsx`<br>• `apps/web/src/components/Navbar.tsx`<br>• `apps/web/src/components/TradeInModal.tsx`<br>• `apps/web/src/app/documents/page.tsx` | • Tinh giản dữ liệu sản phẩm: mô tả ngắn 1 câu (< 20 từ), 4–5 specs cốt lõi, bỏ combo rườm rà.<br>• Thêm thanh lọc khoảng giá trên `page.tsx`, tạo `TradeInModal.tsx` (định giá máy cũ).<br>• Tạo trang `/documents` upload ảnh/PDF, chỉnh thông số Watermark & xem Gallery Thumbnail 16:9. |
| **Đăng Khoa** | **Web Backend & API**<br>`feature/web-backend-search-pricing` | • `apps/api/routers/products.py`<br>• `apps/api/schemas/pricing.py`<br>• `apps/api/routers/pricing.py`<br>• `apps/api/models/entities.py`<br>• `apps/api/routers/documents.py`<br>• `apps/api/main.py` *(include routers)*<br>• `apps/web/src/services/api.ts`<br>• `apps/web/src/types/index.ts` | • Nâng cấp `GET /api/v1/products` lọc nhiều từ khóa (`ilike`), `min_price`, `max_price`.<br>• Viết API `POST /api/v1/pricing/trade-in-estimate` & `GET /api/v1/pricing/budget-advisor`.<br>• Thêm model `SlideDocument` (`documents`), viết `/api/v1/documents/*` gọi `s3_service.py`.<br>• Cập nhật `api.ts` và `types/index.ts` cho Frontend gọi trực tiếp. |

---

## 4. Hướng Dẫn Khởi Chạy Nhanh (Quick Start)

| Môi trường / Terminal | Lệnh thực thi | Ghi chú |
| :--- | :--- | :--- |
| **Windows PowerShell** | `.\start.ps1` | Tự động kích hoạt `.venv`, chạy Backend + Frontend & mở trình duyệt |
| **Windows (1-Click)** | Nhấp đúp `start.bat` hoặc `run_store.bat` | Khởi chạy nhanh 2 server trên Windows |
| **Python trực tiếp** | `python scripts/start_servers.py` | Chạy đồng thời Backend (`:8000`) & Frontend (`:3000`) |
| **Git Bash / Linux / macOS** | `./start.sh` | Tự nhận diện Docker Compose hoặc Local Native |
| **Docker Full-Stack** | `docker compose up -d --build` | Chạy Postgres, Redis, LocalStack, FastAPI và Next.js |

> [!NOTE]
> Trên **Windows PowerShell (`PS C:\...`)**, hãy chạy `.\start.ps1` hoặc `.\start.bat` (không dùng `./start.sh` vì PowerShell không thực thi trực tiếp shell script Linux).

### Truy cập sau khi chạy:
- **Website (Next.js 14):** [http://localhost:3000](http://localhost:3000)
- **API Docs (Swagger):** [http://localhost:8000/docs](http://localhost:8000/docs)
- **Health Check:** [http://localhost:8000/health](http://localhost:8000/health)

---

## 5. Cài Đặt Thủ Công & Quy Trình Git

### Cài đặt lần đầu cho thành viên mới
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

### Quy trình làm việc trên Git
```bash
# 1. Tạo nhánh riêng theo bảng phân công mục 3
git checkout -b feature/<ten-nhanh-cua-ban>

# 2. Code & kiểm tra chạy ổn định, sau đó commit & push
git add .
git commit -m "feat: mo ta ngan gon cong viec"
git push origin feature/<ten-nhanh-cua-ban>
```
Sau khi push, tạo **Pull Request (PR)** trên GitHub để nhóm trưởng review và merge vào `main`.

---

## 6. Cấu Trúc Thư Mục Dự Án

```text
.
├── apps/
│   ├── api/                  # FastAPI Backend (core, models, routers, schemas, main.py)
│   └── web/                  # Next.js 14 Frontend (src/app, components, services, types)
├── scripts/
│   ├── seed_products.py      # Nạp dữ liệu sản phẩm vào SQLite / PostgreSQL
│   └── start_servers.py      # Chạy đồng thời Backend & Frontend
├── docker-compose.yml        # Cấu hình chạy container đồng bộ
├── start.ps1 / start.bat     # Kịch bản khởi chạy trên Windows
├── start.sh / dev.sh         # Kịch bản khởi chạy trên Linux / macOS / Git Bash
└── README.md                 # Tài liệu tổng hợp duy nhất của toàn bộ dự án
```
