"""Registro de auditoria obrigatório (RN-01)."""

from __future__ import annotations

from typing import Any

try:
    from prisma import Json as PrismaJson
except Exception:  # pragma: no cover - fallback antes do prisma generate
    def PrismaJson(value: Any) -> Any:  # type: ignore[misc]
        return value


async def record_audit(
    db: Any,
    *,
    clinic_id: str,
    user_id: str | None,
    action: str,
    entity_type: str,
    entity_id: str,
    metadata: dict[str, Any] | None = None,
) -> Any:
    data: dict[str, Any] = {
        "clinicId": clinic_id,
        "userId": user_id,
        "action": action,
        "entityType": entity_type,
        "entityId": entity_id,
    }
    if metadata is not None:
        data["metadata"] = PrismaJson(metadata)
    return await db.auditlog.create(data=data)
