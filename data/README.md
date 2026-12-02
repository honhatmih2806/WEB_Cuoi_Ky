# Dữ liệu

## Luồng dữ liệu

```text
Crawler → products_dataset.json → seed_products.py → SQLite → FastAPI → Next.js
```

- `products_dataset.json`: dataset trung tâm được crawler nạp thêm.
- `crawl_status.json`: trạng thái và tiến độ crawl.
- `crawl_full.log`: log kỹ thuật khi crawler gặp lỗi; không cần theo dõi terminal.
- `crawl_history.json`: lịch sử tối đa 100 phiên crawl, gồm trạng thái từng website.
- `crawl_full.lock`: khóa bảo vệ, không cho chạy nhiều phiên crawler cùng lúc.
- `raw/`, `processed/`, `gold/`: các tầng dữ liệu phục vụ phân tích/tiền xử lý.

Việc kiểm tra bản ghi trùng trong dataset được thực hiện riêng, không đặt trong luồng crawl chính.
