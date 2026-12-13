from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .config import settings

_pool: ConnectionPool | None = None


def get_pool() -> ConnectionPool:
    global _pool
    if _pool is None:
        _pool = ConnectionPool(
            conninfo=settings.database_url,
            min_size=0,
            max_size=10,
            open=False,
            kwargs={"row_factory": dict_row},
        )
        _pool.open(wait=False)
    return _pool


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def conn() -> Iterator[psycopg.Connection[Any]]:
    with get_pool().connection() as c:
        yield c


@contextmanager
def tx() -> Iterator[psycopg.Connection[Any]]:
    """Transactional connection — commits on success, rolls back on error."""
    with get_pool().connection() as c, c.transaction():
        yield c


def query(sql: str, params: tuple[Any, ...] | dict[str, Any] | None = None) -> list[dict[str, Any]]:
    with conn() as c, c.cursor() as cur:
        cur.execute(sql, params)
        return list(cur.fetchall()) if cur.description else []


def one(sql: str, params: tuple[Any, ...] | dict[str, Any] | None = None) -> dict[str, Any] | None:
    rows = query(sql, params)
    return rows[0] if rows else None


def execute(sql: str, params: tuple[Any, ...] | dict[str, Any] | None = None) -> None:
    with tx() as c, c.cursor() as cur:
        cur.execute(sql, params)


def init_schema() -> None:
    from pathlib import Path

    schema = Path(__file__).parent.parent / "schema.sql"
    with tx() as c, c.cursor() as cur:
        cur.execute(schema.read_text())


@contextmanager
def digest_locks(digests: list[str]) -> Iterator[psycopg.Connection[Any]]:
    """Hold sorted session locks through database commit and filesystem compensation."""
    import hashlib

    keys = sorted(
        {
            int.from_bytes(hashlib.sha256(value.encode()).digest()[:8], "big", signed=True)
            for value in digests
        }
    )
    # Serialize short publication/deletion commits, including changing parent inventories.
    # Parsing and download streaming remain outside this critical section.
    lifecycle = int.from_bytes(
        hashlib.sha256(b"cmpt:artifact-lifecycle").digest()[:8], "big", signed=True
    )
    keys = [lifecycle] + [key for key in keys if key != lifecycle]
    with conn() as c:
        acquired = []
        try:
            for key in keys:
                c.execute("SELECT pg_advisory_lock(%s)", (key,))
                acquired.append(key)
            c.commit()
            yield c
        finally:
            c.rollback()
            for key in reversed(acquired):
                c.execute("SELECT pg_advisory_unlock(%s)", (key,))
            c.commit()
