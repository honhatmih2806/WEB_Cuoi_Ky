# MySQL database

The project now uses MySQL as its default deployment database.

## Configuration

Copy `.env.example` to `.env` and set:

```env
DATABASE_URL=mysql+pymysql://titan_user:titan_pass_2026@127.0.0.1:3306/titan_silicon_db
```

For Docker, start the MySQL service with:

```powershell
docker compose up -d mysql redis
```

Then initialize and load the catalog:

```powershell
python scripts/init_db.py
python scripts/seed_products.py --dataset data/processed/products_processed.json
```

The crawler data files that must be updated after a crawl are:

- `data/products_dataset.json`: raw crawl output.
- `data/processed/products_processed.json`: normalized catalog used for seeding.
- `data/crawl_status.json`: crawl status and latest error information.

The old `titan_silicon.db` files are local SQLite artifacts. They are not required for the MySQL deployment and should not be used as the production data source.
