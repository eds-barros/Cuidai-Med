"""Módulo Financeiro: Contas a Receber e Contas a Pagar por clínica (RN-00, RN-01, RN-03, RN-11)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.audit import record_audit
from app.core.database import get_db
from app.core.security import (
    ClinicContext,
    ensure_utc,
    require_roles,
    utc_now,
)
from app.core.validators import compute_age_years
from app.schemas.financial import (
    PAYABLE_CATEGORIES,
    RECEIVABLE_CATEGORIES,
    FinancialCancelRequest,
    FinancialEntryCreateRequest,
    FinancialEntryResponse,
    FinancialEntryUpdateRequest,
    FinancialSettleRequest,
    FinancialSummaryResponse,
)

router = APIRouter(prefix="/financial", tags=["Financeiro"])

_ENTRY_INCLUDE = {"patient": True, "appointment": True, "createdBy": True}


def _today_brt() -> date:
    brt = timezone(timedelta(hours=-3))
    return datetime.now(brt).date()


def _date_to_utc_noon(d: date) -> datetime:
    return datetime(d.year, d.month, d.day, 12, 0, 0, tzinfo=timezone.utc)


def _validate_category_for_type(entry_type: str, category: str) -> None:
    if entry_type == "RECEBER" and category not in RECEIVABLE_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Categoria inválida para Contas a Receber.",
        )
    if entry_type == "PAGAR" and category not in PAYABLE_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Categoria inválida para Contas a Pagar.",
        )


def _to_entry_response(entry: Any, today: date | None = None) -> FinancialEntryResponse:
    ref_today = today or _today_brt()
    due_d = entry.dueDate.date() if isinstance(entry.dueDate, datetime) else entry.dueDate
    status_str = str(entry.status)
    is_overdue = status_str == "PENDENTE" and due_d < ref_today
    patient = getattr(entry, "patient", None)
    created_by = getattr(entry, "createdBy", None)

    return FinancialEntryResponse(
        id=entry.id,
        clinic_id=entry.clinicId,
        type=str(entry.type),
        category=str(entry.category),
        description=entry.description,
        counterparty=entry.counterparty,
        amount_cents=entry.amountCents,
        due_date=due_d,
        status=status_str,
        is_overdue=is_overdue,
        settled_at=ensure_utc(entry.settledAt) if entry.settledAt else None,
        payment_method=str(entry.paymentMethod) if entry.paymentMethod else None,
        appointment_id=entry.appointmentId,
        patient_id=entry.patientId,
        patient_name=patient.name if patient else None,
        patient_age_years=(
            compute_age_years(getattr(patient, "birthDate", None)) if patient else None
        ),
        notes=entry.notes,
        cancel_reason=entry.cancelReason,
        cancelled_at=ensure_utc(entry.cancelledAt) if entry.cancelledAt else None,
        created_by_name=created_by.name if created_by else None,
        created_at=ensure_utc(entry.createdAt),
    )


@router.get(
    "/summary",
    response_model=FinancialSummaryResponse,
    summary="Resumo financeiro da clínica ativa em BRL (centavos)",
)
async def get_financial_summary(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA")),
    db: Any = Depends(get_db),
) -> FinancialSummaryResponse:
    where: dict[str, Any] = {"clinicId": ctx.clinic_id}
    if ctx.role == "SECRETARIA":
        where["type"] = "RECEBER"

    entries = await db.financialentry.find_many(where=where)
    today = _today_brt()

    rec_pending = 0
    rec_settled = 0
    rec_overdue = 0
    rec_count = 0

    pay_pending = 0
    pay_settled = 0
    pay_overdue = 0
    pay_count = 0

    for entry in entries:
        due_d = entry.dueDate.date() if isinstance(entry.dueDate, datetime) else entry.dueDate
        if start_date and due_d < start_date:
            continue
        if end_date and due_d > end_date:
            continue

        status_str = str(entry.status)
        if status_str == "CANCELADO":
            continue

        if str(entry.type) == "RECEBER":
            rec_count += 1
            if status_str == "QUITADO":
                rec_settled += entry.amountCents
            else:
                rec_pending += entry.amountCents
                if due_d < today:
                    rec_overdue += entry.amountCents
        else:
            pay_count += 1
            if status_str == "QUITADO":
                pay_settled += entry.amountCents
            else:
                pay_pending += entry.amountCents
                if due_d < today:
                    pay_overdue += entry.amountCents

    balance_realized = rec_settled - pay_settled
    balance_projected = (rec_settled + rec_pending) - (pay_settled + pay_pending)

    return FinancialSummaryResponse(
        receivable_pending_cents=rec_pending,
        receivable_settled_cents=rec_settled,
        receivable_overdue_cents=rec_overdue,
        payable_pending_cents=pay_pending,
        payable_settled_cents=pay_settled,
        payable_overdue_cents=pay_overdue,
        balance_realized_cents=balance_realized,
        balance_projected_cents=balance_projected,
        receivable_count=rec_count,
        payable_count=pay_count,
    )


@router.get(
    "/entries",
    response_model=list[FinancialEntryResponse],
    summary="Listar lançamentos de Contas a Receber e Contas a Pagar da clínica ativa",
)
async def list_financial_entries(
    entry_type: Literal["RECEBER", "PAGAR"] | None = Query(default=None, alias="type"),
    status_filter: Literal["PENDENTE", "QUITADO", "CANCELADO"] | None = Query(
        default=None, alias="status"
    ),
    category: str | None = Query(default=None),
    overdue_only: bool = Query(default=False),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    q: str | None = Query(default=None),
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA")),
    db: Any = Depends(get_db),
) -> list[FinancialEntryResponse]:
    if ctx.role == "SECRETARIA":
        if entry_type == "PAGAR":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Contas a Pagar é restrito ao perfil Gestor da clínica.",
            )
        entry_type = "RECEBER"

    where: dict[str, Any] = {"clinicId": ctx.clinic_id}
    if entry_type:
        where["type"] = entry_type
    if status_filter:
        where["status"] = status_filter
    if category:
        where["category"] = category

    rows = await db.financialentry.find_many(
        where=where,
        include=_ENTRY_INCLUDE,
        order={"dueDate": "asc"},
    )
    today = _today_brt()
    needle = q.strip().lower() if q and q.strip() else None

    result: list[FinancialEntryResponse] = []
    for row in rows:
        dto = _to_entry_response(row, today=today)
        if start_date and dto.due_date < start_date:
            continue
        if end_date and dto.due_date > end_date:
            continue
        if overdue_only and not dto.is_overdue:
            continue
        if needle:
            haystack = " ".join(
                filter(
                    None,
                    [dto.description, dto.counterparty, dto.patient_name, dto.notes],
                )
            ).lower()
            if needle not in haystack:
                continue
        result.append(dto)
    return result


@router.post(
    "/entries",
    response_model=FinancialEntryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Criar lançamento de Conta a Receber ou Conta a Pagar",
)
async def create_financial_entry(
    payload: FinancialEntryCreateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA")),
    db: Any = Depends(get_db),
) -> FinancialEntryResponse:
    if ctx.role == "SECRETARIA" and payload.type == "PAGAR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o Gestor da clínica pode cadastrar Contas a Pagar.",
        )

    _validate_category_for_type(payload.type, payload.category)

    patient_id = payload.patient_id
    appointment_id = payload.appointment_id

    if appointment_id:
        appt = await db.appointment.find_first(
            where={"id": appointment_id, "clinicId": ctx.clinic_id}
        )
        if not appt:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Consulta/exame vinculado não encontrado nesta clínica.",
            )
        if not patient_id:
            patient_id = appt.patientId

    if patient_id:
        patient = await db.patient.find_first(
            where={"id": patient_id, "clinicId": ctx.clinic_id}
        )
        if not patient:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Paciente vinculado não encontrado nesta clínica.",
            )

    settled_at = None
    if payload.status == "QUITADO":
        settled_at = ensure_utc(payload.settled_at) if payload.settled_at else utc_now()

    entry = await db.financialentry.create(
        data={
            "clinicId": ctx.clinic_id,
            "type": payload.type,
            "category": payload.category,
            "description": payload.description.strip(),
            "counterparty": (
                payload.counterparty.strip()
                if payload.counterparty and payload.counterparty.strip()
                else None
            ),
            "amountCents": payload.amount_cents,
            "dueDate": _date_to_utc_noon(payload.due_date),
            "status": payload.status,
            "settledAt": settled_at,
            "paymentMethod": payload.payment_method,
            "appointmentId": appointment_id,
            "patientId": patient_id,
            "notes": payload.notes.strip() if payload.notes and payload.notes.strip() else None,
            "createdById": ctx.user.id,
        },
        include=_ENTRY_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="CREATE",
        entity_type="FINANCIAL",
        entity_id=entry.id,
        metadata={
            "type": payload.type,
            "category": payload.category,
            "amount_cents": payload.amount_cents,
            "status": payload.status,
        },
    )
    return _to_entry_response(entry)


@router.patch(
    "/entries/{entry_id}",
    response_model=FinancialEntryResponse,
    summary="Editar lançamento financeiro pendente",
)
async def update_financial_entry(
    entry_id: str,
    payload: FinancialEntryUpdateRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA")),
    db: Any = Depends(get_db),
) -> FinancialEntryResponse:
    entry = await db.financialentry.find_first(
        where={"id": entry_id, "clinicId": ctx.clinic_id},
        include=_ENTRY_INCLUDE,
    )
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lançamento financeiro não encontrado nesta clínica.",
        )

    if ctx.role == "SECRETARIA" and str(entry.type) == "PAGAR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o Gestor da clínica pode alterar Contas a Pagar.",
        )

    if str(entry.status) == "CANCELADO":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Lançamento cancelado não pode ser editado (RN-03).",
        )
    if str(entry.status) == "QUITADO":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Lançamento já quitado não pode ser alterado. Cancele com motivo se necessário (RN-03).",
        )

    data: dict[str, Any] = {}
    if payload.category is not None:
        _validate_category_for_type(str(entry.type), payload.category)
        data["category"] = payload.category
    if payload.description is not None:
        data["description"] = payload.description.strip()
    if payload.counterparty is not None:
        data["counterparty"] = payload.counterparty.strip() or None
    if payload.amount_cents is not None:
        data["amountCents"] = payload.amount_cents
    if payload.due_date is not None:
        data["dueDate"] = _date_to_utc_noon(payload.due_date)
    if payload.payment_method is not None:
        data["paymentMethod"] = payload.payment_method
    if payload.notes is not None:
        data["notes"] = payload.notes.strip() or None

    updated = (
        await db.financialentry.update(
            where={"id": entry.id}, data=data, include=_ENTRY_INCLUDE
        )
        if data
        else entry
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="FINANCIAL",
        entity_id=entry.id,
        metadata={"fields": list(data.keys())},
    )
    return _to_entry_response(updated)


@router.post(
    "/entries/{entry_id}/settle",
    response_model=FinancialEntryResponse,
    summary="Dar baixa (registrar recebimento ou pagamento)",
)
async def settle_financial_entry(
    entry_id: str,
    payload: FinancialSettleRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA")),
    db: Any = Depends(get_db),
) -> FinancialEntryResponse:
    entry = await db.financialentry.find_first(
        where={"id": entry_id, "clinicId": ctx.clinic_id},
        include=_ENTRY_INCLUDE,
    )
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lançamento financeiro não encontrado nesta clínica.",
        )

    if ctx.role == "SECRETARIA" and str(entry.type) == "PAGAR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o Gestor da clínica pode dar baixa em Contas a Pagar.",
        )

    if str(entry.status) == "CANCELADO":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Não é possível quitar um lançamento cancelado.",
        )
    if str(entry.status) == "QUITADO":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este lançamento já foi quitado anteriormente.",
        )

    settled_at = ensure_utc(payload.settled_at) if payload.settled_at else utc_now()
    data: dict[str, Any] = {
        "status": "QUITADO",
        "settledAt": settled_at,
        "paymentMethod": payload.payment_method,
    }
    if payload.notes is not None and payload.notes.strip():
        data["notes"] = payload.notes.strip()

    updated = await db.financialentry.update(
        where={"id": entry.id}, data=data, include=_ENTRY_INCLUDE
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="UPDATE",
        entity_type="FINANCIAL",
        entity_id=entry.id,
        metadata={
            "event": "settled",
            "payment_method": payload.payment_method,
            "amount_cents": entry.amountCents,
        },
    )
    return _to_entry_response(updated)


async def _cancel_entry_impl(
    entry_id: str,
    cancel_reason: str,
    ctx: ClinicContext,
    db: Any,
) -> FinancialEntryResponse:
    """RN-03: registro com histórico financeiro nunca é excluído fisicamente; apenas cancelado com motivo."""
    entry = await db.financialentry.find_first(
        where={"id": entry_id, "clinicId": ctx.clinic_id},
        include=_ENTRY_INCLUDE,
    )
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lançamento financeiro não encontrado nesta clínica.",
        )
    if ctx.role == "SECRETARIA" and str(entry.type) == "PAGAR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente o Gestor da clínica pode cancelar Contas a Pagar.",
        )

    updated = await db.financialentry.update(
        where={"id": entry.id},
        data={
            "status": "CANCELADO",
            "cancelReason": cancel_reason.strip(),
            "cancelledAt": utc_now(),
        },
        include=_ENTRY_INCLUDE,
    )
    await record_audit(
        db,
        clinic_id=ctx.clinic_id,
        user_id=ctx.user.id,
        action="DEACTIVATE",
        entity_type="FINANCIAL",
        entity_id=entry.id,
        metadata={"cancel_reason": cancel_reason.strip(), "physical_delete_blocked": True},
    )
    return _to_entry_response(updated)


@router.post(
    "/entries/{entry_id}/cancel",
    response_model=FinancialEntryResponse,
    summary="Cancelar lançamento financeiro preservando histórico (RN-03)",
)
async def cancel_financial_entry(
    entry_id: str,
    payload: FinancialCancelRequest,
    ctx: ClinicContext = Depends(require_roles("GESTOR", "SECRETARIA")),
    db: Any = Depends(get_db),
) -> FinancialEntryResponse:
    return await _cancel_entry_impl(entry_id, payload.cancel_reason, ctx, db)
