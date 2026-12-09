"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Columns2,
  FileSignature,
  List,
  UserX,
  XCircle,
} from "lucide-react";
import { AgendaCalendar } from "@/components/AgendaCalendar";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  APPOINTMENT_STATUS_META,
  formatDateBR,
  formatTimeBR,
  REMINDER_CHANNEL_LABELS,
  toISODateLocal,
} from "@/lib/formatters";
import type {
  Appointment,
  Doctor,
  Patient,
  ReminderDispatchResult,
  Specialty,
} from "@/lib/types";

type LayoutMode = "split" | "calendar" | "list";

export default function AgendaPage() {
  const { activeClinicId, user, role } = useAuth();
  const [view, setView] = useState<"day" | "week">("day");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("split");
  const [referenceDate, setReferenceDate] = useState<string>(() => toISODateLocal(new Date()));
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>("");
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("");

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [monthAppointments, setMonthAppointments] = useState<Appointment[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal: Nova consulta
  const [createOpen, setCreateOpen] = useState(false);
  const [modalSpecialty, setModalSpecialty] = useState("");
  const [newDoctorId, setNewDoctorId] = useState("");
  const [newPatientId, setNewPatientId] = useState("");
  const [newDate, setNewDate] = useState(() => toISODateLocal(new Date()));
  const [newTime, setNewTime] = useState("09:00");
  const [newNotes, setNewNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Modal: Cancelamento (RN-42)
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  // Modal: Confirmação manual (RN-46)
  const [confirmTarget, setConfirmTarget] = useState<Appointment | null>(null);
  const [confirmNote, setConfirmNote] = useState("");

  const loadData = useCallback(async () => {
    if (!activeClinicId) return;
    setLoading(true);
    try {
      const qsList = new URLSearchParams({ view, date: referenceDate });
      const qsMonth = new URLSearchParams({ view: "month", date: referenceDate });
      if (selectedDoctorId) {
        qsList.set("doctor_id", selectedDoctorId);
        qsMonth.set("doctor_id", selectedDoctorId);
      }
      if (selectedSpecialty) {
        qsList.set("specialty", selectedSpecialty);
        qsMonth.set("specialty", selectedSpecialty);
      }

      const [apptsData, monthData, docsData, specsData, patsData] = await Promise.all([
        apiFetch<Appointment[]>(`/appointments?${qsList.toString()}`),
        apiFetch<Appointment[]>(`/appointments?${qsMonth.toString()}`),
        apiFetch<Doctor[]>("/doctors"),
        apiFetch<Specialty[]>("/specialties"),
        apiFetch<Patient[]>("/patients"),
      ]);
      setAppointments(apptsData);
      setMonthAppointments(monthData);
      setDoctors(docsData);
      setSpecialties(specsData);
      setPatients(patsData);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar a agenda.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, view, referenceDate, selectedDoctorId, selectedSpecialty]);

  const availableSpecialties = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of specialties) {
      counts.set(s.name.trim(), 0);
    }
    for (const d of doctors) {
      const spec = d.specialty.trim();
      counts.set(spec, (counts.get(spec) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [specialties, doctors]);

  const doctorsForSelectedSpecialty = useMemo(() => {
    if (!selectedSpecialty) return doctors;
    return doctors.filter(
      (d) => d.specialty.trim().toLowerCase() === selectedSpecialty.toLowerCase()
    );
  }, [doctors, selectedSpecialty]);

  const doctorsForModalSpecialty = useMemo(() => {
    if (!modalSpecialty) return doctors;
    return doctors.filter(
      (d) => d.specialty.trim().toLowerCase() === modalSpecialty.toLowerCase()
    );
  }, [doctors, modalSpecialty]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const shiftDate = (days: number) => {
    const base = new Date(`${referenceDate}T12:00:00`);
    base.setDate(base.getDate() + days);
    setReferenceDate(toISODateLocal(base));
  };

  const groupedByDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appt of appointments) {
      const dayKey = formatDateBR(appt.start_time);
      const list = map.get(dayKey) ?? [];
      list.push(appt);
      map.set(dayKey, list);
    }
    return Array.from(map.entries());
  }, [appointments]);

  const selectedDayFormatted = useMemo(() => {
    const d = new Date(`${referenceDate}T12:00:00`);
    if (Number.isNaN(d.getTime())) return referenceDate;
    const text = new Intl.DateTimeFormat("pt-BR", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(d);
    return text.charAt(0).toUpperCase() + text.slice(1);
  }, [referenceDate]);

  const handleCreateAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const isoLocal = `${newDate}T${newTime}:00-03:00`;
      await apiFetch<Appointment>("/appointments", {
        method: "POST",
        body: {
          doctor_id: newDoctorId,
          patient_id: newPatientId,
          start_time: isoLocal,
          notes: newNotes || undefined,
        },
      });
      setCreateOpen(false);
      setNewNotes("");
      setReferenceDate(newDate);
      setFeedback({ type: "ok", text: "Consulta agendada com sucesso." });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao agendar consulta.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (appt: Appointment, nextStatus: "REALIZADA" | "FALTOU") => {
    setFeedback(null);
    try {
      await apiFetch<Appointment>(`/appointments/${appt.id}/status`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      setFeedback({
        type: "ok",
        text: `Consulta atualizada para "${APPOINTMENT_STATUS_META[nextStatus].label}".`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao atualizar status.",
      });
    }
  };

  const handleConfirmManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<Appointment>(`/appointments/${confirmTarget.id}/confirm`, {
        method: "POST",
        body: { confirmation_note: confirmNote || undefined },
      });
      setConfirmTarget(null);
      setConfirmNote("");
      setFeedback({ type: "ok", text: "Presença confirmada manualmente." });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao confirmar consulta.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<Appointment>(`/appointments/${cancelTarget.id}/cancel`, {
        method: "POST",
        body: { cancel_reason: cancelReason },
      });
      setCancelTarget(null);
      setCancelReason("");
      setFeedback({
        type: "ok",
        text: "Consulta cancelada e preservada no histórico com motivo registrado.",
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao cancelar consulta.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReminder = async (appt: Appointment) => {
    setFeedback(null);
    try {
      const res = await apiFetch<ReminderDispatchResult>(
        `/appointments/${appt.id}/send-reminder`,
        { method: "POST", body: {} }
      );
      setFeedback({
        type: "ok",
        text: `Lembrete enviado via ${REMINDER_CHANNEL_LABELS[res.channel as keyof typeof REMINDER_CHANNEL_LABELS] ?? res.channel}: "${res.message_preview}"`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao enviar lembrete.",
      });
    }
  };

  const openNewModal = (targetDate?: string) => {
    setModalSpecialty(selectedSpecialty);
    const pool = selectedSpecialty
      ? doctors.filter(
          (d) => d.specialty.trim().toLowerCase() === selectedSpecialty.toLowerCase()
        )
      : doctors;
    const defaultDoc =
      selectedDoctorId ||
      (role === "MEDICO" && user?.doctor_id ? user.doctor_id : pool[0]?.id ?? "");
    setNewDoctorId(defaultDoc);
    setNewPatientId(patients[0]?.id ?? "");
    setNewDate(targetDate ?? referenceDate);
    setCreateOpen(true);
  };

  const nowMs = Date.now();

  const renderAppointmentsList = () => {
    if (loading) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando agenda...
        </div>
      );
    }

    if (groupedByDay.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-base font-semibold text-slate-800">
            Nenhuma consulta para{" "}
            {view === "day" ? formatDateBR(referenceDate) : "a semana selecionada"}.
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Selecione outro dia no calendário ou clique em &ldquo;Nova consulta&rdquo; para agendar.
          </p>
          <button
            type="button"
            onClick={() => openNewModal(referenceDate)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            Agendar em {formatDateBR(referenceDate)}
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        {groupedByDay.map(([dayLabel, dayAppts]) => (
          <section key={dayLabel} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {dayLabel} ({dayAppts.length}{" "}
                {dayAppts.length === 1 ? "consulta" : "consultas"})
              </h3>
            </div>
            <div className="space-y-3">
              {dayAppts.map((appt) => {
                const meta = APPOINTMENT_STATUS_META[appt.status];
                const isPast = new Date(appt.start_time).getTime() < nowMs;
                const isAuthorDoctor =
                  role === "MEDICO" && user?.doctor_id === appt.doctor_id;
                const canOperate = role !== "MEDICO" || isAuthorDoctor;

                return (
                  <article
                    key={appt.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300"
                  >
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-sm font-bold text-slate-900">
                            {formatTimeBR(appt.start_time)} – {formatTimeBR(appt.end_time)}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          {appt.reminder_channel !== "NONE" && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                              Lembrete {REMINDER_CHANNEL_LABELS[appt.reminder_channel]}:{" "}
                              {appt.reminder_status === "ENVIADO" ? "Enviado" : "Pendente"}
                            </span>
                          )}
                        </div>

                        <h4 className="text-base font-semibold text-slate-900">
                          <Link
                            href={`/pacientes/${appt.patient_id}`}
                            className="hover:text-brand-700 hover:underline"
                          >
                            {appt.patient_name}
                          </Link>
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            {appt.patient_phone}
                          </span>
                        </h4>

                        <p className="text-sm text-slate-600">
                          {appt.doctor_name} • CRM {appt.doctor_crm}/{appt.doctor_crm_uf} •{" "}
                          {appt.doctor_specialty}
                        </p>

                        {appt.confirmation_note && (
                          <p className="text-xs text-emerald-700">
                            Confirmação: {appt.confirmation_note}
                          </p>
                        )}
                        {appt.cancel_reason && (
                          <p className="text-xs text-rose-700">
                            Motivo do cancelamento: {appt.cancel_reason}
                          </p>
                        )}
                        {appt.notes && (
                          <p className="text-xs text-slate-500">Obs.: {appt.notes}</p>
                        )}
                      </div>

                      {/* Ações contextuais */}
                      <div className="flex flex-wrap gap-2">
                        {canOperate && appt.status === "AGENDADA" && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmTarget(appt);
                              setConfirmNote("");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Confirmar
                          </button>
                        )}

                        {canOperate &&
                          (appt.status === "AGENDADA" || appt.status === "CONFIRMADA") && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSendReminder(appt)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                                Lembrete
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(appt, "REALIZADA")}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                              >
                                Realizada
                              </button>
                              <button
                                type="button"
                                disabled={!isPast}
                                title={
                                  isPast
                                    ? "Marcar que o paciente faltou"
                                    : "Permitido apenas após o horário da consulta (RN-43)"
                                }
                                onClick={() => handleStatusChange(appt, "FALTOU")}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                Faltou
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget(appt);
                                  setCancelReason("");
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                              >
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Cancelar
                              </button>
                            </>
                          )}

                        {/* Atalhos clínicos somente para Médico autor (RN-12, RN-60, RN-51) */}
                        {isAuthorDoctor && appt.status === "REALIZADA" && (
                          <Link
                            href={`/pacientes/${appt.patient_id}?appointment=${appt.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                          >
                            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                            {appt.has_medical_record ? "Ver prontuário" : "Registrar prontuário"}
                          </Link>
                        )}

                        {isAuthorDoctor && appt.status !== "CANCELADA" && (
                          <Link
                            href={`/receitas?appointment=${appt.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <FileSignature className="h-3.5 w-3.5" aria-hidden="true" />
                            Receita ({appt.prescriptions_count})
                          </Link>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Agenda de Consultas</h1>
          <p className="text-sm text-slate-600">
            Visualize o calendário mensal, consulte os atendimentos do dia e reduza faltas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openNewModal(referenceDate)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          Nova consulta
        </button>
      </div>

      {/* Filtros da agenda (RN-44) + alternador Calendário / Lista */}
      <section
        aria-label="Filtros da agenda"
        className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {/* Alternador de layout: Calendário + Lista | Calendário | Lista */}
            <div
              className="inline-flex rounded-xl bg-slate-100 p-1"
              role="group"
              aria-label="Formato de exibição da agenda"
            >
              <button
                type="button"
                onClick={() => setLayoutMode("split")}
                aria-pressed={layoutMode === "split"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  layoutMode === "split"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Columns2 className="h-4 w-4" aria-hidden="true" />
                Calendário + Lista
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("calendar")}
                aria-pressed={layoutMode === "calendar"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  layoutMode === "calendar"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Calendário
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("list")}
                aria-pressed={layoutMode === "list"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  layoutMode === "list"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <List className="h-4 w-4" aria-hidden="true" />
                Lista
              </button>
            </div>

            {/* Escopo da lista: Dia / Semana */}
            <div
              className="inline-flex rounded-xl bg-slate-100 p-1"
              role="group"
              aria-label="Período da lista"
            >
              <button
                type="button"
                onClick={() => setView("day")}
                aria-pressed={view === "day"}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  view === "day" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                }`}
              >
                Dia
              </button>
              <button
                type="button"
                onClick={() => setView("week")}
                aria-pressed={view === "week"}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  view === "week" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                }`}
              >
                Semana
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftDate(view === "day" ? -1 : -7)}
                aria-label={view === "day" ? "Dia anterior" : "Semana anterior"}
                className="rounded-lg border border-slate-300 p-2 text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                type="date"
                aria-label="Data de referência"
                value={referenceDate}
                onChange={(e) => setReferenceDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
              <button
                type="button"
                onClick={() => shiftDate(view === "day" ? 1 : 7)}
                aria-label={view === "day" ? "Próximo dia" : "Próxima semana"}
                className="rounded-lg border border-slate-300 p-2 text-slate-700 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setReferenceDate(toISODateLocal(new Date()))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hoje
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="filter-specialty" className="sr-only sm:not-sr-only sm:text-xs sm:font-semibold sm:text-slate-600">
                Especialidade:
              </label>
              <select
                id="filter-specialty"
                value={selectedSpecialty}
                onChange={(e) => {
                  const nextSpec = e.target.value;
                  setSelectedSpecialty(nextSpec);
                  if (nextSpec && selectedDoctorId) {
                    const currentDoc = doctors.find((d) => d.id === selectedDoctorId);
                    if (
                      currentDoc &&
                      currentDoc.specialty.trim().toLowerCase() !== nextSpec.toLowerCase()
                    ) {
                      setSelectedDoctorId("");
                    }
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 sm:w-48"
              >
                <option value="">Todas especialidades</option>
                {availableSpecialties.map(([spec, count]) => (
                  <option key={spec} value={spec}>
                    {spec} ({count})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="filter-doctor" className="sr-only sm:not-sr-only sm:text-xs sm:font-semibold sm:text-slate-600">
                Médico:
              </label>
              <select
                id="filter-doctor"
                value={selectedDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 sm:w-56"
              >
                <option value="">
                  {selectedSpecialty
                    ? `Todos de ${selectedSpecialty} (${doctorsForSelectedSpecialty.length})`
                    : "Todos os médicos"}
                </option>
                {doctorsForSelectedSpecialty.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} — CRM {d.crm}/{d.crm_uf}
                  </option>
                ))}
              </select>
            </div>
          </div>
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

      {/* Conteúdo principal: Calendário + Lista / Somente Calendário / Somente Lista */}
      {layoutMode === "split" && (
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <AgendaCalendar
              selectedDate={referenceDate}
              viewScope={view}
              monthAppointments={monthAppointments}
              onSelectDate={(iso) => setReferenceDate(iso)}
              onQuickCreateOnDate={(iso) => openNewModal(iso)}
            />
          </div>
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {view === "day"
                    ? `Consultas do dia selecionado`
                    : `Consultas da semana selecionada`}
                </h2>
                <p className="text-xs text-slate-600">{selectedDayFormatted}</p>
              </div>
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-800">
                {appointments.length}{" "}
                {appointments.length === 1 ? "consulta" : "consultas"}
              </span>
            </div>
            {renderAppointmentsList()}
          </div>
        </div>
      )}

      {layoutMode === "calendar" && (
        <div className="space-y-6">
          <AgendaCalendar
            selectedDate={referenceDate}
            viewScope={view}
            expanded
            monthAppointments={monthAppointments}
            onSelectDate={(iso) => setReferenceDate(iso)}
            onQuickCreateOnDate={(iso) => openNewModal(iso)}
          />
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Consultas em {selectedDayFormatted}
              </h2>
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-800">
                {appointments.length}{" "}
                {appointments.length === 1 ? "consulta" : "consultas"}
              </span>
            </div>
            {renderAppointmentsList()}
          </div>
        </div>
      )}

      {layoutMode === "list" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {view === "day"
                ? `Lista de consultas — ${selectedDayFormatted}`
                : `Lista de consultas da semana (${selectedDayFormatted})`}
            </h2>
            <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-800">
              {appointments.length}{" "}
              {appointments.length === 1 ? "consulta" : "consultas"}
            </span>
          </div>
          {renderAppointmentsList()}
        </div>
      )}

      {/* Modal Nova Consulta */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Agendar nova consulta"
        description="A duração padrão do médico será aplicada automaticamente (RN-45)."
      >
        <form onSubmit={handleCreateAppointment} className="space-y-4">
          <div>
            <label htmlFor="appt-specialty" className="block text-sm font-medium text-slate-700">
              Especialidade (filtrar médicos)
            </label>
            <select
              id="appt-specialty"
              value={modalSpecialty}
              onChange={(e) => {
                const nextSpec = e.target.value;
                setModalSpecialty(nextSpec);
                const matching = nextSpec
                  ? doctors.filter(
                      (d) => d.specialty.trim().toLowerCase() === nextSpec.toLowerCase()
                    )
                  : doctors;
                setNewDoctorId(matching[0]?.id ?? "");
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Todas as especialidades</option>
              {availableSpecialties.map(([spec, count]) => (
                <option key={spec} value={spec}>
                  {spec} ({count} {count === 1 ? "médico" : "médicos"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="appt-doctor" className="block text-sm font-medium text-slate-700">
              Médico *
            </label>
            <select
              id="appt-doctor"
              required
              value={newDoctorId}
              onChange={(e) => setNewDoctorId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Selecione um médico</option>
              {doctorsForModalSpecialty.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} — {d.specialty} ({d.default_slot_minutes ?? 30} min)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="appt-patient" className="block text-sm font-medium text-slate-700">
              Paciente
            </label>
            <select
              id="appt-patient"
              required
              value={newPatientId}
              onChange={(e) => setNewPatientId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Selecione um paciente</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — CPF {p.cpf}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="appt-date" className="block text-sm font-medium text-slate-700">
                Data
              </label>
              <input
                id="appt-date"
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="appt-time" className="block text-sm font-medium text-slate-700">
                Horário (Brasília)
              </label>
              <input
                id="appt-time"
                type="time"
                required
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="appt-notes" className="block text-sm font-medium text-slate-700">
              Observação da recepção (opcional — não clínico)
            </label>
            <textarea
              id="appt-notes"
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Ex.: Primeira consulta, retorno"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {submitting ? "Salvando..." : "Confirmar agendamento"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Confirmação Manual (RN-46) */}
      <Modal
        open={confirmTarget !== null}
        onClose={() => setConfirmTarget(null)}
        title="Confirmar consulta manualmente"
        description={
          confirmTarget
            ? `${confirmTarget.patient_name} — ${formatDateBR(confirmTarget.start_time)} às ${formatTimeBR(confirmTarget.start_time)}`
            : undefined
        }
      >
        <form onSubmit={handleConfirmManual} className="space-y-4">
          <div>
            <label htmlFor="confirm-note" className="block text-sm font-medium text-slate-700">
              Observação da confirmação (opcional)
            </label>
            <input
              id="confirm-note"
              type="text"
              value={confirmNote}
              onChange={(e) => setConfirmNote(e.target.value)}
              placeholder="Ex.: Confirmado por telefone / WhatsApp"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Confirmar presença
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Cancelamento com Motivo Obrigatório (RN-42) */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="Cancelar consulta"
        description="A consulta será preservada na agenda com o motivo registrado (RN-42)."
      >
        <form onSubmit={handleCancelAppointment} className="space-y-4">
          <div>
            <label htmlFor="cancel-reason" className="block text-sm font-medium text-slate-700">
              Motivo do cancelamento *
            </label>
            <textarea
              id="cancel-reason"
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
