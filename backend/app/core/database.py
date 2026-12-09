from __future__ import annotations

import logging
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger("cuidaimed.database")
_db: Any = None


def _get_client() -> Any:
    global _db
    if _db is None:
        settings = get_settings()
        if settings.dev_inmemory_db:
            from app.core.dev_memory_db import InMemoryPrisma

            logger.warning(
                "Iniciando em modo DEV_INMEMORY_DB=true (sem PostgreSQL). "
                "Use Docker Compose + PostgreSQL em produção."
            )
            _db = InMemoryPrisma()
        else:
            from prisma import Prisma

            _db = Prisma()
    return _db


async def connect_db() -> None:
    client = _get_client()
    if not client.is_connected():
        await client.connect()
    if get_settings().dev_inmemory_db:
        from app.seed import seed_with_db

        await seed_with_db(client)


async def disconnect_db() -> None:
    if _db is not None and _db.is_connected():
        await _db.disconnect()


async def get_db() -> Any:
    return _get_client()
