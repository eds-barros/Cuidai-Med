from __future__ import annotations

from typing import Any

_db: Any = None


def _get_client() -> Any:
    global _db
    if _db is None:
        from prisma import Prisma

        _db = Prisma()
    return _db


async def connect_db() -> None:
    client = _get_client()
    if not client.is_connected():
        await client.connect()


async def disconnect_db() -> None:
    if _db is not None and _db.is_connected():
        await _db.disconnect()


async def get_db() -> Any:
    return _get_client()
