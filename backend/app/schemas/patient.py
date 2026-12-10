from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, field_validator

from app.core.validators import normalize_cep, normalize_phone, validate_cpf, validate_uf

AddressTypeLiteral = Literal["RESIDENCIAL", "TRABALHO", "CORRESPONDENCIA", "OUTRO"]

ADDRESS_TYPE_DEFAULT_LABELS: dict[str, str] = {
    "RESIDENCIAL": "Residencial",
    "TRABALHO": "Trabalho",
    "CORRESPONDENCIA": "Correspondência",
    "OUTRO": "Outro",
}


class PatientAddressInput(BaseModel):
    address_type: AddressTypeLiteral = "RESIDENCIAL"
    label: str | None = Field(default=None, max_length=60)
    zip_code: str | None = Field(default=None, max_length=12)
    street: str = Field(..., min_length=2, max_length=200)
    number: str | None = Field(default=None, max_length=30)
    complement: str | None = Field(default=None, max_length=120)
    neighborhood: str | None = Field(default=None, max_length=120)
    city: str = Field(..., min_length=2, max_length=120)
    state: str = Field(..., min_length=2, max_length=2)
    is_primary: bool = False

    @field_validator("zip_code")
    @classmethod
    def check_cep(cls, v: str | None) -> str | None:
        return normalize_cep(v)

    @field_validator("state")
    @classmethod
    def check_state(cls, v: str) -> str:
        return validate_uf(v)


class PatientAddressUpdateRequest(BaseModel):
    address_type: AddressTypeLiteral | None = None
    label: str | None = Field(default=None, max_length=60)
    zip_code: str | None = Field(default=None, max_length=12)
    street: str | None = Field(default=None, min_length=2, max_length=200)
    number: str | None = Field(default=None, max_length=30)
    complement: str | None = Field(default=None, max_length=120)
    neighborhood: str | None = Field(default=None, max_length=120)
    city: str | None = Field(default=None, min_length=2, max_length=120)
    state: str | None = Field(default=None, min_length=2, max_length=2)
    is_primary: bool | None = None

    @field_validator("zip_code")
    @classmethod
    def check_cep(cls, v: str | None) -> str | None:
        return normalize_cep(v)

    @field_validator("state")
    @classmethod
    def check_state(cls, v: str | None) -> str | None:
        return validate_uf(v) if v is not None else None


class PatientAddressResponse(BaseModel):
    id: str
    address_type: str
    label: str
    zip_code: str | None = None
    street: str
    number: str | None = None
    complement: str | None = None
    neighborhood: str | None = None
    city: str
    state: str
    is_primary: bool = False


class PatientCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=140)
    cpf: str = Field(..., min_length=11, max_length=14)
    birth_date: date | None = None
    phone: str = Field(..., min_length=10, max_length=30)
    email: EmailStr | None = None
    addresses: list[PatientAddressInput] = Field(default_factory=list, max_length=10)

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
    addresses: list[PatientAddressInput] | None = Field(default=None, max_length=10)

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
    age_years: int | None = None
    phone: str
    email: str | None = None
    addresses: list[PatientAddressResponse] = Field(default_factory=list)
    is_active: bool
    deactivated_at: datetime | None = None
    created_at: datetime


class DuplicateCheckResponse(BaseModel):
    duplicate: bool
    existing_patient: PatientResponse | None = None
