"""Prontuário eletrônico mínimo com versionamento imutável, criptografia e auditoria (RN-60 a RN-64, RN-01, RN-02)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.audit import record_audit
from app.core.crypto import decrypt_json, encrypt_json
from app.core.database import get_db
from app.core.security import (
    ClinicContext,
    ensure_utc,
    get_current_doctor_in_clinic,
)
from app.schemas.medical_record import (
    ClinicalContent,
    MedicalRecordCreateRequest,
    MedicalRecordResponse,
    MedicalRecordUpdateRequest,
    MedicalRecordVersionResponse,
    PatientClinicalTimelineResponse,
    PatientTimelineAppointment,
)

router = APIRouter(prefix="/medical-records", tags=["Prontuário Eletrônico"])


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


@router.post(
    "",
    response_model=MedicalRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Criar registro de prontuário vinculado a consulta realizada (RN-12, RN-60)",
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

    # RN-12: somente o médico da própria consulta registra o prontuário
    if appt.doctorId != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o médico responsável pela consulta pode registrar este prontuário (RN-12).",
        )

    # RN-60: registro vinculado a consulta com status REALIZADA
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

    # RN-01: auditoria obrigatória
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

    # RN-62: editável SOMENTE pelo médico autor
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

    # RN-01: auditoria obrigatória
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
    """RN-64: restrito ao médico autor e médicos ativos da mesma clínica (Secretária e Gestor bloqueados)."""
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

    patient = await db.patient.find_first(
        where={"id": patient_id, "clinicId": ctx.clinic_id}
    )
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paciente não encontrado nesta clínica.",
        )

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

    # RN-01: audita acesso de leitura ao prontuário do paciente
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="READ",
        entity_type="MEDICAL_RECORD",
        entity_id=patient.id,
        metadata={
            "event": "patient_timeline_read",
            "records_count": len(records),
        },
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
                doctor_name=appt.doctor.name if appt.doctor else "",
                doctor_crm=appt.doctor.crm if appt.doctor else "",
                doctor_crm_uf=appt.doctor.crmUf if appt.doctor else "",
                doctor_specialty=appt.doctor.specialty if appt.doctor else "",
                medical_record=_to_medical_record_response(rec) if rec else None,
            )
        )

    return PatientClinicalTimelineResponse(
        patient_id=patient.id,
        patient_name=patient.name,
        clinic_id=ctx.clinic_id,
        entries=entries,
    )
