"""Cadastro e gestão de especialidades médicas por clínica (RN-00, RN-03, RN-11)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.audit import record_audit
from app.core.database import get_db
from app.core.security import (
    ClinicContext,
    get_clinic_context,
    require_roles,
    utc_now,
)
from app.core.specialties_defaults import (
    normalize_specialty_name,
    seed_default_specialties_for_clinic,
)
from app.schemas.specialty import (
    SpecialtyCreateRequest,
    SpecialtyResponse,
    SpecialtyUpdateRequest,
)

router = APIRouter(prefix="/specialties", tags=["Especialidades"])


def _to_specialty_response(spec: Any, doctors_count: int = 0) -> SpecialtyResponse:
    return SpecialtyResponse(
        id=spec.id,
        clinic_id=spec.clinicId,
        name=spec.name,
        is_active=spec.isActive,
        deactivated_at=spec.deactivatedAt,
        doctors_count=doctors_count,
        created_at=spec.createdAt,
    )


async def _doctor_counts_by_specialty(db: Any, clinic_id: str) -> dict[str, int]:
    links = await db.clinicdoctor.find_many(
        where={"clinicId": clinic_id, "isActive": True},
        include={"doctor": True},
    )
    counts: dict[str, int] = {}
    for link in links:
        if not link.doctor or not link.doctor.isActive:
            continue
        norm = normalize_specialty_name(link.doctor.specialty)
        counts[norm] = counts.get(norm, 0) + 1
    return counts


@router.get(
    "",
    response_model=list[SpecialtyResponse],
    summary="Listar especialidades da clínica ativa com contagem de médicos",
)
async def list_specialties(
    include_inactive: bool = Query(default=False),
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> list[SpecialtyResponse]:
    # Garante especialidades padrão caso a clínica ainda não tenha sido populada
    total_existing = await db.specialty.count(where={"clinicId": ctx.clinic_id})
    if total_existing == 0:
        await seed_default_specialties_for_clinic(db, ctx.clinic_id)

    where: dict[str, Any] = {"clinicId": ctx.clinic_id}
    if not include_inactive:
        where["isActive"] = True

    items = await db.specialty.find_many(where=where, order={"name": "asc"})
    counts = await _doctor_counts_by_specialty(db, ctx.clinic_id)

    # Ordenação alfabética pt-BR insensível a maiúsculas/acentos
    items_sorted = sorted(items, key=lambda s: normalize_specialty_name(s.name))
    return [
        _to_specialty_response(item, counts.get(item.nameNormalized, 0))
        for item in items_sorted
    ]


@router.post(
    "",
    response_model=SpecialtyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Cadastrar nova especialidade na clínica ativa (Gestor)",
)
async def create_specialty(
    payload: SpecialtyCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> SpecialtyResponse:
    cleaned_name = " ".join(payload.name.strip().split())
    norm = normalize_specialty_name(cleaned_name)

    existing = await db.specialty.find_first(
        where={"clinicId": ctx.clinic_id, "nameNormalized": norm}
    )
    if existing:
        if existing.isActive:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A especialidade '{existing.name}' já está cadastrada nesta clínica.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"A especialidade '{existing.name}' já existe (inativa) nesta clínica. "
                "Ative-a na listagem em vez de duplicar."
            ),
        )

    created = await db.specialty.create(
        data={
            "clinicId": ctx.clinic_id,
            "name": cleaned_name,
            "nameNormalized": norm,
        }
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="SPECIALTY",
        entity_id=created.id,
        metadata={"name": created.name},
    )
    counts = await _doctor_counts_by_specialty(db, ctx.clinic_id)
    return _to_specialty_response(created, counts.get(created.nameNormalized, 0))


@router.patch(
    "/{specialty_id}",
    response_model=SpecialtyResponse,
    summary="Editar nome ou reativar/inativar especialidade (Gestor)",
)
async def update_specialty(
    specialty_id: str,
    payload: SpecialtyUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> SpecialtyResponse:
    spec = await db.specialty.find_first(
        where={"id": specialty_id, "clinicId": ctx.clinic_id}
    )
    if not spec:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Especialidade não encontrada nesta clínica.",
        )

    data: dict[str, Any] = {}
    if payload.name is not None:
        cleaned_name = " ".join(payload.name.strip().split())
        norm = normalize_specialty_name(cleaned_name)
        if norm != spec.nameNormalized:
            clash = await db.specialty.find_first(
                where={"clinicId": ctx.clinic_id, "nameNormalized": norm}
            )
            if clash and clash.id != spec.id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Já existe outra especialidade cadastrada como '{clash.name}'.",
                )
        data["name"] = cleaned_name
        data["nameNormalized"] = norm

    if payload.is_active is not None:
        data["isActive"] = payload.is_active
        data["deactivatedAt"] = None if payload.is_active else utc_now()

    updated = await db.specialty.update(where={"id": spec.id}, data=data) if data else spec
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE" if payload.is_active is False else "UPDATE",
        entity_type="SPECIALTY",
        entity_id=spec.id,
        metadata={"fields": list(data.keys())},
    )
    counts = await _doctor_counts_by_specialty(db, ctx.clinic_id)
    return _to_specialty_response(updated, counts.get(updated.nameNormalized, 0))


async def _deactivate_specialty_impl(
    specialty_id: str, ctx: ClinicContext, db: Any
) -> SpecialtyResponse:
    spec = await db.specialty.find_first(
        where={"id": specialty_id, "clinicId": ctx.clinic_id}
    )
    if not spec:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Especialidade não encontrada nesta clínica.",
        )
    updated = await db.specialty.update(
        where={"id": spec.id},
        data={"isActive": False, "deactivatedAt": utc_now()},
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE",
        entity_type="SPECIALTY",
        entity_id=spec.id,
        metadata={"physical_delete_blocked": True},
    )
    counts = await _doctor_counts_by_specialty(db, ctx.clinic_id)
    return _to_specialty_response(updated, counts.get(updated.nameNormalized, 0))


@router.post(
    "/{specialty_id}/deactivate",
    response_model=SpecialtyResponse,
    summary="Inativar especialidade (RN-03: sem exclusão física)",
)
async def deactivate_specialty(
    specialty_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> SpecialtyResponse:
    return await _deactivate_specialty_impl(specialty_id, ctx, db)


@router.delete(
    "/{specialty_id}",
    response_model=SpecialtyResponse,
    summary="Inativar especialidade (RN-03: sem exclusão física)",
)
async def delete_specialty_as_inactivate(
    specialty_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR")),
    db: Any = Depends(get_db),
) -> SpecialtyResponse:
    return await _deactivate_specialty_impl(specialty_id, ctx, db)
