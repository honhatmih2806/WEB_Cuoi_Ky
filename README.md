# UteTechStore

UteTechStore là website bán thiết bị và linh kiện điện tử có catalog sản phẩm, giỏ hàng, tư vấn cấu hình và cổng quản trị kho.

## Mục tiêu

Người mua có thể tìm sản phẩm theo nhu cầu, xem giá, tình trạng hàng, thông số và nguồn tham khảo mà không cần biết SKU nội bộ. Người quản trị có thể theo dõi tồn kho, tìm kiếm và sắp xếp sản phẩm.

## Kiến trúc

```text
Crawler → data/products_dataset.json → preprocess_products.py → processed catalog → MySQL → FastAPI → Next.js
```

- `apps/web`: giao diện cửa hàng và trang quản trị.
- `apps/api`: API, database model và nghiệp vụ kho.
- `data`: dataset và trạng thái crawl.
- `scripts`: crawler, seed database, khởi động và kiểm tra hệ thống.
- `docs/project`: tài liệu dự án và phân công.

## Chạy nhanh

### Windows

```powershell
.\start.ps1
```

Hoặc chạy `start.bat`.

### Truy cập

- Cửa hàng: http://localhost:3000
- Quản trị kho: http://localhost:3000/admin
- API docs: http://localhost:8000/docs

## Dữ liệu sản phẩm

Crawler nạp thêm dữ liệu thô vào `data/products_dataset.json`. Trước khi đưa lên website, chạy tiền xử lý để chuẩn hóa tên, phân loại thông số và chọn giá thấp nhất cho bản ghi trùng:

```powershell
python scripts/preprocess_products.py
python scripts/seed_products.py --dataset data/processed/products_processed.json
```

Việc rà soát bản ghi trùng được thực hiện riêng sau khi dữ liệu đã được thu thập.

## Phân công

Chi tiết nhiệm vụ của Hương và Đăng Khoa nằm tại [docs/project/TEAM_TASKS.md](docs/project/TEAM_TASKS.md).

## Công nghệ

- Next.js 14, React, Tailwind CSS.
- FastAPI, SQLAlchemy.
- MySQL là database mặc định cho môi trường chạy chính. Có thể đổi `DATABASE_URL` nếu cần dùng engine khác.
