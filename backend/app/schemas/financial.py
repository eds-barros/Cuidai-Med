from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, Field

FinancialEntryTypeLiteral = Literal["RECEBER", "PAGAR"]
FinancialStatusLiteral = Literal["PENDENTE", "QUITADO", "CANCELADO"]

ReceivableCategoryLiteral = Literal[
    "CONSULTA_PARTICULAR",
    "EXAME_PARTICULAR",
    "PLANO_SAUDE_CONSULTA",
    "PLANO_SAUDE_EXAME",
    "OUTRO_RECEBIMENTO",
]

PayableCategoryLiteral = Literal[
    "MATERIAL_EXPEDIENTE",
    "MATERIAL_PROCEDIMENTO",
    "PATRIMONIO",
    "DESPESA_FIXA",
    "OUTRA_DESPESA",
]

FinancialCategoryLiteral = Literal[
    "CONSULTA_PARTICULAR",
    "EXAME_PARTICULAR",
    "PLANO_SAUDE_CONSULTA",
    "PLANO_SAUDE_EXAME",
    "OUTRO_RECEBIMENTO",
    "MATERIAL_EXPEDIENTE",
    "MATERIAL_PROCEDIMENTO",
    "PATRIMONIO",
    "DESPESA_FIXA",
    "OUTRA_DESPESA",
]

PaymentMethodLiteral = Literal[
    "PIX",
    "DINHEIRO",
    "CARTAO_CREDITO",
    "CARTAO_DEBITO",
    "BOLETO",
    "TRANSFERENCIA",
    "CONVENIO",
    "OUTRO",
]

RECEIVABLE_CATEGORIES: frozenset[str] = frozenset(
    {
        "CONSULTA_PARTICULAR",
        "EXAME_PARTICULAR",
        "PLANO_SAUDE_CONSULTA",
        "PLANO_SAUDE_EXAME",
        "OUTRO_RECEBIMENTO",
    }
)

PAYABLE_CATEGORIES: frozenset[str] = frozenset(
    {
        "MATERIAL_EXPEDIENTE",
        "MATERIAL_PROCEDIMENTO",
        "PATRIMONIO",
        "DESPESA_FIXA",
        "OUTRA_DESPESA",
    }
)


class FinancialEntryCreateRequest(BaseModel):
    type: FinancialEntryTypeLiteral
    category: FinancialCategoryLiteral
    description: str = Field(..., min_length=2, max_length=200)
    counterparty: str | None = Field(default=None, max_length=140)
    amount_cents: int = Field(..., gt=0, le=100_000_000_00)
    due_date: date
    status: Literal["PENDENTE", "QUITADO"] = "PENDENTE"
    payment_method: PaymentMethodLiteral | None = None
    settled_at: datetime | None = None
    appointment_id: str | None = None
    patient_id: str | None = None
    notes: str | None = Field(default=None, max_length=1000)


class FinancialEntryUpdateRequest(BaseModel):
    category: FinancialCategoryLiteral | None = None
    description: str | None = Field(default=None, min_length=2, max_length=200)
    counterparty: str | None = Field(default=None, max_length=140)
    amount_cents: int | None = Field(default=None, gt=0, le=100_000_000_00)
    due_date: date | None = None
    payment_method: PaymentMethodLiteral | None = None
    notes: str | None = Field(default=None, max_length=1000)


class FinancialSettleRequest(BaseModel):
    payment_method: PaymentMethodLiteral
    settled_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=1000)


class FinancialCancelRequest(BaseModel):
    cancel_reason: str = Field(..., min_length=3, max_length=500)


class FinancialEntryResponse(BaseModel):
    id: str
    clinic_id: str
    type: str
    category: str
    description: str
    counterparty: str | None = None
    amount_cents: int
    due_date: date
    status: str
    is_overdue: bool = False
    settled_at: datetime | None = None
    payment_method: str | None = None
    appointment_id: str | None = None
    patient_id: str | None = None
    patient_name: str | None = None
    patient_age_years: int | None = None
    notes: str | None = None
    cancel_reason: str | None = None
    cancelled_at: datetime | None = None
    created_by_name: str | None = None
    created_at: datetime


class FinancialSummaryResponse(BaseModel):
    receivable_pending_cents: int
    receivable_settled_cents: int
    receivable_overdue_cents: int
    payable_pending_cents: int
    payable_settled_cents: int
    payable_overdue_cents: int
    balance_realized_cents: int
    balance_projected_cents: int
    receivable_count: int
    payable_count: int
