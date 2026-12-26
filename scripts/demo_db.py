"""Prepare a local test copy of the bundled store, checking the data before use."""
import argparse
import sqlite3
from contextlib import closing
from pathlib import Path


def prepare(destination: Path):
    source = Path(__file__).resolve().parents[1] / "titan_silicon.db"
    destination = destination.resolve()
    if source == destination:
        raise ValueError("Choose a separate demo database")
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as src:
        if not src.execute("SELECT count(*) FROM products").fetchone()[0]:
            raise ValueError("Source catalog is empty")
        with closing(sqlite3.connect(destination)) as dst:
            tables = [name for name, in dst.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )]
            if not any(dst.execute('SELECT 1 FROM "' + name.replace('"', '""') +
                                   '" LIMIT 1').fetchone() for name in tables):
                src.backup(dst)
            counts = [dst.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                      for table in ("products", "orders")]
            if not counts[0]:
                raise ValueError("Existing demo has data but no products. Choose a new demo filename.")
            print(f"{destination}: {counts[0]} products, {counts[1]} orders")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    prepare(parser.parse_args().destination)
