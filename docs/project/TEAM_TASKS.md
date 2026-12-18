# UteTechStore — Mô tả dự án và phân công triển khai

## 1. Mục tiêu dự án

UteTechStore là nền tảng thương mại điện tử dành cho thiết bị và linh kiện công nghệ. Sản phẩm hướng đến môi trường doanh nghiệp, yêu cầu giao diện rõ ràng, thông tin có cấu trúc, khả năng vận hành ổn định và quy trình triển khai có thể kiểm soát.

Hệ thống gồm hai khu vực chính:

- Cửa hàng dành cho khách hàng: tìm kiếm, lọc, sắp xếp, xem thông số, tham khảo nguồn dữ liệu và quản lý giỏ hàng.
- Cổng quản trị: theo dõi sản phẩm, tồn kho, đơn hàng và trạng thái thu thập dữ liệu.

## 2. Kiến trúc và luồng dữ liệu

```text
Nguồn dữ liệu công khai
        ↓
Crawler
        ↓
data/products_dataset.json
        ↓
Tiền xử lý và chuẩn hóa
        ↓
data/processed/products_processed.json
        ↓
SQLite
        ↓
FastAPI
        ↓
Next.js
```

`products_dataset.json` là dữ liệu thô được crawler nạp thêm. `products_processed.json` là dữ liệu được chuẩn hóa để đưa lên hệ thống. Hai file không được sử dụng thay thế cho nhau.

## 3. Hương — Frontend và chuẩn hóa cách hiển thị

### Mục tiêu

Xây dựng giao diện chuyên nghiệp, dễ hiểu và nhất quán cho khách hàng và người quản trị. Người dùng phải hiểu được sản phẩm, giá, tình trạng hàng, thông số và nguồn tham khảo mà không cần biết SKU nội bộ.

### Phạm vi công việc

- Chỉnh sửa bố cục trang cửa hàng và trang quản trị.
- Chuẩn hóa cách hiển thị tên sản phẩm, giá, thương hiệu, tình trạng hàng và nguồn dữ liệu.
- Cải thiện thẻ sản phẩm, danh sách sản phẩm và khu vực thông tin chi tiết.
- Cải thiện bảng thông số kỹ thuật theo từng loại sản phẩm.
- Thiết kế rõ ràng các trạng thái loading, lỗi API, không có dữ liệu và dữ liệu chưa xác minh.
- Hoàn thiện tìm kiếm, bộ lọc và lựa chọn sắp xếp ở phía giao diện.
- Đảm bảo giao diện hoạt động tốt trên desktop, tablet và mobile.
- Ẩn SKU khỏi giao diện khách hàng; SKU chỉ được sử dụng trong khu vực quản trị khi cần tra cứu nội bộ.
- Tìm và ghi nhận lỗi giao diện, lỗi tương tác hoặc lỗi hiển thị trong quá trình kiểm thử.

### Khu vực mã nguồn

- `apps/web/src/app/page.tsx`
- `apps/web/src/app/admin/page.tsx`
- `apps/web/src/components/`
- `apps/web/src/services/`
- `apps/web/src/types/`
- `apps/web/src/app/globals.css`

### Không phụ trách

- Crawler và logic thu thập dữ liệu.
- Database và seed database.
- Cấu hình máy chủ triển khai.
- Thay đổi hợp đồng API nếu chưa thống nhất với Đăng Khoa.

### Tiêu chí hoàn thành

- Giao diện có bố cục nhất quán và phù hợp với sản phẩm công nghệ cao cấp.
- Thông tin sản phẩm được trình bày theo thứ tự ưu tiên rõ ràng.
- Các trạng thái loading, lỗi và rỗng đều có nội dung dễ hiểu.
- Không có lỗi TypeScript khi chạy build frontend.
- Các lỗi giao diện phát hiện được phải được ghi rõ vị trí, cách tái hiện và kết quả mong muốn.

## 4. Đăng Khoa — Triển khai hệ thống và xử lý lỗi tích hợp

### Mục tiêu

Đảm bảo phiên bản frontend do Hương hoàn thiện có thể chạy ổn định trên môi trường local và môi trường triển khai. Đăng Khoa chịu trách nhiệm xử lý các lỗi còn thiếu sau khi tích hợp frontend với backend.

### Phạm vi công việc

- Kiểm tra và triển khai frontend, backend theo môi trường được nhóm thống nhất.
- Kiểm tra biến môi trường, API URL, cổng dịch vụ và cấu hình database.
- Kiểm tra quy trình khởi động bằng `start.bat`, `start.ps1` và Docker nếu sử dụng.
- Kiểm tra frontend sau khi build production.
- Kiểm tra frontend với backend thật, không chỉ với dữ liệu fallback.
- Sửa các lỗi tích hợp phát sinh từ phần frontend của Hương, gồm lỗi API, dữ liệu không khớp, lỗi route, lỗi build và lỗi runtime.
- Kiểm tra các đường dẫn chính:
  - `/`
  - `/admin`
  - `/docs`
  - `/api/v1/products`
  - `/api/v1/admin/warehouse`
- Kiểm tra refresh trực tiếp các route và bảo đảm không phát sinh lỗi 404 hoặc lỗi cache build.
- Kiểm tra log, mã phản hồi HTTP và khả năng khởi động lại hệ thống.
- Chỉ sửa backend hoặc cấu hình khi cần để hoàn thiện tích hợp; không tự thay đổi yêu cầu hiển thị của Hương.

### Khu vực mã nguồn

- `apps/api/`
- `apps/web/next.config.js`
- `scripts/start_servers.py`
- `start.bat`
- `start.ps1`
- `run_store.bat`
- `docker-compose.yml`
- `.env.example`

### Không phụ trách

- Tự thiết kế lại bố cục frontend.
- Tự thay đổi nội dung hiển thị nếu chưa trao đổi với Hương.
- Tự xóa hoặc chỉnh sửa dữ liệu thô.
- Tự loại bản ghi trùng ngoài quy tắc tiền xử lý đã thống nhất.

### Tiêu chí hoàn thành

- Website khởi động ổn định bằng lệnh được thống nhất.
- Frontend kết nối đúng API và database.
- Các route chính trả về HTTP 200 khi hệ thống hoạt động bình thường.
- Refresh trực tiếp `/` và `/admin` không làm mất giao diện hoặc phát sinh lỗi 404.
- Lỗi tích hợp được sửa và kiểm tra lại sau build.
- Cấu hình triển khai được ghi lại để thành viên khác có thể khởi động lại hệ thống.

## 5. Quy trình bàn giao giữa hai thành viên

1. Hương hoàn thiện một nhóm thay đổi frontend trên branch riêng.
2. Hương ghi lại các lỗi đã phát hiện và các API mà giao diện sử dụng.
3. Đăng Khoa tích hợp branch, chạy build và kiểm tra môi trường thực tế.
4. Đăng Khoa sửa lỗi tích hợp hoặc lỗi triển khai còn lại.
5. Hai thành viên xác nhận lại giao diện và API trước khi merge vào `main`.

Branch đề xuất:

- Hương: `feature/frontend-ui-huong`
- Đăng Khoa: `feature/deployment-integration-dang-khoa`

## 6. Tiêu chuẩn chung của dự án

- Không hiển thị thông tin kỹ thuật nội bộ cho khách hàng nếu không cần thiết.
- Không dùng dữ liệu fallback khi API thật đang hoạt động mà không thông báo rõ.
- Không ghi thông tin nhạy cảm vào GitHub.
- Không chạy đồng thời nhiều launcher hoặc nhiều crawler cho cùng một workspace.
- Mọi thay đổi phải được kiểm tra build hoặc kiểm tra endpoint tương ứng trước khi merge.

## 7. Đăng Khoa — Phân quyền Superadmin, Admin và User

### Mục tiêu

Hoàn thiện hệ thống tài khoản và phân quyền theo vai trò, bảo đảm mỗi nhóm người dùng chỉ nhìn thấy và sử dụng đúng chức năng được cấp.

### Phạm vi độc lập

- Kiểm tra mô hình tài khoản trong bảng `users`: email, mật khẩu đã băm, trạng thái hoạt động và vai trò.
- Duy trì ba vai trò chuẩn, viết hoa thống nhất: `SUPERADMIN`, `ADMIN`, `USER`.
- Kiểm tra luồng đăng nhập, đăng ký và lấy thông tin tài khoản qua `/api/v1/auth/login`, `/api/v1/auth/register`, `/api/v1/auth/me`.
- Kiểm tra quyền truy cập các API quản trị: `USER` phải bị từ chối; `ADMIN` được vận hành kho, sản phẩm và đơn hàng; `SUPERADMIN` có toàn bộ quyền quản trị.
- Kiểm tra token hết hạn, token sai, tài khoản bị vô hiệu hóa và lỗi đăng nhập.
- Kiểm tra ô đăng nhập phía bên phải giao diện, lưu phiên đăng nhập, đăng xuất và hiển thị đúng tên cùng vai trò.
- Kiểm tra tài khoản quản trị trên trang `/admin`, không để quyền `USER` truy cập nhầm dashboard.
- Ghi lại cách tạo tài khoản quản trị và thay đổi mật khẩu mặc định trong tài liệu triển khai; không commit mật khẩu thật lên GitHub.

### Tiêu chí hoàn thành

- Ba vai trò đăng nhập được bằng dữ liệu thật trong database.
- `USER` nhận HTTP `403` khi gọi API quản trị.
- `ADMIN` và `SUPERADMIN` nhận HTTP `200` ở các API vận hành được phân công.
- Refresh trang không làm mất trạng thái giao diện hoặc tạo token giả.
- Không hiển thị mật khẩu, token hoặc thông tin nhạy cảm trong log và giao diện khách hàng.
- Có kiểm thử hoặc bằng chứng kiểm tra cho cả trường hợp thành công và bị từ chối.

### Khu vực mã nguồn

- `apps/api/models/entities.py`
- `apps/api/core/security.py`
- `apps/api/routers/auth.py`
- `apps/api/routers/admin.py`
- `apps/web/src/components/LoginModal.tsx`
- `apps/web/src/components/Navbar.tsx`
- `scripts/seed_users.py`

### Bàn giao

Đăng Khoa tạo branch `feature/rbac-dang-khoa`, ghi rõ các endpoint đã kiểm tra và mở Pull Request về `main`. Không sửa bố cục sản phẩm của Hương ngoài phần cần thiết để tích hợp trạng thái đăng nhập.

## 8. Phân công giai đoạn tiếp theo (Chuỗi Cửa Hàng 4 Cấp Quyền: Admin / Manager / User / Guest)

Sau khi đã hoàn thiện lõi RBAC 4 cấp (`ADMIN`, `MANAGER`, `USER`, `GUEST`), đa chi nhánh (`Store`, `StoreInventory`), lịch sử nhập kho so sánh giá (`ImportBatch`, `ImportItem`), yêu cầu nhập hàng (`RestockRequest`) và gửi OTP Email (`email_service.py`), nhóm tiếp tục chia nhiệm vụ như sau:

### A. Nhiệm vụ của Hương (Frontend UI/UX & Kiểm thử luồng 4 vai trò)

- **Branch đề xuất**: `feature/ui-chain-rbac-huong`
- **Khu vực phụ trách**:
  - `apps/web/src/app/page.tsx`, `apps/web/src/components/CartDrawer.tsx`, `apps/web/src/components/CheckoutModal.tsx`, `apps/web/src/components/AuthModal.tsx`
  - `apps/web/src/app/manager/page.tsx`
  - `apps/web/src/app/admin/page.tsx`
- **Công việc cần hoàn thiện**:
  1. **Luồng Guest → User**: Kiểm thử trực tiếp trên trình duyệt việc Guest bấm "Thêm vào giỏ" giữ nguyên giỏ hàng ở `localStorage`, khi bấm "Thanh toán" tự bật `AuthModal` (đăng nhập hoặc đăng ký + nhập OTP), xong chuyển thẳng sang `CheckoutModal`.
  2. **Trạng thái sản phẩm & Voucher**: Kiểm tra hiển thị nhãn `Ngừng kinh doanh` (`DISCONTINUED`) ở `ProductCard` & `ProductDetailModal` (khóa nút Mua), kiểm tra sắp xếp sản phẩm và áp dụng mã giảm giá (`UTEVIP`, `LUXURY`, `UTETECHSTORE`) với cả 2 phương thức thanh toán Tiền mặt (COD) và Chuyển khoản (VietQR).
  3. **Giao diện `/manager`**: Hoàn thiện UX cho bảng tồn kho cơ sở, bộ lọc `ACTIVE / PAUSED / DISCONTINUED`, tab khách hàng chi nhánh (`/api/v1/manager/customers`), và modal gửi Yêu cầu nhập hàng lên Admin; kiểm tra responsive trên desktop/mobile.
  4. **Giao diện `/admin`**: Kiểm tra trực quan 3 tab chuỗi mới (`05. Chuỗi Cửa Hàng`, `06. Lịch Sử Nhập Kho & So Sánh Giá`, `07. Duyệt Nhập Hàng`), đảm bảo bảng so sánh giá cũ/mới và cảnh báo biến động `> 10%` hiển thị rõ ràng, không tràn bảng.
  5. **Tiêu chí hoàn thành**: Chạy `npm run build` tại `apps/web` đạt 0 lỗi TypeScript/lint và ghi chú lại các lỗi UI/UX phát hiện được (nếu có) trước khi mở PR.

### B. Nhiệm vụ của Đăng Khoa (Tích hợp Backend, SMTP Email OTP thật & Triển khai)

- **Branch đề xuất**: `feature/integration-smtp-khoa`
- **Khu vực phụ trách**:
  - `apps/api/services/email_service.py`, `apps/api/services/import_service.py`
  - `apps/api/routers/chain_admin.py`, `apps/api/routers/manager.py`, `apps/api/routers/orders.py`
  - `.env.example`, `docker-compose.yml`, `start.bat`, `start.ps1`, `scripts/seed_products.py`
- **Công việc cần hoàn thiện**:
  1. **Cấu hình Email OTP thật (SMTP)**: Thiết lập tài khoản SMTP (Gmail App Password) trong `.env` local (không commit `.env` lên Git), test gửi mã OTP 6 số thật về email khi User đăng ký (`/api/v1/auth/register`) và khi đặt hàng thành công (`/api/v1/orders/checkout`).
  2. **Kiểm thử luồng Nhập Tự Động (`crawl_full.py` → `ImportBatch`)**: Kiểm tra nút "Nhập Hàng Tự Động Ngay" trên `/admin` (`POST /api/v1/admin/imports/auto`) ghi nhận đúng `ImportBatch` + `ImportItem` (`previous_price`, `new_price`, `price_diff`, `price_diff_percent`), xác nhận không bị trùng khóa hoặc timeout khi chạy nền.
  3. **Đồng bộ MySQL / Docker & Khởi động 1 lệnh**: Kiểm tra `scripts/seed_products.py` chạy ổn định trên cả SQLite mặc định và MySQL (`docker-compose.yml`), kiểm tra `start.bat` / `start.ps1` khởi động đồng thời FastAPI (`:8000`) và Next.js (`:3000`) sạch sẽ.
  4. **Kiểm thử phân quyền & bảo mật API**: Xác nhận API `/api/v1/manager/*` chặn `USER` (`403`), `/api/v1/admin/stores`, `/api/v1/admin/imports/*` chặn `USER` và `MANAGER` (`403`), `/api/v1/orders/checkout` chặn `GUEST` (`401`).
  5. **Tiêu chí hoàn thành**: Toàn bộ endpoint trả đúng mã HTTP, luồng OTP + Auto-Import + Duyệt nhập hàng chạy thông suốt với backend thật, sau đó tổng hợp PR của Hương và merge về `main`.
