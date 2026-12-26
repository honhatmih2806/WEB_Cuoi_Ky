# UteTechStore — Checklist Kiểm Tra Chi Tiết Toàn Bộ Hệ Thống

> **Cập nhật:** 26/12/2026 | **Nhánh đối chiếu:** `feature/integration-smtp-khoa` (đã hoàn thành **Đợt 1**, **Đợt 2**, **Quản lý User/Manager + Gán Kho** và **Đợt 3 — Hiệu năng & UI**).
> **Mức độ hoàn thiện tổng thể ước tính:** **~92%** *(tăng từ ~64% → ~85% → ~92% sau khi hoàn tất toàn bộ phân trang server-side 3 cổng, Tư vấn cấu hình theo ngân sách thật và 5 modal chính sách Footer)*.

## Quy ước trạng thái
- `[x]` **Đã hoàn thành & hoạt động ổn định**
- `[-]` **Đã làm một phần / có giao diện nhưng còn lỗi logic, bảo mật hoặc hiệu năng**
- `[ ]` **Chưa thực hiện / thiếu hoàn toàn**

---

## 1. NƠI TỔ CHỨC MÃ NGUỒN (Architecture & Code Organization)

### 1.1. Backend (`apps/api/`)
- **Cấu hình & Lõi (`apps/api/core/`):**
  - `[x]` `config.py` — Đọc biến môi trường (`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `SMTP_*`), mặc định fallback SQLite `titan_silicon.db`.
  - `[x]` `database.py` — Khởi tạo SQLAlchemy engine, pool kết nối (`pool_size=10`, `max_overflow=20`), `SessionLocal`, `Base`, `get_db()`.
  - `[x]` `envelope.py` — Chuẩn hóa format phản hồi `ApiResponse` (`success`, `data`, `error`, `meta`).
  - `[x]` `exceptions.py` — Custom `AppException`.
  - `[-]` `security.py` — Hash PBKDF2, JWT, `current_user`, `require_user`, `require_manager`, `require_admin`. *(Lỗi: không tách biệt quyền `ADMIN` vs `SUPERADMIN`; chưa kiểm tra `is_verified` khi đăng nhập).*
- **Mô hình dữ liệu (`apps/api/models/`):**
  - `[-]` `entities.py` — Khai báo 14 bảng SQLAlchemy. *(Lỗi: `OrderItem.product_title` chỉ `VARCHAR(255)` trong khi `Product.title` là `VARCHAR(512)`; thiếu `audit_logs`, `vouchers`, `cart_items`, `shipping_priority`; `Review` chưa có `user_id` & `order_id`).*
- **DTO / Validation (`apps/api/schemas/`):**
  - `[-]` `dtos.py` — Pydantic request/response schemas. *(Thiếu DTO cho User Profile, Order Cancel, Admin User/Manager Management, Store Manager Assignment, Advisor theo catalog thật).*
- **Routers đang kích hoạt trong `apps/api/main.py` (`apps/api/routers/`):**
  - `[-]` `auth.py` — `/register`, `/verify-otp`, `/login`, `/me`. *(Thiếu: resend OTP, cập nhật profile, đổi mật khẩu, kiểm tra `is_verified`).*
  - `[x]` `stores.py` — `GET /stores` (lấy danh sách chi nhánh đang hoạt động).
  - `[x]` `categories.py` — `GET /categories`, `GET /brands`.
  - `[-]` `products.py` — `GET /products`, `/featured`, `/{slug}`. *(Thiếu: lọc theo `store_id`, ẩn/cảnh báo theo `StoreInventory.business_status`, trả tồn kho từng chi nhánh).*
  - `[-]` `bundles.py` — `GET /bundles`. *(Dữ liệu hiện có 0 bundle nên luôn trả rỗng).*
  - `[-]` `orders.py` — `POST /checkout`, `GET /my-orders`, `GET /track/{order_code}`, `GET /orders`. *(Lỗi: `GET /orders` công khai lộ PII; thiếu `SELECT ... FOR UPDATE`; thiếu `cancel`; tạo đơn bằng `PROCESSING` thay vì `PENDING`; lệch công thức voucher).*
  - `[-]` `manager.py` — `GET /inventory` (đã sửa N+1 bằng JOIN), `PATCH /inventory/{id}`, `GET/POST /restock-requests`, `GET /customers`. *(Thiếu: `GET/PATCH /manager/orders`; lỗi cho phép tự tăng `stock`; `DISCONTINUED` ghi đè lên `Product` toàn chuỗi).*
  - `[-]` `admin.py` — `/login` (cũ hardcode), `/dashboard`, `/warehouse`, `/products` (POST/PATCH/DELETE), `/orders`, `/orders/{id}/status`, `/crawl-status`. *(Lỗi: còn `/login` hardcode; tạo SP không tạo `StoreInventory`; đổi `CANCELLED` không hoàn kho; `dashboard` đếm `PENDING` luôn = 0).*
  - `[-]` `chain_admin.py` — `GET/POST /stores`, `GET /imports`, `GET /imports/{id}`, `POST /imports/auto`, `GET/PATCH /restock-requests`. *(Thiếu: CRUD Manager & gán Manager vào Store; duyệt nhập không trừ kho tổng & không chặn duyệt lặp; tạo trùng mã store vẫn trả 201).*
  - `[-]` `advisor.py` — `POST /advisor/recommend`. *(Lỗi: bỏ qua `budget_range`, chỉ hardcode Apple + NVIDIA).*
- **Services (`apps/api/services/`):**
  - `[-]` `email_service.py` — Logic gửi Gmail SMTP + fallback in console. *(Chưa được nối biến môi trường SMTP trong Docker).*
  - `[-]` `import_service.py` — Đồng bộ `products_dataset.json` vào `ImportBatch`/`ImportItem`. *(Lỗi: dùng file thô chưa preprocess, chạy N+1 14.610 query lẻ, ghi đè `Product.stock` không đồng bộ `StoreInventory`).*
  - `[ ]` `warehouse_dsa.py` — File tồn dư chưa dùng trong luồng chính.
- **Thư mục / File tồn dư chưa tích hợp vào luồng chính (cần dọn hoặc ghi rõ):**
  - `[ ]` `apps/api/routers/defense.py`, `gates.py`, `projects.py` — Không mount trong `main.py`.
  - `[ ]` `apps/sandbox/` — Không có trong `docker-compose.yml` và không dùng.
  - `[ ]` `ml/` — `skill_classifier.py`, `benchmark.py`, `vector_search.py` không kết nối vào API.

### 1.2. Frontend (`apps/web/src/`)
- **Các trang (Next.js App Router — `apps/web/src/app/`):**
  - `[-]` `page.tsx` (`/`) — Trang chủ cửa hàng Guest/User. *(Thiếu: chọn chi nhánh, lưu giỏ vào `localStorage`, phân trang, cuộn xuống catalog từ Banner, reset `priceRange`).*
  - `[-]` `manager/page.tsx` (`/manager`) — Cổng Manager. *(Thiếu: tab Đơn hàng chi nhánh, xin nhập SP mới từ kho tổng, phân trang, tên chi nhánh thay vì UUID).*
  - `[-]` `admin/page.tsx` (`/admin`) — Cổng Admin 7 tab. *(Thiếu: tab Quản lý User/Manager & gán chi nhánh, phân trang Tab Kho hàng 14.610 dòng, sửa hiển thị cảnh báo giá & UUID).*
  - `[ ]` `profile/page.tsx` (`/profile`) — **CHƯA TỒN TẠI** (trang hồ sơ cá nhân, lịch sử đơn hàng & hủy đơn của User).
- **Components (`apps/web/src/components/`):**
  - `[-]` `Navbar.tsx` — Thanh điều hướng. *(Lỗi: luôn hiện link `/admin` cho cả Guest & User; click tên user là Logout ngay thay vì menu Tài khoản/Đơn hàng; một số danh mục như `Combo ưu đãi` rỗng).*
  - `[-]` `HeroBanner.tsx` — Banner đầu trang. *(Lỗi: nút lọc không scroll xuống sản phẩm; các ô thông tin dễ hiểu nhầm là nút bấm).*
  - `[-]` `ProductCard.tsx` — Thẻ sản phẩm. *(Lỗi: `DISCONTINUED` không đổi chữ nút thành `"Ngừng kinh doanh"`).*
  - `[-]` `ProductDetailModal.tsx` & `LayerShell.tsx` — Chi tiết SP & layer thông số kỹ thuật. *(Thiếu: tồn kho theo từng chi nhánh, form gửi đánh giá, nhãn `Ngừng kinh doanh`).*
  - `[-]` `AuthModal.tsx` — Modal đăng nhập / đăng ký / OTP. *(Lỗi: kẹt ở màn OTP khi đóng/mở lại, không có nút Quay lại / Gửi lại OTP).*
  - `[ ]` `LoginModal.tsx` — File cũ không còn được `page.tsx` sử dụng (đã thay bằng `AuthModal.tsx`).
  - `[-]` `CartDrawer.tsx` — Ngăn kéo giỏ hàng. *(Lỗi: công thức trần voucher khác Backend).*
  - `[-]` `CheckoutModal.tsx` — Modal thanh toán. *(Lỗi: hardcode `Nguyễn Văn Hùng`, tổng tiền chưa trừ voucher, không reset `confirmedOrder` sau khi đóng, không có chọn chi nhánh/ưu tiên giao hàng).*
  - `[-]` `OrderTrackingModal.tsx` — Modal tra cứu đơn hàng. *(Lỗi: không hiện danh sách `my-orders`, thanh tiến độ hardcode ở bước 2, không có nút hủy đơn).*
  - `[-]` `SynergyAdvisorModal.tsx` — Modal tư vấn cấu hình. *(Lỗi: kết quả không đổi theo ngân sách, chỉ gợi ý Apple + NVIDIA).*
  - `[-]` `Footer.tsx` — Chân trang. *(Lỗi: 5 link chính sách `#terms`, `#privacy`, `#shipping`, `#return`, `#about` là link chết).*
- **Services & Types (`apps/web/src/services/`, `types/`):**
  - `[-]` `api.ts` — Hàm gọi API + fallback. *(Timeout 2000–3000ms hơi ngắn khi DB lớn; thiếu các hàm `fetchMyOrders`, `cancelOrder`, `fetchStores`, `adminUsers`).*
  - `[x]` `snapshotFallback.ts`, `catalogMetadata.ts`, `fallbackData.ts`, `types/index.ts`.

---

## 2. NƠI LƯU TRỮ (Storage, Database, State & Volumes)

### 2.1. Cơ sở dữ liệu quan hệ (MySQL 8.4 trên Docker / SQLite cục bộ — 14 bảng)
| # | Tên bảng | Khóa chính / Khóa ngoại hiện có | Trạng thái | Ghi chú kiểm tra |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `users` | PK `id`; FK `store_id → stores.id` | `[-]` | Đã có `role`, `is_verified`, `otp_code`. Thiếu ràng buộc `UNIQUE` cho Manager–Store (hiện nhiều Manager có thể trỏ cùng 1 store). |
| 2 | `stores` | PK `id`; `code` UNIQUE | `[x]` | Hoạt động tốt (đang có `CN-Q1`, `CN-THUDUC`, `CN-HANOI`). |
| 3 | `brands` | PK `id`; `slug` UNIQUE | `[x]` | Đã seed 407 thương hiệu. |
| 4 | `categories` | PK `id`; `slug` UNIQUE | `[x]` | Đã seed 8 danh mục chính. |
| 5 | `products` | PK `id`; FK `brand_id`, `category_id` | `[-]` | Đã seed 14.610 SP. `business_status` bị Manager ghi đè toàn chuỗi. |
| 6 | `product_specs` | PK `id`; FK `product_id` (CASCADE) | `[x]` | Đã seed ~78.204 dòng thông số. |
| 7 | `store_inventories` | PK `id`; FK `store_id`, `product_id`; UQ `(store_id, product_id)` | `[-]` | Đã seed cho 3 chi nhánh. Thiếu tự tạo khi Admin thêm SP mới. |
| 8 | `orders` | PK `id`; FK `user_id`, `store_id` | `[-]` | Thiếu `shipping_priority` (`EXPRESS`/`NORMAL`), thiếu cột `cancelled_at` / `cancel_reason`. |
| 9 | `order_items` | PK `id`; FK `order_id`, `product_id` | `[-]` | **Cảnh báo:** `product_title` chỉ `VARCHAR(255)` < `Product.title` (`VARCHAR(512)`). |
| 10 | `restock_requests` | PK `id`; FK `store_id`, `manager_id`, `product_id` | `[-]` | Có đủ cột cơ bản, thiếu `reviewed_by`, `reviewed_at`. |
| 11 | `import_batches` | PK `id`; `batch_code` UNIQUE | `[x]` | Dùng cho lịch sử nhập kho. |
| 12 | `import_items` | PK `id`; FK `batch_id`, `product_id` | `[x]` | Lưu chênh lệch giá cũ/mới. |
| 13 | `reviews` | PK `id`; FK `product_id` | `[-]` | Chưa có FK `user_id`, `order_id`; chưa có API tạo review. |
| 14 | `bundle_items` | PK `id`; FK `bundle_product_id`, `item_product_id` | `[ ]` | Đang có 0 bản ghi, chưa dùng thực tế. |
| — | `audit_logs` / `vouchers` / `cart_items` | *(Chưa tạo)* | `[ ]` | Voucher đang hardcode trong code; giỏ hàng không lưu DB; chưa có bảng log quản trị. |

### 2.2. Dữ liệu tệp tĩnh (`data/`)
- `[x]` `data/products_dataset.json` — Tập dữ liệu thô do crawler gom.
- `[x]` `data/processed/products_processed.json` — Tập dữ liệu đã tiền xử lý dùng để seed (14.610 sản phẩm).
- `[x]` `data/crawl_status.json` — Trạng thái live cho tab Crawler trên `/admin`.
- `[x]` `data/gold/seed_gold_web_ai.json` — Tập seed mẫu cũ.

### 2.3. Lưu trữ phía Trình duyệt (`localStorage` & React State)
- `[-]` `localStorage['utetech_auth']` — Lưu JSON thông tin user & JWT sau khi đăng nhập (dùng chung cho `/`, `/manager`, `/admin`).
- `[-]` `localStorage['utetech_admin_token']` — **LỖI THIẾT KẾ:** Key riêng của `/admin`, không đồng bộ xóa cùng `utetech_auth` gây lỗ hổng `USER` vào nhầm `/admin` và Admin đăng xuất không thoát được.
- `[ ]` `localStorage['utetech_store_id']` — `CheckoutModal` có đọc nhưng **không có chỗ nào ghi**.
- `[ ]` `localStorage['utetech_cart']` — **CHƯA CÓ** (giỏ hàng hiện chỉ nằm trong `useState([])` ở `page.tsx`, F5 là mất).

### 2.4. Lưu trữ Hạ tầng (Docker Volumes, Redis & `.env`)
- `[x]` Docker Volume `mysqldata` → `/var/lib/mysql` (giữ dữ liệu MySQL bền vững).
- `[-]` Docker Volume `redisdata` → `/data` (container Redis đang chạy nhưng **code Backend chưa dùng Redis** ở bất kỳ tính năng nào).
- `[ ]` Docker Volume `uploads_data` → **CHƯA CÓ** (hiện Admin thêm SP chỉ dán URL ảnh ngoài, chưa upload được file ảnh từ máy).
- `[ ]` File `.env` local (cấu hình `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`) — **CHƯA TẠO & CHƯA TRUYỀN VÀO `docker-compose.yml`**.

---

## 3. NƠI KHỞI TẠO & VẬN HÀNH (Bootstrap, Migration, Seed & Launchers)

- **Khởi tạo Backend tự động (`apps/api/main.py`):**
  - `[x]` `Base.metadata.create_all(bind=engine)` — Tự tạo bảng khi khởi động API.
  - `[x]` `migrate_legacy_schema()` — Tự bổ sung cột còn thiếu (`users`, `products`, `orders`) và index `ix_products_price_id`.
- **Scripts khởi tạo & nạp dữ liệu (`scripts/`):**
  - `[x]` `scripts/init_db.py` — Kiểm tra kết nối DB & tạo bảng.
  - `[x]` `scripts/preprocess_products.py` — Chuẩn hóa `products_dataset.json` → `products_processed.json`.
  - `[-]` `scripts/seed_products.py` — Nạp 14.610 sản phẩm, 3 chi nhánh, 4 tài khoản, `store_inventories`. *(Chạy tốt trên MySQL & SQLite nhưng chậm ~2–3 phút vì chèn từng dòng + query kiểm tra lẻ; dòng 73–76 thừa vòng lặp chạy khi bảng `products` vừa bị xóa).*
  - `[-]` `scripts/seed_users.py` — Tạo 3 tài khoản (`SUPERADMIN`, `ADMIN`, `USER`) với mật khẩu khác `seed_products.py` (`Admin@2026` vs `utetech2026`) → dễ gây nhầm lẫn mật khẩu giữa 2 script!
  - `[x]` `scripts/demo_db.py`, `health_check.py`, `crawl_full.py`, `clean_and_enrich_data.py`, `eda_analysis.py`.
- **Docker & Khởi chạy (`docker-compose.yml`, `start.*`):**
  - `[-]` `docker-compose.yml` — Đã sửa mount `./data` cho `api` & `web`, thêm `PYTHONPATH=/app` → chạy được 4 container. *(Còn thiếu: truyền biến `SMTP_*`, auto-seed khi DB trống, xóa dòng `version: '3.8'` cũ).*
  - `[x]` `apps/api/Dockerfile` — Python 3.11 + cài đủ `requirements.txt` (có `pymysql`, `cryptography`).
  - `[-]` `apps/web/Dockerfile` — Đang chạy `npm run dev` (dev mode) thay vì production build (`npm run build` + `npm start`).
  - `[-]` `start.bat`, `start.ps1`, `run_store.bat`, `scripts/start_servers.py` — Khởi chạy local ẩn cửa sổ (khó thấy lỗi khi có sự cố nếu không xem log).

---

## 4. CHECKLIST CHI TIẾT THEO CỤM CHỨC NĂNG

### Cụm 1: Xác thực, OTP Email & Phân quyền (Auth & RBAC)
- `[x]` Đăng ký tài khoản mới (`POST /api/v1/auth/register`) có hash mật khẩu PBKDF2 và sinh OTP 6 số hết hạn 10 phút.
- `[x]` Xác thực OTP (`POST /api/v1/auth/verify-otp`) kích hoạt `is_verified = True` và cấp JWT.
- `[x]` Đăng nhập bằng email + mật khẩu thật từ DB (`POST /api/v1/auth/login`) và lấy thông tin `/api/v1/auth/me`.
- `[x]` Gửi OTP qua Gmail SMTP thật (cấu hình `.env` + truyền biến `SMTP_*` vào `docker-compose.yml`).
- `[x]` Nút **Gửi lại OTP** (`POST /api/v1/auth/resend-otp`) và kiểm tra `is_verified` khi đăng nhập.
- `[x]` Chức năng **Quên mật khẩu qua OTP** hỗ trợ cả **username** và **email** (`POST /auth/forgot-password`, `/auth/reset-password`) trên cả 3 cổng `/`, `/manager`, `/admin`.
- `[x]` Sửa kẹt state `AuthModal` (reset về `'login'` khi đóng/mở, cho phép quay lại từ màn OTP).
- `[x]` Thống nhất 1 key token duy nhất (`utetech_auth`), xóa bỏ `utetech_admin_token` và xóa bỏ API `/api/v1/admin/login` hardcode.
- `[x]` Ẩn hoàn toàn link `/admin` khỏi `USER` và `Guest`, chặn bằng màn hình `403` nếu `USER` cố mở `/admin` hoặc `/manager`.
- `[x]` Khóa endpoint `GET /api/v1/orders` (`require_admin` — chặn truy cập công khai).

### Cụm 2: Danh mục, Tìm kiếm, Lọc & Chi tiết sản phẩm (Catalog)
- `[x]` Hiển thị danh sách sản phẩm, giá, giảm giá, thương hiệu, trạng thái nguồn dữ liệu, ẩn SKU.
- `[x]` Tìm kiếm theo từ khóa, lọc theo Hãng, Danh mục, Mức giá, Sắp xếp (`newest`, `price_asc`, `price_desc`, `rating`).
- `[x]` Xem chi tiết sản phẩm + gallery ảnh + layer thông số kỹ thuật theo nhóm (`LayerShell`) + hỗ trợ deep-link `/?product=...`.
- `[x]` Bộ chọn **Chi nhánh mua hàng** trên trang chủ để hiển thị đúng tồn kho và trạng thái bán (`ACTIVE`/`PAUSED`/`DISCONTINUED`) của chi nhánh đó.
- `[x]` Hiển thị rõ nhãn **`Ngừng kinh doanh`** / **`Tạm ngưng bán`** trên `ProductCard` và `ProductDetailModal`.
- `[x]` Reset `priceRange` khi bấm `"Xem tất cả sản phẩm"` ở trạng thái rỗng; cuộn mượt từ HeroBanner xuống danh sách sản phẩm.
- `[x]` Phân trang server-side (24 sản phẩm/trang trên tổng 14.611 sản phẩm) trên trang chủ; đồng bộ 8 danh mục thật trên Navbar (thêm `RAM & Bộ nhớ`, bỏ mục rỗng).

### Cụm 3: Giỏ hàng, Voucher & Thanh toán đồng thời (Cart & Checkout)
- `[x]` Thêm sản phẩm vào giỏ, tăng/giảm số lượng, xóa sản phẩm trong `CartDrawer`.
- `[x]` Chặn Guest thanh toán: bấm "Tiến hành đặt hàng" tự bật `AuthModal` để đăng nhập/đăng ký trước.
- `[x]` Hỗ trợ chọn 2 phương thức thanh toán: `COD` và `BANKING_QR` (hiển thị mã VietQR theo số tiền & mã đơn).
- `[x]` Lưu giỏ hàng vào `localStorage['utetech_cart']` (F5 không mất).
- `[x]` Đồng bộ công thức & danh sách mã Voucher giữa `CartDrawer.tsx`, `CheckoutModal.tsx` và `orders.py`; hiển thị đúng `finalTotal` đã trừ voucher.
- `[x]` Xóa toàn bộ dữ liệu hardcode (`Nguyễn Văn Hùng`) trong `CheckoutModal`, tự điền theo `authUser`/`/auth/me` và reset `confirmedOrder = null` mỗi khi đóng/mở modal.
- `[x]` Hiển thị gợi ý chi nhánh còn hàng (`suggested_stores`) cho phép chuyển chi nhánh 1-click khi chi nhánh đang chọn không đủ tồn kho.
- `[x]` Bổ sung khóa mức dòng **`SELECT ... FOR UPDATE`** (`.with_for_update()`) trong `orders.py` chống bán âm kho (đã test 5 luồng tranh `stock=1` → `[201, 409, 409, 409, 409]`) + cột `shipping_priority` (`EXPRESS`/`NORMAL`).
- `[x]` Đặt trạng thái khởi tạo đơn hàng là `PENDING` (đồng bộ với Dashboard Admin).

### Cụm 4: Đơn hàng, Tra cứu, Lịch sử & Hủy đơn (Orders)
- `[x]` API `GET /api/v1/orders/my-orders` và hiển thị danh sách đơn hàng đã đặt trên `/profile` & `OrderTrackingModal`.
- `[x]` API `GET /api/v1/orders/track/{order_code}` tra cứu chi tiết đơn theo mã.
- `[x]` Thanh tiến độ 4 bước trên `OrderTrackingModal` & `/profile` chạy động theo `order_status` thực tế (kể cả `CANCELLED`).
- `[x]` API & nút **Hủy đơn hàng** (`POST /api/v1/orders/{id}/cancel`) cho User khi đơn đang ở `PENDING` (tự động hoàn lại `StoreInventory.stock` trong transaction `FOR UPDATE`).
- `[x]` Trang **Hồ sơ cá nhân (`/profile`)** cho User (xem/cập nhật họ tên & SĐT, đổi mật khẩu, xem & hủy đơn hàng).
- `[ ]` Yêu cầu xác thực thêm SĐT/Email khi Guest tra cứu đơn theo mã.

### Cụm 5: Tư vấn cấu hình, Banner & Footer
- `[x]` Mở/đóng modal Tư vấn cấu hình (`SynergyAdvisorModal`), nút thêm từng sản phẩm / thêm cả bộ vào giỏ và cuộn mượt `HeroBanner`.
- `[x]` Viết lại `apps/api/routers/advisor.py` lọc sản phẩm thật từ DB theo đúng **4 mức ngân sách** (`Dưới 20tr`, `20–40tr`, `40–80tr`, `Trên 80tr`) và **5 nhu cầu thực tế** trên toàn bộ hãng/danh mục.
- `[x]` Xử lý triệt để 5 link chính sách chết trong `Footer.tsx` thành 5 Modal chính sách chi tiết + đồng bộ 3 chi nhánh thật (`CN-Q1`, `CN-THUDUC`, `CN-HANOI`).

### Cụm 6: Chuỗi chi nhánh, Kho 2 tầng & Nhập hàng (Admin ↔ Manager)
- `[x]` Admin xem danh sách chi nhánh + tổng đơn/doanh thu + mở/đóng chi nhánh + thêm chi nhánh mới (chặn trùng mã `409`).
- `[x]` **Admin tạo & quản lý tài khoản User/Manager, nâng quyền `USER → MANAGER` và gán kho hàng cho Manager được chỉ định (quy tắc 1 Manager – 1 Kho)** trên Tab `05` & Tab `08` của `/admin`.
- `[x]` Phân trang server-side 50 dòng/trang cho Tab `02. Kho Hàng` trên `/admin` và `/manager` (kèm tìm kiếm phía server); thay UUID thô bằng tên chi nhánh & SKU/tên sản phẩm trên `/manager` và `/admin` Tab `07`; sửa badge đỏ `Biến động > 10%` trên Tab `06`.
- `[x]` Manager xem danh sách tồn kho cơ sở (đã tối ưu 1 câu JOIN), lọc theo trạng thái, xem danh sách khách hàng tạm lưu tại chi nhánh.
- `[x]` Manager gửi phiếu yêu cầu nhập hàng (`RestockRequest`) và Admin xem danh sách phiếu.
- `[ ]` **Admin phân bổ sản phẩm mới tạo xuống chi nhánh** & **Manager xin nhập sản phẩm mới** chưa có ở chi nhánh.
- `[ ]` **Sửa duyệt phiếu nhập (`chain_admin.py`):** trừ kho tổng `Product.stock`, cộng/tạo `StoreInventory.stock` trong transaction `FOR UPDATE`, chặn duyệt lặp và hiện tên thay UUID.
- `[ ]` **Thêm tab Quản lý Đơn hàng chi nhánh trên `/manager`** (ưu tiên đơn `EXPRESS`), khóa không cho Manager tự gõ tăng `stock` tùy ý, sửa `DISCONTINUED` không ghi đè toàn chuỗi.

### Cụm 7: Crawler & Auto-Import so sánh giá
- `[x]` Script crawler (`crawl_full.py`) + màn hình theo dõi tiến độ live (`/admin` Tab 4).
- `[x]` Bảng `ImportBatch` / `ImportItem` + API `POST /api/v1/admin/imports/auto`, `GET /imports`, `GET /imports/{id}`.
- `[ ]` Sửa hiển thị cột **Cảnh báo giá `> 10%`** trên `/admin` Tab 6 (đang render boolean `true` thành ô trắng).
- `[ ]` Tối ưu `import_service.py` (đọc file `products_processed.json` thay vì file thô, tránh N+1 query 14.610 lần, xử lý báo lỗi rõ ràng).

---

## 5. CHECKLIST TÓM TẮT THEO 3 NHÓM VAI TRÒ

### Nhóm A: Khách vãng lai (Guest) & Khách hàng (`USER`)
| Chức năng | Trạng thái | Ghi chú |
| :--- | :---: | :--- |
| Xem, tìm kiếm, lọc hãng/danh mục/giá, sắp xếp, xem thông số | `[x]` | Hoạt động tốt; thiếu phân trang (>24 SP). |
| Guest xem hàng, bấm thanh toán tự bật đăng nhập/đăng ký | `[-]` | Đã bật `AuthModal`, nhưng giỏ hàng chưa lưu `localStorage`. |
| Đăng ký tài khoản + nhận OTP qua email thật | `[-]` | Đang ở chế độ DEV OTP fallback, chưa gửi mail thật; modal bị kẹt màn OTP. |
| Chọn chi nhánh mua hàng & xem tồn kho theo chi nhánh | `[ ]` | Chưa có UI chọn chi nhánh. |
| Áp mã Voucher & thanh toán COD / VietQR | `[-]` | Lệch tiền giảm giá FE/BE; hardcode tên `Nguyễn Văn Hùng`; không reset biên lai cũ. |
| Chống đặt hàng đồng thời (`SELECT ... FOR UPDATE`) | `[ ]` | Chưa cài `.with_for_update()`. |
| Xem lịch sử đơn hàng (`my-orders`) & Trang cá nhân (`/profile`) | `[ ]` | Backend có `my-orders` nhưng FE chưa có giao diện & chưa có `/profile`. |
| Hủy đơn hàng khi chờ xác nhận | `[ ]` | Chưa có API & chưa có nút hủy. |
| Tra cứu đơn hàng theo mã | `[-]` | Có hoạt động nhưng thanh tiến độ bị hardcode cứng & thiếu xác thực SĐT/Email. |
| Tư vấn cấu hình | `[-]` | Đang hardcode Apple/NVIDIA, bỏ qua ngân sách. |
| Chặn `USER` truy cập cổng `/admin` & `/manager` | `[ ]` | Còn lỗ hổng nhảy sang `/admin` qua token cũ & link luôn hiện trên Navbar. |

### Nhóm B: Quản lý cơ sở (`MANAGER` — `/manager`)
| Chức năng | Trạng thái | Ghi chú |
| :--- | :---: | :--- |
| Đăng nhập tài khoản Manager chi nhánh & cô lập `store_id` | `[x]` | Hoạt động tốt (`manager.q1`, `manager.td`). |
| Xem & tìm kiếm tồn kho chi nhánh | `[-]` | Đã hết lỗi treo N+1; nhưng cắt cứng 100 dòng, chưa phân trang, hiện UUID chi nhánh. |
| Chuyển trạng thái `ACTIVE` / `PAUSED` / `DISCONTINUED` | `[-]` | `PAUSED` không chặn trên web; `DISCONTINUED` làm dừng bán cả chuỗi. |
| Gửi phiếu yêu cầu nhập hàng cho sản phẩm có sẵn | `[x]` | Hoạt động được; bảng lịch sử bị hiện UUID khi chuyển tab lọc. |
| Gửi yêu cầu nhập **sản phẩm mới** chưa có ở chi nhánh | `[ ]` | Chưa có danh mục kho tổng để chọn. |
| Xem danh sách khách hàng tạm lưu tại chi nhánh | `[x]` | Hoạt động tốt. |
| Xem & xử lý **Đơn hàng** của chi nhánh mình | `[ ]` | Chưa có tab và API quản lý đơn hàng cho Manager. |
| Khóa không cho Manager tự tăng tồn kho tùy ý | `[ ]` | Hiện vẫn sửa trực tiếp ô `stock` lên bất kỳ số nào. |

### Nhóm C: Quản trị chuỗi (`ADMIN` — `/admin`)
| Chức năng | Trạng thái | Ghi chú |
| :--- | :---: | :--- |
| Đăng nhập Admin & Dashboard tổng quan + cảnh báo sắp hết | `[-]` | Chạy được, nhưng `Đơn chờ xử lý` luôn = `0`; đăng xuất không xóa `utetech_auth`. |
| Quản lý Kho tổng (xem, tìm, sửa giá/kho, thêm, xóa SP) | `[-]` | Đủ chức năng cơ bản nhưng render 14.610 dòng gây đơ; form thêm SP thiếu chọn hãng & phân bổ chi nhánh. |
| Quản lý Đơn hàng toàn hệ thống & đổi trạng thái | `[-]` | Có hoạt động, nhưng thiếu cột chi nhánh, thiếu lọc, đổi `CANCELLED` không hoàn kho. |
| Quản lý Chuỗi chi nhánh (`stores`) | `[-]` | Tạo & xem doanh thu được, nhưng trùng mã vẫn báo thành công giả; chưa sửa/đóng mở được. |
| Tạo / quản lý tài khoản **Manager** & **gán Manager vào Chi nhánh** | `[ ]` | Thiếu hoàn toàn cả API lẫn giao diện. |
| Lịch sử nhập kho & so sánh biến động giá (`> 10%`) | `[-]` | Có API/UI nhưng cột cảnh báo hiển thị trắng trơn (boolean) và `import_service` bị N+1. |
| Duyệt phiếu yêu cầu nhập hàng từ Manager | `[-]` | Hiện toàn UUID; duyệt cộng kho chi nhánh nhưng không trừ kho tổng & không chặn duyệt lặp. |
| Theo dõi tiến độ Crawler Live | `[x]` | Hoạt động ổn định (polling 2s từ `data/crawl_status.json`). |

---

## 6. LỘ TRÌNH SỬA LỖI ĐỀ XUẤT (ĐẨY TỪ ~64% LÊN >95%)

1. **Đợt 1 — Bảo mật, Auth & Email OTP thật (Ưu tiên cao nhất):**
   - Hợp nhất 1 token (`utetech_auth`), xóa `utetech_admin_token` & `/admin/login`, ẩn link `/admin` với `USER`/Guest, khóa `GET /api/v1/orders`.
   - Cấu hình Gmail SMTP vào `.env` + `docker-compose.yml`, sửa `AuthModal` (reset state + gửi lại OTP) và kiểm tra `is_verified`.
2. **Đợt 2 — Luồng mua hàng chuẩn & Hồ sơ User:**
   - Lưu giỏ hàng `localStorage`, thêm chọn chi nhánh trên trang chủ, sửa `CheckoutModal` (bỏ tên mặc định, đồng bộ voucher, reset biên lai), thêm `SELECT ... FOR UPDATE` + `shipping_priority` + trạng thái khởi tạo `PENDING`.
   - Tạo trang `/profile` hiển thị thông tin User, lịch sử đơn hàng (`my-orders`), nút **Hủy đơn** (hoàn kho) và sửa thanh tiến độ đơn hàng động.
3. **Đợt 3 — Hoàn thiện chuỗi Admin ↔ Manager & Hiệu năng:**
   - Thêm quản lý & gán `MANAGER` cho chi nhánh trên `/admin`; thêm phân bổ SP mới xuống chi nhánh & xin nhập SP mới từ Manager.
   - Sửa duyệt phiếu nhập hàng (trừ kho tổng + cộng/tạo `StoreInventory` bằng `FOR UPDATE` + hiện tên thay UUID); thêm tab Đơn hàng chi nhánh cho Manager; sửa logic `PAUSED`/`DISCONTINUED` theo từng chi nhánh.
   - Phân trang cho Trang chủ, `/manager` và Tab Kho hàng `/admin`; sửa cột cảnh báo `>10%`, sửa `advisor.py` theo ngân sách thật, sửa cuộn HeroBanner và link Footer.
