from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, EmailStr, Field


class RegisterAccountRequest(BaseModel):
    account_name: str = Field(..., min_length=2, max_length=120)
    clinic_name: str = Field(..., min_length=2, max_length=120)
    clinic_phone: str | None = Field(default=None, max_length=30)
    user_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=16)


class LogoutRequest(BaseModel):
    refresh_token: str = Field(..., min_length=16)


class ClinicMembershipSummary(BaseModel):
    clinic_id: str
    clinic_name: str
    role: str
    is_active: bool


class UserProfileResponse(BaseModel):
    id: str
    account_id: str
    name: str
    email: str
    doctor_id: str | None = None
    clinics: list[ClinicMembershipSummary]


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserProfileResponse


class AuditLogResponse(BaseModel):
    id: str
    clinic_id: str
    user_id: str | None
    user_name: str | None = None
    action: str
    entity_type: str
    entity_id: str
    metadata: dict | None = None
    created_at: datetime
