"""Receita digital assinada com adaptador ICP-Brasil isolado e verificação pública (RN-50 a RN-55)."""

from __future__ import annotations

import hashlib
import json
import secrets
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.crypto import decrypt_json, decrypt_text, encrypt_json, mask_cpf
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.security import (
    ClinicContext,
    ensure_utc,
    get_clinic_context,
    get_current_doctor_in_clinic,
    utc_now,
)
from app.core.validators import compute_age_years
from app.schemas.prescription import (
    PrescriptionCorrectRequest,
    PrescriptionCreateRequest,
    PrescriptionItem,
    PrescriptionResponse,
    PrescriptionUpdateRequest,
    PublicPrescriptionVerificationResponse,
)
from app.services.signature.base import SignatureRequest
from app.services.signature.factory import get_signature_provider

router = APIRouter(prefix="/prescriptions", tags=["Receita Digital"])
public_router = APIRouter(prefix="/public/prescriptions", tags=["Verificação Pública de Receita"])


def _compute_canonical_hash(
    *,
    prescription_id: str,
    doctor_name: str,
    doctor_crm: str,
    doctor_crm_uf: str,
    patient_name: str,
    patient_cpf_masked: str,
    issued_at: datetime,
    items: list[dict[str, Any]],
) -> str:
    canonical = {
        "prescription_id": prescription_id,
        "doctor_name": doctor_name,
        "doctor_crm": doctor_crm,
        "doctor_crm_uf": doctor_crm_uf,
        "patient_name": patient_name,
        "patient_cpf_masked": patient_cpf_masked,
        "issued_at": ensure_utc(issued_at).isoformat(),
        "items": items,
    }
    encoded = json.dumps(canonical, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _generate_verification_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    parts = ["".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(3)]
    return f"CM-{'-'.join(parts)}"


def _build_verification_url(code: str | None) -> str | None:
    if not code:
        return None
    base = get_settings().next_public_app_url.rstrip("/")
    return f"{base}/verificar-receita/{code}"


_PRESCRIPTION_INCLUDE: dict[str, bool] = {
    "supersededBy": True,
    "clinic": True,
    "doctor": True,
    "patient": True,
}


def _to_prescription_response(
    prescription: Any,
    *,
    include_items: bool = True,
) -> PrescriptionResponse:
    items_raw = decrypt_json(prescription.itemsEncrypted) if include_items else []
    items = [PrescriptionItem(**item) for item in items_raw]
    superseded_by = getattr(prescription, "supersededBy", None)
    clinic = getattr(prescription, "clinic", None)
    doctor = getattr(prescription, "doctor", None)
    patient = getattr(prescription, "patient", None)
    birth_raw = getattr(patient, "birthDate", None) if patient else None
    patient_birth_date = (
        birth_raw.date() if isinstance(birth_raw, datetime) else birth_raw
    )

    return PrescriptionResponse(
        id=prescription.id,
        clinic_id=prescription.clinicId,
        clinic_name=clinic.name if clinic else None,
        clinic_phone=clinic.phone if clinic else None,
        appointment_id=prescription.appointmentId,
        doctor_id=prescription.doctorId,
        patient_id=prescription.patientId,
        issued_at=ensure_utc(prescription.issuedAt),
        status=str(prescription.status),
        doctor_name=prescription.doctorNameSnapshot,
        doctor_specialty=doctor.specialty if doctor else None,
        doctor_email=doctor.email if doctor else None,
        doctor_crm=prescription.doctorCrmSnapshot,
        doctor_crm_uf=prescription.doctorCrmUfSnapshot,
        patient_name=prescription.patientNameSnapshot,
        patient_cpf_masked=prescription.patientCpfMaskedSnapshot,
        patient_birth_date=patient_birth_date,
        patient_age_years=compute_age_years(patient_birth_date),
        items=items,
        content_hash=prescription.contentHash,
        verification_code=prescription.verificationCode,
        verification_url=_build_verification_url(prescription.verificationCode),
        signature_provider=prescription.signatureProvider,
        signature_certificate_info=prescription.signatureCertificateInfo,
        signed_at=ensure_utc(prescription.signedAt) if prescription.signedAt else None,
        supersedes_id=prescription.supersedesId,
        superseded_by_id=superseded_by.id if superseded_by else None,
        superseded_by_verification_code=superseded_by.verificationCode if superseded_by else None,
        created_at=ensure_utc(prescription.createdAt),
    )


@router.get(
    "",
    response_model=list[PrescriptionResponse],
    summary="Listar receitas da clínica ativa (RN-00, RN-01)",
)
async def list_prescriptions(
    patient_id: str | None = Query(default=None),
    appointment_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> list[PrescriptionResponse]:
    where: dict[str, Any] = {"clinicId": ctx.clinic_id}
    if patient_id:
        where["patientId"] = patient_id
    if appointment_id:
        where["appointmentId"] = appointment_id
    if status_filter:
        where["status"] = status_filter

    # Secretária só visualiza receitas já assinadas/substituídas (para entrega ao paciente - RN-53)
    if ctx.role == "SECRETARIA":
        if status_filter == "RASCUNHO":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Receitas em rascunho não ficam disponíveis antes da assinatura do médico (RN-53).",
            )
        if not status_filter:
            where["status"] = {"in": ["ASSINADA", "SUBSTITUIDA"]}

    prescriptions = await db.prescription.find_many(
        where=where,
        include=_PRESCRIPTION_INCLUDE,
        order={"issuedAt": "desc"},
    )

    if prescriptions:
        await record_audit(
            db,
            clinic_id=ctx.clinic_id,
            user_id=ctx.user.id,
            action="READ",
            entity_type="PRESCRIPTION",
            entity_id=patient_id or appointment_id or ctx.clinic_id,
            metadata={"event": "list_prescriptions", "count": len(prescriptions)},
        )

    return [_to_prescription_response(p) for p in prescriptions]


@router.get(
    "/{prescription_id}",
    response_model=PrescriptionResponse,
    summary="Consultar receita específica com auditoria (RN-01)",
)
async def get_prescription(
    prescription_id: str,
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> PrescriptionResponse:
    prescription = await db.prescription.find_first(
        where={"id": prescription_id, "clinicId": ctx.clinic_id},
        include=_PRESCRIPTION_INCLUDE,
    )
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receita não encontrada nesta clínica.",
        )

    if ctx.role == "SECRETARIA" and str(prescription.status) == "RASCUNHO":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Receitas em rascunho não ficam disponíveis antes da assinatura do médico (RN-53).",
        )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="PRESCRIPTION",
        entity_id=prescription.id,
    )
    return _to_prescription_response(prescription)


@router.post(
    "",
    response_model=PrescriptionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Criar rascunho de receita vinculada à consulta (RN-12, RN-50, RN-51)",
)
async def create_prescription(
    payload: PrescriptionCreateRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> PrescriptionResponse:
    ctx, doctor = doctor_ctx

    appt = await db.appointment.find_first(
        where={"id": payload.appointment_id, "clinicId": ctx.clinic_id},
        include={"patient": True},
    )
    if not appt or not appt.patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Consulta não encontrada nesta clínica.",
        )

    # RN-51 & RN-12: somente o médico autor vinculado à consulta
    if appt.doctorId != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o médico autor da consulta pode emitir esta receita (RN-51).",
        )

    if str(appt.status) == "CANCELADA":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Não é possível emitir receita para uma consulta cancelada.",
        )

    patient_cpf_plain = decrypt_text(appt.patient.cpfEncrypted)
    items_dicts = [item.model_dump() for item in payload.items]
    issued_at = utc_now()

    prescription = await db.prescription.create(
        data={
            "clinicId": ctx.clinic_id,
            "appointmentId": appt.id,
            "doctorId": doctor.id,
            "patientId": appt.patientId,
            "issuedAt": issued_at,
            "status": "RASCUNHO",
            "doctorNameSnapshot": doctor.name,
            "doctorCrmSnapshot": doctor.crm,
            "doctorCrmUfSnapshot": doctor.crmUf,
            "patientNameSnapshot": appt.patient.name,
            "patientCpfMaskedSnapshot": mask_cpf(patient_cpf_plain),
            "itemsEncrypted": encrypt_json(items_dicts),
        },
        include=_PRESCRIPTION_INCLUDE,
    )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="PRESCRIPTION",
        entity_id=prescription.id,
        metadata={"appointment_id": appt.id, "items_count": len(items_dicts)},
    )
    return _to_prescription_response(prescription)


@router.put(
    "/{prescription_id}",
    response_model=PrescriptionResponse,
    summary="Editar receita em rascunho (RN-54: bloqueado após assinatura)",
)
async def update_prescription_draft(
    prescription_id: str,
    payload: PrescriptionUpdateRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> PrescriptionResponse:
    ctx, doctor = doctor_ctx

    prescription = await db.prescription.find_first(
        where={"id": prescription_id, "clinicId": ctx.clinic_id},
        include=_PRESCRIPTION_INCLUDE,
    )
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receita não encontrada nesta clínica.",
        )
    if prescription.doctorId != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o médico autor pode alterar esta receita.",
        )

    # RN-54: receita assinada é estritamente imutável
    if str(prescription.status) != "RASCUNHO":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Receita assinada é imutável (RN-54). "
                "Para corrigir, emita uma nova receita vinculada (retificação)."
            ),
        )

    items_dicts = [item.model_dump() for item in payload.items]
    updated = await db.prescription.update(
        where={"id": prescription.id},
        data={"itemsEncrypted": encrypt_json(items_dicts)},
        include=_PRESCRIPTION_INCLUDE,
    )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="PRESCRIPTION",
        entity_id=prescription.id,
        metadata={"items_count": len(items_dicts)},
    )
    return _to_prescription_response(updated)


@router.post(
    "/{prescription_id}/sign",
    response_model=PrescriptionResponse,
    summary="Assinar receita via adaptador ICP-Brasil em nuvem (RN-12, RN-52, RN-53)",
)
async def sign_prescription(
    prescription_id: str,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> PrescriptionResponse:
    ctx, doctor = doctor_ctx

    prescription = await db.prescription.find_first(
        where={"id": prescription_id, "clinicId": ctx.clinic_id},
        include=_PRESCRIPTION_INCLUDE,
    )
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receita não encontrada nesta clínica.",
        )
    if prescription.doctorId != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o médico autor pode assinar esta receita (RN-12, RN-51).",
        )
    if str(prescription.status) != "RASCUNHO":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Esta receita já foi assinada.",
        )

    items_dicts = decrypt_json(prescription.itemsEncrypted)
    content_hash = _compute_canonical_hash(
        prescription_id=prescription.id,
        doctor_name=prescription.doctorNameSnapshot,
        doctor_crm=prescription.doctorCrmSnapshot,
        doctor_crm_uf=prescription.doctorCrmUfSnapshot,
        patient_name=prescription.patientNameSnapshot,
        patient_cpf_masked=prescription.patientCpfMaskedSnapshot,
        issued_at=prescription.issuedAt,
        items=items_dicts,
    )

    provider = get_signature_provider()
    sig_result = await provider.sign(
        SignatureRequest(
            prescription_id=prescription.id,
            content_hash=content_hash,
            doctor_name=prescription.doctorNameSnapshot,
            doctor_crm=prescription.doctorCrmSnapshot,
            doctor_crm_uf=prescription.doctorCrmUfSnapshot,
            issued_at=ensure_utc(prescription.issuedAt),
        )
    )

    is_valid = await provider.verify(
        content_hash=content_hash,
        signature_payload=sig_result.signature_payload,
    )
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Falha ao validar a assinatura retornada pelo provedor ICP-Brasil.",
        )

    verification_code = _generate_verification_code()
    updated = await db.prescription.update(
        where={"id": prescription.id},
        data={
            "status": "ASSINADA",
            "contentHash": content_hash,
            "verificationCode": verification_code,
            "signatureProvider": sig_result.provider_name,
            "signatureExternalId": sig_result.external_id,
            "signatureCertificateInfo": sig_result.certificate_info,
            "signaturePayload": sig_result.signature_payload,
            "signedAt": sig_result.signed_at,
        },
        include=_PRESCRIPTION_INCLUDE,
    )

    # RN-54: se esta receita retifica uma anterior, marca a anterior como SUBSTITUIDA (mantendo-a imutável)
    if prescription.supersedesId:
        await db.prescription.update(
            where={"id": prescription.supersedesId},
            data={"status": "SUBSTITUIDA"},
        )
        await record_audit(
            db,
            clinic_id=ctx.clinic_id,
            user_id=ctx.user.id,
            action="SUPERSEDE",
            entity_type="PRESCRIPTION",
            entity_id=prescription.supersedesId,
            metadata={"superseded_by_id": prescription.id},
        )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="SIGN",
        entity_type="PRESCRIPTION",
        entity_id=prescription.id,
        metadata={
            "provider": sig_result.provider_name,
            "external_id": sig_result.external_id,
            "verification_code": verification_code,
        },
    )
    return _to_prescription_response(updated)


@router.post(
    "/{prescription_id}/correct",
    response_model=PrescriptionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Gerar nova receita vinculada para correção de receita assinada (RN-54)",
)
async def correct_signed_prescription(
    prescription_id: str,
    payload: PrescriptionCorrectRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> PrescriptionResponse:
    ctx, doctor = doctor_ctx

    original = await db.prescription.find_first(
        where={"id": prescription_id, "clinicId": ctx.clinic_id},
        include=_PRESCRIPTION_INCLUDE,
    )
    if not original:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receita original não encontrada nesta clínica.",
        )
    if original.doctorId != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o médico autor pode retificar esta receita.",
        )
    if str(original.status) != "ASSINADA":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Somente receitas assinadas ativas podem gerar receita de correção.",
        )
    if getattr(original, "supersededBy", None) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Esta receita já possui uma correção vinculada.",
        )

    items_dicts = [item.model_dump() for item in payload.items]
    correction = await db.prescription.create(
        data={
            "clinicId": ctx.clinic_id,
            "appointmentId": original.appointmentId,
            "doctorId": doctor.id,
            "patientId": original.patientId,
            "issuedAt": utc_now(),
            "status": "RASCUNHO",
            "doctorNameSnapshot": original.doctorNameSnapshot,
            "doctorCrmSnapshot": original.doctorCrmSnapshot,
            "doctorCrmUfSnapshot": original.doctorCrmUfSnapshot,
            "patientNameSnapshot": original.patientNameSnapshot,
            "patientCpfMaskedSnapshot": original.patientCpfMaskedSnapshot,
            "itemsEncrypted": encrypt_json(items_dicts),
            "supersedesId": original.id,
        },
        include=_PRESCRIPTION_INCLUDE,
    )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="PRESCRIPTION",
        entity_id=correction.id,
        metadata={"event": "correction_draft", "supersedes_id": original.id},
    )
    return _to_prescription_response(correction)


@router.get(
    "/{prescription_id}/patient-document",
    response_model=PrescriptionResponse,
    summary="Obter receita assinada para disponibilização ao paciente (RN-53)",
)
async def get_patient_shareable_prescription(
    prescription_id: str,
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> PrescriptionResponse:
    prescription = await db.prescription.find_first(
        where={"id": prescription_id, "clinicId": ctx.clinic_id},
        include=_PRESCRIPTION_INCLUDE,
    )
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receita não encontrada nesta clínica.",
        )

    # RN-53: receita sem assinatura válida não pode ser disponibilizada ao paciente
    if (
        str(prescription.status) == "RASCUNHO"
        or not prescription.signedAt
        or not prescription.signaturePayload
        or not prescription.contentHash
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Receita sem assinatura ICP-Brasil válida não pode ser disponibilizada ao paciente (RN-53).",
        )

    provider = get_signature_provider()
    valid = await provider.verify(
        content_hash=prescription.contentHash,
        signature_payload=prescription.signaturePayload,
    )
    if not valid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Assinatura digital da receita está inválida ou corrompida (RN-53).",
        )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="PRESCRIPTION",
        entity_id=prescription.id,
        metadata={"event": "patient_document_access"},
    )
    return _to_prescription_response(prescription)


@public_router.get(
    "/verify/{verification_code}",
    response_model=PublicPrescriptionVerificationResponse,
    summary="Verificar autenticidade de receita assinada via código / QR Code (RN-55)",
    dependencies=[Depends(rate_limit("public_verify", limit=30, window_seconds=60))],
)
async def verify_prescription_public(
    verification_code: str,
    db: Any = Depends(get_db),
) -> PublicPrescriptionVerificationResponse:
    code = verification_code.strip().upper()
    prescription = await db.prescription.find_unique(
        where={"verificationCode": code},
        include=_PRESCRIPTION_INCLUDE,
    )
    if not prescription or not prescription.signedAt or not prescription.signaturePayload or not prescription.contentHash:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receita assinada não encontrada para este código verificador.",
        )

    items_dicts = decrypt_json(prescription.itemsEncrypted)
    recomputed_hash = _compute_canonical_hash(
        prescription_id=prescription.id,
        doctor_name=prescription.doctorNameSnapshot,
        doctor_crm=prescription.doctorCrmSnapshot,
        doctor_crm_uf=prescription.doctorCrmUfSnapshot,
        patient_name=prescription.patientNameSnapshot,
        patient_cpf_masked=prescription.patientCpfMaskedSnapshot,
        issued_at=prescription.issuedAt,
        items=items_dicts,
    )

    provider = get_signature_provider()
    sig_valid = (
        recomputed_hash == prescription.contentHash
        and await provider.verify(
            content_hash=prescription.contentHash,
            signature_payload=prescription.signaturePayload,
        )
    )

    await record_audit(
        db,
        clinic_id=prescription.clinicId,
        user_id=None,
        action="VERIFY",
        entity_type="PRESCRIPTION",
        entity_id=prescription.id,
        metadata={"verification_code": code, "valid": sig_valid},
    )

    superseded_by = getattr(prescription, "supersededBy", None)
    superseded_code = superseded_by.verificationCode if superseded_by else None

    if not sig_valid:
        message = "Atenção: falha na verificação de integridade da assinatura digital."
    elif str(prescription.status) == "SUBSTITUIDA":
        message = (
            "Assinatura autêntica, porém esta receita foi substituída por uma versão retificada."
        )
    else:
        message = "Receita digital autêntica e íntegra, assinada via provedor ICP-Brasil em nuvem."

    patient_obj = getattr(prescription, "patient", None)
    patient_age = compute_age_years(getattr(patient_obj, "birthDate", None)) if patient_obj else None

    return PublicPrescriptionVerificationResponse(
        valid=sig_valid,
        status=str(prescription.status),
        verification_code=code,
        doctor_name=prescription.doctorNameSnapshot,
        doctor_crm=prescription.doctorCrmSnapshot,
        doctor_crm_uf=prescription.doctorCrmUfSnapshot,
        patient_name=prescription.patientNameSnapshot,
        patient_cpf_masked=prescription.patientCpfMaskedSnapshot,
        patient_age_years=patient_age,
        issued_at=ensure_utc(prescription.issuedAt),
        signed_at=ensure_utc(prescription.signedAt),
        signature_provider=prescription.signatureProvider,
        signature_certificate_info=prescription.signatureCertificateInfo,
        content_hash=prescription.contentHash,
        items=[PrescriptionItem(**item) for item in items_dicts],
        superseded_by_verification_code=superseded_code,
        message=message,
    )
