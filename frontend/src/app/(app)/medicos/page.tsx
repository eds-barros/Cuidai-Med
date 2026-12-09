"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Clock, Filter, Link2, Plus, Stethoscope, Tags, UserMinus, UserPlus } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  BRAZILIAN_UFS,
  formatPhoneInput,
  formatWorkingDays,
  WEEKDAYS_PT,
} from "@/lib/formatters";
import type { Doctor, Specialty } from "@/lib/types";

function MedicosContent() {
  const searchParams = useSearchParams();
  const initialSpec = searchParams.get("especialidade") ?? "";

  const { activeClinicId, role, user } = useAuth();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [accountDoctors, setAccountDoctors] = useState<Doctor[]>([]);
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>(initialSpec);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal cadastrar médico
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [crm, setCrm] = useState("");
  const [crmUf, setCrmUf] = useState("SP");
  const [specialtyChoice, setSpecialtyChoice] = useState<string>("");
  const [inlineNewSpecOpen, setInlineNewSpecOpen] = useState(false);
  const [inlineNewSpecName, setInlineNewSpecName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [slotMinutes, setSlotMinutes] = useState(30);
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [workStart, setWorkStart] = useState("08:00");
  const [workEnd, setWorkEnd] = useState("18:00");

  // Modal vincular médico existente (RN-22)
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkDoctorId, setLinkDoctorId] = useState("");

  // Modal editar horário (RN-45)
  const [scheduleTarget, setScheduleTarget] = useState<Doctor | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialSpec) {
      setSelectedSpecialty(initialSpec);
    }
  }, [initialSpec]);

  const loadDoctors = useCallback(async () => {
    if (!activeClinicId) return;
    setLoading(true);
    try {
      const [docsData, specsData] = await Promise.all([
        apiFetch<Doctor[]>(
          `/doctors?include_inactive=${includeInactive ? "true" : "false"}`
        ),
        apiFetch<Specialty[]>("/specialties"),
      ]);
      setDoctors(docsData);
      setSpecialties(specsData);
      if (role === "GESTOR") {
        const allAccount = await apiFetch<Doctor[]>("/doctors/account");
        setAccountDoctors(allAccount.filter((d) => !d.clinic_link_active));
      }
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar médicos.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, includeInactive, role]);

  useEffect(() => {
    void loadDoctors();
  }, [loadDoctors]);

  // Une especialidades cadastradas na clínica + qualquer especialidade já presente nos médicos
  const specialtySummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const spec of specialties) {
      counts.set(spec.name.trim(), 0);
    }
    for (const doc of doctors) {
      const spec = doc.specialty.trim();
      counts.set(spec, (counts.get(spec) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [specialties, doctors]);

  // Médicos filtrados pela especialidade selecionada e agrupados por especialidade
  const groupedDoctors = useMemo(() => {
    const filtered = selectedSpecialty
      ? doctors.filter(
          (d) => d.specialty.trim().toLowerCase() === selectedSpecialty.toLowerCase()
        )
      : doctors;

    const groups = new Map<string, Doctor[]>();
    for (const doc of filtered) {
      const spec = doc.specialty.trim();
      const list = groups.get(spec) ?? [];
      list.push(doc);
      groups.set(spec, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [doctors, selectedSpecialty]);

  const toggleDay = (day: number) => {
    setWorkingDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const handleQuickCreateSpecialty = async () => {
    if (!inlineNewSpecName.trim()) return;
    setFeedback(null);
    try {
      const created = await apiFetch<Specialty>("/specialties", {
        method: "POST",
        body: { name: inlineNewSpecName.trim() },
      });
      setSpecialties((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      );
      setSpecialtyChoice(created.name);
      setInlineNewSpecName("");
      setInlineNewSpecOpen(false);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao cadastrar especialidade.",
      });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!specialtyChoice) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<Doctor>("/doctors", {
        method: "POST",
        body: {
          name,
          crm,
          crm_uf: crmUf,
          specialty: specialtyChoice,
          email,
          phone: phone || undefined,
          password: password || undefined,
          schedule: {
            default_slot_minutes: slotMinutes,
            working_days: workingDays,
            work_start_time: workStart,
            work_end_time: workEnd,
          },
        },
      });
      setCreateOpen(false);
      setName("");
      setCrm("");
      setEmail("");
      setPhone("");
      setPassword("");
      setFeedback({ type: "ok", text: "Médico cadastrado e vinculado à clínica." });
      await loadDoctors();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao cadastrar médico.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkDoctorId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<Doctor>(`/doctors/${linkDoctorId}/link`, {
        method: "POST",
        body: {
          schedule: {
            default_slot_minutes: slotMinutes,
            working_days: workingDays,
            work_start_time: workStart,
            work_end_time: workEnd,
          },
        },
      });
      setLinkOpen(false);
      setLinkDoctorId("");
      setFeedback({ type: "ok", text: "Médico vinculado a esta clínica (RN-22)." });
      await loadDoctors();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao vincular médico.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openScheduleModal = (doc: Doctor) => {
    setScheduleTarget(doc);
    setSlotMinutes(doc.default_slot_minutes ?? 30);
    setWorkingDays(doc.working_days ?? [1, 2, 3, 4, 5]);
    setWorkStart(doc.work_start_time ?? "08:00");
    setWorkEnd(doc.work_end_time ?? "18:00");
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<Doctor>(`/doctors/${scheduleTarget.id}/schedule`, {
        method: "PATCH",
        body: {
          default_slot_minutes: slotMinutes,
          working_days: workingDays,
          work_start_time: workStart,
          work_end_time: workEnd,
        },
      });
      setScheduleTarget(null);
      setFeedback({ type: "ok", text: "Horário de atendimento atualizado." });
      await loadDoctors();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao atualizar horário.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async (doc: Doctor) => {
    if (
      !window.confirm(
        `Deseja inativar ${doc.name} nesta clínica? O histórico de consultas e receitas será preservado (RN-23).`
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      await apiFetch<Doctor>(`/doctors/${doc.id}/deactivate`, { method: "POST" });
      setFeedback({ type: "ok", text: "Médico inativado com preservação do histórico." });
      await loadDoctors();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao inativar médico.",
      });
    }
  };

  const openCreateModal = () => {
    setSpecialtyChoice(
      selectedSpecialty || specialties[0]?.name || "Clínica Médica"
    );
    setInlineNewSpecOpen(false);
    setInlineNewSpecName("");
    setSlotMinutes(30);
    setWorkingDays([1, 2, 3, 4, 5]);
    setWorkStart("08:00");
    setWorkEnd("18:00");
    setCreateOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Médicos por Especialidade</h1>
          <p className="text-sm text-slate-600">
            Escolha a especialidade para listar os médicos correspondentes, gerenciar vínculos e horários.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/especialidades"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Tags className="h-4 w-4" aria-hidden="true" />
            Gerenciar especialidades
          </Link>

          {role === "GESTOR" && accountDoctors.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setLinkDoctorId(accountDoctors[0]?.id ?? "");
                setLinkOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
              Vincular existente
            </button>
          )}

          {role === "GESTOR" && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Novo médico
            </button>
          )}
        </div>
      </div>

      {/* Filtro por Especialidade (select + chips rápidos) */}
      <section
        aria-label="Filtrar médicos por especialidade"
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <label htmlFor="specialty-filter" className="text-sm font-semibold text-slate-700">
              Especialidade:
            </label>
            <select
              id="specialty-filter"
              value={selectedSpecialty}
              onChange={(e) => setSelectedSpecialty(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 sm:min-w-[260px]"
            >
              <option value="">Todas as especialidades ({doctors.length})</option>
              {specialtySummary.map(([spec, count]) => (
                <option key={spec} value={spec}>
                  {spec} ({count})
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600"
            />
            Exibir médicos inativos
          </label>
        </div>

        {specialtySummary.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Atalhos de especialidade">
            <button
              type="button"
              onClick={() => setSelectedSpecialty("")}
              aria-pressed={selectedSpecialty === ""}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                selectedSpecialty === ""
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-slate-300 bg-slate-50 text-slate-700 hover:border-brand-400"
              }`}
            >
              Todas ({doctors.length})
            </button>
            {specialtySummary
              .filter(([, count]) => count > 0 || selectedSpecialty !== "")
              .map(([spec, count]) => (
                <button
                  key={spec}
                  type="button"
                  onClick={() => setSelectedSpecialty(spec)}
                  aria-pressed={selectedSpecialty === spec}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    selectedSpecialty === spec
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:border-brand-400"
                  }`}
                >
                  {spec} ({count})
                </button>
              ))}
          </div>
        )}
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

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando médicos...
        </div>
      ) : groupedDoctors.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          {selectedSpecialty
            ? `Nenhum médico cadastrado ainda na especialidade "${selectedSpecialty}".`
            : "Nenhum médico ativo vinculado a esta clínica."}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedDoctors.map(([specialtyName, specDoctors]) => (
            <section key={specialtyName} className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <Stethoscope className="h-4 w-4 text-brand-600" aria-hidden="true" />
                  <h2 className="text-base font-bold text-slate-900">{specialtyName}</h2>
                </div>
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                  {specDoctors.length}{" "}
                  {specDoctors.length === 1 ? "médico" : "médicos"}
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {specDoctors.map((doc) => {
                  const canEditSchedule =
                    role === "GESTOR" || (role === "MEDICO" && user?.id === doc.user_id);
                  const activeInClinic = Boolean(doc.is_active && doc.clinic_link_active);
                  return (
                    <article
                      key={doc.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-slate-900">{doc.name}</h3>
                            <p className="text-sm font-medium text-brand-700">
                              CRM {doc.crm}/{doc.crm_uf} • {doc.specialty}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              activeInClinic
                                ? "bg-emerald-50 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {activeInClinic ? "Ativo" : "Inativo"}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600">
                          {doc.email} {doc.phone ? `• ${doc.phone}` : ""}
                        </p>

                        <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                          <strong>Atendimento:</strong> {formatWorkingDays(doc.working_days)} •{" "}
                          {doc.work_start_time ?? "08:00"} às {doc.work_end_time ?? "18:00"} •{" "}
                          {doc.default_slot_minutes ?? 30} min/consulta
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                        {canEditSchedule && activeInClinic && (
                          <button
                            type="button"
                            onClick={() => openScheduleModal(doc)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Horários
                          </button>
                        )}
                        {role === "GESTOR" && activeInClinic && (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(doc)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                            Inativar
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Modal Novo Médico */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Cadastrar médico"
        description="O par CRM + UF é único no sistema (RN-21)."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="doc-name" className="block text-sm font-medium text-slate-700">
              Nome completo *
            </label>
            <input
              id="doc-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="doc-crm" className="block text-sm font-medium text-slate-700">
                CRM *
              </label>
              <input
                id="doc-crm"
                type="text"
                required
                value={crm}
                onChange={(e) => setCrm(e.target.value)}
                placeholder="Ex.: 148920"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="doc-uf" className="block text-sm font-medium text-slate-700">
                UF *
              </label>
              <select
                id="doc-uf"
                value={crmUf}
                onChange={(e) => setCrmUf(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {BRAZILIAN_UFS.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="doc-specialty" className="block text-sm font-medium text-slate-700">
                Especialidade *
              </label>
              <button
                type="button"
                onClick={() => setInlineNewSpecOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                Nova especialidade
              </button>
            </div>

            <select
              id="doc-specialty"
              required
              value={specialtyChoice}
              onChange={(e) => setSpecialtyChoice(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Selecione uma especialidade</option>
              {specialties.map((spec) => (
                <option key={spec.id} value={spec.name}>
                  {spec.name}
                </option>
              ))}
            </select>

            {inlineNewSpecOpen && (
              <div className="mt-2 flex gap-2 rounded-xl border border-brand-200 bg-brand-50/50 p-2.5">
                <input
                  type="text"
                  aria-label="Nome da nova especialidade"
                  value={inlineNewSpecName}
                  onChange={(e) => setInlineNewSpecName(e.target.value)}
                  placeholder="Ex.: Nutrologia, Alergologia"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void handleQuickCreateSpecialty()}
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  Adicionar
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="doc-email" className="block text-sm font-medium text-slate-700">
                E-mail de acesso *
              </label>
              <input
                id="doc-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="doc-phone" className="block text-sm font-medium text-slate-700">
                Telefone (opcional)
              </label>
              <input
                id="doc-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
                placeholder="(11) 99999-8888"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="doc-password" className="block text-sm font-medium text-slate-700">
              Senha inicial de login (opcional se usuário já existe)
            </label>
            <input
              id="doc-password"
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <fieldset className="rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-xs font-semibold uppercase text-slate-600">
              Horário e duração padrão (RN-45)
            </legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {WEEKDAYS_PT.map((w) => (
                <button
                  key={w.value}
                  type="button"
                  onClick={() => toggleDay(w.value)}
                  aria-pressed={workingDays.includes(w.value)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    workingDays.includes(w.value)
                      ? "border-brand-600 bg-brand-50 text-brand-800"
                      : "border-slate-300 bg-white text-slate-600"
                  }`}
                >
                  {w.short}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="work-start" className="block text-xs text-slate-600">
                  Início
                </label>
                <input
                  id="work-start"
                  type="time"
                  value={workStart}
                  onChange={(e) => setWorkStart(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="work-end" className="block text-xs text-slate-600">
                  Término
                </label>
                <input
                  id="work-end"
                  type="time"
                  value={workEnd}
                  onChange={(e) => setWorkEnd(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="slot-min" className="block text-xs text-slate-600">
                  Duração (min)
                </label>
                <input
                  id="slot-min"
                  type="number"
                  min={10}
                  max={240}
                  step={5}
                  value={slotMinutes}
                  onChange={(e) => setSlotMinutes(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </div>
            </div>
          </fieldset>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {submitting ? "Salvando..." : "Cadastrar médico"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Vincular Existente */}
      <Modal
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        title="Vincular médico existente à clínica"
        description="Um médico pode atuar em múltiplas clínicas da conta (RN-22)."
      >
        <form onSubmit={handleLinkExisting} className="space-y-4">
          <div>
            <label htmlFor="link-doc" className="block text-sm font-medium text-slate-700">
              Médico da conta
            </label>
            <select
              id="link-doc"
              required
              value={linkDoctorId}
              onChange={(e) => setLinkDoctorId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {accountDoctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} — CRM {d.crm}/{d.crm_uf} ({d.specialty})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLinkOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Vincular médico
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Horários */}
      <Modal
        open={scheduleTarget !== null}
        onClose={() => setScheduleTarget(null)}
        title={`Horários — ${scheduleTarget?.name ?? ""}`}
      >
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS_PT.map((w) => (
              <button
                key={w.value}
                type="button"
                onClick={() => toggleDay(w.value)}
                aria-pressed={workingDays.includes(w.value)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  workingDays.includes(w.value)
                    ? "border-brand-600 bg-brand-50 text-brand-800"
                    : "border-slate-300 bg-white text-slate-600"
                }`}
              >
                {w.short}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="edit-start" className="block text-xs font-medium text-slate-700">
                Início
              </label>
              <input
                id="edit-start"
                type="time"
                value={workStart}
                onChange={(e) => setWorkStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-end" className="block text-xs font-medium text-slate-700">
                Término
              </label>
              <input
                id="edit-end"
                type="time"
                value={workEnd}
                onChange={(e) => setWorkEnd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-slot" className="block text-xs font-medium text-slate-700">
                Duração (min)
              </label>
              <input
                id="edit-slot"
                type="number"
                min={10}
                max={240}
                step={5}
                value={slotMinutes}
                onChange={(e) => setSlotMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setScheduleTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Salvar horários
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function MedicosPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando médicos...
        </div>
      }
    >
      <MedicosContent />
    </Suspense>
  );
}
