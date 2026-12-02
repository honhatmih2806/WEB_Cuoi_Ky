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
