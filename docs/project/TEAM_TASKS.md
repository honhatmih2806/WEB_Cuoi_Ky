# UteTechStore — Mô tả dự án và phân công công việc

## 1. Mục tiêu dự án

UteTechStore là website bán linh kiện và thiết bị điện tử. Hệ thống cần giúp người dùng:

- Tìm được sản phẩm phù hợp mà không phải hiểu mã SKU nội bộ.
- Xem rõ tên sản phẩm, giá, thương hiệu, tình trạng còn hàng và thông số kỹ thuật.
- Lọc sản phẩm theo thương hiệu, danh mục và khoảng giá.
- Sắp xếp sản phẩm theo giá, đánh giá hoặc thời gian cập nhật.
- Xem chi tiết sản phẩm và thêm sản phẩm vào giỏ hàng.

Hệ thống quản trị cần giúp nhóm:

- Theo dõi sản phẩm và tồn kho.
- Tìm kiếm sản phẩm trong kho.
- Sắp xếp kho theo giá, số lượng tồn và giá trị tồn kho.
- Theo dõi nguồn dữ liệu của từng sản phẩm.

## 2. Luồng dữ liệu chung

```text
Các website bán hàng
        ↓
Crawler thu thập dữ liệu
        ↓
data/products_dataset.json
        ↓
Seed vào SQLite
        ↓
FastAPI
        ↓
Frontend Next.js
```

`data/products_dataset.json` là nơi crawler nạp dữ liệu sản phẩm. Crawler hiện được cấu hình để nạp thêm bản ghi; việc kiểm tra và xử lý bản ghi trùng sẽ được thực hiện riêng sau.

Khi crawler chạy xong, cần seed lại database để API nhận dữ liệu mới. Đăng Khoa có thể phát triển chức năng kho bằng dữ liệu hiện tại, không cần chờ đợt cào full tiếp theo; sau khi cào full chỉ cần kiểm thử lại với dữ liệu lớn hơn.

## 3. Phân công cho Hương — Giao diện hiển thị cửa hàng

### Mục tiêu

Làm cho website dễ hiểu với người dùng phổ thông, đặc biệt khi dữ liệu sản phẩm có nhiều thông số kỹ thuật và đến từ nhiều nguồn khác nhau.

### Phạm vi công việc

- Cải thiện bố cục trang danh sách sản phẩm.
- Làm rõ tên sản phẩm, giá, tình trạng còn hàng, thương hiệu và nguồn hàng.
- Hoàn thiện ô tìm kiếm, bộ lọc thương hiệu, danh mục và khoảng giá.
- Hoàn thiện lựa chọn sắp xếp sản phẩm.
- Thiết kế trạng thái đang tải dữ liệu.
- Thiết kế trạng thái lỗi khi API không phản hồi.
- Thiết kế trạng thái không tìm thấy sản phẩm.
- Cải thiện giao diện thẻ sản phẩm trên desktop, tablet và mobile.
- Cải thiện modal chi tiết sản phẩm và bảng thông số kỹ thuật.
- Ẩn SKU khỏi phần giao diện dành cho khách hàng.
- Cải thiện phần hiển thị quản trị kho nếu cần, chỉ ở phía giao diện.

### Khu vực mã nguồn tham khảo

- `apps/web/src/app/page.tsx`
- `apps/web/src/app/admin/page.tsx`
- `apps/web/src/components/ProductCard.tsx`
- `apps/web/src/components/Navbar.tsx`
- `apps/web/src/components/ProductDetailModal.tsx`
- `apps/web/src/app/globals.css`

### Không phụ trách

- Crawler và thu thập dữ liệu.
- Thuật toán tìm kiếm/sắp xếp backend.
- Database, seed database và API backend.
- Tự xử lý hoặc xóa sản phẩm trùng trong dataset.

### Tiêu chí hoàn thành

- Giao diện hiển thị rõ ràng khi có dữ liệu, không có dữ liệu và khi API lỗi.
- Người dùng có thể lọc, tìm kiếm, sắp xếp và mở chi tiết sản phẩm.
- Giao diện không hiển thị SKU nội bộ cho khách hàng.
- Giao diện hoạt động tốt ở desktop, tablet và mobile.
- Chạy được lệnh build frontend mà không có lỗi TypeScript.

## 4. Phân công cho Đăng Khoa — Bộ máy tra cứu và sắp xếp tồn kho

### Mục tiêu

Hoàn thiện phần xử lý dữ liệu kho ở backend để quản trị viên có thể tìm và sắp xếp sản phẩm nhanh, chính xác.

### Phạm vi công việc

- Tìm sản phẩm trong kho theo tên sản phẩm.
- Tìm theo SKU khi quản trị viên cần tra cứu nội bộ.
- Tìm theo thương hiệu hoặc danh mục nếu API hỗ trợ trường tương ứng.
- Sắp xếp theo giá tăng dần và giảm dần.
- Sắp xếp theo số lượng tồn kho tăng dần và giảm dần.
- Sắp xếp theo giá trị tồn kho.
- Sắp xếp theo SKU.
- Xử lý đúng dữ liệu rỗng, SKU trống, giá trị tồn kho bằng 0 và từ khóa không tồn tại.
- Đo và ghi nhận thời gian xử lý với dữ liệu nhỏ và dữ liệu lớn.
- Viết test cho các trường hợp tìm kiếm và sắp xếp chính.

### Tên gọi dễ hiểu trong báo cáo

Gọi phần này là **Bộ máy tra cứu và sắp xếp tồn kho**. Không cần dùng tên “warehouse DSA” trong phần trình bày cho người dùng.

### Khu vực mã nguồn tham khảo

- `apps/api/services/warehouse_dsa.py`: xử lý thuật toán dữ liệu kho.
- `apps/api/routers/admin.py`: API quản trị kho.
- Có thể tạo thêm thư mục test riêng cho chức năng này.

Endpoint cần giữ tương thích:

```text
GET /api/v1/admin/warehouse
```

Các tham số hiện có cần được kiểm tra và giữ tương thích gồm `query` và `sort_by`.

### Không phụ trách

- Chỉnh sửa bố cục frontend.
- Chỉnh sửa crawler.
- Chỉnh sửa `data/products_dataset.json`.
- Tự duyệt hoặc xóa bản ghi trùng.
- Thay đổi hợp đồng API mà không trao đổi với người phụ trách frontend.

### Tiêu chí hoàn thành

- API trả về đúng kết quả tìm kiếm và sắp xếp.
- Kết quả không bị sai khi dữ liệu có giá trị rỗng hoặc bằng 0.
- Có test cho tìm kiếm, sắp xếp và dữ liệu không tìm thấy.
- Có thể kiểm tra bằng dữ liệu hiện tại ngay lập tức.
- Sau khi crawler cào full, chức năng vẫn hoạt động với số lượng sản phẩm lớn hơn.

## 5. Quy tắc phối hợp

- Hương chỉ tập trung vào `apps/web`.
- Đăng Khoa tập trung vào `apps/api` và test backend.
- Không sửa chung crawler, dataset hoặc database nếu không được thống nhất.
- Hương dùng API hiện tại để kiểm tra giao diện.
- Đăng Khoa giữ nguyên tên trường và tham số API để Hương không phải sửa lại frontend.
- Mỗi người làm trên một branch riêng:
  - `feature/frontend-ui-huong`
  - `feature/inventory-search-dang-khoa`

## 6. Cách kiểm tra sau khi hoàn thành

1. Chạy backend và frontend.
2. Kiểm tra trang cửa hàng với dữ liệu hiện tại.
3. Kiểm tra trang quản trị kho.
4. Chạy test backend.
5. Chạy build frontend.
6. Sau lần cào full tiếp theo, seed lại database và kiểm tra lại cả hai phần.
