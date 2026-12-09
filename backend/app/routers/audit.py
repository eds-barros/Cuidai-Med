"""Consulta de registros de auditoria da clínica (RN-01, RN-00)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query

from app.core.database import get_db
from app.core.security import ClinicContext, require_roles
from app.schemas.auth import AuditLogResponse

router = APIRouter(prefix="/audit-logs", tags=["Auditoria"])


@router.get(
    "",
    response_model=list[AuditLogResponse],
    summary="Listar logs de auditoria da clínica ativa (Gestor)",
)
async def list_audit_logs(
    entity_type: str | None = Query(default=None),
    entity_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> list[AuditLogResponse]:
    where: dict[str, Any] = {"clinicId": ctx.clinic_id}
    if entity_type:
        where["entityType"] = entity_type
    if entity_id:
        where["entityId"] = entity_id

    logs = await db.auditlog.find_many(
        where=where,
        include={"user": True},
        order={"createdAt": "desc"},
        take=limit,
    )
    return [
        AuditLogResponse(
            id=log.id,
            clinic_id=log.clinicId,
            user_id=log.userId,
            user_name=log.user.name if getattr(log, "user", None) else None,
            action=str(log.action),
            entity_type=str(log.entityType),
            entity_id=log.entityId,
            metadata=log.metadata if isinstance(log.metadata, dict) else None,
            created_at=log.createdAt,
        )
        for log in logs
    ]
