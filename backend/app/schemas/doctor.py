from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, EmailStr, Field, field_validator

from app.core.validators import normalize_phone, validate_crm, validate_hhmm, validate_uf


class DoctorScheduleConfig(BaseModel):
    default_slot_minutes: int = Field(default=30, ge=10, le=240)
    working_days: list[int] = Field(default_factory=lambda: [1, 2, 3, 4, 5])
    work_start_time: str = Field(default="08:00")
    work_end_time: str = Field(default="18:00")

    @field_validator("working_days")
    @classmethod
    def check_working_days(cls, v: list[int]) -> list[int]:
        if not v:
            raise ValueError("Informe ao menos um dia de atendimento (0=Dom a 6=Sáb).")
        cleaned = sorted(set(v))
        if any(day < 0 or day > 6 for day in cleaned):
            raise ValueError("Dias de atendimento devem estar entre 0 (Domingo) e 6 (Sábado).")
        return cleaned

    @field_validator("work_start_time", "work_end_time")
    @classmethod
    def check_times(cls, v: str) -> str:
        return validate_hhmm(v)


class DoctorCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    crm: str = Field(..., min_length=3, max_length=20)
    crm_uf: str = Field(..., min_length=2, max_length=2)
    specialty: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)
    password: str | None = Field(default=None, min_length=8, max_length=128)
    schedule: DoctorScheduleConfig = Field(default_factory=DoctorScheduleConfig)

    @field_validator("crm")
    @classmethod
    def check_crm(cls, v: str) -> str:
        return validate_crm(v)

    @field_validator("crm_uf")
    @classmethod
    def check_uf(cls, v: str) -> str:
        return validate_uf(v)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        return normalize_phone(v)


class DoctorUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    crm: str | None = Field(default=None, min_length=3, max_length=20)
    crm_uf: str | None = Field(default=None, min_length=2, max_length=2)
    specialty: str | None = Field(default=None, min_length=2, max_length=100)
    phone: str | None = Field(default=None, max_length=30)
    is_active: bool | None = None
    schedule: DoctorScheduleConfig | None = None

    @field_validator("crm")
    @classmethod
    def check_crm(cls, v: str | None) -> str | None:
        return validate_crm(v) if v is not None else None

    @field_validator("crm_uf")
    @classmethod
    def check_uf(cls, v: str | None) -> str | None:
        return validate_uf(v) if v is not None else None

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        return normalize_phone(v)


class DoctorLinkClinicRequest(BaseModel):
    schedule: DoctorScheduleConfig = Field(default_factory=DoctorScheduleConfig)


class DoctorResponse(BaseModel):
    id: str
    account_id: str
    user_id: str | None = None
    name: str
    crm: str
    crm_uf: str
    specialty: str
    email: str
    phone: str | None = None
    is_active: bool
    deactivated_at: datetime | None = None
    clinic_link_id: str | None = None
    clinic_link_active: bool | None = None
    default_slot_minutes: int | None = None
    working_days: list[int] | None = None
    work_start_time: str | None = None
    work_end_time: str | None = None
    created_at: datetime
