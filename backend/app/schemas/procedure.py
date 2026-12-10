from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


ProcedureCategoryLiteral = Literal[
    "EXAME_LABORATORIAL",
    "EXAME_IMAGEM",
    "EXAME_CARDIOLOGICO",
    "PROCEDIMENTO_CLINICO",
    "OUTRO",
]


class ProcedureCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=140)
    category: ProcedureCategoryLiteral = "EXAME_LABORATORIAL"
    default_duration_minutes: int = Field(default=30, ge=5, le=240)
    preparation_notes: str | None = Field(default=None, max_length=1000)


class ProcedureUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    category: ProcedureCategoryLiteral | None = None
    default_duration_minutes: int | None = Field(default=None, ge=5, le=240)
    preparation_notes: str | None = Field(default=None, max_length=1000)
    is_active: bool | None = None


class ProcedureResponse(BaseModel):
    id: str
    clinic_id: str
    name: str
    category: str
    default_duration_minutes: int
    preparation_notes: str | None = None
    is_active: bool
    deactivated_at: datetime | None = None
    created_at: datetime
