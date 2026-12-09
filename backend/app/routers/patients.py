"""Cadastro de pacientes com detecção de duplicidade por CPF na clínica e inativação (RN-30 a RN-32)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.audit import record_audit
from app.core.crypto import (
    blind_index_cpf,
    decrypt_text,
    encrypt_text,
    format_cpf,
    mask_cpf,
)
from app.core.database import get_db
from app.core.security import ClinicContext, get_clinic_context, require_roles, utc_now
from app.core.validators import normalize_cpf, validate_cpf
from app.schemas.patient import (
    DuplicateCheckResponse,
    PatientCreateRequest,
    PatientResponse,
    PatientUpdateRequest,
)

router = APIRouter(prefix="/patients", tags=["Pacientes"])


def _to_patient_response(patient: Any) -> PatientResponse:
    cpf_plain = decrypt_text(patient.cpfEncrypted)
    birth_date = patient.birthDate.date() if isinstance(patient.birthDate, datetime) else patient.birthDate
    return PatientResponse(
        id=patient.id,
        clinic_id=patient.clinicId,
        name=patient.name,
        cpf=format_cpf(cpf_plain),
        cpf_masked=mask_cpf(cpf_plain),
        birth_date=birth_date,
        phone=patient.phone,
        email=patient.email,
        is_active=patient.isActive,
        deactivated_at=patient.deactivatedAt,
        created_at=patient.createdAt,
    )


@router.get(
    "/check-duplicate",
    response_model=DuplicateCheckResponse,
    summary="Verificar duplicidade de CPF dentro da clínica antes de salvar (RN-31)",
)
async def check_patient_duplicate(
    cpf: str = Query(..., min_length=11, max_length=14),
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> DuplicateCheckResponse:
    try:
        normalized = validate_cpf(cpf)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    cpf_hash = blind_index_cpf(ctx.clinic_id, normalized)
    existing = await db.patient.find_first(
        where={"clinicId": ctx.clinic_id, "cpfHash": cpf_hash}
    )
    if existing:
        return DuplicateCheckResponse(
            duplicate=True,
            existing_patient=_to_patient_response(existing),
        )
    return DuplicateCheckResponse(duplicate=False, existing_patient=None)


@router.get(
    "",
    response_model=list[PatientResponse],
    summary="Listar pacientes da clínica ativa (RN-00)",
)
async def list_patients(
    q: str | None = Query(default=None, description="Busca por nome, telefone ou CPF"),
    include_inactive: bool = Query(default=False),
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> list[PatientResponse]:
    where: dict[str, Any] = {"clinicId": ctx.clinic_id}
    if not include_inactive:
        where["isActive"] = True

    patients = await db.patient.find_many(
        where=where,
        order={"name": "asc"},
    )
    responses = [_to_patient_response(p) for p in patients]

    if q and q.strip():
        needle = q.strip().lower()
        needle_digits = normalize_cpf(needle)
        filtered: list[PatientResponse] = []
        for item in responses:
            cpf_digits = normalize_cpf(item.cpf)
            phone_digits = normalize_cpf(item.phone)
            if (
                needle in item.name.lower()
                or (item.email and needle in item.email.lower())
                or (needle_digits and (needle_digits in cpf_digits or needle_digits in phone_digits))
            ):
                filtered.append(item)
        return filtered
    return responses


@router.get(
    "/{patient_id}",
    response_model=PatientResponse,
    summary="Consultar cadastro de um paciente da clínica ativa",
)
async def get_patient(
    patient_id: str,
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> PatientResponse:
    patient = await db.patient.find_first(
        where={"id": patient_id, "clinicId": ctx.clinic_id}
    )
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paciente não encontrado nesta clínica.",
        )
    return _to_patient_response(patient)


@router.post(
    "",
    response_model=PatientResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Cadastrar paciente com bloqueio de duplicidade por CPF na clínica (RN-30, RN-31)",
)
async def create_patient(
    payload: PatientCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    cpf_hash = blind_index_cpf(ctx.clinic_id, payload.cpf)
    existing = await db.patient.find_first(
        where={"clinicId": ctx.clinic_id, "cpfHash": cpf_hash}
    )
    if existing:
        existing_dto = _to_patient_response(existing)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "Já existe um paciente cadastrado com este CPF nesta clínica.",
                "existing_patient": existing_dto.model_dump(mode="json"),
            },
        )

    birth_dt = (
        datetime(
            payload.birth_date.year,
            payload.birth_date.month,
            payload.birth_date.day,
            tzinfo=timezone.utc,
        )
        if payload.birth_date
        else None
    )

    patient = await db.patient.create(
        data={
            "clinicId": ctx.clinic_id,
            "name": payload.name.strip(),
            "cpfEncrypted": encrypt_text(payload.cpf),
            "cpfHash": cpf_hash,
            "cpfLast4": payload.cpf[-4:],
            "birthDate": birth_dt,
            "phone": payload.phone,
            "email": payload.email.strip().lower() if payload.email else None,
        }
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="PATIENT",
        entity_id=patient.id,
    )
    return _to_patient_response(patient)


@router.patch(
    "/{patient_id}",
    response_model=PatientResponse,
    summary="Atualizar dados cadastrais do paciente",
)
async def update_patient(
    patient_id: str,
    payload: PatientUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    patient = await db.patient.find_first(
        where={"id": patient_id, "clinicId": ctx.clinic_id}
    )
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paciente não encontrado nesta clínica.",
        )

    data: dict[str, Any] = {}
    if payload.name is not None:
        data["name"] = payload.name.strip()
    if payload.cpf is not None:
        new_hash = blind_index_cpf(ctx.clinic_id, payload.cpf)
        if new_hash != patient.cpfHash:
            clash = await db.patient.find_first(
                where={"clinicId": ctx.clinic_id, "cpfHash": new_hash}
            )
            if clash and clash.id != patient.id:
                existing_dto = _to_patient_response(clash)
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "message": "Já existe outro paciente com este CPF nesta clínica.",
                        "existing_patient": existing_dto.model_dump(mode="json"),
                    },
                )
            data["cpfEncrypted"] = encrypt_text(payload.cpf)
            data["cpfHash"] = new_hash
            data["cpfLast4"] = payload.cpf[-4:]
    if payload.birth_date is not None:
        data["birthDate"] = datetime(
            payload.birth_date.year,
            payload.birth_date.month,
            payload.birth_date.day,
            tzinfo=timezone.utc,
        )
    if payload.phone is not None:
        data["phone"] = payload.phone
    if payload.email is not None:
        data["email"] = payload.email.strip().lower()
    if payload.is_active is not None:
        data["isActive"] = payload.is_active
        data["deactivatedAt"] = None if payload.is_active else utc_now()

    updated = await db.patient.update(where={"id": patient.id}, data=data) if data else patient
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="PATIENT",
        entity_id=patient.id,
    )
    return _to_patient_response(updated)


async def _deactivate_patient_impl(
    patient_id: str,
    ctx: ClinicContext,
    db: Any,
) -> PatientResponse:
    """RN-03 e RN-32: paciente nunca é excluído fisicamente; apenas inativado."""
    patient = await db.patient.find_first(
        where={"id": patient_id, "clinicId": ctx.clinic_id}
    )
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paciente não encontrado nesta clínica.",
        )

    appointments_count = await db.appointment.count(
        where={"patientId": patient.id, "clinicId": ctx.clinic_id}
    )
    updated = await db.patient.update(
        where={"id": patient.id},
        data={"isActive": False, "deactivatedAt": utc_now()},
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE",
        entity_type="PATIENT",
        entity_id=patient.id,
        metadata={
            "appointments_count": appointments_count,
            "physical_delete_blocked": True,
        },
    )
    return _to_patient_response(updated)


@router.post(
    "/{patient_id}/deactivate",
    response_model=PatientResponse,
    summary="Inativar paciente (RN-32: nunca exclui fisicamente)",
)
async def deactivate_patient(
    patient_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    return await _deactivate_patient_impl(patient_id, ctx, db)


@router.delete(
    "/{patient_id}",
    response_model=PatientResponse,
    summary="Inativar paciente (RN-32/RN-03: preserva histórico sem exclusão física)",
)
async def delete_patient_as_inactivate(
    patient_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    return await _deactivate_patient_impl(patient_id, ctx, db)
