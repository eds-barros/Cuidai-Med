from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field


class ClinicCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=30)
    reminder_channel: Literal["NONE", "WHATSAPP", "EMAIL", "SMS"] = "WHATSAPP"
    reminder_hours_before: int = Field(default=24, ge=1, le=168)


class ClinicUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=30)
    reminder_channel: Literal["NONE", "WHATSAPP", "EMAIL", "SMS"] | None = None
    reminder_hours_before: int | None = Field(default=None, ge=1, le=168)


class ClinicResponse(BaseModel):
    id: str
    account_id: str
    name: str
    phone: str | None = None
    timezone: str
    reminder_channel: str
    reminder_hours_before: int
    is_active: bool
    deactivated_at: datetime | None = None
    created_at: datetime


class ClinicMemberCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str | None = Field(default=None, min_length=8, max_length=128)
    role: Literal["GESTOR", "MEDICO", "SECRETARIA"]


class ClinicMemberUpdateRequest(BaseModel):
    role: Literal["GESTOR", "MEDICO", "SECRETARIA"] | None = None
    is_active: bool | None = None


class ClinicMemberResponse(BaseModel):
    membership_id: str
    clinic_id: str
    user_id: str
    name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime
