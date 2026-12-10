"""Agenda unificada de consultas e procedimentos/exames com validação de sobreposição, status e lembretes (RN-40 a RN-46)."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.audit import record_audit
from app.core.database import get_db
from app.core.security import (
    ClinicContext,
    ensure_utc,
    get_clinic_context,
    require_roles,
    utc_now,
)
from app.core.validators import compute_age_years
from app.schemas.appointment import (
    AppointmentCancelRequest,
    AppointmentConfirmRequest,
    AppointmentCreateRequest,
    AppointmentReminderTriggerRequest,
    AppointmentRescheduleRequest,
    AppointmentResponse,
    AppointmentStatusUpdateRequest,
    ReminderDispatchResponse,
)
from app.services.reminder.base import ReminderRequest
from app.services.reminder.factory import get_reminder_provider

router = APIRouter(prefix="/appointments", tags=["Agenda de Consultas e Procedimentos"])

_APPT_INCLUDE = {
    "doctor": True,
    "procedure": True,
    "patient": True,
    "medicalRecord": True,
    "prescriptions": True,
}


def _get_clinic_tz(tz_name: str) -> timezone | ZoneInfo:
    try:
        return ZoneInfo(tz_name)
    except Exception:
        return timezone(timedelta(hours=-3))


def _python_weekday_to_js_day(py_weekday: int) -> int:
    return (py_weekday + 1) % 7


def _validate_doctor_working_hours(
    *,
    start_utc: datetime,
    end_utc: datetime,
    link: Any,
    tz_name: str,
) -> None:
    """RN-45: valida dia da semana e horário de funcionamento configurado para o médico na clínica."""
    tz = _get_clinic_tz(tz_name)
    local_start = start_utc.astimezone(tz)
    local_end = end_utc.astimezone(tz)

    if local_start.date() != local_end.date():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="O agendamento deve iniciar e terminar no mesmo dia.",
        )

    working_days = link.workingDays if isinstance(link.workingDays, list) else [1, 2, 3, 4, 5]
    js_day = _python_weekday_to_js_day(local_start.weekday())
    if js_day not in working_days:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="O médico não atende neste dia da semana nesta clínica.",
        )

    start_hhmm = local_start.strftime("%H:%M")
    end_hhmm = local_end.strftime("%H:%M")
    if start_hhmm < link.workStartTime or end_hhmm > link.workEndTime:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Horário fora da janela de atendimento do médico "
                f"({link.workStartTime} às {link.workEndTime})."
            ),
        )


async def _ensure_no_doctor_overlap(
    db: Any,
    *,
    doctor_id: str,
    start_utc: datetime,
    end_utc: datetime,
    exclude_appointment_id: str | None = None,
) -> None:
    """RN-40: impede dois agendamentos sobrepostos para o mesmo médico (exceto cancelados)."""
    existing_appointments = await db.appointment.find_many(
        where={
            "doctorId": doctor_id,
            "status": {"not": "CANCELADA"},
        }
    )
    for appt in existing_appointments:
        if exclude_appointment_id and appt.id == exclude_appointment_id:
            continue
        existing_start = ensure_utc(appt.startTime)
        existing_end = ensure_utc(appt.endTime)
        if existing_start < end_utc and existing_end > start_utc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Conflito de agenda: o médico já possui atendimento sobreposto neste horário.",
            )


async def _ensure_no_patient_overlap(
    db: Any,
    *,
    clinic_id: str,
    patient_id: str,
    start_utc: datetime,
    end_utc: datetime,
    exclude_appointment_id: str | None = None,
) -> None:
    """Evita agendar dois procedimentos/consultas simultâneos para o mesmo paciente na clínica."""
    existing_appointments = await db.appointment.find_many(
        where={
            "clinicId": clinic_id,
            "patientId": patient_id,
            "status": {"not": "CANCELADA"},
        }
    )
    for appt in existing_appointments:
        if exclude_appointment_id and appt.id == exclude_appointment_id:
            continue
        existing_start = ensure_utc(appt.startTime)
        existing_end = ensure_utc(appt.endTime)
        if existing_start < end_utc and existing_end > start_utc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Conflito de agenda: o paciente já possui outro agendamento neste horário.",
            )


def _to_appointment_response(appt: Any) -> AppointmentResponse:
    doctor = getattr(appt, "doctor", None)
    procedure = getattr(appt, "procedure", None)
    patient = getattr(appt, "patient", None)
    patient_birth_raw = getattr(patient, "birthDate", None) if patient else None
    patient_birth_date = (
        patient_birth_raw.date()
        if isinstance(patient_birth_raw, datetime)
        else patient_birth_raw
    )
    medical_record = getattr(appt, "medicalRecord", None)
    prescriptions = getattr(appt, "prescriptions", None) or []
    return AppointmentResponse(
        id=appt.id,
        clinic_id=appt.clinicId,
        type=str(getattr(appt, "type", "CONSULTA")),
        doctor_id=appt.doctorId,
        doctor_name=doctor.name if doctor else None,
        doctor_crm=doctor.crm if doctor else None,
        doctor_crm_uf=doctor.crmUf if doctor else None,
        doctor_specialty=doctor.specialty if doctor else None,
        procedure_id=getattr(appt, "procedureId", None),
        procedure_name=procedure.name if procedure else None,
        procedure_category=str(procedure.category) if procedure else None,
        procedure_preparation_notes=procedure.preparationNotes if procedure else None,
        patient_id=appt.patientId,
        patient_name=patient.name if patient else "",
        patient_phone=patient.phone if patient else "",
        patient_birth_date=patient_birth_date,
        patient_age_years=compute_age_years(patient_birth_date),
        start_time=ensure_utc(appt.startTime),
        end_time=ensure_utc(appt.endTime),
        status=str(appt.status),
        cancel_reason=appt.cancelReason,
        cancelled_at=appt.cancelledAt,
        confirmed_at=appt.confirmedAt,
        confirmation_note=appt.confirmationNote,
        reminder_channel=str(appt.reminderChannel),
        reminder_scheduled_for=appt.reminderScheduledFor,
        reminder_sent_at=appt.reminderSentAt,
        reminder_status=str(appt.reminderStatus),
        notes=appt.notes,
        has_medical_record=medical_record is not None,
        prescriptions_count=len(prescriptions),
        created_at=appt.createdAt,
    )


async def _load_appointment(db: Any, appointment_id: str, clinic_id: str) -> Any:
    appt = await db.appointment.find_first(
        where={"id": appointment_id, "clinicId": clinic_id},
        include=_APPT_INCLUDE,
    )
    if not appt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Agendamento não encontrado nesta clínica.",
        )
    return appt


def _check_doctor_ownership_if_medico(ctx: ClinicContext, doctor: Any, appt_type: str = "CONSULTA") -> None:
    if ctx.role != "MEDICO":
        return
    if appt_type == "PROCEDIMENTO" and doctor is None:
        return
    if not doctor or doctor.userId != ctx.user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Médico só pode alterar consultas da própria agenda.",
        )


@router.get(
    "",
    response_model=list[AppointmentResponse],
    summary="Visualizar agenda unificada (consultas e procedimentos) por dia, semana ou mês (RN-44)",
)
async def list_appointments(
    view: Literal["day", "week", "month", "all"] = Query(default="day"),
    reference_date: date | None = Query(default=None, alias="date"),
    appointment_type: Literal["CONSULTA", "PROCEDIMENTO"] | None = Query(
        default=None, alias="type"
    ),
    doctor_id: str | None = Query(default=None),
    procedure_id: str | None = Query(default=None),
    specialty: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> list[AppointmentResponse]:
    tz = _get_clinic_tz(ctx.clinic.timezone)
    where: dict[str, Any] = {"clinicId": ctx.clinic_id}

    if appointment_type:
        where["type"] = appointment_type
    if doctor_id:
        where["doctorId"] = doctor_id
    if procedure_id:
        where["procedureId"] = procedure_id
    if patient_id:
        where["patientId"] = patient_id
    if status_filter:
        where["status"] = status_filter

    if view in ("day", "week", "month"):
        ref = reference_date or datetime.now(tz).date()
        if view == "day":
            start_local = datetime.combine(ref, time.min, tzinfo=tz)
            end_local = start_local + timedelta(days=1)
        elif view == "week":
            monday = ref - timedelta(days=ref.weekday())
            start_local = datetime.combine(monday, time.min, tzinfo=tz)
            end_local = start_local + timedelta(days=7)
        else:
            first_of_month = date(ref.year, ref.month, 1)
            next_month = (
                date(ref.year + 1, 1, 1)
                if ref.month == 12
                else date(ref.year, ref.month + 1, 1)
            )
            start_local = datetime.combine(
                first_of_month - timedelta(days=7), time.min, tzinfo=tz
            )
            end_local = datetime.combine(
                next_month + timedelta(days=7), time.min, tzinfo=tz
            )

        where["startTime"] = {
            "gte": start_local.astimezone(timezone.utc),
            "lt": end_local.astimezone(timezone.utc),
        }

    appointments = await db.appointment.find_many(
        where=where,
        include=_APPT_INCLUDE,
        order={"startTime": "asc"},
    )
    if specialty and specialty.strip():
        spec_needle = specialty.strip().lower()
        appointments = [
            a
            for a in appointments
            if getattr(a, "doctor", None)
            and a.doctor.specialty.strip().lower() == spec_needle
        ]
    return [_to_appointment_response(a) for a in appointments]


@router.post(
    "",
    response_model=AppointmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Agendar consulta ou procedimento/exame na agenda unificada (RN-40, RN-45, RN-46)",
)
async def create_appointment(
    payload: AppointmentCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> AppointmentResponse:
    patient = await db.patient.find_first(
        where={
            "id": payload.patient_id,
            "clinicId": ctx.clinic_id,
            "isActive": True,
        }
    )
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paciente ativo não encontrado nesta clínica.",
        )

    link = None
    procedure = None
    default_minutes = 30

    if payload.type == "CONSULTA":
        if not payload.doctor_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Informe o médico para agendar uma consulta.",
            )
        link = await db.clinicdoctor.find_first(
            where={
                "clinicId": ctx.clinic_id,
                "doctorId": payload.doctor_id,
                "isActive": True,
            },
            include={"doctor": True},
        )
        if not link or not link.doctor or not link.doctor.isActive:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Médico ativo não encontrado nesta clínica.",
            )
        _check_doctor_ownership_if_medico(ctx, link.doctor, "CONSULTA")
        default_minutes = link.defaultSlotMinutes
    else:
        # PROCEDIMENTO / EXAME
        if not payload.procedure_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Selecione o procedimento ou exame a ser agendado.",
            )
        procedure = await db.procedure.find_first(
            where={
                "id": payload.procedure_id,
                "clinicId": ctx.clinic_id,
                "isActive": True,
            }
        )
        if not procedure:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Procedimento ou exame ativo não encontrado nesta clínica.",
            )
        default_minutes = procedure.defaultDurationMinutes

        if payload.doctor_id:
            link = await db.clinicdoctor.find_first(
                where={
                    "clinicId": ctx.clinic_id,
                    "doctorId": payload.doctor_id,
                    "isActive": True,
                },
                include={"doctor": True},
            )
            if not link or not link.doctor or not link.doctor.isActive:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Médico responsável ativo não encontrado nesta clínica.",
                )

    start_utc = ensure_utc(payload.start_time)
    if payload.end_time is not None:
        end_utc = ensure_utc(payload.end_time)
    else:
        end_utc = start_utc + timedelta(minutes=default_minutes)

    if end_utc <= start_utc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Horário de término deve ser posterior ao horário de início.",
        )

    if link is not None:
        _validate_doctor_working_hours(
            start_utc=start_utc,
            end_utc=end_utc,
            link=link,
            tz_name=ctx.clinic.timezone,
        )
        await _ensure_no_doctor_overlap(
            db,
            doctor_id=link.doctorId,
            start_utc=start_utc,
            end_utc=end_utc,
        )

    if payload.type == "PROCEDIMENTO":
        await _ensure_no_patient_overlap(
            db,
            clinic_id=ctx.clinic_id,
            patient_id=payload.patient_id,
            start_utc=start_utc,
            end_utc=end_utc,
        )

    # RN-46: prepara agendamento de lembrete conforme configuração da clínica
    reminder_channel = str(ctx.clinic.reminderChannel)
    reminder_scheduled_for = None
    reminder_status = "NAO_APLICAVEL"
    if reminder_channel != "NONE":
        reminder_scheduled_for = start_utc - timedelta(hours=ctx.clinic.reminderHoursBefore)
        reminder_status = "PENDENTE"

    appt = await db.appointment.create(
        data={
            "clinicId": ctx.clinic_id,
            "type": payload.type,
            "doctorId": payload.doctor_id if link is not None else None,
            "procedureId": procedure.id if procedure is not None else None,
            "patientId": payload.patient_id,
            "startTime": start_utc,
            "endTime": end_utc,
            "status": "AGENDADA",
            "reminderChannel": reminder_channel,
            "reminderScheduledFor": reminder_scheduled_for,
            "reminderStatus": reminder_status,
            "notes": payload.notes.strip() if payload.notes else None,
            "createdById": ctx.user.id,
        },
        include=_APPT_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="APPOINTMENT",
        entity_id=appt.id,
        metadata={
            "type": payload.type,
            "procedure_id": procedure.id if procedure else None,
        },
    )
    return _to_appointment_response(appt)


@router.patch(
    "/{appointment_id}/reschedule",
    response_model=AppointmentResponse,
    summary="Reagendar consulta ou procedimento validando sobreposição (RN-40, RN-45)",
)
async def reschedule_appointment(
    appointment_id: str,
    payload: AppointmentRescheduleRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> AppointmentResponse:
    appt = await _load_appointment(db, appointment_id, ctx.clinic_id)
    appt_type = str(getattr(appt, "type", "CONSULTA"))
    _check_doctor_ownership_if_medico(ctx, appt.doctor, appt_type)

    if str(appt.status) in ("CANCELADA", "REALIZADA"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Agendamentos realizados ou cancelados não podem ser reagendados.",
        )

    link = None
    default_minutes = 30
    if appt.doctorId:
        link = await db.clinicdoctor.find_first(
            where={"clinicId": ctx.clinic_id, "doctorId": appt.doctorId}
        )
        if not link:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Vínculo do médico não encontrado nesta clínica.",
            )
        default_minutes = link.defaultSlotMinutes
    elif getattr(appt, "procedure", None):
        default_minutes = appt.procedure.defaultDurationMinutes

    start_utc = ensure_utc(payload.start_time)
    end_utc = (
        ensure_utc(payload.end_time)
        if payload.end_time is not None
        else start_utc + timedelta(minutes=default_minutes)
    )
    if end_utc <= start_utc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Horário de término deve ser posterior ao horário de início.",
        )

    if link is not None:
        _validate_doctor_working_hours(
            start_utc=start_utc,
            end_utc=end_utc,
            link=link,
            tz_name=ctx.clinic.timezone,
        )
        await _ensure_no_doctor_overlap(
            db,
            doctor_id=appt.doctorId,
            start_utc=start_utc,
            end_utc=end_utc,
            exclude_appointment_id=appt.id,
        )

    if appt_type == "PROCEDIMENTO":
        await _ensure_no_patient_overlap(
            db,
            clinic_id=ctx.clinic_id,
            patient_id=appt.patientId,
            start_utc=start_utc,
            end_utc=end_utc,
            exclude_appointment_id=appt.id,
        )

    reminder_scheduled_for = None
    if str(appt.reminderChannel) != "NONE":
        reminder_scheduled_for = start_utc - timedelta(hours=ctx.clinic.reminderHoursBefore)

    updated = await db.appointment.update(
        where={"id": appt.id},
        data={
            "startTime": start_utc,
            "endTime": end_utc,
            "notes": payload.notes.strip() if payload.notes is not None else appt.notes,
            "reminderScheduledFor": reminder_scheduled_for,
            "reminderStatus": "PENDENTE" if str(appt.reminderChannel) != "NONE" else "NAO_APLICAVEL",
        },
        include=_APPT_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="APPOINTMENT",
        entity_id=appt.id,
        metadata={"event": "rescheduled"},
    )
    return _to_appointment_response(updated)


async def _apply_status_transition(
    *,
    appt: Any,
    target_status: str,
    cancel_reason: str | None,
    confirmation_note: str | None,
    ctx: ClinicContext,
    db: Any,
) -> AppointmentResponse:
    appt_type = str(getattr(appt, "type", "CONSULTA"))
    _check_doctor_ownership_if_medico(ctx, appt.doctor, appt_type)

    current_status = str(appt.status)
    if current_status == "CANCELADA" and target_status != "CANCELADA":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Agendamento cancelado não pode ter o status revertido (RN-42).",
        )

    data: dict[str, Any] = {"status": target_status}
    now = utc_now()

    if target_status == "CANCELADA":
        if not cancel_reason or len(cancel_reason.strip()) < 3:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Informe o motivo do cancelamento (mínimo 3 caracteres).",
            )
        data["cancelReason"] = cancel_reason.strip()
        data["cancelledAt"] = now
        data["cancelledById"] = ctx.user.id

    elif target_status == "FALTOU":
        if ensure_utc(appt.startTime) >= now:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Só é permitido marcar 'faltou' para agendamentos cuja data e hora já passaram (RN-43).",
            )

    elif target_status == "CONFIRMADA":
        data["confirmedAt"] = now
        data["confirmedById"] = ctx.user.id
        if confirmation_note is not None:
            data["confirmationNote"] = confirmation_note.strip() or None

    updated = await db.appointment.update(
        where={"id": appt.id},
        data=data,
        include=_APPT_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="APPOINTMENT",
        entity_id=appt.id,
        metadata={"from_status": current_status, "to_status": target_status},
    )
    return _to_appointment_response(updated)


@router.patch(
    "/{appointment_id}/status",
    response_model=AppointmentResponse,
    summary="Alterar status do agendamento (RN-41, RN-42, RN-43)",
)
async def update_appointment_status(
    appointment_id: str,
    payload: AppointmentStatusUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> AppointmentResponse:
    appt = await _load_appointment(db, appointment_id, ctx.clinic_id)
    return await _apply_status_transition(
        appt=appt,
        target_status=payload.status,
        cancel_reason=payload.cancel_reason,
        confirmation_note=payload.confirmation_note,
        ctx=ctx,
        db=db,
    )


@router.post(
    "/{appointment_id}/confirm",
    response_model=AppointmentResponse,
    summary="Confirmar presença manualmente (RN-46)",
)
async def confirm_appointment(
    appointment_id: str,
    payload: AppointmentConfirmRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> AppointmentResponse:
    appt = await _load_appointment(db, appointment_id, ctx.clinic_id)
    return await _apply_status_transition(
        appt=appt,
        target_status="CONFIRMADA",
        cancel_reason=None,
        confirmation_note=payload.confirmation_note,
        ctx=ctx,
        db=db,
    )


@router.post(
    "/{appointment_id}/cancel",
    response_model=AppointmentResponse,
    summary="Cancelar agendamento preservando registro e motivo (RN-42)",
)
async def cancel_appointment(
    appointment_id: str,
    payload: AppointmentCancelRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> AppointmentResponse:
    appt = await _load_appointment(db, appointment_id, ctx.clinic_id)
    return await _apply_status_transition(
        appt=appt,
        target_status="CANCELADA",
        cancel_reason=payload.cancel_reason,
        confirmation_note=None,
        ctx=ctx,
        db=db,
    )


@router.post(
    "/{appointment_id}/send-reminder",
    response_model=ReminderDispatchResponse,
    summary="Enviar lembrete ao paciente via adaptador isolado (RN-46)",
)
async def send_appointment_reminder(
    appointment_id: str,
    payload: AppointmentReminderTriggerRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA", "MEDICO")),
    db: Any = Depends(get_db),
) -> ReminderDispatchResponse:
    appt = await _load_appointment(db, appointment_id, ctx.clinic_id)
    _check_doctor_ownership_if_medico(
        ctx, appt.doctor, str(getattr(appt, "type", "CONSULTA"))
    )
    if str(appt.status) not in ("AGENDADA", "CONFIRMADA"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Lembretes só podem ser enviados para agendamentos ativos (agendados ou confirmados).",
        )

    channel = payload.channel or str(ctx.clinic.reminderChannel)
    if channel == "NONE":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Nenhum canal de lembrete configurado para esta clínica.",
        )
    if channel == "EMAIL" and not appt.patient.email:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Paciente não possui e-mail cadastrado para envio de lembrete.",
        )

    if str(getattr(appt, "type", "CONSULTA")) == "PROCEDIMENTO" and getattr(appt, "procedure", None):
        subject_label = f"procedimento/exame {appt.procedure.name}"
    else:
        subject_label = f"Dr(a). {appt.doctor.name}" if appt.doctor else "sua consulta"

    provider = get_reminder_provider()
    result = await provider.send_reminder(
        ReminderRequest(
            appointment_id=appt.id,
            clinic_name=ctx.clinic.name,
            patient_name=appt.patient.name,
            patient_phone=appt.patient.phone,
            patient_email=appt.patient.email,
            doctor_name=subject_label,
            start_time=ensure_utc(appt.startTime),
            channel=channel,
        )
    )
    sent_at = utc_now()
    await db.appointment.update(
        where={"id": appt.id},
        data={
            "reminderChannel": channel,
            "reminderSentAt": sent_at,
            "reminderStatus": "ENVIADO" if result.sent else "FALHOU",
        },
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="APPOINTMENT",
        entity_id=appt.id,
        metadata={"event": "reminder_sent", "channel": channel, "provider": result.provider},
    )
    return ReminderDispatchResponse(
        appointment_id=appt.id,
        sent=result.sent,
        provider=result.provider,
        channel=result.channel,
        external_id=result.external_id,
        message_preview=result.message_preview,
        sent_at=sent_at,
    )
