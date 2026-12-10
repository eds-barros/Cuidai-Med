"""Cadastro de pacientes com detecção de duplicidade por CPF na clínica, múltiplos endereços e inativação (RN-30 a RN-32)."""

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
from app.core.validators import compute_age_years, normalize_cpf, validate_cpf
from app.schemas.patient import (
    ADDRESS_TYPE_DEFAULT_LABELS,
    DuplicateCheckResponse,
    PatientAddressInput,
    PatientAddressResponse,
    PatientAddressUpdateRequest,
    PatientCreateRequest,
    PatientResponse,
    PatientUpdateRequest,
)

router = APIRouter(prefix="/patients", tags=["Pacientes"])

_PATIENT_INCLUDE = {"addresses": True}


def _to_address_response(addr: Any) -> PatientAddressResponse:
    return PatientAddressResponse(
        id=addr.id,
        address_type=str(addr.addressType),
        label=addr.label,
        zip_code=addr.zipCode,
        street=addr.street,
        number=addr.number,
        complement=addr.complement,
        neighborhood=addr.neighborhood,
        city=addr.city,
        state=addr.state,
        is_primary=bool(addr.isPrimary),
    )


def _to_patient_response(patient: Any) -> PatientResponse:
    cpf_plain = decrypt_text(patient.cpfEncrypted)
    birth_date = (
        patient.birthDate.date()
        if isinstance(patient.birthDate, datetime)
        else patient.birthDate
    )
    raw_addresses = getattr(patient, "addresses", None) or []
    sorted_addresses = sorted(
        raw_addresses,
        key=lambda a: (not bool(a.isPrimary), getattr(a, "createdAt", datetime.min)),
    )
    return PatientResponse(
        id=patient.id,
        clinic_id=patient.clinicId,
        name=patient.name,
        cpf=format_cpf(cpf_plain),
        cpf_masked=mask_cpf(cpf_plain),
        birth_date=birth_date,
        age_years=compute_age_years(birth_date),
        phone=patient.phone,
        email=patient.email,
        addresses=[_to_address_response(a) for a in sorted_addresses],
        is_active=patient.isActive,
        deactivated_at=patient.deactivatedAt,
        created_at=patient.createdAt,
    )


def _build_address_data(
    *,
    clinic_id: str,
    patient_id: str,
    item: PatientAddressInput,
    is_primary: bool,
) -> dict[str, Any]:
    label = (
        item.label.strip()
        if item.label and item.label.strip()
        else ADDRESS_TYPE_DEFAULT_LABELS.get(item.address_type, "Residencial")
    )
    return {
        "clinicId": clinic_id,
        "patientId": patient_id,
        "addressType": item.address_type,
        "label": label,
        "zipCode": item.zip_code,
        "street": item.street.strip(),
        "number": item.number.strip() if item.number and item.number.strip() else None,
        "complement": (
            item.complement.strip()
            if item.complement and item.complement.strip()
            else None
        ),
        "neighborhood": (
            item.neighborhood.strip()
            if item.neighborhood and item.neighborhood.strip()
            else None
        ),
        "city": item.city.strip(),
        "state": item.state,
        "isPrimary": is_primary,
    }


async def _replace_patient_addresses(
    db: Any,
    *,
    clinic_id: str,
    patient_id: str,
    addresses: list[PatientAddressInput],
) -> None:
    await db.patientaddress.delete_many(
        where={"clinicId": clinic_id, "patientId": patient_id}
    )
    if not addresses:
        return
    primary_idx = next((i for i, a in enumerate(addresses) if a.is_primary), 0)
    for idx, item in enumerate(addresses):
        await db.patientaddress.create(
            data=_build_address_data(
                clinic_id=clinic_id,
                patient_id=patient_id,
                item=item,
                is_primary=(idx == primary_idx),
            )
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
        where={"clinicId": ctx.clinic_id, "cpfHash": cpf_hash},
        include=_PATIENT_INCLUDE,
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
        include=_PATIENT_INCLUDE,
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
            addr_match = any(
                needle in a.street.lower()
                or needle in a.city.lower()
                or (a.neighborhood and needle in a.neighborhood.lower())
                for a in item.addresses
            )
            if (
                needle in item.name.lower()
                or (item.email and needle in item.email.lower())
                or addr_match
                or (
                    needle_digits
                    and (needle_digits in cpf_digits or needle_digits in phone_digits)
                )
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
        where={"id": patient_id, "clinicId": ctx.clinic_id},
        include=_PATIENT_INCLUDE,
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
    summary="Cadastrar paciente com múltiplos endereços e bloqueio de duplicidade por CPF (RN-30, RN-31)",
)
async def create_patient(
    payload: PatientCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    cpf_hash = blind_index_cpf(ctx.clinic_id, payload.cpf)
    existing = await db.patient.find_first(
        where={"clinicId": ctx.clinic_id, "cpfHash": cpf_hash},
        include=_PATIENT_INCLUDE,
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

    if payload.addresses:
        await _replace_patient_addresses(
            db,
            clinic_id=ctx.clinic_id,
            patient_id=patient.id,
            addresses=payload.addresses,
        )

    loaded = await db.patient.find_first(
        where={"id": patient.id, "clinicId": ctx.clinic_id},
        include=_PATIENT_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="PATIENT",
        entity_id=patient.id,
        metadata={"addresses_count": len(payload.addresses)},
    )
    return _to_patient_response(loaded or patient)


@router.patch(
    "/{patient_id}",
    response_model=PatientResponse,
    summary="Atualizar dados cadastrais e endereços do paciente",
)
async def update_patient(
    patient_id: str,
    payload: PatientUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    patient = await db.patient.find_first(
        where={"id": patient_id, "clinicId": ctx.clinic_id},
        include=_PATIENT_INCLUDE,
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
                where={"clinicId": ctx.clinic_id, "cpfHash": new_hash},
                include=_PATIENT_INCLUDE,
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
        if ctx.role not in ("GESTOR", "SECRETARIA"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Somente Gestor ou Secretária podem ativar ou inativar o cadastro do paciente.",
            )
        data["isActive"] = payload.is_active
        data["deactivatedAt"] = None if payload.is_active else utc_now()

    if data:
        await db.patient.update(where={"id": patient.id}, data=data)

    if payload.addresses is not None:
        await _replace_patient_addresses(
            db,
            clinic_id=ctx.clinic_id,
            patient_id=patient.id,
            addresses=payload.addresses,
        )

    loaded = await db.patient.find_first(
        where={"id": patient.id, "clinicId": ctx.clinic_id},
        include=_PATIENT_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="PATIENT",
        entity_id=patient.id,
    )
    return _to_patient_response(loaded or patient)


@router.post(
    "/{patient_id}/addresses",
    response_model=PatientResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Adicionar endereço ao paciente (residencial, trabalho, correspondência etc.)",
)
async def add_patient_address(
    patient_id: str,
    payload: PatientAddressInput,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    patient = await db.patient.find_first(
        where={"id": patient_id, "clinicId": ctx.clinic_id},
        include=_PATIENT_INCLUDE,
    )
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paciente não encontrado nesta clínica.",
        )

    existing_addresses = getattr(patient, "addresses", None) or []
    make_primary = payload.is_primary or len(existing_addresses) == 0
    if make_primary and existing_addresses:
        await db.patientaddress.update_many(
            where={"clinicId": ctx.clinic_id, "patientId": patient.id},
            data={"isPrimary": False},
        )

    await db.patientaddress.create(
        data=_build_address_data(
            clinic_id=ctx.clinic_id,
            patient_id=patient.id,
            item=payload,
            is_primary=make_primary,
        )
    )

    loaded = await db.patient.find_first(
        where={"id": patient.id, "clinicId": ctx.clinic_id},
        include=_PATIENT_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="PATIENT",
        entity_id=patient.id,
        metadata={"event": "address_added", "address_type": payload.address_type},
    )
    return _to_patient_response(loaded)


@router.patch(
    "/{patient_id}/addresses/{address_id}",
    response_model=PatientResponse,
    summary="Atualizar um endereço específico do paciente",
)
async def update_patient_address(
    patient_id: str,
    address_id: str,
    payload: PatientAddressUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    addr = await db.patientaddress.find_first(
        where={"id": address_id, "patientId": patient_id, "clinicId": ctx.clinic_id}
    )
    if not addr:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Endereço não encontrado para este paciente nesta clínica.",
        )

    data: dict[str, Any] = {}
    if payload.address_type is not None:
        data["addressType"] = payload.address_type
    if payload.label is not None:
        data["label"] = (
            payload.label.strip()
            if payload.label.strip()
            else ADDRESS_TYPE_DEFAULT_LABELS.get(
                payload.address_type or str(addr.addressType), "Residencial"
            )
        )
    if payload.zip_code is not None:
        data["zipCode"] = payload.zip_code
    if payload.street is not None:
        data["street"] = payload.street.strip()
    if payload.number is not None:
        data["number"] = payload.number.strip() or None
    if payload.complement is not None:
        data["complement"] = payload.complement.strip() or None
    if payload.neighborhood is not None:
        data["neighborhood"] = payload.neighborhood.strip() or None
    if payload.city is not None:
        data["city"] = payload.city.strip()
    if payload.state is not None:
        data["state"] = payload.state
    if payload.is_primary is True:
        await db.patientaddress.update_many(
            where={"clinicId": ctx.clinic_id, "patientId": patient_id},
            data={"isPrimary": False},
        )
        data["isPrimary"] = True
    elif payload.is_primary is False:
        data["isPrimary"] = False

    if data:
        await db.patientaddress.update(where={"id": addr.id}, data=data)

    loaded = await db.patient.find_first(
        where={"id": patient_id, "clinicId": ctx.clinic_id},
        include=_PATIENT_INCLUDE,
    )
    return _to_patient_response(loaded)


@router.delete(
    "/{patient_id}/addresses/{address_id}",
    response_model=PatientResponse,
    summary="Remover um endereço do cadastro do paciente",
)
async def delete_patient_address(
    patient_id: str,
    address_id: str,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> PatientResponse:
    addr = await db.patientaddress.find_first(
        where={"id": address_id, "patientId": patient_id, "clinicId": ctx.clinic_id}
    )
    if not addr:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Endereço não encontrado para este paciente nesta clínica.",
        )

    was_primary = bool(addr.isPrimary)
    await db.patientaddress.delete(where={"id": addr.id})

    if was_primary:
        remaining = await db.patientaddress.find_many(
            where={"clinicId": ctx.clinic_id, "patientId": patient_id},
            order={"createdAt": "asc"},
        )
        if remaining:
            await db.patientaddress.update(
                where={"id": remaining[0].id}, data={"isPrimary": True}
            )

    loaded = await db.patient.find_first(
        where={"id": patient_id, "clinicId": ctx.clinic_id},
        include=_PATIENT_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="PATIENT",
        entity_id=patient_id,
        metadata={"event": "address_removed", "address_id": address_id},
    )
    return _to_patient_response(loaded)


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
        include=_PATIENT_INCLUDE,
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
