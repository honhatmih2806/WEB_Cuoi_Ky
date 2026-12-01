# Scripts

## Chạy ứng dụng

- `start_servers.py`: chạy API và frontend.
- `init_db.py`: khởi tạo database.
- `seed_products.py`: nạp `data/products_dataset.json` vào database.

## Thu thập dữ liệu

- `crawl_full.py`: crawler nhiều website, mặc định chạy toàn bộ nguồn được cấu hình.
- `crawl_full.bat` ở thư mục gốc: lệnh chạy crawler trên Windows.

## Kiểm tra dữ liệu

- `health_check.py`: kiểm tra tình trạng hệ thống.
- `preprocess_data.py`, `clean_and_enrich_data.py`, `ingest_gold.py`, `eda_analysis.py`: các bước xử lý và phân tích dữ liệu.
