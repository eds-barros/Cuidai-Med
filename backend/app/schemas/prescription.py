from __future__ import annotations

from datetime import date, datetime
from pydantic import BaseModel, Field


class PrescriptionItem(BaseModel):
    """RN-50 e RN-04: exclusivamente medicamento, posologia e quantidade."""

    medication: str = Field(..., min_length=2, max_length=200)
    dosage: str = Field(..., min_length=2, max_length=500)
    quantity: str = Field(..., min_length=1, max_length=100)


class PrescriptionCreateRequest(BaseModel):
    appointment_id: str
    items: list[PrescriptionItem] = Field(..., min_length=1, max_length=50)


class PrescriptionUpdateRequest(BaseModel):
    items: list[PrescriptionItem] = Field(..., min_length=1, max_length=50)


class PrescriptionCorrectRequest(BaseModel):
    items: list[PrescriptionItem] = Field(..., min_length=1, max_length=50)


class PrescriptionResponse(BaseModel):
    id: str
    clinic_id: str
    clinic_name: str | None = None
    clinic_phone: str | None = None
    appointment_id: str
    doctor_id: str
    patient_id: str
    issued_at: datetime
    status: str
    doctor_name: str
    doctor_specialty: str | None = None
    doctor_email: str | None = None
    doctor_crm: str
    doctor_crm_uf: str
    patient_name: str
    patient_cpf_masked: str
    patient_birth_date: date | None = None
    patient_age_years: int | None = None
    items: list[PrescriptionItem]
    content_hash: str | None = None
    verification_code: str | None = None
    verification_url: str | None = None
    signature_provider: str | None = None
    signature_certificate_info: str | None = None
    signed_at: datetime | None = None
    supersedes_id: str | None = None
    superseded_by_id: str | None = None
    superseded_by_verification_code: str | None = None
    created_at: datetime


class PublicPrescriptionVerificationResponse(BaseModel):
    valid: bool
    status: str
    verification_code: str
    doctor_name: str
    doctor_crm: str
    doctor_crm_uf: str
    patient_name: str
    patient_cpf_masked: str
    patient_age_years: int | None = None
    issued_at: datetime
    signed_at: datetime | None = None
    signature_provider: str | None = None
    signature_certificate_info: str | None = None
    content_hash: str | None = None
    items: list[PrescriptionItem] = Field(default_factory=list)
    superseded_by_verification_code: str | None = None
    message: str
