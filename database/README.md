# Database Snapshot — UteTechStore (`titan_silicon_db`)

File [`init/01_titan_silicon_db.sql.gz`](./init/01_titan_silicon_db.sql.gz) chứa toàn bộ bản sao lưu đầy đủ cơ sở dữ liệu MySQL 8.4 (14.611 sản phẩm, kho chi nhánh, tọa độ địa lý, tài khoản mẫu, đơn hàng, đánh giá, khuyến mãi, đơn vị vận chuyển, hồ sơ Shipper...).

## Cách 1: Tự động nạp khi chạy Docker lần đầu (Khuyên dùng)
`docker-compose.yml` đã gắn sẵn `./database/init:/docker-entrypoint-initdb.d:ro`.

- **Máy mới chưa từng chạy Docker cho dự án này:**
  ```bash
  docker compose up -d --build
  ```
  MySQL sẽ tự động giải nén và nạp toàn bộ `01_titan_silicon_db.sql.gz` ngay lần khởi tạo đầu tiên (mất ~15–30 giây).

- **Máy đã có volume `mysqldata` cũ muốn làm mới theo bản DB này:**
  ```bash
  docker compose down -v
  docker compose up -d --build
  ```

## Cách 2: Nạp thủ công vào container MySQL đang chạy
```bash
docker cp database/init/01_titan_silicon_db.sql.gz titan-silicon-mysql:/tmp/db.sql.gz
docker exec titan-silicon-mysql sh -c "gunzip -c /tmp/db.sql.gz | mysql -utitan_user -ptitan_pass_2026 titan_silicon_db && rm -f /tmp/db.sql.gz"
docker restart titan-silicon-api
```

## Lưu ý bảo mật (Email OTP)
File `.env` chứa tài khoản & App Password Gmail dùng để gửi mã OTP thật **không được đẩy lên Git**. Hãy copy file `.env` được gửi riêng đặt vào thư mục gốc dự án (`./.env`) rồi chạy:
```bash
docker compose up -d --force-recreate api
```
