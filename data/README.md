# Dữ liệu

## Luồng dữ liệu

```text
Crawler → products_dataset.json → preprocess_products.py → products_processed.json → seed_products.py → SQLite → FastAPI → Next.js
```

- `products_dataset.json`: dataset trung tâm được crawler nạp thêm.
- `processed/products_processed.json`: catalog đã chuẩn hóa tên, phân loại và chọn giá thấp nhất khi trùng; đây là file dùng để seed hệ thống.
- `crawl_status.json`: trạng thái và tiến độ crawl.
- `crawl_full.log`: log kỹ thuật khi crawler gặp lỗi; không cần theo dõi terminal.
- `crawl_history.json`: lịch sử tối đa 100 phiên crawl, gồm trạng thái từng website.
- `crawl_full.lock`: khóa bảo vệ, không cho chạy nhiều phiên crawler cùng lúc.
- `raw/`, `processed/`, `gold/`: các tầng dữ liệu phục vụ phân tích/tiền xử lý.

Việc kiểm tra bản ghi trùng trong dataset được thực hiện riêng, không đặt trong luồng crawl chính.

Chạy tiền xử lý thủ công:

```powershell
python scripts/preprocess_products.py
python scripts/seed_products.py --dataset data/processed/products_processed.json
```

## File cần tải về sau mỗi lần crawl

Sau khi crawler kết thúc với trạng thái `COMPLETED` hoặc `DATA_SAVED`, cần lấy các file sau từ repository hoặc máy chạy crawler:

| Thứ tự | File | Vai trò | Có bắt buộc cập nhật sau crawl? |
|---|---|---|---|
| 1 | `data/products_dataset.json` | Dữ liệu thô crawler thu thập và là nguồn dữ liệu gốc để chạy lại tiền xử lý | Có |
| 2 | `data/processed/products_processed.json` | Dữ liệu đã sửa lỗi tên, chuẩn hóa, phân loại và giữ giá thấp nhất khi trùng | Có |
| 3 | `data/crawl_status.json` | Trạng thái phiên crawl, số lượng bản ghi, website và lỗi gần nhất | Nên tải để theo dõi |

Quy trình sau mỗi lần crawl:

```powershell
python scripts/preprocess_products.py
python scripts/seed_products.py --dataset data/processed/products_processed.json
```

`titan_silicon.db` không phải file dữ liệu gốc cần tải thủ công. Đây là database sinh ra từ file đã xử lý; có thể tạo lại bằng `seed_products.py`. Không tải `crawl_full.log`, file lock hoặc file tạm lên GitHub.

Khi commit dữ liệu, phải commit đồng thời `products_dataset.json`, `processed/products_processed.json` và `crawl_status.json` để người khác không dùng nhầm phiên dữ liệu cũ.
