"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileSignature,
  FileText,
  FlaskConical,
  RefreshCw,
  Send,
  ShieldCheck,
  Stethoscope,
  Tags,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  APPOINTMENT_STATUS_META,
  FINANCIAL_CATEGORY_LABELS,
  formatAgeBR,
  formatCentsBRL,
  formatDateBR,
  formatDateTimeBR,
  formatTimeBR,
  ROLE_LABELS,
} from "@/lib/formatters";
import type { DashboardOverview } from "@/lib/types";

const STATUS_BAR_COLOR: Record<string, string> = {
  AGENDADA: "bg-sky-500",
  CONFIRMADA: "bg-emerald-500",
  REALIZADA: "bg-brand-600",
  FALTOU: "bg-amber-500",
  CANCELADA: "bg-rose-400",
};

const PERIOD_OPTIONS = [
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
] as const;

export default function DashboardPage() {
  const { activeClinicId, role, user } = useAuth();
  const [periodDays, setPeriodDays] = useState<number>(30);
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!activeClinicId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardOverview>(
        `/dashboard/overview?days=${periodDays}`
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar os indicadores do dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, periodDays]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const firstName = user?.name?.split(" ")[0] || "Usuário";
  const maxDailyTotal = Math.max(
    1,
    ...(data?.agenda.daily_series.map((d) => d.total) ?? [1])
  );
  const maxSpecTotal = Math.max(
    1,
    ...(data?.agenda.by_specialty.map((s) => s.total) ?? [1])
  );

  return (
    <div className="space-y-6">
      {/* Cabeçalho executivo + seletor de período + atalhos */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Dashboard
            </h1>
            {role && (
              <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                {ROLE_LABELS[role]}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Olá, <strong className="text-slate-900">{firstName}</strong> — visão
            consolidada de{" "}
            <strong className="text-slate-900">
              {data?.clinic_name ?? "sua clínica ativa"}
            </strong>
            {data?.reference_date ? ` • Ref.: ${formatDateBR(data.reference_date)}` : ""}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de janela de análise */}
          <div
            role="group"
            aria-label="Período de análise"
            className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setPeriodDays(opt.days)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  periodDays === opt.days
                    ? "bg-brand-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Atualizar
          </button>

          <Link
            href="/agenda"
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
            Abrir agenda
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : data ? (
        <>
          {/* Alertas prioritários acionáveis */}
          {data.alerts.length > 0 && (
            <section
              aria-label="Alertas e pendências prioritárias"
              className="grid gap-3 md:grid-cols-2"
            >
              {data.alerts.map((alert, idx) => {
                const styles =
                  alert.severity === "danger"
                    ? "border-rose-200 bg-rose-50/90 text-rose-900"
                    : alert.severity === "warning"
                      ? "border-amber-200 bg-amber-50/90 text-amber-950"
                      : "border-sky-200 bg-sky-50/90 text-sky-950";
                const iconColor =
                  alert.severity === "danger"
                    ? "text-rose-600"
                    : alert.severity === "warning"
                      ? "text-amber-600"
                      : "text-sky-600";

                return (
                  <Link
                    key={idx}
                    href={alert.href}
                    className={`group flex items-start justify-between gap-3 rounded-2xl border p-4 transition hover:shadow-sm ${styles}`}
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle
                        className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`}
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-sm font-bold">{alert.title}</p>
                        <p className="mt-0.5 text-xs opacity-85">{alert.detail}</p>
                      </div>
                    </div>
                    <ArrowRight
                      className="mt-1 h-4 w-4 shrink-0 opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </section>
          )}

          {/* Linha 1: 4 Cards KPI Principais */}
          <section
            aria-label="Indicadores principais"
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {/* KPI 1: Atendimentos Hoje */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Atendimentos hoje
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                {data.agenda.today_total}
              </p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                <span>{data.agenda.today_consultas} consulta(s)</span>
                <span>•</span>
                <span>{data.agenda.today_procedimentos} exame(s)</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                <span className="font-medium text-emerald-700">
                  {data.agenda.today_confirmed + data.agenda.today_completed} confirm./realiz.
                </span>
                <span className="font-medium text-amber-700">
                  {data.agenda.today_pending_confirmation} a confirmar
                </span>
              </div>
            </div>

            {/* KPI 2: Taxa de Faltas & Confirmação (dor central do produto) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Taxa de faltas ({periodDays}d)
                </span>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                    data.agenda.no_show_rate_pct >= 20
                      ? "bg-rose-50 text-rose-700"
                      : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {data.agenda.no_show_rate_pct >= 20 ? (
                    <TrendingUp className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-5 w-5" aria-hidden="true" />
                  )}
                </span>
              </div>
              <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                {data.agenda.no_show_rate_pct.toFixed(1).replace(".", ",")}%
              </p>
              <p className="mt-2 text-xs text-slate-600">
                {data.agenda.period_no_show} falta(s) • {data.agenda.period_completed}{" "}
                realizada(s)
              </p>
              <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                <span className="font-medium text-brand-700">
                  Confirmação: {data.agenda.confirmation_rate_pct.toFixed(0)}%
                </span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                  {data.agenda.reminders_sent_period} lembrete(s)
                </span>
              </div>
            </div>

            {/* KPI 3: Base de Pacientes & Equipe */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Pacientes ativos
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                {data.entities.active_patients}
              </p>
              <p className="mt-2 text-xs text-slate-600">
                +{data.entities.new_patients_period} novo(s) nos últimos {periodDays} dias
              </p>
              <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                <span>{data.entities.active_doctors} médico(s)</span>
                <span>{data.entities.active_procedures} exame(s)/proc.</span>
              </div>
            </div>

            {/* KPI 4: Adaptativo por perfil (Financeiro p/ Gestor/Secretária | Clínico p/ Médico) */}
            {data.financial ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {data.financial.can_view_payables
                      ? "Saldo realizado (BRL)"
                      : "Recebido (BRL)"}
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <Wallet className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
                <p
                  className={`mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl ${
                    data.financial.can_view_payables &&
                    (data.financial.net_settled_cents ?? 0) < 0
                      ? "text-rose-700"
                      : "text-slate-900"
                  }`}
                >
                  {formatCentsBRL(
                    data.financial.can_view_payables
                      ? (data.financial.net_settled_cents ?? 0)
                      : data.financial.receivable_settled_cents
                  )}
                </p>
                <p className="mt-2 text-xs text-slate-600">
                  A receber:{" "}
                  <strong className="text-emerald-700">
                    {formatCentsBRL(data.financial.receivable_pending_cents)}
                  </strong>
                </p>
                <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                  {data.financial.can_view_payables ? (
                    <span className="text-slate-600">
                      A pagar:{" "}
                      <strong className="text-rose-700">
                        {formatCentsBRL(data.financial.payable_pending_cents ?? 0)}
                      </strong>
                    </span>
                  ) : (
                    <span className="text-slate-600">Contas a receber</span>
                  )}
                  {(data.financial.receivable_overdue_count +
                    (data.financial.payable_overdue_count ?? 0)) > 0 ? (
                    <span className="font-semibold text-rose-700">
                      {data.financial.receivable_overdue_count +
                        (data.financial.payable_overdue_count ?? 0)}{" "}
                      vencida(s)
                    </span>
                  ) : (
                    <span className="font-medium text-emerald-700">Em dia</span>
                  )}
                </div>
              </div>
            ) : data.clinical ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Minha rotina clínica
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                    <ClipboardList className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                  {data.clinical.my_completed_period}
                </p>
                <p className="mt-2 text-xs text-slate-600">
                  atendimento(s) realizado(s) • {data.clinical.my_appointments_today} hoje
                </p>
                <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                  <span className="font-medium text-amber-800">
                    {data.clinical.my_pending_records_count} PEP pend.
                  </span>
                  <span className="font-medium text-brand-700">
                    {data.entities.prescriptions_signed_period} receita(s) assin.
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Receitas assinadas ({periodDays}d)
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <FileSignature className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
                  {data.entities.prescriptions_signed_period}
                </p>
                <p className="mt-2 text-xs text-slate-600">
                  {data.entities.prescriptions_draft_count} em rascunho
                </p>
              </div>
            )}
          </section>

          {/* Linha 2: Gráfico de Volume Diário + Distribuição por Status */}
          <section className="grid gap-6 lg:grid-cols-3">
            {/* Gráfico de Barras Empilhadas: Consultas vs Exames/Procedimentos */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Volume diário de atendimentos
                  </h2>
                  <p className="text-xs text-slate-600">
                    Comparativo entre consultas médicas e procedimentos/exames (excluindo
                    cancelados).
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-brand-600" />
                    Consultas
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
                    Exames / Proc.
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                    Faltas
                  </span>
                </div>
              </div>

              <div className="mt-6 flex h-48 items-end gap-2 sm:gap-3">
                {data.agenda.daily_series.map((pt) => {
                  const totalHeightPct =
                    pt.total > 0 ? Math.max(12, Math.round((pt.total / maxDailyTotal) * 100)) : 4;
                  const procRatio = pt.total > 0 ? (pt.procedimentos / pt.total) * 100 : 0;
                  const consRatio = pt.total > 0 ? (pt.consultas / pt.total) * 100 : 0;
                  const isToday = pt.date === data.reference_date;

                  return (
                    <div
                      key={pt.date}
                      className="group relative flex h-full flex-1 flex-col items-center justify-end"
                      title={`${pt.label}: ${pt.consultas} consulta(s), ${pt.procedimentos} exame(s), ${pt.faltas} falta(s)`}
                    >
                      <span className="mb-1 text-[11px] font-bold text-slate-700">
                        {pt.total > 0 ? pt.total : ""}
                      </span>

                      <div
                        className={`flex w-full max-w-[38px] flex-col justify-end overflow-hidden rounded-t-lg transition-all ${
                          pt.total === 0 ? "bg-slate-100" : "shadow-xs group-hover:opacity-90"
                        }`}
                        style={{ height: `${totalHeightPct}%` }}
                      >
                        {pt.procedimentos > 0 && (
                          <div
                            className="w-full bg-sky-400"
                            style={{ height: `${procRatio}%` }}
                          />
                        )}
                        {pt.consultas > 0 && (
                          <div
                            className="w-full bg-brand-600"
                            style={{ height: `${consRatio}%` }}
                          />
                        )}
                      </div>

                      {pt.faltas > 0 && (
                        <span
                          className="mt-1 h-1.5 w-1.5 rounded-full bg-amber-500"
                          title={`${pt.faltas} falta(s)`}
                        />
                      )}

                      <span
                        className={`mt-1.5 text-[10px] font-medium ${
                          isToday ? "font-bold text-brand-700" : "text-slate-500"
                        }`}
                      >
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Distribuição por Status da Agenda */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Status da agenda ({periodDays}d)
                  </h2>
                  <p className="text-xs text-slate-600">
                    {data.agenda.period_total} agendamento(s) no período
                  </p>
                </div>
                <Activity className="h-5 w-5 text-brand-600" aria-hidden="true" />
              </div>

              <div className="mt-5 space-y-3.5">
                {data.agenda.status_breakdown.map((item) => (
                  <div key={item.status}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">{item.label}</span>
                      <span className="font-mono text-slate-600">
                        <strong className="text-slate-900">{item.count}</strong> ({item.pct.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${
                          STATUS_BAR_COLOR[item.status] ?? "bg-slate-400"
                        }`}
                        style={{ width: `${Math.min(100, item.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-center text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <p className="text-slate-500">Consultas</p>
                  <p className="mt-0.5 text-base font-bold text-slate-900">
                    {data.agenda.period_consultas}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <p className="text-slate-500">Exames / Proc.</p>
                  <p className="mt-0.5 text-base font-bold text-slate-900">
                    {data.agenda.period_procedimentos}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Linha 3: Próximos Atendimentos + Painel Financeiro (ou Painel Clínico PEP) */}
          <section className="grid gap-6 lg:grid-cols-2">
            {/* Próximos Atendimentos */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Próximos atendimentos
                  </h2>
                  <p className="text-xs text-slate-600">
                    Consultas e procedimentos agendados ou confirmados
                  </p>
                </div>
                <Link
                  href="/agenda"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                >
                  Ver agenda completa
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {data.agenda.upcoming_appointments.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Nenhum atendimento futuro pendente no momento.
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100">
                  {data.agenda.upcoming_appointments.map((appt) => {
                    const meta = APPOINTMENT_STATUS_META[appt.status];
                    return (
                      <li
                        key={appt.id}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                              <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                              {formatDateBR(appt.start_time)} • {formatTimeBR(appt.start_time)}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            {appt.type === "PROCEDIMENTO" && (
                              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                                Exame
                              </span>
                            )}
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 truncate text-sm font-bold text-slate-900">
                            {role === "MEDICO" ? (
                              <Link
                                href={`/pacientes/${appt.patient_id}?appointment=${appt.id}`}
                                className="hover:text-brand-700 hover:underline"
                              >
                                {appt.patient_name}
                              </Link>
                            ) : (
                              <span>{appt.patient_name}</span>
                            )}
                            {formatAgeBR(appt.patient_age_years) && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                {formatAgeBR(appt.patient_age_years)}
                              </span>
                            )}
                          </p>
                          <p className="truncate text-xs text-slate-600">
                            {appt.procedure_name
                              ? `${appt.procedure_name}${appt.doctor_name ? ` • ${appt.doctor_name}` : ""}`
                              : `${appt.doctor_name ?? "Médico"}${appt.doctor_specialty ? ` (${appt.doctor_specialty})` : ""}`}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
                          {appt.confirmed ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 font-medium text-emerald-800">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Confirmado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 font-medium text-amber-800">
                              Aguardando conf.
                            </span>
                          )}
                          {appt.reminder_sent && (
                            <span
                              title="Lembrete enviado"
                              className="inline-flex items-center rounded-lg bg-slate-100 p-1 text-slate-600"
                            >
                              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Painel Direito: Financeiro (GESTOR / SECRETARIA) ou Clínico PEP (MEDICO) */}
            {data.financial ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {data.financial.can_view_payables
                        ? "Resumo financeiro & vencimentos"
                        : "Contas a receber & vencimentos"}
                    </h2>
                    <p className="text-xs text-slate-600">
                      Valores em BRL — recebimentos e despesas pendentes
                    </p>
                  </div>
                  <Link
                    href="/financeiro"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                  >
                    Abrir financeiro
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div
                  className={`mt-4 grid gap-3 ${
                    data.financial.can_view_payables ? "sm:grid-cols-3" : "sm:grid-cols-2"
                  }`}
                >
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                    <p className="text-[11px] font-semibold text-emerald-900">Recebido</p>
                    <p className="mt-1 text-base font-extrabold text-emerald-950">
                      {formatCentsBRL(data.financial.receivable_settled_cents)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-800">
                      Pendente: {formatCentsBRL(data.financial.receivable_pending_cents)}
                    </p>
                  </div>

                  {data.financial.can_view_payables && (
                    <>
                      <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
                        <p className="text-[11px] font-semibold text-rose-900">Pago</p>
                        <p className="mt-1 text-base font-extrabold text-rose-950">
                          {formatCentsBRL(data.financial.payable_settled_cents ?? 0)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-rose-800">
                          Pendente: {formatCentsBRL(data.financial.payable_pending_cents ?? 0)}
                        </p>
                      </div>

                      <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-3">
                        <p className="text-[11px] font-semibold text-brand-900">
                          Saldo projetado
                        </p>
                        <p className="mt-1 text-base font-extrabold text-brand-950">
                          {formatCentsBRL(data.financial.projected_balance_cents ?? 0)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-brand-800">
                          Realizado: {formatCentsBRL(data.financial.net_settled_cents ?? 0)}
                        </p>
                      </div>
                    </>
                  )}

                  {!data.financial.can_view_payables && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                      <p className="text-[11px] font-semibold text-amber-900">
                        Recebimentos em atraso
                      </p>
                      <p className="mt-1 text-base font-extrabold text-amber-950">
                        {formatCentsBRL(data.financial.receivable_overdue_cents)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-800">
                        {data.financial.receivable_overdue_count} título(s) vencido(s)
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Próximos vencimentos / títulos em atraso
                  </p>
                  {data.financial.upcoming_due_entries.length === 0 ? (
                    <p className="mt-2 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                      Nenhum título pendente no financeiro.
                    </p>
                  ) : (
                    <ul className="mt-2 divide-y divide-slate-100">
                      {data.financial.upcoming_due_entries.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  entry.type === "RECEBER"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                {entry.type === "RECEBER" ? "Receber" : "Pagar"}
                              </span>
                              {entry.is_overdue && (
                                <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  Vencido
                                </span>
                              )}
                              <span className="truncate font-semibold text-slate-900">
                                {entry.description}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {FINANCIAL_CATEGORY_LABELS[entry.category]} • Venc.:{" "}
                              {formatDateBR(entry.due_date)}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-xs font-bold ${
                              entry.type === "RECEBER" ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {entry.type === "RECEBER" ? "+" : "-"}
                            {formatCentsBRL(entry.amount_cents)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : data.clinical ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Painel Clínico (PEP &amp; Documentos)
                    </h2>
                    <p className="text-xs text-slate-600">
                      Acesso exclusivo do médico — RN-12, RN-13 e RN-64
                    </p>
                  </div>
                  <Link
                    href="/prontuario"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                  >
                    Abrir prontuário
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Link
                    href="/prontuario"
                    className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 transition hover:shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-900">
                        Prontuários pendentes
                      </span>
                      <ClipboardList className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    </div>
                    <p className="mt-1.5 text-2xl font-extrabold text-amber-950">
                      {data.clinical.my_pending_records_count}
                    </p>
                    <p className="mt-0.5 text-[11px] text-amber-800">
                      Consultas realizadas sem evolução lançada
                    </p>
                  </Link>

                  <Link
                    href="/receitas"
                    className="rounded-xl border border-brand-200 bg-brand-50/70 p-3.5 transition hover:shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-brand-900">
                        Receitas em rascunho
                      </span>
                      <FileSignature className="h-4 w-4 text-brand-700" aria-hidden="true" />
                    </div>
                    <p className="mt-1.5 text-2xl font-extrabold text-brand-950">
                      {data.clinical.my_draft_prescriptions_count}
                    </p>
                    <p className="mt-0.5 text-[11px] text-brand-800">
                      Aguardando assinatura ICP-Brasil
                    </p>
                  </Link>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Atestados / Docs ({periodDays}d)
                      </span>
                      <FileText className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    </div>
                    <p className="mt-1.5 text-2xl font-extrabold text-slate-900">
                      {data.clinical.documents_issued_period}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Atestados, declarações e laudos emitidos
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Exames &amp; Encaminhamentos
                      </span>
                      <Send className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    </div>
                    <p className="mt-1.5 text-2xl font-extrabold text-slate-900">
                      {data.clinical.pending_exam_requests_count} /{" "}
                      {data.clinical.active_referrals_count}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Exames solicitados • Encaminhamentos ativos
                    </p>
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          {/* Linha 4: Desempenho por Especialidade/Equipe + Auditoria / Cadastros */}
          <section className="grid gap-6 lg:grid-cols-2">
            {/* Ranking de Especialidades e Equipe Médica */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Demanda por especialidade &amp; equipe
                  </h2>
                  <p className="text-xs text-slate-600">
                    Atendimentos ativos nos últimos {periodDays} dias
                  </p>
                </div>
                <Stethoscope className="h-5 w-5 text-brand-600" aria-hidden="true" />
              </div>

              {data.agenda.by_specialty.length === 0 ? (
                <p className="mt-4 rounded-xl bg-slate-50 p-5 text-center text-xs text-slate-500">
                  Sem atendimentos registrados neste período.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {data.agenda.by_specialty.map((sp) => {
                    const widthPct = Math.max(8, Math.round((sp.total / maxSpecTotal) * 100));
                    return (
                      <div key={sp.name}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate font-semibold text-slate-800">{sp.name}</span>
                          <span className="shrink-0 text-slate-600">
                            <strong className="text-slate-900">{sp.total}</strong> atend. •{" "}
                            {sp.completed} realiz.
                            {sp.no_show > 0 ? ` • ${sp.no_show} falta(s)` : ""}
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-brand-600"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {data.agenda.by_doctor.length > 0 && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Médicos com maior volume
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {data.agenda.by_doctor.map((doc) => (
                      <div
                        key={doc.name}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-semibold text-slate-800">{doc.name}</span>
                        <span className="shrink-0 font-mono text-slate-600">
                          {doc.total} ({doc.completed} ok)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Direita: Auditoria Recente (GESTOR) ou Atalhos de Operação (MEDICO/SECRETARIA) */}
            {role === "GESTOR" ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Trilha de auditoria recente (LGPD)
                    </h2>
                    <p className="text-xs text-slate-600">
                      Últimos registros de acesso e operações críticas (RN-01)
                    </p>
                  </div>
                  <Link
                    href="/clinica"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                  >
                    Ver auditoria
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {data.recent_audit.length === 0 ? (
                  <p className="mt-4 rounded-xl bg-slate-50 p-5 text-center text-xs text-slate-500">
                    Nenhum evento de auditoria registrado ainda nesta clínica.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {data.recent_audit.map((log) => (
                      <li
                        key={log.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ShieldCheck
                            className="h-4 w-4 shrink-0 text-brand-600"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">
                              <span className="font-mono text-brand-700">{log.action}</span> •{" "}
                              {log.entity_type}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {log.user_name ?? "Sistema"}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {formatDateTimeBR(log.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Mini resumo de cadastros para o Gestor */}
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center text-xs">
                  <Link
                    href="/especialidades"
                    className="rounded-xl bg-slate-50 p-2 hover:bg-slate-100"
                  >
                    <p className="text-[11px] text-slate-500">Especialidades</p>
                    <p className="font-bold text-slate-900">{data.entities.active_specialties}</p>
                  </Link>
                  <Link
                    href="/procedimentos"
                    className="rounded-xl bg-slate-50 p-2 hover:bg-slate-100"
                  >
                    <p className="text-[11px] text-slate-500">Procedimentos</p>
                    <p className="font-bold text-slate-900">{data.entities.active_procedures}</p>
                  </Link>
                  <Link
                    href="/receitas"
                    className="rounded-xl bg-slate-50 p-2 hover:bg-slate-100"
                  >
                    <p className="text-[11px] text-slate-500">Receitas ({periodDays}d)</p>
                    <p className="font-bold text-slate-900">
                      {data.entities.prescriptions_signed_period}
                    </p>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Cadastros &amp; atalhos rápidos
                    </h2>
                    <p className="text-xs text-slate-600">
                      Acesso direto às rotinas mais usadas na clínica
                    </p>
                  </div>
                  <UserCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Link
                    href="/pacientes"
                    className="flex items-center gap-3 rounded-xl border border-slate-200 p-3.5 transition hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <Users className="h-5 w-5 text-brand-600" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {data.entities.active_patients} Pacientes
                      </p>
                      <p className="text-xs text-slate-500">Cadastrar ou consultar</p>
                    </div>
                  </Link>

                  <Link
                    href="/medicos"
                    className="flex items-center gap-3 rounded-xl border border-slate-200 p-3.5 transition hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <Stethoscope className="h-5 w-5 text-brand-600" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {data.entities.active_doctors} Médicos
                      </p>
                      <p className="text-xs text-slate-500">Corpo clínico e horários</p>
                    </div>
                  </Link>

                  <Link
                    href="/especialidades"
                    className="flex items-center gap-3 rounded-xl border border-slate-200 p-3.5 transition hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <Tags className="h-5 w-5 text-brand-600" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {data.entities.active_specialties} Especialidades
                      </p>
                      <p className="text-xs text-slate-500">Catálogo da clínica</p>
                    </div>
                  </Link>

                  <Link
                    href="/procedimentos"
                    className="flex items-center gap-3 rounded-xl border border-slate-200 p-3.5 transition hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <FlaskConical className="h-5 w-5 text-brand-600" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {data.entities.active_procedures} Procedimentos
                      </p>
                      <p className="text-xs text-slate-500">Exames e agendamentos</p>
                    </div>
                  </Link>
                </div>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
