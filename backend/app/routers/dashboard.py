"""Dashboard gerencial e operacional multi-clínica com controle estrito por perfil (RN-00, RN-11..13, RN-64)."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query

from app.core.database import get_db
from app.core.security import ClinicContext, ensure_utc, get_clinic_context
from app.core.validators import compute_age_years
from app.schemas.dashboard import (
    DashboardAgendaMetrics,
    DashboardAlertItem,
    DashboardAuditEntry,
    DashboardBreakdownItem,
    DashboardClinicalMetrics,
    DashboardDailyPoint,
    DashboardDueFinancialItem,
    DashboardEntityCounts,
    DashboardFinancialMetrics,
    DashboardOverviewResponse,
    DashboardStatusItem,
    DashboardUpcomingAppointment,
)

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

_BRT = timezone(timedelta(hours=-3))

_STATUS_LABELS: dict[str, str] = {
    "AGENDADA": "Agendadas",
    "CONFIRMADA": "Confirmadas",
    "REALIZADA": "Realizadas",
    "FALTOU": "Faltas",
    "CANCELADA": "Canceladas",
}


def _to_brt_date(dt: datetime) -> date:
    return ensure_utc(dt).astimezone(_BRT).date()


def _format_brl(cents: int) -> str:
    reais = cents / 100
    formatted = f"{reais:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {formatted}"


@router.get(
    "/overview",
    response_model=DashboardOverviewResponse,
    summary="Visão consolidada do dashboard da clínica ativa (RN-00, RBAC)",
)
async def get_dashboard_overview(
    days: int = Query(default=30, ge=7, le=90),
    ctx: ClinicContext = Depends(get_clinic_context),
    db: Any = Depends(get_db),
) -> DashboardOverviewResponse:
    now_utc = datetime.now(timezone.utc)
    now_brt = now_utc.astimezone(_BRT)
    today_brt = now_brt.date()
    period_start_date = today_brt - timedelta(days=days - 1)
    period_end_date = today_brt + timedelta(days=days)

    # 1. Agendamentos da clínica (RN-00)
    appointments = await db.appointment.find_many(
        where={"clinicId": ctx.clinic_id},
        include={"doctor": True, "patient": True, "procedure": True},
        order={"startTime": "asc"},
    )

    today_total = 0
    today_consultas = 0
    today_procedimentos = 0
    today_confirmed = 0
    today_pending_confirmation = 0
    today_completed = 0

    period_total = 0
    period_consultas = 0
    period_procedimentos = 0
    period_completed = 0
    period_no_show = 0
    period_cancelled = 0
    period_confirmed = 0
    period_scheduled = 0
    reminders_sent_period = 0
    unconfirmed_upcoming_count = 0

    status_counts: dict[str, int] = {k: 0 for k in _STATUS_LABELS}
    specialty_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "completed": 0, "no_show": 0}
    )
    doctor_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "completed": 0, "no_show": 0}
    )

    # Série diária: últimos 10 dias até hoje + próximos 4 dias (14 dias) ou últimos 7 dias
    chart_span = 10 if days >= 14 else 7
    chart_dates = [today_brt - timedelta(days=(chart_span - 1 - i)) for i in range(chart_span)]
    daily_map: dict[date, dict[str, int]] = {
        d: {"consultas": 0, "procedimentos": 0, "realizadas": 0, "faltas": 0, "total": 0}
        for d in chart_dates
    }

    upcoming_candidates: list[Any] = []

    for appt in appointments:
        appt_date = _to_brt_date(appt.startTime)
        appt_status = str(appt.status)
        appt_type = str(getattr(appt, "type", "CONSULTA"))
        is_confirmed = bool(getattr(appt, "confirmedAt", None)) or appt_status == "CONFIRMADA"
        reminder_sent = bool(getattr(appt, "reminderSentAt", None))

        if appt_date == today_brt and appt_status != "CANCELADA":
            today_total += 1
            if appt_type == "PROCEDIMENTO":
                today_procedimentos += 1
            else:
                today_consultas += 1
            if appt_status == "REALIZADA":
                today_completed += 1
            elif is_confirmed:
                today_confirmed += 1
            elif appt_status == "AGENDADA":
                today_pending_confirmation += 1

        # Próximos atendimentos ativos (de agora em diante)
        if ensure_utc(appt.startTime) >= now_utc - timedelta(minutes=30) and appt_status in (
            "AGENDADA",
            "CONFIRMADA",
        ):
            upcoming_candidates.append(appt)
            if not is_confirmed:
                unconfirmed_upcoming_count += 1

        # Série diária do gráfico
        if appt_date in daily_map and appt_status != "CANCELADA":
            bucket = daily_map[appt_date]
            bucket["total"] += 1
            if appt_type == "PROCEDIMENTO":
                bucket["procedimentos"] += 1
            else:
                bucket["consultas"] += 1
            if appt_status == "REALIZADA":
                bucket["realizadas"] += 1
            elif appt_status == "FALTOU":
                bucket["faltas"] += 1

        # Janela do período selecionado (passado recente + agendamentos próximos do período)
        if period_start_date <= appt_date <= period_end_date:
            period_total += 1
            if appt_type == "PROCEDIMENTO":
                period_procedimentos += 1
            else:
                period_consultas += 1
            if appt_status in status_counts:
                status_counts[appt_status] += 1
            if appt_status == "REALIZADA":
                period_completed += 1
            elif appt_status == "FALTOU":
                period_no_show += 1
            elif appt_status == "CANCELADA":
                period_cancelled += 1
            elif appt_status == "CONFIRMADA":
                period_confirmed += 1
            elif appt_status == "AGENDADA":
                period_scheduled += 1

            if reminder_sent:
                reminders_sent_period += 1

            doc_obj = getattr(appt, "doctor", None)
            proc_obj = getattr(appt, "procedure", None)
            spec_label = (
                doc_obj.specialty
                if doc_obj and getattr(doc_obj, "specialty", None)
                else (f"Exame: {proc_obj.name}" if proc_obj else "Procedimentos / Exames")
            )
            if appt_status != "CANCELADA":
                specialty_stats[spec_label]["total"] += 1
                if appt_status == "REALIZADA":
                    specialty_stats[spec_label]["completed"] += 1
                elif appt_status == "FALTOU":
                    specialty_stats[spec_label]["no_show"] += 1

                if doc_obj:
                    doctor_stats[doc_obj.name]["total"] += 1
                    if appt_status == "REALIZADA":
                        doctor_stats[doc_obj.name]["completed"] += 1
                    elif appt_status == "FALTOU":
                        doctor_stats[doc_obj.name]["no_show"] += 1

    attendance_base = period_completed + period_no_show
    no_show_rate_pct = (
        round((period_no_show / attendance_base) * 100, 1) if attendance_base > 0 else 0.0
    )
    active_non_cancelled = period_total - period_cancelled
    confirmed_or_done = period_confirmed + period_completed
    confirmation_rate_pct = (
        round((confirmed_or_done / active_non_cancelled) * 100, 1)
        if active_non_cancelled > 0
        else 0.0
    )

    daily_series = [
        DashboardDailyPoint(
            date=d,
            label=d.strftime("%d/%m"),
            consultas=daily_map[d]["consultas"],
            procedimentos=daily_map[d]["procedimentos"],
            realizadas=daily_map[d]["realizadas"],
            faltas=daily_map[d]["faltas"],
            total=daily_map[d]["total"],
        )
        for d in chart_dates
    ]

    status_breakdown = [
        DashboardStatusItem(
            status=st,
            label=lbl,
            count=status_counts[st],
            pct=round((status_counts[st] / period_total) * 100, 1) if period_total > 0 else 0.0,
        )
        for st, lbl in _STATUS_LABELS.items()
    ]

    upcoming_appointments = []
    for appt in upcoming_candidates[:6]:
        doc_obj = getattr(appt, "doctor", None)
        pat_obj = getattr(appt, "patient", None)
        proc_obj = getattr(appt, "procedure", None)
        upcoming_appointments.append(
            DashboardUpcomingAppointment(
                id=appt.id,
                type=str(getattr(appt, "type", "CONSULTA")),
                start_time=ensure_utc(appt.startTime),
                status=str(appt.status),
                patient_id=appt.patientId,
                patient_name=pat_obj.name if pat_obj else "Paciente",
                patient_age_years=(
                    compute_age_years(getattr(pat_obj, "birthDate", None))
                    if pat_obj
                    else None
                ),
                doctor_name=doc_obj.name if doc_obj else None,
                doctor_specialty=doc_obj.specialty if doc_obj else None,
                procedure_name=proc_obj.name if proc_obj else None,
                confirmed=bool(getattr(appt, "confirmedAt", None))
                or str(appt.status) == "CONFIRMADA",
                reminder_sent=bool(getattr(appt, "reminderSentAt", None)),
            )
        )

    by_specialty = [
        DashboardBreakdownItem(
            name=name,
            total=vals["total"],
            completed=vals["completed"],
            no_show=vals["no_show"],
        )
        for name, vals in sorted(
            specialty_stats.items(), key=lambda kv: kv[1]["total"], reverse=True
        )[:6]
    ]

    by_doctor = [
        DashboardBreakdownItem(
            name=name,
            total=vals["total"],
            completed=vals["completed"],
            no_show=vals["no_show"],
        )
        for name, vals in sorted(
            doctor_stats.items(), key=lambda kv: kv[1]["total"], reverse=True
        )[:6]
    ]

    agenda_metrics = DashboardAgendaMetrics(
        today_total=today_total,
        today_consultas=today_consultas,
        today_procedimentos=today_procedimentos,
        today_confirmed=today_confirmed,
        today_pending_confirmation=today_pending_confirmation,
        today_completed=today_completed,
        period_total=period_total,
        period_consultas=period_consultas,
        period_procedimentos=period_procedimentos,
        period_completed=period_completed,
        period_no_show=period_no_show,
        period_cancelled=period_cancelled,
        period_confirmed=period_confirmed,
        period_scheduled=period_scheduled,
        no_show_rate_pct=no_show_rate_pct,
        confirmation_rate_pct=confirmation_rate_pct,
        reminders_sent_period=reminders_sent_period,
        unconfirmed_upcoming_count=unconfirmed_upcoming_count,
        daily_series=daily_series,
        status_breakdown=status_breakdown,
        upcoming_appointments=upcoming_appointments,
        by_specialty=by_specialty,
        by_doctor=by_doctor,
    )

    # 2. Contagens de cadastros da clínica (RN-00)
    patients = await db.patient.find_many(where={"clinicId": ctx.clinic_id})
    active_patients = sum(1 for p in patients if p.isActive)
    new_patients_period = sum(
        1 for p in patients if p.isActive and _to_brt_date(p.createdAt) >= period_start_date
    )

    clinic_doctors = await db.clinicdoctor.find_many(
        where={"clinicId": ctx.clinic_id, "isActive": True},
        include={"doctor": True},
    )
    active_doctors = sum(
        1 for cd in clinic_doctors if getattr(cd, "doctor", None) and cd.doctor.isActive
    )

    specialties = await db.specialty.find_many(
        where={"clinicId": ctx.clinic_id, "isActive": True}
    )
    procedures = await db.procedure.find_many(
        where={"clinicId": ctx.clinic_id, "isActive": True}
    )

    prescriptions = await db.prescription.find_many(where={"clinicId": ctx.clinic_id})
    prescriptions_signed_period = sum(
        1
        for rx in prescriptions
        if str(rx.status) in ("ASSINADA", "SUBSTITUIDA")
        and _to_brt_date(rx.issuedAt) >= period_start_date
    )
    prescriptions_draft_count = sum(
        1 for rx in prescriptions if str(rx.status) == "RASCUNHO"
    )

    entities = DashboardEntityCounts(
        active_patients=active_patients,
        new_patients_period=new_patients_period,
        active_doctors=active_doctors,
        active_specialties=len(specialties),
        active_procedures=len(procedures),
        prescriptions_signed_period=prescriptions_signed_period,
        prescriptions_draft_count=prescriptions_draft_count,
    )

    alerts: list[DashboardAlertItem] = []

    if unconfirmed_upcoming_count > 0:
        alerts.append(
            DashboardAlertItem(
                severity="warning",
                title=f"{unconfirmed_upcoming_count} agendamento(s) próximo(s) sem confirmação",
                detail="Confirme manualmente ou envie lembrete aos pacientes para reduzir faltas (RN-46).",
                href="/agenda",
            )
        )

    if no_show_rate_pct >= 20.0 and period_no_show > 0:
        alerts.append(
            DashboardAlertItem(
                severity="danger",
                title=f"Taxa de faltas em {no_show_rate_pct:.1f}% no período",
                detail=f"{period_no_show} falta(s) registrada(s) em {attendance_base} atendimentos finalizados.",
                href="/agenda",
            )
        )

    # 3. Financeiro (RBAC: GESTOR completo; SECRETARIA apenas contas a receber; MEDICO bloqueado)
    financial_metrics: DashboardFinancialMetrics | None = None
    if ctx.role in ("GESTOR", "SECRETARIA"):
        can_view_payables = ctx.role == "GESTOR"
        fin_where: dict[str, Any] = {"clinicId": ctx.clinic_id}
        if not can_view_payables:
            fin_where["type"] = "RECEBER"

        entries = await db.financialentry.find_many(where=fin_where, order={"dueDate": "asc"})

        rec_settled = 0
        rec_pending = 0
        rec_overdue = 0
        rec_overdue_count = 0
        pay_settled = 0
        pay_pending = 0
        pay_overdue = 0
        pay_overdue_count = 0

        due_list: list[DashboardDueFinancialItem] = []

        for entry in entries:
            st = str(entry.status)
            if st == "CANCELADO":
                continue
            tp = str(entry.type)
            due_d = (
                entry.dueDate.date() if isinstance(entry.dueDate, datetime) else entry.dueDate
            )
            is_overdue = st == "PENDENTE" and due_d < today_brt
            amt = int(entry.amountCents)

            if tp == "RECEBER":
                if st == "QUITADO":
                    rec_settled += amt
                elif st == "PENDENTE":
                    rec_pending += amt
                    if is_overdue:
                        rec_overdue += amt
                        rec_overdue_count += 1
            elif tp == "PAGAR" and can_view_payables:
                if st == "QUITADO":
                    pay_settled += amt
                elif st == "PENDENTE":
                    pay_pending += amt
                    if is_overdue:
                        pay_overdue += amt
                        pay_overdue_count += 1

            if st == "PENDENTE":
                due_list.append(
                    DashboardDueFinancialItem(
                        id=entry.id,
                        type=tp,
                        category=str(entry.category),
                        description=entry.description,
                        counterparty=entry.counterparty,
                        amount_cents=amt,
                        due_date=due_d,
                        is_overdue=is_overdue,
                    )
                )

        due_list.sort(key=lambda x: (not x.is_overdue, x.due_date))

        financial_metrics = DashboardFinancialMetrics(
            can_view_payables=can_view_payables,
            receivable_settled_cents=rec_settled,
            receivable_pending_cents=rec_pending,
            receivable_overdue_cents=rec_overdue,
            receivable_overdue_count=rec_overdue_count,
            payable_settled_cents=pay_settled if can_view_payables else None,
            payable_pending_cents=pay_pending if can_view_payables else None,
            payable_overdue_cents=pay_overdue if can_view_payables else None,
            payable_overdue_count=pay_overdue_count if can_view_payables else None,
            net_settled_cents=(rec_settled - pay_settled) if can_view_payables else None,
            projected_balance_cents=(
                (rec_settled + rec_pending) - (pay_settled + pay_pending)
                if can_view_payables
                else None
            ),
            upcoming_due_entries=due_list[:5],
        )

        if rec_overdue_count > 0:
            alerts.append(
                DashboardAlertItem(
                    severity="danger",
                    title=f"{rec_overdue_count} conta(s) a receber em atraso ({_format_brl(rec_overdue)})",
                    detail="Verifique os recebimentos pendentes no módulo financeiro.",
                    href="/financeiro",
                )
            )
        if can_view_payables and pay_overdue_count > 0:
            alerts.append(
                DashboardAlertItem(
                    severity="danger",
                    title=f"{pay_overdue_count} conta(s) a pagar vencida(s) ({_format_brl(pay_overdue)})",
                    detail="Regularize os pagamentos vencidos para manter o fluxo de caixa em dia.",
                    href="/financeiro",
                )
            )

    # 4. Métricas Clínicas / PEP (RBAC estrito: somente MEDICO — RN-12, RN-13, RN-64)
    clinical_metrics: DashboardClinicalMetrics | None = None
    if ctx.role == "MEDICO":
        doctor = await db.doctor.find_first(where={"userId": ctx.user.id})
        doctor_id = doctor.id if doctor else None

        my_appts_today = 0
        my_completed_period = 0
        my_completed_appt_ids: set[str] = set()

        if doctor_id:
            for appt in appointments:
                if appt.doctorId != doctor_id:
                    continue
                appt_date = _to_brt_date(appt.startTime)
                appt_status = str(appt.status)
                if appt_date == today_brt and appt_status != "CANCELADA":
                    my_appts_today += 1
                if appt_status == "REALIZADA":
                    my_completed_appt_ids.add(appt.id)
                    if period_start_date <= appt_date <= period_end_date:
                        my_completed_period += 1

        records = await db.medicalrecord.find_many(where={"clinicId": ctx.clinic_id})
        recorded_appt_ids = {r.appointmentId for r in records}
        my_pending_records_count = len(my_completed_appt_ids - recorded_appt_ids)

        my_draft_prescriptions_count = sum(
            1
            for rx in prescriptions
            if str(rx.status) == "RASCUNHO" and (not doctor_id or rx.doctorId == doctor_id)
        )

        docs = await db.clinicaldocument.find_many(where={"clinicId": ctx.clinic_id})
        documents_issued_period = sum(
            1
            for d in docs
            if str(d.status) == "EMITIDO" and _to_brt_date(d.issuedAt) >= period_start_date
        )

        exam_reqs = await db.examrequest.find_many(where={"clinicId": ctx.clinic_id})
        pending_exam_requests_count = sum(
            1 for ex in exam_reqs if str(ex.status) == "SOLICITADO"
        )

        referrals = await db.clinicalreferral.find_many(where={"clinicId": ctx.clinic_id})
        active_referrals_count = sum(1 for ref in referrals if str(ref.status) == "ATIVO")

        clinical_metrics = DashboardClinicalMetrics(
            my_appointments_today=my_appts_today,
            my_completed_period=my_completed_period,
            my_pending_records_count=my_pending_records_count,
            my_draft_prescriptions_count=my_draft_prescriptions_count,
            documents_issued_period=documents_issued_period,
            pending_exam_requests_count=pending_exam_requests_count,
            active_referrals_count=active_referrals_count,
        )

        if my_pending_records_count > 0:
            alerts.append(
                DashboardAlertItem(
                    severity="warning",
                    title=f"{my_pending_records_count} consulta(s) realizada(s) sem prontuário registrado",
                    detail="Registre a anamnese e evolução clínica para manter o PEP completo (RN-60).",
                    href="/prontuario",
                )
            )
        if my_draft_prescriptions_count > 0:
            alerts.append(
                DashboardAlertItem(
                    severity="info",
                    title=f"{my_draft_prescriptions_count} receita(s) em rascunho aguardando assinatura",
                    detail="Assine via ICP-Brasil para disponibilizar ao paciente com QR Code (RN-53).",
                    href="/receitas",
                )
            )

    # 5. Auditoria recente (somente GESTOR — RN-01)
    recent_audit: list[DashboardAuditEntry] = []
    if ctx.role == "GESTOR":
        logs = await db.auditlog.find_many(
            where={"clinicId": ctx.clinic_id},
            include={"user": True},
            order={"createdAt": "desc"},
            take=6,
        )
        for log in logs:
            user_obj = getattr(log, "user", None)
            recent_audit.append(
                DashboardAuditEntry(
                    id=log.id,
                    action=str(log.action),
                    entity_type=str(log.entityType),
                    user_name=user_obj.name if user_obj else "Verificação pública",
                    created_at=ensure_utc(log.createdAt),
                )
            )

    return DashboardOverviewResponse(
        clinic_id=ctx.clinic_id,
        clinic_name=ctx.clinic.name,
        role=ctx.role,
        period_days=days,
        reference_date=today_brt,
        agenda=agenda_metrics,
        entities=entities,
        financial=financial_metrics,
        clinical=clinical_metrics,
        alerts=alerts,
        recent_audit=recent_audit,
    )
