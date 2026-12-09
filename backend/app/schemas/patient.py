from __future__ import annotations

from datetime import date, datetime
from pydantic import BaseModel, EmailStr, Field, field_validator

from app.core.validators import normalize_phone, validate_cpf


class PatientCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=140)
    cpf: str = Field(..., min_length=11, max_length=14)
    birth_date: date | None = None
    phone: str = Field(..., min_length=10, max_length=30)
    email: EmailStr | None = None

    @field_validator("cpf")
    @classmethod
    def check_cpf(cls, v: str) -> str:
        return validate_cpf(v)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return normalize_phone(v)


class PatientUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    cpf: str | None = Field(default=None, min_length=11, max_length=14)
    birth_date: date | None = None
    phone: str | None = Field(default=None, min_length=10, max_length=30)
    email: EmailStr | None = None
    is_active: bool | None = None

    @field_validator("cpf")
    @classmethod
    def check_cpf(cls, v: str | None) -> str | None:
        return validate_cpf(v) if v is not None else None

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v is not None else None


class PatientResponse(BaseModel):
    id: str
    clinic_id: str
    name: str
    cpf: str
    cpf_masked: str
    birth_date: date | None = None
    phone: str
    email: str | None = None
    is_active: bool
    deactivated_at: datetime | None = None
    created_at: datetime


class DuplicateCheckResponse(BaseModel):
    duplicate: bool
    existing_patient: PatientResponse | None = None
