# Audit nguồn dữ liệu catalog

## Kết luận nhanh

- `titan_silicon.db` hiện có 29 sản phẩm, 12 hãng, 10 danh mục và 58 review. Dữ liệu được tạo từ `scripts/seed_products.py`, không phải dữ liệu đồng bộ trực tiếp từ website hãng.
- Ảnh hiện tại chủ yếu là URL Unsplash. Đây là ảnh minh họa, không nên gắn nhãn “ảnh sản phẩm chính hãng”.
- Giá, tồn kho, review, địa chỉ showroom, giấy phép và các tuyên bố “15.000 chuyên viên” đang là dữ liệu demo/seed; cần có chứng từ hoặc API thực trước khi dùng trên môi trường thật.
- SKU vẫn cần giữ ở database và khu vực quản trị để vận hành kho, nhưng không nên xuất hiện ở giao diện khách hàng.

## Quy tắc dữ liệu mới

Mỗi sản phẩm nên có thêm các trường:

| Trường | Ý nghĩa |
| --- | --- |
| `manufacturer_part_number` | Mã sản phẩm của nhà sản xuất, chỉ hiển thị khi thật sự cần đối chiếu |
| `official_source_url` | Trang thông số chính thức của nhà sản xuất |
| `distributor_source_url` | Trang tồn kho/giá của nhà phân phối được ủy quyền |
| `source_checked_at` | Thời điểm nhân sự kiểm tra nguồn |
| `source_status` | `verified`, `needs_review`, hoặc `unverified` |
| `price_checked_at` | Thời điểm kiểm tra giá; giá không nên để “cố định” nếu không có lịch sử |
| `stock_checked_at` | Thời điểm kiểm tra tồn kho |

## Nguồn tham chiếu đã đối chiếu

- NVIDIA GeForce RTX 5090: <https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5090/>
- NVIDIA Jetson AGX Orin: <https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-orin/>
- Apple MacBook Pro: <https://www.apple.com/macbook-pro/specs/>
- Apple iPhone 16 Pro: <https://www.apple.com/iphone-16-pro/specs/>
- DigiKey Product Information API: <https://developer.digikey.com/products/product-information-v4/productsearch>
- Arrow Electronics — authorized distributor hardware: <https://www.arrow.com/en/categories/hardware.html>
- B&H — cách trình bày listing gồm model, MFR#, key features, giá và trạng thái hàng: <https://www.bhphotovideo.com/c/buy/Notebooks/ci/6782/cp/60571%2B6782/pn/9>

## Mô hình UI nên giữ

Các site quốc tế thường tách rõ:

1. Tên/model và cấu hình bán.
2. Các key features ngắn để quét nhanh.
3. Mã nhà sản xuất hoặc mã nhà bán ở khu vực cần đối chiếu.
4. Giá, trạng thái hàng và thời gian giao.
5. Link datasheet/trang hãng.

UteTechStore nên học cấu trúc thông tin này, không sao chép nội dung hay ảnh. Với khách hàng, chỉ hiển thị tên/model, thông số, nguồn, giá và tình trạng; các mã kho nội bộ để trong `/admin`.
