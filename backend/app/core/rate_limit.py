"""Limitador de requisições (sliding-window) para proteção contra força bruta e enumeração."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from typing import Callable

from fastapi import HTTPException, Request, status

from app.core.config import get_settings


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, *, limit: int, window_seconds: int) -> int | None:
        """Retorna None se permitido, ou segundos para Retry-After se excedido."""
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            dq = self._buckets[key]
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= limit:
                retry_after = max(1, int(window_seconds - (now - dq[0])) + 1)
                return retry_after
            dq.append(now)
        return None

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


_limiter = SlidingWindowRateLimiter()


def get_rate_limiter() -> SlidingWindowRateLimiter:
    return _limiter


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(
    bucket: str,
    *,
    limit: int,
    window_seconds: int = 60,
) -> Callable[[Request], None]:
    """Dependência FastAPI que aplica limite de requisições por IP + bucket."""

    def _dependency(request: Request) -> None:
        if not get_settings().rate_limit_enabled:
            return
        ip = _client_ip(request)
        retry_after = _limiter.check(
            f"{bucket}:{ip}", limit=limit, window_seconds=window_seconds
        )
        if retry_after is not None:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Muitas tentativas em curto intervalo. Aguarde alguns instantes e tente novamente.",
                headers={"Retry-After": str(retry_after)},
            )

    return _dependency
