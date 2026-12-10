"""Fixtures de teste reutilizando o cliente Prisma em memória."""

from __future__ import annotations

import httpx
import pytest
import pytest_asyncio

from app.core.database import get_db
from app.core.dev_memory_db import InMemoryPrisma
from app.core.rate_limit import get_rate_limiter
from app.main import create_app

FakePrisma = InMemoryPrisma


@pytest.fixture
def fake_db() -> InMemoryPrisma:
    get_rate_limiter().reset()
    return InMemoryPrisma()


@pytest_asyncio.fixture
async def client(fake_db: InMemoryPrisma):
    app = create_app(manage_db_lifecycle=False)
    app.dependency_overrides[get_db] = lambda: fake_db
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac


def auth_headers(token: str, clinic_id: str | None = None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {token}"}
    if clinic_id:
        headers["X-Clinic-Id"] = clinic_id
    return headers
