from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


class DashboardAlertItem(BaseModel):
    severity: Literal["info", "warning", "danger"]
    title: str
    detail: str
    href: str


class DashboardDailyPoint(BaseModel):
    date: date
    label: str
    consultas: int = 0
    procedimentos: int = 0
    realizadas: int = 0
    faltas: int = 0
    total: int = 0


class DashboardStatusItem(BaseModel):
    status: str
    label: str
    count: int
    pct: float


class DashboardUpcomingAppointment(BaseModel):
    id: str
    type: str
    start_time: datetime
    status: str
    patient_id: str
    patient_name: str
    patient_age_years: int | None = None
    doctor_name: str | None = None
    doctor_specialty: str | None = None
    procedure_name: str | None = None
    confirmed: bool = False
    reminder_sent: bool = False


class DashboardBreakdownItem(BaseModel):
    name: str
    total: int
    completed: int = 0
    no_show: int = 0


class DashboardAgendaMetrics(BaseModel):
    today_total: int = 0
    today_consultas: int = 0
    today_procedimentos: int = 0
    today_confirmed: int = 0
    today_pending_confirmation: int = 0
    today_completed: int = 0
    period_total: int = 0
    period_consultas: int = 0
    period_procedimentos: int = 0
    period_completed: int = 0
    period_no_show: int = 0
    period_cancelled: int = 0
    period_confirmed: int = 0
    period_scheduled: int = 0
    no_show_rate_pct: float = 0.0
    confirmation_rate_pct: float = 0.0
    reminders_sent_period: int = 0
    unconfirmed_upcoming_count: int = 0
    daily_series: list[DashboardDailyPoint] = Field(default_factory=list)
    status_breakdown: list[DashboardStatusItem] = Field(default_factory=list)
    upcoming_appointments: list[DashboardUpcomingAppointment] = Field(default_factory=list)
    by_specialty: list[DashboardBreakdownItem] = Field(default_factory=list)
    by_doctor: list[DashboardBreakdownItem] = Field(default_factory=list)


class DashboardEntityCounts(BaseModel):
    active_patients: int = 0
    new_patients_period: int = 0
    active_doctors: int = 0
    active_specialties: int = 0
    active_procedures: int = 0
    prescriptions_signed_period: int = 0
    prescriptions_draft_count: int = 0


class DashboardDueFinancialItem(BaseModel):
    id: str
    type: str
    category: str
    description: str
    counterparty: str | None = None
    amount_cents: int
    due_date: date
    is_overdue: bool = False


class DashboardFinancialMetrics(BaseModel):
    can_view_payables: bool = False
    receivable_settled_cents: int = 0
    receivable_pending_cents: int = 0
    receivable_overdue_cents: int = 0
    receivable_overdue_count: int = 0
    payable_settled_cents: int | None = None
    payable_pending_cents: int | None = None
    payable_overdue_cents: int | None = None
    payable_overdue_count: int | None = None
    net_settled_cents: int | None = None
    projected_balance_cents: int | None = None
    upcoming_due_entries: list[DashboardDueFinancialItem] = Field(default_factory=list)


class DashboardClinicalMetrics(BaseModel):
    my_appointments_today: int = 0
    my_completed_period: int = 0
    my_pending_records_count: int = 0
    my_draft_prescriptions_count: int = 0
    documents_issued_period: int = 0
    pending_exam_requests_count: int = 0
    active_referrals_count: int = 0


class DashboardAuditEntry(BaseModel):
    id: str
    action: str
    entity_type: str
    user_name: str | None = None
    created_at: datetime


class DashboardOverviewResponse(BaseModel):
    clinic_id: str
    clinic_name: str
    role: str
    period_days: int
    reference_date: date
    agenda: DashboardAgendaMetrics
    entities: DashboardEntityCounts
    financial: DashboardFinancialMetrics | None = None
    clinical: DashboardClinicalMetrics | None = None
    alerts: list[DashboardAlertItem] = Field(default_factory=list)
    recent_audit: list[DashboardAuditEntry] = Field(default_factory=list)
