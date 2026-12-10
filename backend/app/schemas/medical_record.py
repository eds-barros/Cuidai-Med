from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, Field


class ClinicalContent(BaseModel):
    """Conteúdo clínico mínimo do MVP (sem anexos e sem modelos por especialidade)."""

    chief_complaint: str = Field(..., min_length=2, max_length=2000)
    clinical_notes: str = Field(..., min_length=2, max_length=10000)
    assessment: str | None = Field(default=None, max_length=4000)
    plan: str | None = Field(default=None, max_length=4000)


class MedicalRecordCreateRequest(BaseModel):
    appointment_id: str
    content: ClinicalContent


class MedicalRecordUpdateRequest(BaseModel):
    content: ClinicalContent
    change_reason: str | None = Field(default=None, max_length=500)


class MedicalRecordVersionResponse(BaseModel):
    id: str
    version_number: int
    author_user_id: str
    author_name: str
    content: ClinicalContent
    change_reason: str | None = None
    created_at: datetime


class MedicalRecordResponse(BaseModel):
    id: str
    clinic_id: str
    patient_id: str
    appointment_id: str
    appointment_start_time: datetime | None = None
    author_doctor_id: str
    author_doctor_name: str
    author_doctor_crm: str
    author_doctor_crm_uf: str
    current_version: int
    latest_content: ClinicalContent
    versions: list[MedicalRecordVersionResponse]
    created_at: datetime
    updated_at: datetime


class PatientTimelineAppointment(BaseModel):
    appointment_id: str
    start_time: datetime
    end_time: datetime
    status: str
    doctor_id: str | None = None
    doctor_name: str = ""
    doctor_crm: str = ""
    doctor_crm_uf: str = ""
    doctor_specialty: str = ""
    medical_record: MedicalRecordResponse | None = None


class PatientClinicalTimelineResponse(BaseModel):
    patient_id: str
    patient_name: str
    clinic_id: str
    entries: list[PatientTimelineAppointment]
