from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, Field


class SpecialtyCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)


class SpecialtyUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    is_active: bool | None = None


class SpecialtyResponse(BaseModel):
    id: str
    clinic_id: str
    name: str
    is_active: bool
    deactivated_at: datetime | None = None
    doctors_count: int = 0
    created_at: datetime
