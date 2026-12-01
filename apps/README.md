# Kiến trúc ứng dụng

## `api/`

Backend FastAPI, model SQLite/PostgreSQL, API sản phẩm, đơn hàng và quản trị kho.

## `web/`

Frontend Next.js cho hai khu vực:

- `/`: cửa hàng dành cho khách hàng.
- `/admin`: quản trị kho và đơn hàng.

Frontend gọi backend qua biến môi trường `NEXT_PUBLIC_API_URL`.
