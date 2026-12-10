"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Wallet,
  XCircle,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  FINANCIAL_CATEGORY_LABELS,
  formatAgeBR,
  formatCentsBRL,
  formatDateBR,
  formatDateTimeBR,
  parseBRLToCents,
  PAYABLE_CATEGORIES,
  PAYMENT_METHOD_LABELS,
  RECEIVABLE_CATEGORIES,
  toISODateLocal,
} from "@/lib/formatters";
import type {
  Appointment,
  FinancialCategory,
  FinancialEntry,
  FinancialEntryType,
  FinancialSummary,
  Patient,
  PaymentMethod,
} from "@/lib/types";

const PAYMENT_METHODS: PaymentMethod[] = [
  "PIX",
  "CARTAO_CREDITO",
  "CARTAO_DEBITO",
  "DINHEIRO",
  "BOLETO",
  "TRANSFERENCIA",
  "CONVENIO",
  "OUTRO",
];

type TabMode = "RECEBER" | "PAGAR" | "TODOS";

export default function FinanceiroPage() {
  const { activeClinicId, role } = useAuth();
  const isGestor = role === "GESTOR";
  const canAccess = role === "GESTOR" || role === "SECRETARIA";

  const [tab, setTab] = useState<TabMode>("RECEBER");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [search, setSearch] = useState("");

  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [entries, setEntries] = useState<FinancialEntry[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal Criar / Editar lançamento
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FinancialEntry | null>(null);
  const [formType, setFormType] = useState<FinancialEntryType>("RECEBER");
  const [formCategory, setFormCategory] = useState<FinancialCategory>("CONSULTA_PARTICULAR");
  const [formDescription, setFormDescription] = useState("");
  const [formCounterparty, setFormCounterparty] = useState("");
  const [formAmountBRL, setFormAmountBRL] = useState("");
  const [formDueDate, setFormDueDate] = useState(() => toISODateLocal(new Date()));
  const [formPaymentMethod, setFormPaymentMethod] = useState<PaymentMethod>("PIX");
  const [formAlreadySettled, setFormAlreadySettled] = useState(false);
  const [formAppointmentId, setFormAppointmentId] = useState("");
  const [formPatientId, setFormPatientId] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Modal Dar baixa (Quitar)
  const [settleTarget, setSettleTarget] = useState<FinancialEntry | null>(null);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>("PIX");
  const [settleNotes, setSettleNotes] = useState("");

  // Modal Cancelar (RN-03)
  const [cancelTarget, setCancelTarget] = useState<FinancialEntry | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const loadData = useCallback(async () => {
    if (!activeClinicId || !canAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (tab === "RECEBER" || !isGestor) qs.set("type", "RECEBER");
      else if (tab === "PAGAR") qs.set("type", "PAGAR");

      if (statusFilter) qs.set("status", statusFilter);
      if (categoryFilter) qs.set("category", categoryFilter);
      if (overdueOnly) qs.set("overdue_only", "true");
      if (search.trim()) qs.set("q", search.trim());

      const [sumData, entriesData, patsData, apptsData] = await Promise.all([
        apiFetch<FinancialSummary>("/financial/summary"),
        apiFetch<FinancialEntry[]>(`/financial/entries?${qs.toString()}`),
        apiFetch<Patient[]>("/patients"),
        apiFetch<Appointment[]>("/appointments?view=all"),
      ]);
      setSummary(sumData);
      setEntries(entriesData);
      setPatients(patsData);
      setAppointments(apptsData.filter((a) => a.status !== "CANCELADA"));
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar dados financeiros.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, canAccess, isGestor, tab, statusFilter, categoryFilter, overdueOnly, search]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData();
    }, 150);
    return () => clearTimeout(t);
  }, [loadData]);

  if (!canAccess) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
        A área financeira é restrita aos perfis <strong>Gestor da clínica</strong> e{" "}
        <strong>Secretária / Recepcionista</strong> (Contas a Receber).
      </div>
    );
  }

  const openCreateModal = (type: FinancialEntryType) => {
    setEditing(null);
    setFormType(type);
    setFormCategory(type === "RECEBER" ? "CONSULTA_PARTICULAR" : "MATERIAL_EXPEDIENTE");
    setFormDescription("");
    setFormCounterparty("");
    setFormAmountBRL("");
    setFormDueDate(toISODateLocal(new Date()));
    setFormPaymentMethod(type === "RECEBER" ? "PIX" : "BOLETO");
    setFormAlreadySettled(false);
    setFormAppointmentId("");
    setFormPatientId("");
    setFormNotes("");
    setFormOpen(true);
  };

  const openEditModal = (entry: FinancialEntry) => {
    setEditing(entry);
    setFormType(entry.type);
    setFormCategory(entry.category);
    setFormDescription(entry.description);
    setFormCounterparty(entry.counterparty ?? "");
    setFormAmountBRL((entry.amount_cents / 100).toFixed(2).replace(".", ","));
    setFormDueDate(entry.due_date);
    setFormPaymentMethod(entry.payment_method ?? "PIX");
    setFormAlreadySettled(entry.status === "QUITADO");
    setFormAppointmentId(entry.appointment_id ?? "");
    setFormPatientId(entry.patient_id ?? "");
    setFormNotes(entry.notes ?? "");
    setFormOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountCents = parseBRLToCents(formAmountBRL);
    if (amountCents <= 0) {
      setFeedback({ type: "err", text: "Informe um valor válido em reais (ex.: 250,00)." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      if (editing) {
        await apiFetch<FinancialEntry>(`/financial/entries/${editing.id}`, {
          method: "PATCH",
          body: {
            category: formCategory,
            description: formDescription,
            counterparty: formCounterparty || null,
            amount_cents: amountCents,
            due_date: formDueDate,
            payment_method: formPaymentMethod,
            notes: formNotes || null,
          },
        });
        setFeedback({ type: "ok", text: "Lançamento financeiro atualizado." });
      } else {
        await apiFetch<FinancialEntry>("/financial/entries", {
          method: "POST",
          body: {
            type: formType,
            category: formCategory,
            description: formDescription,
            counterparty: formCounterparty || null,
            amount_cents: amountCents,
            due_date: formDueDate,
            status: formAlreadySettled ? "QUITADO" : "PENDENTE",
            payment_method: formPaymentMethod,
            appointment_id: formType === "RECEBER" && formAppointmentId ? formAppointmentId : null,
            patient_id: formType === "RECEBER" && formPatientId ? formPatientId : null,
            notes: formNotes || null,
          },
        });
        setFeedback({
          type: "ok",
          text:
            formType === "RECEBER"
              ? "Conta a receber registrada com sucesso."
              : "Conta a pagar registrada com sucesso.",
        });
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao salvar lançamento financeiro.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<FinancialEntry>(`/financial/entries/${settleTarget.id}/settle`, {
        method: "POST",
        body: {
          payment_method: settleMethod,
          notes: settleNotes || undefined,
        },
      });
      setSettleTarget(null);
      setSettleNotes("");
      setFeedback({
        type: "ok",
        text:
          settleTarget.type === "RECEBER"
            ? "Recebimento confirmado com sucesso."
            : "Pagamento registrado com sucesso.",
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao dar baixa no lançamento.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<FinancialEntry>(`/financial/entries/${cancelTarget.id}/cancel`, {
        method: "POST",
        body: { cancel_reason: cancelReason },
      });
      setCancelTarget(null);
      setCancelReason("");
      setFeedback({
        type: "ok",
        text: "Lançamento cancelado e preservado no histórico financeiro (RN-03).",
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao cancelar lançamento.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const filterCategoryOptions: FinancialCategory[] =
    tab === "RECEBER" || !isGestor
      ? RECEIVABLE_CATEGORIES
      : tab === "PAGAR"
        ? PAYABLE_CATEGORIES
        : [...RECEIVABLE_CATEGORIES, ...PAYABLE_CATEGORIES];

  const formCategoryOptions =
    formType === "RECEBER" ? RECEIVABLE_CATEGORIES : PAYABLE_CATEGORIES;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Financeiro</h1>
          <p className="text-sm text-slate-600">
            Controle de Contas a Receber (consultas, exames e planos de saúde) e Contas a Pagar (materiais, patrimônio e despesas) em BRL.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openCreateModal("RECEBER")}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Conta a Receber
          </button>
          {isGestor && (
            <button
              type="button"
              onClick={() => openCreateModal("PAGAR")}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Conta a Pagar
            </button>
          )}
        </div>
      </div>

      {/* Cards de resumo financeiro em BRL */}
      {summary && (
        <section
          aria-label="Resumo financeiro em reais"
          className={`grid gap-4 ${isGestor ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-2"}`}
        >
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                A Receber (Pendente)
              </span>
              <ArrowDownCircle className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {formatCentsBRL(summary.receivable_pending_cents)}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Já recebido: <strong>{formatCentsBRL(summary.receivable_settled_cents)}</strong>
            </p>
            {summary.receivable_overdue_cents > 0 && (
              <p className="mt-1 text-xs font-semibold text-amber-700">
                Em atraso: {formatCentsBRL(summary.receivable_overdue_cents)}
              </p>
            )}
          </div>

          {!isGestor && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Total Recebido
                </span>
                <CheckCircle2 className="h-5 w-5 text-brand-600" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-700">
                {formatCentsBRL(summary.receivable_settled_cents)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {summary.receivable_count} lançamentos ativos de recebimento
              </p>
            </div>
          )}

          {isGestor && (
            <>
              <div className="rounded-2xl border border-rose-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-rose-700">
                    A Pagar (Pendente)
                  </span>
                  <ArrowUpCircle className="h-5 w-5 text-rose-600" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {formatCentsBRL(summary.payable_pending_cents)}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Já pago: <strong>{formatCentsBRL(summary.payable_settled_cents)}</strong>
                </p>
                {summary.payable_overdue_cents > 0 && (
                  <p className="mt-1 text-xs font-semibold text-rose-700">
                    Vencido: {formatCentsBRL(summary.payable_overdue_cents)}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Saldo Realizado (Caixa)
                  </span>
                  <Wallet className="h-5 w-5 text-brand-600" aria-hidden="true" />
                </div>
                <p
                  className={`mt-2 text-2xl font-bold ${
                    summary.balance_realized_cents >= 0 ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {formatCentsBRL(summary.balance_realized_cents)}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Recebido ({formatCentsBRL(summary.receivable_settled_cents)}) − Pago (
                  {formatCentsBRL(summary.payable_settled_cents)})
                </p>
              </div>

              <div className="rounded-2xl border border-brand-200 bg-brand-50/40 p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-brand-800">
                    Saldo Previsto
                  </span>
                  <Wallet className="h-5 w-5 text-brand-700" aria-hidden="true" />
                </div>
                <p
                  className={`mt-2 text-2xl font-bold ${
                    summary.balance_projected_cents >= 0 ? "text-brand-900" : "text-rose-700"
                  }`}
                >
                  {formatCentsBRL(summary.balance_projected_cents)}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Considerando contas pendentes a receber e a pagar
                </p>
              </div>
            </>
          )}
        </section>
      )}

      {/* Abas Contas a Receber / Contas a Pagar / Todos */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "RECEBER"}
          onClick={() => {
            setTab("RECEBER");
            setCategoryFilter("");
          }}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
            tab === "RECEBER"
              ? "bg-emerald-600 text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <ArrowDownCircle className="h-4 w-4" aria-hidden="true" />
          Contas a Receber
        </button>

        {isGestor && (
          <>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "PAGAR"}
              onClick={() => {
                setTab("PAGAR");
                setCategoryFilter("");
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                tab === "PAGAR"
                  ? "bg-rose-600 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
              Contas a Pagar
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={tab === "TODOS"}
              onClick={() => {
                setTab("TODOS");
                setCategoryFilter("");
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                tab === "TODOS"
                  ? "bg-brand-600 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Wallet className="h-4 w-4" aria-hidden="true" />
              Todos os Lançamentos
            </button>
          </>
        )}
      </div>

      {/* Filtros */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Buscar lançamento financeiro"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar descrição, convênio, fornecedor..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por categoria"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 sm:text-sm"
          >
            <option value="">Todas as categorias</option>
            {filterCategoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {FINANCIAL_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 sm:text-sm"
          >
            <option value="">Todos os status</option>
            <option value="PENDENTE">Pendente</option>
            <option value="QUITADO">Recebido / Pago</option>
            <option value="CANCELADO">Cancelado</option>
          </select>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-amber-600"
            />
            Em atraso
          </label>
        </div>
      </section>

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Listagem de lançamentos */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando lançamentos financeiros...
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          Nenhum lançamento encontrado para os filtros selecionados.
        </div>
      ) : (
        <div className="space-y-3">
          {entries.map((entry) => {
            const isReceber = entry.type === "RECEBER";
            const settledLabel = isReceber ? "Recebido" : "Pago";

            return (
              <article
                key={entry.id}
                className={`rounded-2xl border bg-white p-4 shadow-sm ${
                  entry.status === "CANCELADO"
                    ? "border-slate-200 opacity-70"
                    : isReceber
                      ? "border-l-4 border-l-emerald-500 border-slate-200"
                      : "border-l-4 border-l-rose-500 border-slate-200"
                }`}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          isReceber
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-rose-50 text-rose-800"
                        }`}
                      >
                        {isReceber ? "A Receber" : "A Pagar"}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {FINANCIAL_CATEGORY_LABELS[entry.category]}
                      </span>
                      {entry.status === "QUITADO" ? (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          {settledLabel}
                        </span>
                      ) : entry.status === "CANCELADO" ? (
                        <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          Cancelado
                        </span>
                      ) : entry.is_overdue ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Em atraso
                        </span>
                      ) : (
                        <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                          Pendente
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-slate-900">{entry.description}</h2>

                    <p className="text-xs text-slate-600">
                      Vencimento: <strong>{formatDateBR(entry.due_date)}</strong>
                      {entry.patient_name && (
                        <>
                          {" "}
                          • Paciente: <strong>{entry.patient_name}</strong>
                          {formatAgeBR(entry.patient_age_years)
                            ? ` (${formatAgeBR(entry.patient_age_years)})`
                            : ""}
                        </>
                      )}
                      {entry.counterparty && (
                        <>
                          {" "}
                          • {isReceber ? "Pagador / Convênio:" : "Fornecedor:"}{" "}
                          <strong>{entry.counterparty}</strong>
                        </>
                      )}
                      {entry.payment_method && (
                        <> • Forma: {PAYMENT_METHOD_LABELS[entry.payment_method]}</>
                      )}
                    </p>

                    {entry.settled_at && (
                      <p className="text-xs text-emerald-700">
                        {settledLabel} em {formatDateTimeBR(entry.settled_at)}
                      </p>
                    )}
                    {entry.cancel_reason && (
                      <p className="text-xs text-rose-700">
                        Motivo do cancelamento: {entry.cancel_reason}
                      </p>
                    )}
                    {entry.notes && <p className="text-xs text-slate-500">Obs.: {entry.notes}</p>}
                  </div>

                  <div className="flex flex-col items-start gap-2.5 lg:items-end">
                    <span
                      className={`text-xl font-bold ${
                        entry.status === "CANCELADO"
                          ? "text-slate-400 line-through"
                          : isReceber
                            ? "text-emerald-700"
                            : "text-rose-700"
                      }`}
                    >
                      {isReceber ? "+" : "−"} {formatCentsBRL(entry.amount_cents)}
                    </span>

                    {entry.status !== "CANCELADO" && (
                      <div className="flex flex-wrap gap-2">
                        {entry.status === "PENDENTE" && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettleTarget(entry);
                              setSettleMethod(entry.payment_method ?? "PIX");
                              setSettleNotes("");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {isReceber ? "Confirmar recebimento" : "Registrar pagamento"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(entry)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(entry);
                            setCancelReason("");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar Lançamento */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing
            ? "Editar lançamento financeiro"
            : formType === "RECEBER"
              ? "Nova Conta a Receber"
              : "Nova Conta a Pagar"
        }
        description={
          formType === "RECEBER"
            ? "Registre pagamentos particulares ou repasses de planos de saúde referentes a consultas e exames."
            : "Registre compras de materiais de expediente, insumos para procedimentos, patrimônio ou despesas."
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          <div>
            <label htmlFor="fin-category" className="block text-sm font-medium text-slate-700">
              Categoria *
            </label>
            <select
              id="fin-category"
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value as FinancialCategory)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {formCategoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {FINANCIAL_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fin-desc" className="block text-sm font-medium text-slate-700">
              Descrição *
            </label>
            <input
              id="fin-desc"
              type="text"
              required
              minLength={2}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder={
                formType === "RECEBER"
                  ? "Ex.: Consulta Cardiologia / Repasse Plano Unimed"
                  : "Ex.: Compra de luvas descartáveis / Papel A4 / Equipamento"
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fin-amount" className="block text-sm font-medium text-slate-700">
                Valor (R$ BRL) *
              </label>
              <input
                id="fin-amount"
                type="text"
                required
                value={formAmountBRL}
                onChange={(e) => setFormAmountBRL(e.target.value)}
                placeholder="Ex.: 280,00"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="fin-due" className="block text-sm font-medium text-slate-700">
                Data de vencimento *
              </label>
              <input
                id="fin-due"
                type="date"
                required
                value={formDueDate}
                onChange={(e) => setFormDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fin-counterparty" className="block text-sm font-medium text-slate-700">
                {formType === "RECEBER"
                  ? "Pagador / Plano de Saúde"
                  : "Fornecedor / Favorecido"}
              </label>
              <input
                id="fin-counterparty"
                type="text"
                value={formCounterparty}
                onChange={(e) => setFormCounterparty(e.target.value)}
                placeholder={
                  formType === "RECEBER"
                    ? "Ex.: Unimed, Bradesco Saúde, Particular"
                    : "Ex.: Kalunga, Dental Cremer"
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="fin-method" className="block text-sm font-medium text-slate-700">
                Forma de pagamento
              </label>
              <select
                id="fin-method"
                value={formPaymentMethod}
                onChange={(e) => setFormPaymentMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!editing && formType === "RECEBER" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fin-patient" className="block text-sm font-medium text-slate-700">
                  Paciente vinculado (opcional)
                </label>
                <select
                  id="fin-patient"
                  value={formPatientId}
                  onChange={(e) => setFormPatientId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Nenhum / Lote convênio</option>
                  {patients.map((p) => {
                    const ageTxt = formatAgeBR(p.age_years, p.birth_date);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {ageTxt ? ` (${ageTxt})` : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label htmlFor="fin-appt" className="block text-sm font-medium text-slate-700">
                  Consulta / Exame da agenda (opcional)
                </label>
                <select
                  id="fin-appt"
                  value={formAppointmentId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setFormAppointmentId(id);
                    const found = appointments.find((a) => a.id === id);
                    if (found) setFormPatientId(found.patient_id);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Nenhum</option>
                  {appointments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatDateBR(a.start_time)} — {a.patient_name} (
                      {a.type === "PROCEDIMENTO" ? a.procedure_name : a.doctor_name})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {!editing && (
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={formAlreadySettled}
                onChange={(e) => setFormAlreadySettled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600"
              />
              {formType === "RECEBER"
                ? "Já foi recebido agora (registrar como Recebido)"
                : "Já foi pago agora (registrar como Pago)"}
            </label>
          )}

          <div>
            <label htmlFor="fin-notes" className="block text-sm font-medium text-slate-700">
              Observações / Número da NF ou guia (opcional)
            </label>
            <textarea
              id="fin-notes"
              rows={2}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {submitting ? "Salvando..." : editing ? "Salvar alterações" : "Registrar lançamento"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Dar Baixa */}
      <Modal
        open={settleTarget !== null}
        onClose={() => setSettleTarget(null)}
        title={
          settleTarget?.type === "RECEBER" ? "Confirmar recebimento" : "Registrar pagamento"
        }
        description={
          settleTarget
            ? `${settleTarget.description} — ${formatCentsBRL(settleTarget.amount_cents)}`
            : undefined
        }
      >
        <form onSubmit={handleSettle} className="space-y-4">
          <div>
            <label htmlFor="settle-method" className="block text-sm font-medium text-slate-700">
              Forma de pagamento *
            </label>
            <select
              id="settle-method"
              value={settleMethod}
              onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="settle-notes" className="block text-sm font-medium text-slate-700">
              Observação da quitação (opcional)
            </label>
            <input
              id="settle-notes"
              type="text"
              value={settleNotes}
              onChange={(e) => setSettleNotes(e.target.value)}
              placeholder="Ex.: Comprovante Pix conferido"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSettleTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Confirmar baixa
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Cancelar (RN-03) */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="Cancelar lançamento financeiro"
        description="Nenhum registro financeiro é excluído fisicamente; o lançamento será marcado como cancelado com o motivo (RN-03)."
      >
        <form onSubmit={handleCancel} className="space-y-4">
          <div>
            <label htmlFor="fin-cancel-reason" className="block text-sm font-medium text-slate-700">
              Motivo do cancelamento *
            </label>
            <textarea
              id="fin-cancel-reason"
              required
              minLength={3}
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Descreva o motivo do cancelamento..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
            >
              Confirmar cancelamento
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
