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
