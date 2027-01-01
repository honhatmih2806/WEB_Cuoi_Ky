# KỊCH BẢN DEMO 03 — VAI TRÒ ADMIN (QUẢN TRỊ CHUỖI) & CỔNG SHIPPER

> **Dự án:** UteTechStore — Hệ thống Điều phối Chuỗi Cửa hàng & Kho Tổng  
> **Thời lượng trình bày dự kiến:** 6 – 8 phút  
> **Đường dẫn demo:** `http://localhost:3000/admin` (hoặc `http://admin.localhost:3000`)  
> **Tài khoản Admin:** `admin@utetechstore.com` / `utetech2026`  
> **Tài khoản Shipper (phần thêm):** `shipper@utetechstore.com` / `Shipper@123`

---

## 1. Mục tiêu cần chứng minh với Giáo viên
- Admin nắm quyền cao nhất toàn chuỗi: **Tổng quan & Biểu đồ Doanh thu 3 chi nhánh → Kho tổng & Phân bổ hàng xuống chi nhánh → Duyệt phiếu nhập hàng của Manager → Tạo chi nhánh mới (tự sinh mã & tọa độ GPS) → Điều hành trực tiếp từng cửa hàng như Manager → Quản lý User & Phân quyền 4 cấp (`USER`, `SHIPPER`, `MANAGER`, `ADMIN`) → CRUD Danh mục / Khuyến mãi / Chiết khấu App / Nhà vận chuyển → Kiểm chứng luồng Shipper giao hàng thực tế**.

---

## 2. Kịch bản Demo từng bước

### Bước 1: Đăng nhập & Tab `01. Tổng Quan & Cảnh Báo Kho` (`http://localhost:3000/admin`)
1. Đăng nhập tài khoản Admin (`admin@utetechstore.com` / `utetech2026`).
2. Giới thiệu bố cục **Sidebar thu gọn** hiện đại & Dashboard tổng quan:
   - Tổng số sản phẩm sạch (1.000 sản phẩm), cảnh báo sản phẩm sắp hết hàng, tổng đơn hàng & doanh thu toàn chuỗi.
   - Xem **Biểu đồ Doanh thu nhúng (`AdminRevenueDashboard`)** ngay trong trang Admin.

---

### Bước 2: Phân tích Biểu đồ Doanh thu, Lợi nhuận & Đánh giá Toàn Chuỗi (`http://localhost:3000/analytics`)
1. Bấm nút **Biểu Đồ Doanh Thu** trên header → mở `/analytics`:
   - **Mặc định `Toàn hệ thống (3 chi nhánh)`:**
     - Doanh thu thuần 30 ngày: **~49,5 tỷ đ** (`964` đơn hiệu lực · `1.004` tổng đơn).
     - Lợi nhuận gộp ước tính: **~10,17 tỷ đ** (Biên lợi nhuận **20.5%**).
     - Biểu đồ xu hướng 30 ngày (Area/Line Chart kèm đường trung bình ngày Reference Line, trục X tự giãn mốc ngày rõ ràng).
     - Biểu đồ Donut cơ cấu doanh thu theo danh mục & bảng **So sánh Doanh thu & Lợi nhuận giữa 3 Chi nhánh** (Thủ Đức dẫn đầu vs Quận 1 vs Hà Nội).
     - Biểu đồ **Top sản phẩm đóng góp doanh thu cao nhất** & **Top sản phẩm được đánh giá cao nhất**.
   - **Chuyển Dropdown chi nhánh:** chọn từng cơ sở (**Thủ Đức** / **Quận 1** / **Hà Nội**) để chứng minh số liệu tách bạch chuẩn 100% (tổng 3 chi nhánh khớp đúng số toàn chuỗi).

---

### Bước 3: Tab `02. Kho Hàng & Nguồn Hàng` + Tab `05. Lịch Sử Nhập Kho` + Tab `06. Duyệt Nhập Hàng`
1. **Tab `02. Kho Hàng & Nguồn Hàng`:**
   - Thêm mới 1 sản phẩm hoặc cập nhật giá/tồn kho tổng.
   - Bấm **Phân bổ về chi nhánh** để điều phối số lượng hàng từ Kho tổng xuống Thủ Đức / Quận 1 / Hà Nội.
2. **Tab `05. Lịch Sử Nhập Kho`:**
   - Xem các lô nhập hàng (`ImportBatch`) và bảng theo dõi biến động giá nhập.
3. **Tab `06. Duyệt Nhập Hàng`:**
   - Duyệt (`APPROVED`) phiếu yêu cầu nhập hàng mà Manager Thủ Đức vừa tạo ở phần Demo 02 → tồn kho tự động trừ ở Kho tổng và cộng sang Kho Thủ Đức.

---

### Bước 4: Tab `04. Chuỗi Cửa Hàng` — Tạo Chi Nhánh Mới & Admin Điều Hành Trực Tiếp (Admin-as-Manager)
1. **Thêm Chi Nhánh Mới (Địa chỉ VN thật + Tự sinh mã + Tự tính tọa độ Haversine):**
   - Bấm **`+ Thêm Chi Nhánh Mới`** → nhập tên `UteTechStore Đà Nẵng`, chọn **Tỉnh/TP → Quận/Huyện → Phường/Xã** thật + số nhà → để trống mã để hệ thống **tự sinh mã (`CN-DANANG`)** → bấm **`+ Tạo Chi Nhánh`**.
   - Giải thích: tọa độ `latitude/longitude` được tự động suy luận để trang Checkout tính khoảng cách giao hàng ngay lập tức.
2. **Admin điều hành trực tiếp cửa hàng (Admin-as-Manager):**
   - Trên thẻ chi nhánh bất kỳ (VD: **UteTechStore Quận 1**), bấm **`Vào Quản Lý Cửa Hàng (Chức năng Manager) →`**.
   - Tại `/manager?store_id=...`, chứng minh Admin có thể dùng dropdown góc trên để **chuyển nhanh qua lại giữa cả 3 chi nhánh** và duyệt đơn/xem kho trực tiếp.

---

### Bước 5: Tab `03. Đơn Hàng` + Tab `07. Quản Lý User & Phân Quyền` + Tab `08. Danh Mục · KM · Vận Chuyển`
1. **Tab `03. Đơn Hàng Khách Đặt`:**
   - Xem toàn bộ đơn của 3 chi nhánh, đổi trạng thái đơn (gồm cả `RETURN_REQUESTED` / `RETURNED`) và **Phân công Shipper** trực tiếp trên từng đơn.
2. **Tab `07. Quản Lý User & Manager`:**
   - Tìm kiếm user theo tên/email/SĐT.
   - Đổi vai trò 4 cấp (`USER` / `SHIPPER` / `MANAGER` / `ADMIN`), gán chi nhánh phụ trách cho Manager/Shipper, hoặc khóa/mở khóa tài khoản.
   - Mở mục **Duyệt hồ sơ Shipper** để xem chi tiết hồ sơ ứng tuyển và phê duyệt.
3. **Tab `08. Danh Mục · KM · Vận Chuyển`:**
   - Trình bày 3 bảng CRUD: **Danh mục sản phẩm**, **Chương trình khuyến mãi & % Chiết khấu App cho shop**, **Nhà vận chuyển & phí ship**.

---

### Bước 6: Demo Phần Thêm — Cổng Giao Hàng Shipper (`http://localhost:3000/shipper`)
1. Mở tab ẩn danh (hoặc đăng xuất) → đăng nhập tài khoản Shipper: **`shipper@utetechstore.com`** / **`Shipper@123`**.
2. Vào `http://localhost:3000/shipper`:
   - Chỉ rõ **5 thẻ KPI thống kê Shipper**: Tổng đơn được phân công, Chờ lấy hàng, Đang giao, Giao thành công (**% tỷ lệ thành công**), và **Tổng tiền COD đã thu**.
   - Lọc theo trạng thái (`Chờ lấy hàng`, `Đang giao`, `Đã giao`, `Hoàn trả`).
   - Chọn 1 đơn vừa được Admin/Manager phân công → bấm **`Đã Lấy Hàng → Bắt Đầu Giao (SHIPPED)`** → bấm **`✓ Xác Nhận Giao Thành Công (DELIVERED)`** → KPI tỷ lệ giao thành công & tiền COD tự động cập nhật ngay lập tức.

---

## 3. Gợi ý trả lời nhanh các câu hỏi phản biện thường gặp của Giáo viên
1. **Kiến trúc dự án theo mô hình 3 tầng như thế nào?**
   - *Presentation Layer:* Next.js 14 (App Router, Tailwind CSS, TypeScript) với 4 cổng tách biệt (`/`, `/manager`, `/admin`, `/shipper`).
   - *Business Logic Layer:* FastAPI `routers/` + `services/` (`email_service`, `import_service`, `warehouse_dsa`, `core/geo.py`, `core/security.py`).
   - *Data Access Layer:* SQLAlchemy ORM (`models/entities.py`) kết nối SQLite/PostgreSQL, có khóa bi quan `SELECT ... FOR UPDATE` chống bán âm kho.
2. **Bảo mật & Validation làm những gì?**
   - Mật khẩu hash bằng `pbkdf2_sha256`, xác thực JWT có thời hạn, OTP 6 số qua Email cho Đăng ký & Quên mật khẩu, RBAC 4 vai trò kiểm tra ở cả Backend dependency (`require_user`, `require_manager`, `require_admin`, `require_shipper`) lẫn Middleware/Frontend, validate SĐT VN, địa chỉ hành chính thật, và bình luận ≥ 50 ký tự.
3. **Điểm sáng tạo nổi bật của nhóm là gì?**
   - **Tư vấn cấu hình AI theo kho thực tế** kèm bảng bóc tách cấu hình & giá; **Định tuyến chi nhánh gần nhất theo công thức Haversine** có fallback khi hết hàng; **Biểu đồ Doanh thu / Lợi nhuận / Đánh giá** đa chiều; **Video review sản phẩm ở Slide 1**; **Luồng ứng tuyển & Cổng Shipper** hoàn chỉnh; và **Kiểm thử chịu tải 1.000 AI Users (3.108 requests — 0 lỗi 500, 0 âm kho)**.
