# Kịch Bản Demo 04 — Cổng Tài Xế Giao Hàng (Shipper)

> **Đường dẫn truy cập:** `http://shipper.localhost:3000/shipper`  
> **Tài khoản mẫu đã được duyệt:** `shipper@utetechstore.com` / `Shipper@123`

---

## 1. Luồng Ứng Tuyển & Xét Duyệt Shipper Mới (End-to-End)

1. Mở tab mới tại `http://shipper.localhost:3000/shipper` (trạng thái chưa đăng nhập).
2. Chuyển sang tab **Đăng ký ứng tuyển Shipper**.
3. Điền đầy đủ thông tin hồ sơ:
   - **Họ và tên**, **Email mới**, **Số điện thoại Việt Nam** (10 số — hỗ trợ tự chuẩn hóa nếu dán `+84...`), **Mật khẩu**.
   - **Chọn chi nhánh đăng ký làm việc** (VD: `CN-Q1` hoặc `CN-THUDUC`).
   - **Số CCCD** (12 số), **Biển số xe**, và tải lên **Ảnh chân dung** (`.jpg` / `.png`).
4. Bấm **Gửi hồ sơ ứng tuyển** → hệ thống xác nhận nộp hồ sơ thành công và gửi thông báo chuông đến **Admin** & **Manager chi nhánh**.
5. Thử đăng nhập ngay bằng tài khoản vừa nộp → hệ thống chặn hợp lệ (`403`) kèm thông báo **hồ sơ đang chờ xét duyệt**.
6. Chuyển sang tab **Admin** (`http://admin.localhost:3000/admin` → **Duyệt Hồ Sơ Shipper**) hoặc **Manager chi nhánh**:
   - Bấm **Xem hồ sơ** để kiểm tra ảnh chân dung, CCCD, biển số xe.
   - Bấm **Duyệt hồ sơ** → tài khoản được kích hoạt vai trò `SHIPPER` và gửi Email thông báo kết quả.
   - *(Admin có thêm quyền chuyển chi nhánh công tác cho Shipper; Manager chỉ được duyệt Shipper thuộc chi nhánh mình).*

---

## 2. Hồ Sơ Cá Nhân Shipper (Read-Only)

1. Đăng nhập tại `http://shipper.localhost:3000/shipper` (bằng `shipper@utetechstore.com` / `Shipper@123` hoặc tài khoản vừa duyệt).
2. Kiểm tra thông tin cá nhân & đổi **Ảnh đại diện (Avatar)**.
3. Mở mục **Hồ sơ Shipper**: hiển thị đầy đủ CCCD, biển số xe, ảnh chân dung và chi nhánh được phân công (khóa chỉnh sửa chi nhánh để đảm bảo phân quyền).

---

## 3. Nhận Đơn & Cập Nhật Trạng Thái Giao Hàng

1. Từ tab **Manager** hoặc **Admin** → chọn một đơn hàng đang ở trạng thái **Đang đóng gói (`PROCESSING`)** → gán cho Shipper đang đăng nhập.
2. Quay lại tab **Shipper** → bấm **Chuông thông báo 🔔** (hoặc tải lại danh sách đơn) → đơn hàng vừa được phân công xuất hiện kèm đầy đủ thông tin người nhận, SĐT, địa chỉ và phương thức thanh toán (`COD` / `VietQR`).
3. Thực hiện cập nhật đúng quy trình máy trạng thái:
   - Bấm **Bắt đầu giao hàng (`SHIPPED`)**.
   - Sau khi giao xong, bấm **Xác nhận đã giao thành công (`DELIVERED`)**.
   - *(Hoặc trường hợp khách không nhận hàng: chuyển `RETURNED` → hệ thống tự động hoàn trả tồn kho chi nhánh).*
4. **Kiểm tra ràng buộc nghiệp vụ:**
   - Không thể nhảy cóc trạng thái hoặc lùi đơn đã `DELIVERED` về `SHIPPED` (`400 ERR_ORD_STATE`).
5. **Kiểm tra đồng bộ sang phía Khách hàng:**
   - Mở lại `http://localhost:3000/profile` → mục **01. Đơn Hàng Đã Đặt**: đơn hàng đã chuyển sang **Đã giao thành công** và **tự động mở khóa nút `★ Đánh giá` 5 sao** cho khách hàng.
