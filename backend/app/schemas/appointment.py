from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, Field


AppointmentStatusLiteral = Literal[
    "AGENDADA", "CONFIRMADA", "REALIZADA", "FALTOU", "CANCELADA"
]

AppointmentTypeLiteral = Literal["CONSULTA", "PROCEDIMENTO"]


class AppointmentCreateRequest(BaseModel):
    type: AppointmentTypeLiteral = "CONSULTA"
    doctor_id: str | None = None
    procedure_id: str | None = None
    patient_id: str
    start_time: datetime
    end_time: datetime | None = None
    notes: str | None = Field(default=None, max_length=1000)


class AppointmentRescheduleRequest(BaseModel):
    start_time: datetime
    end_time: datetime | None = None
    notes: str | None = Field(default=None, max_length=1000)


class AppointmentStatusUpdateRequest(BaseModel):
    status: AppointmentStatusLiteral
    cancel_reason: str | None = Field(default=None, max_length=500)
    confirmation_note: str | None = Field(default=None, max_length=500)


class AppointmentConfirmRequest(BaseModel):
    confirmation_note: str | None = Field(default=None, max_length=500)


class AppointmentCancelRequest(BaseModel):
    cancel_reason: str = Field(..., min_length=3, max_length=500)


class AppointmentReminderTriggerRequest(BaseModel):
    channel: Literal["WHATSAPP", "EMAIL", "SMS"] | None = None


class AppointmentResponse(BaseModel):
    id: str
    clinic_id: str
    type: str = "CONSULTA"
    doctor_id: str | None = None
    doctor_name: str | None = None
    doctor_crm: str | None = None
    doctor_crm_uf: str | None = None
    doctor_specialty: str | None = None
    procedure_id: str | None = None
    procedure_name: str | None = None
    procedure_category: str | None = None
    procedure_preparation_notes: str | None = None
    patient_id: str
    patient_name: str
    patient_phone: str
    patient_birth_date: date | None = None
    patient_age_years: int | None = None
    start_time: datetime
    end_time: datetime
    status: str
    cancel_reason: str | None = None
    cancelled_at: datetime | None = None
    confirmed_at: datetime | None = None
    confirmation_note: str | None = None
    reminder_channel: str
    reminder_scheduled_for: datetime | None = None
    reminder_sent_at: datetime | None = None
    reminder_status: str
    notes: str | None = None
    has_medical_record: bool = False
    prescriptions_count: int = 0
    created_at: datetime


class ReminderDispatchResponse(BaseModel):
    appointment_id: str
    sent: bool
    provider: str
    channel: str
    external_id: str
    message_preview: str
    sent_at: datetime
