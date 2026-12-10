from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class VitalSigns(BaseModel):
    """Variáveis clínicas / sinais vitais do atendimento."""

    blood_pressure: str | None = Field(default=None, max_length=30)
    heart_rate_bpm: int | None = Field(default=None, ge=20, le=300)
    respiratory_rate_rpm: int | None = Field(default=None, ge=5, le=100)
    temperature_c: float | None = Field(default=None, ge=30.0, le=45.0)
    oxygen_saturation_pct: int | None = Field(default=None, ge=40, le=100)
    weight_kg: float | None = Field(default=None, ge=0.5, le=400.0)
    height_cm: float | None = Field(default=None, ge=30.0, le=260.0)
    capillary_glucose_mg_dl: int | None = Field(default=None, ge=20, le=1000)


class ClinicalContent(BaseModel):
    """Anamnese, exame objetivo, variáveis clínicas, avaliação e conduta."""

    chief_complaint: str = Field(..., min_length=2, max_length=2000)
    clinical_notes: str = Field(..., min_length=2, max_length=10000)
    physical_exam: str | None = Field(default=None, max_length=6000)
    vital_signs: VitalSigns | None = None
    cid_code: str | None = Field(default=None, max_length=30)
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
    patient_age_years: int | None = None
    clinic_id: str
    entries: list[PatientTimelineAppointment]


# --- Resumo Clínico Longitudinal (Problemas ativos, alergias e intervenções atuais) ---


class HealthProblemItem(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    code: str | None = Field(default=None, max_length=30)  # CID-10 / CIAP-2
    status: Literal["ATIVO", "RESOLVIDO"] = "ATIVO"
    onset_date: str | None = Field(default=None, max_length=20)
    notes: str | None = Field(default=None, max_length=500)


class AllergyItem(BaseModel):
    substance: str = Field(..., min_length=2, max_length=160)
    reaction: str | None = Field(default=None, max_length=300)
    severity: Literal["LEVE", "MODERADA", "GRAVE"] = "MODERADA"


class CurrentInterventionItem(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    type: Literal["MEDICAMENTO", "TERAPIA", "ACOMPANHAMENTO"] = "MEDICAMENTO"
    dosage_or_frequency: str | None = Field(default=None, max_length=300)
    notes: str | None = Field(default=None, max_length=500)


class PatientHealthSummaryPayload(BaseModel):
    blood_type: str | None = Field(default=None, max_length=10)
    problems: list[HealthProblemItem] = Field(default_factory=list)
    allergies: list[AllergyItem] = Field(default_factory=list)
    current_interventions: list[CurrentInterventionItem] = Field(default_factory=list)
    clinical_background: str | None = Field(default=None, max_length=4000)


class PatientHealthSummaryResponse(BaseModel):
    patient_id: str
    clinic_id: str
    version: int
    summary: PatientHealthSummaryPayload
    updated_at: datetime | None = None


# --- Emissão de Atestados e Documentos Clínicos ---

ClinicalDocumentTypeLiteral = Literal[
    "ATESTADO_MEDICO", "DECLARACAO_COMPARECIMENTO", "LAUDO_RELATORIO", "OUTRO"
]


class ClinicalDocumentCreateRequest(BaseModel):
    appointment_id: str | None = None
    document_type: ClinicalDocumentTypeLiteral
    title: str = Field(..., min_length=2, max_length=160)
    body_text: str = Field(..., min_length=5, max_length=10000)
    days_off: int | None = Field(default=None, ge=0, le=365)
    cid_code: str | None = Field(default=None, max_length=30)
    cid_authorized: bool = False


class ClinicalDocumentResponse(BaseModel):
    id: str
    clinic_id: str
    clinic_name: str = ""
    clinic_phone: str | None = None
    patient_id: str
    appointment_id: str | None = None
    author_doctor_id: str
    document_type: str
    title: str
    body_text: str
    days_off: int | None = None
    cid_code: str | None = None
    cid_authorized: bool = False
    doctor_name: str
    doctor_specialty: str | None = None
    doctor_crm: str
    doctor_crm_uf: str
    patient_name: str
    patient_cpf_masked: str
    patient_age_years: int | None = None
    verification_code: str | None = None
    verification_url: str | None = None
    status: str
    cancel_reason: str | None = None
    issued_at: datetime


# --- Solicitação de Exames e Métodos Diagnósticos Complementares ---


class RequestedExamItem(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    preparation_notes: str | None = Field(default=None, max_length=500)


class ExamRequestCreateRequest(BaseModel):
    appointment_id: str | None = None
    urgency: Literal["ROTINA", "URGENTE"] = "ROTINA"
    clinical_indication: str = Field(..., min_length=3, max_length=2000)
    exams: list[RequestedExamItem] = Field(..., min_length=1, max_length=30)
    notes: str | None = Field(default=None, max_length=2000)


class ExamRequestStatusUpdate(BaseModel):
    status: Literal["SOLICITADO", "REALIZADO", "CANCELADO"]
    cancel_reason: str | None = Field(default=None, max_length=500)


class ExamRequestResponse(BaseModel):
    id: str
    clinic_id: str
    patient_id: str
    appointment_id: str | None = None
    author_doctor_id: str
    urgency: str
    clinical_indication: str
    exams: list[RequestedExamItem]
    notes: str | None = None
    doctor_name: str
    doctor_crm: str
    doctor_crm_uf: str
    patient_name: str
    patient_cpf_masked: str
    patient_age_years: int | None = None
    status: str
    cancel_reason: str | None = None
    issued_at: datetime


# --- Encaminhamentos a Outros Pontos da Rede de Atenção à Saúde ---


class ClinicalReferralCreateRequest(BaseModel):
    appointment_id: str | None = None
    target_specialty: str = Field(..., min_length=2, max_length=140)
    target_service: str = Field(..., min_length=2, max_length=200)
    priority: Literal["ROTINA", "PRIORITARIO", "URGENCIA"] = "ROTINA"
    reason: str = Field(..., min_length=3, max_length=2000)
    clinical_summary: str = Field(..., min_length=5, max_length=5000)
    diagnostic_hypothesis: str | None = Field(default=None, max_length=1000)


class ClinicalReferralStatusUpdate(BaseModel):
    status: Literal["ATIVO", "CONCLUIDO", "CANCELADO"]
    cancel_reason: str | None = Field(default=None, max_length=500)


class ClinicalReferralResponse(BaseModel):
    id: str
    clinic_id: str
    patient_id: str
    appointment_id: str | None = None
    author_doctor_id: str
    target_specialty: str
    target_service: str
    priority: str
    reason: str
    clinical_summary: str
    diagnostic_hypothesis: str | None = None
    doctor_name: str
    doctor_crm: str
    doctor_crm_uf: str
    patient_name: str
    patient_cpf_masked: str
    patient_age_years: int | None = None
    status: str
    cancel_reason: str | None = None
    issued_at: datetime


class ClinicalCancelRequest(BaseModel):
    cancel_reason: str = Field(..., min_length=3, max_length=500)
