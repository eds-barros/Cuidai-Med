"""Cadastro e gestão de procedimentos e exames por clínica (RN-00, RN-03, RN-11)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.audit import record_audit
from app.core.database import get_db
from app.core.procedures_defaults import (
    normalize_procedure_name,
    seed_default_procedures_for_clinic,
)
from app.core.security import (
    ClinicContext,
    get_clinic_context,
    require_roles,
    utc_now,
)
from app.schemas.procedure import (
    ProcedureCreateRequest,
    ProcedureResponse,
    ProcedureUpdateRequest,
)

router = APIRouter(prefix="/procedures", tags=["Procedimentos e Exames"])


def _to_procedure_response(proc: Any) -> ProcedureResponse:
    return ProcedureResponse(
        id=proc.id,
        clinic_id=proc.clinicId,
        name=proc.name,
        category=str(proc.category),
        default_duration_minutes=proc.defaultDurationMinutes,
        preparation_notes=proc.preparationNotes,
        is_active=proc.isActive,
        deactivated_at=proc.deactivatedAt,
        created_at=proc.createdAt,
    )


@router.get(
    "",
    response_model=list[ProcedureResponse],
    summary="Listar procedimentos e exames da clínica ativa",
)
async def list_procedures(
    include_inactive: bool = Query(default=False),
    category: str | None = Query(default=None),
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> list[ProcedureResponse]:
    total = await db.procedure.count(where={"clinicId": ctx.clinic_id})
    if total == 0:
        await seed_default_procedures_for_clinic(db, ctx.clinic_id)

    where: dict[str, Any] = {"clinicId": ctx.clinic_id}
    if not include_inactive:
        where["isActive"] = True
    if category:
        where["category"] = category

    items = await db.procedure.find_many(where=where, order={"name": "asc"})
    items_sorted = sorted(items, key=lambda p: normalize_procedure_name(p.name))
    return [_to_procedure_response(item) for item in items_sorted]


@router.post(
    "",
    response_model=ProcedureResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Cadastrar novo procedimento ou exame na clínica (Gestor)",
)
async def create_procedure(
    payload: ProcedureCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ProcedureResponse:
    cleaned_name = " ".join(payload.name.strip().split())
    norm = normalize_procedure_name(cleaned_name)

    existing = await db.procedure.find_first(
        where={"clinicId": ctx.clinic_id, "nameNormalized": norm}
    )
    if existing:
        if existing.isActive:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"O procedimento '{existing.name}' já está cadastrado nesta clínica.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"O procedimento '{existing.name}' já existe (inativo) nesta clínica. "
                "Reative-o na listagem em vez de duplicar."
            ),
        )

    created = await db.procedure.create(
        data={
            "clinicId": ctx.clinic_id,
            "name": cleaned_name,
            "nameNormalized": norm,
            "category": payload.category,
            "defaultDurationMinutes": payload.default_duration_minutes,
            "preparationNotes": (
                payload.preparation_notes.strip()
                if payload.preparation_notes and payload.preparation_notes.strip()
                else None
            ),
        }
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="PROCEDURE",
        entity_id=created.id,
        metadata={"name": created.name, "category": payload.category},
    )
    return _to_procedure_response(created)


@router.patch(
    "/{procedure_id}",
    response_model=ProcedureResponse,
    summary="Editar ou reativar/inativar procedimento/exame (Gestor)",
)
async def update_procedure(
    procedure_id: str,
    payload: ProcedureUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ProcedureResponse:
    proc = await db.procedure.find_first(
        where={"id": procedure_id, "clinicId": ctx.clinic_id}
    )
    if not proc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Procedimento não encontrado nesta clínica.",
        )

    data: dict[str, Any] = {}
    if payload.name is not None:
        cleaned_name = " ".join(payload.name.strip().split())
        norm = normalize_procedure_name(cleaned_name)
        if norm != proc.nameNormalized:
            clash = await db.procedure.find_first(
                where={"clinicId": ctx.clinic_id, "nameNormalized": norm}
            )
            if clash and clash.id != proc.id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Já existe outro procedimento cadastrado como '{clash.name}'.",
                )
        data["name"] = cleaned_name
        data["nameNormalized"] = norm

    if payload.category is not None:
        data["category"] = payload.category
    if payload.default_duration_minutes is not None:
        data["defaultDurationMinutes"] = payload.default_duration_minutes
    if payload.preparation_notes is not None:
        data["preparationNotes"] = payload.preparation_notes.strip() or None
    if payload.is_active is not None:
        data["isActive"] = payload.is_active
        data["deactivatedAt"] = None if payload.is_active else utc_now()

    updated = await db.procedure.update(where={"id": proc.id}, data=data) if data else proc
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE" if payload.is_active is False else "UPDATE",
        entity_type="PROCEDURE",
        entity_id=proc.id,
        metadata={"fields": list(data.keys())},
    )
    return _to_procedure_response(updated)


async def _deactivate_procedure_impl(
    procedure_id: str, ctx: ClinicContext, db: Any
) -> ProcedureResponse:
    proc = await db.procedure.find_first(
        where={"id": procedure_id, "clinicId": ctx.clinic_id}
    )
    if not proc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Procedimento não encontrado nesta clínica.",
        )
    updated = await db.procedure.update(
        where={"id": proc.id},
        data={"isActive": False, "deactivatedAt": utc_now()},
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE",
        entity_type="PROCEDURE",
        entity_id=proc.id,
        metadata={"physical_delete_blocked": True},
    )
    return _to_procedure_response(updated)


@router.post(
    "/{procedure_id}/deactivate",
    response_model=ProcedureResponse,
    summary="Inativar procedimento/exame (RN-03: sem exclusão física)",
)
async def deactivate_procedure(
    procedure_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ProcedureResponse:
    return await _deactivate_procedure_impl(procedure_id, ctx, db)


@router.delete(
    "/{procedure_id}",
    response_model=ProcedureResponse,
    summary="Inativar procedimento/exame (RN-03: sem exclusão física)",
)
async def delete_procedure_as_inactivate(
    procedure_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> ProcedureResponse:
    return await _deactivate_procedure_impl(procedure_id, ctx, db)
