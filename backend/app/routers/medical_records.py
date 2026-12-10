"""Prontuário Eletrônico do Paciente (PEP / APS): anamnese, variáveis clínicas, resumo longitudinal, atestados, exames e encaminhamentos (RN-60 a RN-64, RN-01, RN-02)."""

from __future__ import annotations

import hashlib
import secrets
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.crypto import decrypt_json, decrypt_text, encrypt_json, mask_cpf
from app.core.database import get_db
from app.core.security import (
    ClinicContext,
    ensure_utc,
    get_current_doctor_in_clinic,
    utc_now,
)
from app.core.validators import compute_age_years
from app.schemas.medical_record import (
    ClinicalCancelRequest,
    ClinicalContent,
    ClinicalDocumentCreateRequest,
    ClinicalDocumentResponse,
    ClinicalReferralCreateRequest,
    ClinicalReferralResponse,
    ClinicalReferralStatusUpdate,
    ExamRequestCreateRequest,
    ExamRequestResponse,
    ExamRequestStatusUpdate,
    MedicalRecordCreateRequest,
    MedicalRecordResponse,
    MedicalRecordUpdateRequest,
    MedicalRecordVersionResponse,
    PatientClinicalTimelineResponse,
    PatientHealthSummaryPayload,
    PatientHealthSummaryResponse,
    PatientTimelineAppointment,
    RequestedExamItem,
)

router = APIRouter(prefix="/medical-records", tags=["Prontuário Eletrônico (PEP)"])


async def _ensure_patient_in_clinic(db: Any, patient_id: str, clinic_id: str) -> Any:
    patient = await db.patient.find_first(
        where={"id": patient_id, "clinicId": clinic_id}
    )
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paciente não encontrado nesta clínica.",
        )
    return patient


async def _ensure_optional_appointment(
    db: Any, appointment_id: str | None, clinic_id: str, patient_id: str
) -> None:
    if not appointment_id:
        return
    appt = await db.appointment.find_first(
        where={"id": appointment_id, "clinicId": clinic_id, "patientId": patient_id}
    )
    if not appt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Consulta vinculada não encontrada para este paciente nesta clínica.",
        )


def _to_medical_record_response(record: Any) -> MedicalRecordResponse:
    versions_sorted = sorted(
        (record.versions or []),
        key=lambda v: v.versionNumber,
    )
    version_dtos: list[MedicalRecordVersionResponse] = []
    for v in versions_sorted:
        decrypted = decrypt_json(v.contentEncrypted)
        version_dtos.append(
            MedicalRecordVersionResponse(
                id=v.id,
                version_number=v.versionNumber,
                author_user_id=v.authorUserId,
                author_name=v.authorUser.name if getattr(v, "authorUser", None) else "",
                content=ClinicalContent(**decrypted),
                change_reason=v.changeReason,
                created_at=ensure_utc(v.createdAt),
            )
        )

    latest = version_dtos[-1].content if version_dtos else ClinicalContent(
        chief_complaint="", clinical_notes=""
    )
    author_doc = getattr(record, "authorDoctor", None)
    appt = getattr(record, "appointment", None)
    return MedicalRecordResponse(
        id=record.id,
        clinic_id=record.clinicId,
        patient_id=record.patientId,
        appointment_id=record.appointmentId,
        appointment_start_time=ensure_utc(appt.startTime) if appt else None,
        author_doctor_id=record.authorDoctorId,
        author_doctor_name=author_doc.name if author_doc else "",
        author_doctor_crm=author_doc.crm if author_doc else "",
        author_doctor_crm_uf=author_doc.crmUf if author_doc else "",
        current_version=record.currentVersion,
        latest_content=latest,
        versions=version_dtos,
        created_at=ensure_utc(record.createdAt),
        updated_at=ensure_utc(record.updatedAt),
    )


def _generate_doc_verification_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(11))


def _to_document_response(
    doc: Any, clinic: Any | None = None, patient: Any | None = None
) -> ClinicalDocumentResponse:
    decrypted = decrypt_json(doc.contentEncrypted)
    code = decrypted.get("verification_code") or (
        hashlib.sha256(doc.id.encode("utf-8")).hexdigest()[:11].upper()
    )
    app_base = get_settings().next_public_app_url.rstrip("/")
    verification_url = f"{app_base}/verificar-documento/{code}"
    clinic_name = decrypted.get("clinic_name") or (clinic.name if clinic else "CuidaíMed")
    clinic_phone = decrypted.get("clinic_phone") or (clinic.phone if clinic else None)
    patient_age = (
        compute_age_years(getattr(patient, "birthDate", None))
        if patient is not None
        else decrypted.get("patient_age_years")
    )
    return ClinicalDocumentResponse(
        id=doc.id,
        clinic_id=doc.clinicId,
        clinic_name=clinic_name,
        clinic_phone=clinic_phone,
        patient_id=doc.patientId,
        appointment_id=doc.appointmentId,
        author_doctor_id=doc.authorDoctorId,
        document_type=str(doc.documentType),
        title=doc.title,
        body_text=decrypted.get("body_text", ""),
        days_off=decrypted.get("days_off"),
        cid_code=decrypted.get("cid_code"),
        cid_authorized=bool(decrypted.get("cid_authorized", False)),
        doctor_name=doc.doctorNameSnapshot,
        doctor_specialty=decrypted.get("doctor_specialty"),
        doctor_crm=doc.doctorCrmSnapshot,
        doctor_crm_uf=doc.doctorCrmUfSnapshot,
        patient_name=doc.patientNameSnapshot,
        patient_cpf_masked=doc.patientCpfMaskedSnapshot,
        patient_age_years=patient_age,
        verification_code=code,
        verification_url=verification_url,
        status=str(doc.status),
        cancel_reason=doc.cancelReason,
        issued_at=ensure_utc(doc.issuedAt),
    )


def _to_exam_request_response(req: Any, patient: Any | None = None) -> ExamRequestResponse:
    decrypted = decrypt_json(req.contentEncrypted)
    exams = [RequestedExamItem(**e) for e in decrypted.get("exams", [])]
    patient_age = (
        compute_age_years(getattr(patient, "birthDate", None))
        if patient is not None
        else decrypted.get("patient_age_years")
    )
    return ExamRequestResponse(
        id=req.id,
        clinic_id=req.clinicId,
        patient_id=req.patientId,
        appointment_id=req.appointmentId,
        author_doctor_id=req.authorDoctorId,
        urgency=str(req.urgency),
        clinical_indication=decrypted.get("clinical_indication", ""),
        exams=exams,
        notes=decrypted.get("notes"),
        doctor_name=req.doctorNameSnapshot,
        doctor_crm=req.doctorCrmSnapshot,
        doctor_crm_uf=req.doctorCrmUfSnapshot,
        patient_name=req.patientNameSnapshot,
        patient_cpf_masked=req.patientCpfMaskedSnapshot,
        patient_age_years=patient_age,
        status=str(req.status),
        cancel_reason=req.cancelReason,
        issued_at=ensure_utc(req.issuedAt),
    )


def _to_referral_response(ref: Any, patient: Any | None = None) -> ClinicalReferralResponse:
    decrypted = decrypt_json(ref.contentEncrypted)
    patient_age = (
        compute_age_years(getattr(patient, "birthDate", None))
        if patient is not None
        else decrypted.get("patient_age_years")
    )
    return ClinicalReferralResponse(
        id=ref.id,
        clinic_id=ref.clinicId,
        patient_id=ref.patientId,
        appointment_id=ref.appointmentId,
        author_doctor_id=ref.authorDoctorId,
        target_specialty=ref.targetSpecialty,
        target_service=ref.targetService,
        priority=str(ref.priority),
        reason=decrypted.get("reason", ""),
        clinical_summary=decrypted.get("clinical_summary", ""),
        diagnostic_hypothesis=decrypted.get("diagnostic_hypothesis"),
        doctor_name=ref.doctorNameSnapshot,
        doctor_crm=ref.doctorCrmSnapshot,
        doctor_crm_uf=ref.doctorCrmUfSnapshot,
        patient_name=ref.patientNameSnapshot,
        patient_cpf_masked=ref.patientCpfMaskedSnapshot,
        patient_age_years=patient_age,
        status=str(ref.status),
        cancel_reason=ref.cancelReason,
        issued_at=ensure_utc(ref.issuedAt),
    )


# ============================================================
# 1. EVOLUÇÕES / ANAMNESE / EXAME OBJETIVO / VARIÁVEIS CLÍNICAS
# ============================================================


@router.post(
    "",
    response_model=MedicalRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Criar registro clínico vinculado a consulta realizada (RN-12, RN-60)",
)
async def create_medical_record(
    payload: MedicalRecordCreateRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> MedicalRecordResponse:
    ctx, doctor = doctor_ctx

    appt = await db.appointment.find_first(
        where={"id": payload.appointment_id, "clinicId": ctx.clinic_id},
        include={"medicalRecord": True},
    )
    if not appt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Consulta não encontrada nesta clínica.",
        )

    if appt.doctorId != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o médico responsável pela consulta pode registrar este prontuário (RN-12).",
        )

    if str(appt.status) != "REALIZADA":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="O prontuário só pode ser registrado para consultas com status 'realizada' (RN-60).",
        )

    if appt.medicalRecord is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um registro de prontuário para esta consulta. Utilize a edição versionada.",
        )

    record = await db.medicalrecord.create(
        data={
            "clinicId": ctx.clinic_id,
            "patientId": appt.patientId,
            "appointmentId": appt.id,
            "authorDoctorId": doctor.id,
            "currentVersion": 1,
        }
    )
    await db.medicalrecordversion.create(
        data={
            "medicalRecordId": record.id,
            "versionNumber": 1,
            "authorUserId": ctx.user.id,
            "contentEncrypted": encrypt_json(payload.content.model_dump()),
            "changeReason": "Registro inicial da consulta",
        }
    )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="MEDICAL_RECORD",
        entity_id=record.id,
        metadata={"appointment_id": appt.id, "version": 1},
    )

    loaded = await db.medicalrecord.find_unique(
        where={"id": record.id},
        include={
            "authorDoctor": True,
            "appointment": True,
            "versions": {"include": {"authorUser": True}},
        },
    )
    return _to_medical_record_response(loaded)


@router.put(
    "/{record_id}",
    response_model=MedicalRecordResponse,
    summary="Editar registro de prontuário preservando versão anterior (RN-62, RN-63)",
)
async def update_medical_record(
    record_id: str,
    payload: MedicalRecordUpdateRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> MedicalRecordResponse:
    ctx, doctor = doctor_ctx

    record = await db.medicalrecord.find_first(
        where={"id": record_id, "clinicId": ctx.clinic_id}
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Registro de prontuário não encontrado nesta clínica.",
        )

    if record.authorDoctorId != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o médico autor pode editar este registro clínico (RN-62).",
        )

    next_version = record.currentVersion + 1
    await db.medicalrecordversion.create(
        data={
            "medicalRecordId": record.id,
            "versionNumber": next_version,
            "authorUserId": ctx.user.id,
            "contentEncrypted": encrypt_json(payload.content.model_dump()),
            "changeReason": (
                payload.change_reason.strip()
                if payload.change_reason and payload.change_reason.strip()
                else f"Atualização versão {next_version}"
            ),
        }
    )
    await db.medicalrecord.update(
        where={"id": record.id},
        data={"currentVersion": next_version},
    )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="MEDICAL_RECORD",
        entity_id=record.id,
        metadata={"version": next_version},
    )

    loaded = await db.medicalrecord.find_unique(
        where={"id": record.id},
        include={
            "authorDoctor": True,
            "appointment": True,
            "versions": {"include": {"authorUser": True}},
        },
    )
    return _to_medical_record_response(loaded)


@router.get(
    "/{record_id}",
    response_model=MedicalRecordResponse,
    summary="Consultar prontuário e histórico de versões (RN-64, RN-01)",
)
async def get_medical_record(
    record_id: str,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> MedicalRecordResponse:
    ctx, _doctor = doctor_ctx

    record = await db.medicalrecord.find_first(
        where={"id": record_id, "clinicId": ctx.clinic_id},
        include={
            "authorDoctor": True,
            "appointment": True,
            "versions": {"include": {"authorUser": True}},
        },
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Registro de prontuário não encontrado nesta clínica.",
        )

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="MEDICAL_RECORD",
        entity_id=record.id,
        metadata={"patient_id": record.patientId},
    )
    return _to_medical_record_response(record)


@router.get(
    "/patient/{patient_id}/timeline",
    response_model=PatientClinicalTimelineResponse,
    summary="Histórico clínico cronológico do paciente na clínica (RN-61, RN-64, RN-01)",
)
async def get_patient_clinical_timeline(
    patient_id: str,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> PatientClinicalTimelineResponse:
    ctx, _doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)

    appointments = await db.appointment.find_many(
        where={"clinicId": ctx.clinic_id, "patientId": patient.id},
        include={"doctor": True},
        order={"startTime": "desc"},
    )
    records = await db.medicalrecord.find_many(
        where={"clinicId": ctx.clinic_id, "patientId": patient.id},
        include={
            "authorDoctor": True,
            "appointment": True,
            "versions": {"include": {"authorUser": True}},
        },
    )
    record_by_appointment = {rec.appointmentId: rec for rec in records}

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="MEDICAL_RECORD",
        entity_id=patient.id,
        metadata={"event": "patient_timeline_read", "records_count": len(records)},
    )

    entries: list[PatientTimelineAppointment] = []
    for appt in appointments:
        rec = record_by_appointment.get(appt.id)
        entries.append(
            PatientTimelineAppointment(
                appointment_id=appt.id,
                start_time=ensure_utc(appt.startTime),
                end_time=ensure_utc(appt.endTime),
                status=str(appt.status),
                doctor_id=appt.doctorId,
                doctor_name=appt.doctor.name if getattr(appt, "doctor", None) else "",
                doctor_crm=appt.doctor.crm if getattr(appt, "doctor", None) else "",
                doctor_crm_uf=appt.doctor.crmUf if getattr(appt, "doctor", None) else "",
                doctor_specialty=appt.doctor.specialty if getattr(appt, "doctor", None) else "",
                medical_record=_to_medical_record_response(rec) if rec else None,
            )
        )

    return PatientClinicalTimelineResponse(
        patient_id=patient.id,
        patient_name=patient.name,
        patient_age_years=compute_age_years(patient.birthDate),
        clinic_id=ctx.clinic_id,
        entries=entries,
    )


# ============================================================
# 2. RESUMO CLÍNICO (PROBLEMAS DE SAÚDE, ALERGIAS E INTERVENÇÕES)
# ============================================================


@router.get(
    "/patient/{patient_id}/summary",
    response_model=PatientHealthSummaryResponse,
    summary="Acesso rápido aos problemas de saúde, alergias e intervenções atuais do paciente",
)
async def get_patient_health_summary(
    patient_id: str,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> PatientHealthSummaryResponse:
    ctx, _doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)

    row = await db.patienthealthsummary.find_first(
        where={"clinicId": ctx.clinic_id, "patientId": patient.id}
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="MEDICAL_RECORD",
        entity_id=patient.id,
        metadata={"event": "health_summary_read"},
    )
    if not row:
        return PatientHealthSummaryResponse(
            patient_id=patient.id,
            clinic_id=ctx.clinic_id,
            version=0,
            summary=PatientHealthSummaryPayload(),
            updated_at=None,
        )

    decrypted = decrypt_json(row.summaryEncrypted)
    return PatientHealthSummaryResponse(
        patient_id=patient.id,
        clinic_id=ctx.clinic_id,
        version=row.version,
        summary=PatientHealthSummaryPayload(**decrypted),
        updated_at=ensure_utc(row.updatedAt),
    )


@router.put(
    "/patient/{patient_id}/summary",
    response_model=PatientHealthSummaryResponse,
    summary="Atualizar problemas de saúde, alergias e intervenções atuais do paciente",
)
async def upsert_patient_health_summary(
    patient_id: str,
    payload: PatientHealthSummaryPayload,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> PatientHealthSummaryResponse:
    ctx, _doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)

    encrypted = encrypt_json(payload.model_dump())
    existing = await db.patienthealthsummary.find_first(
        where={"clinicId": ctx.clinic_id, "patientId": patient.id}
    )
    if existing:
        next_v = existing.version + 1
        saved = await db.patienthealthsummary.update(
            where={"id": existing.id},
            data={
                "summaryEncrypted": encrypted,
                "version": next_v,
                "updatedByUserId": ctx.user.id,
            },
        )
        action = "UPDATE"
    else:
        saved = await db.patienthealthsummary.create(
            data={
                "clinicId": ctx.clinic_id,
                "patientId": patient.id,
                "summaryEncrypted": encrypted,
                "version": 1,
                "updatedByUserId": ctx.user.id,
            }
        )
        action = "CREATE"

    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action=action,
        entity_type="MEDICAL_RECORD",
        entity_id=saved.id,
        metadata={"event": "health_summary_upsert", "version": saved.version},
    )
    return PatientHealthSummaryResponse(
        patient_id=patient.id,
        clinic_id=ctx.clinic_id,
        version=saved.version,
        summary=payload,
        updated_at=ensure_utc(saved.updatedAt),
    )


# ============================================================
# 3. ATESTADOS E OUTROS DOCUMENTOS CLÍNICOS
# ============================================================


@router.get(
    "/patient/{patient_id}/documents",
    response_model=list[ClinicalDocumentResponse],
    summary="Listar atestados e documentos clínicos do paciente",
)
async def list_patient_clinical_documents(
    patient_id: str,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> list[ClinicalDocumentResponse]:
    ctx, _doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)
    docs = await db.clinicaldocument.find_many(
        where={"clinicId": ctx.clinic_id, "patientId": patient.id},
        order={"issuedAt": "desc"},
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="MEDICAL_RECORD",
        entity_id=patient.id,
        metadata={"event": "clinical_documents_list", "count": len(docs)},
    )
    return [_to_document_response(d, ctx.clinic, patient) for d in docs]


@router.post(
    "/patient/{patient_id}/documents",
    response_model=ClinicalDocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Emitir atestado, declaração de comparecimento ou laudo clínico",
)
async def create_clinical_document(
    patient_id: str,
    payload: ClinicalDocumentCreateRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> ClinicalDocumentResponse:
    ctx, doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)
    await _ensure_optional_appointment(db, payload.appointment_id, ctx.clinic_id, patient.id)

    cpf_masked = mask_cpf(decrypt_text(patient.cpfEncrypted))
    verification_code = _generate_doc_verification_code()
    content_data = {
        "body_text": payload.body_text.strip(),
        "days_off": payload.days_off,
        "cid_code": payload.cid_code.strip().upper() if payload.cid_code and payload.cid_authorized else None,
        "cid_authorized": payload.cid_authorized,
        "doctor_specialty": doctor.specialty,
        "clinic_name": ctx.clinic.name,
        "clinic_phone": ctx.clinic.phone,
        "verification_code": verification_code,
    }
    doc = await db.clinicaldocument.create(
        data={
            "clinicId": ctx.clinic_id,
            "patientId": patient.id,
            "appointmentId": payload.appointment_id,
            "authorDoctorId": doctor.id,
            "documentType": payload.document_type,
            "title": payload.title.strip(),
            "contentEncrypted": encrypt_json(content_data),
            "doctorNameSnapshot": doctor.name,
            "doctorCrmSnapshot": doctor.crm,
            "doctorCrmUfSnapshot": doctor.crmUf,
            "patientNameSnapshot": patient.name,
            "patientCpfMaskedSnapshot": cpf_masked,
            "issuedAt": utc_now(),
        }
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="MEDICAL_RECORD",
        entity_id=doc.id,
        metadata={
            "event": "clinical_document_issued",
            "type": payload.document_type,
            "verification_code": verification_code,
        },
    )
    return _to_document_response(doc, ctx.clinic, patient)


@router.post(
    "/documents/{document_id}/cancel",
    response_model=ClinicalDocumentResponse,
    summary="Cancelar documento clínico emitido preservando histórico (RN-03)",
)
async def cancel_clinical_document(
    document_id: str,
    payload: ClinicalCancelRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> ClinicalDocumentResponse:
    ctx, doctor = doctor_ctx
    doc = await db.clinicaldocument.find_first(
        where={"id": document_id, "clinicId": ctx.clinic_id}
    )
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Documento clínico não encontrado nesta clínica.",
        )
    if doc.authorDoctorId != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o médico autor pode cancelar este documento clínico.",
        )
    updated = await db.clinicaldocument.update(
        where={"id": doc.id},
        data={"status": "CANCELADO", "cancelReason": payload.cancel_reason.strip()},
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE",
        entity_type="MEDICAL_RECORD",
        entity_id=doc.id,
        metadata={"event": "clinical_document_cancelled"},
    )
    return _to_document_response(updated, ctx.clinic)


# ============================================================
# 4. SOLICITAÇÃO DE EXAMES E MÉTODOS DIAGNÓSTICOS COMPLEMENTARES
# ============================================================


@router.get(
    "/patient/{patient_id}/exam-requests",
    response_model=list[ExamRequestResponse],
    summary="Listar solicitações de exames do paciente",
)
async def list_patient_exam_requests(
    patient_id: str,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> list[ExamRequestResponse]:
    ctx, _doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)
    items = await db.examrequest.find_many(
        where={"clinicId": ctx.clinic_id, "patientId": patient.id},
        order={"issuedAt": "desc"},
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="MEDICAL_RECORD",
        entity_id=patient.id,
        metadata={"event": "exam_requests_list", "count": len(items)},
    )
    return [_to_exam_request_response(i, patient) for i in items]


@router.post(
    "/patient/{patient_id}/exam-requests",
    response_model=ExamRequestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Solicitar exames e métodos diagnósticos complementares",
)
async def create_exam_request(
    patient_id: str,
    payload: ExamRequestCreateRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> ExamRequestResponse:
    ctx, doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)
    await _ensure_optional_appointment(db, payload.appointment_id, ctx.clinic_id, patient.id)

    cpf_masked = mask_cpf(decrypt_text(patient.cpfEncrypted))
    content_data = {
        "clinical_indication": payload.clinical_indication.strip(),
        "exams": [e.model_dump() for e in payload.exams],
        "notes": payload.notes.strip() if payload.notes and payload.notes.strip() else None,
    }
    req = await db.examrequest.create(
        data={
            "clinicId": ctx.clinic_id,
            "patientId": patient.id,
            "appointmentId": payload.appointment_id,
            "authorDoctorId": doctor.id,
            "urgency": payload.urgency,
            "contentEncrypted": encrypt_json(content_data),
            "doctorNameSnapshot": doctor.name,
            "doctorCrmSnapshot": doctor.crm,
            "doctorCrmUfSnapshot": doctor.crmUf,
            "patientNameSnapshot": patient.name,
            "patientCpfMaskedSnapshot": cpf_masked,
            "issuedAt": utc_now(),
        }
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="MEDICAL_RECORD",
        entity_id=req.id,
        metadata={"event": "exam_request_created", "exams_count": len(payload.exams)},
    )
    return _to_exam_request_response(req, patient)


@router.patch(
    "/exam-requests/{request_id}/status",
    response_model=ExamRequestResponse,
    summary="Atualizar status da solicitação de exame (SOLICITADO / REALIZADO / CANCELADO)",
)
async def update_exam_request_status(
    request_id: str,
    payload: ExamRequestStatusUpdate,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> ExamRequestResponse:
    ctx, doctor = doctor_ctx
    req = await db.examrequest.find_first(
        where={"id": request_id, "clinicId": ctx.clinic_id}
    )
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Solicitação de exame não encontrada nesta clínica.",
        )
    if payload.status == "CANCELADO":
        if req.authorDoctorId != doctor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Somente o médico autor pode cancelar esta solicitação de exame.",
            )
        if not payload.cancel_reason or len(payload.cancel_reason.strip()) < 3:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Informe o motivo do cancelamento.",
            )
    updated = await db.examrequest.update(
        where={"id": req.id},
        data={
            "status": payload.status,
            "cancelReason": payload.cancel_reason.strip() if payload.cancel_reason else req.cancelReason,
        },
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="MEDICAL_RECORD",
        entity_id=req.id,
        metadata={"event": "exam_request_status", "status": payload.status},
    )
    return _to_exam_request_response(updated)


# ============================================================
# 5. ENCAMINHAMENTOS A OUTROS PONTOS DA REDE DE ATENÇÃO À SAÚDE
# ============================================================


@router.get(
    "/patient/{patient_id}/referrals",
    response_model=list[ClinicalReferralResponse],
    summary="Listar encaminhamentos do paciente na rede de atenção à saúde",
)
async def list_patient_referrals(
    patient_id: str,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> list[ClinicalReferralResponse]:
    ctx, _doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)
    refs = await db.clinicalreferral.find_many(
        where={"clinicId": ctx.clinic_id, "patientId": patient.id},
        order={"issuedAt": "desc"},
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="MEDICAL_RECORD",
        entity_id=patient.id,
        metadata={"event": "referrals_list", "count": len(refs)},
    )
    return [_to_referral_response(r, patient) for r in refs]


@router.post(
    "/patient/{patient_id}/referrals",
    response_model=ClinicalReferralResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Criar encaminhamento para outro ponto da rede de atenção à saúde",
)
async def create_clinical_referral(
    patient_id: str,
    payload: ClinicalReferralCreateRequest,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> ClinicalReferralResponse:
    ctx, doctor = doctor_ctx
    patient = await _ensure_patient_in_clinic(db, patient_id, ctx.clinic_id)
    await _ensure_optional_appointment(db, payload.appointment_id, ctx.clinic_id, patient.id)

    cpf_masked = mask_cpf(decrypt_text(patient.cpfEncrypted))
    content_data = {
        "reason": payload.reason.strip(),
        "clinical_summary": payload.clinical_summary.strip(),
        "diagnostic_hypothesis": (
            payload.diagnostic_hypothesis.strip()
            if payload.diagnostic_hypothesis and payload.diagnostic_hypothesis.strip()
            else None
        ),
    }
    ref = await db.clinicalreferral.create(
        data={
            "clinicId": ctx.clinic_id,
            "patientId": patient.id,
            "appointmentId": payload.appointment_id,
            "authorDoctorId": doctor.id,
            "targetSpecialty": payload.target_specialty.strip(),
            "targetService": payload.target_service.strip(),
            "priority": payload.priority,
            "contentEncrypted": encrypt_json(content_data),
            "doctorNameSnapshot": doctor.name,
            "doctorCrmSnapshot": doctor.crm,
            "doctorCrmUfSnapshot": doctor.crmUf,
            "patientNameSnapshot": patient.name,
            "patientCpfMaskedSnapshot": cpf_masked,
            "issuedAt": utc_now(),
        }
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="MEDICAL_RECORD",
        entity_id=ref.id,
        metadata={
            "event": "referral_created",
            "target_specialty": payload.target_specialty,
            "priority": payload.priority,
        },
    )
    return _to_referral_response(ref, patient)


@router.patch(
    "/referrals/{referral_id}/status",
    response_model=ClinicalReferralResponse,
    summary="Atualizar status do encaminhamento (ATIVO / CONCLUIDO / CANCELADO)",
)
async def update_referral_status(
    referral_id: str,
    payload: ClinicalReferralStatusUpdate,
    doctor_ctx: tuple[ClinicContext, Any] = Depends(get_current_doctor_in_clinic),
    db: Any = Depends(get_db),
) -> ClinicalReferralResponse:
    ctx, doctor = doctor_ctx
    ref = await db.clinicalreferral.find_first(
        where={"id": referral_id, "clinicId": ctx.clinic_id}
    )
    if not ref:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Encaminhamento não encontrado nesta clínica.",
        )
    if payload.status == "CANCELADO":
        if ref.authorDoctorId != doctor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Somente o médico autor pode cancelar este encaminhamento.",
            )
        if not payload.cancel_reason or len(payload.cancel_reason.strip()) < 3:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Informe o motivo do cancelamento.",
            )
    updated = await db.clinicalreferral.update(
        where={"id": ref.id},
        data={
            "status": payload.status,
            "cancelReason": payload.cancel_reason.strip() if payload.cancel_reason else ref.cancelReason,
        },
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="MEDICAL_RECORD",
        entity_id=ref.id,
        metadata={"event": "referral_status", "status": payload.status},
    )
    return _to_referral_response(updated)
