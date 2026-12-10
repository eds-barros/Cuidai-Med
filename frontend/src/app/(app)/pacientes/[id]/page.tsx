"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  History,
  Lock,
  Pencil,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  APPOINTMENT_STATUS_META,
  formatDateBR,
  formatDateTimeBR,
} from "@/lib/formatters";
import type {
  Appointment,
  MedicalRecord,
  Patient,
  PatientClinicalTimeline,
} from "@/lib/types";

function PatientDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const patientId = params?.id ?? "";
  const preselectedAppointmentId = searchParams.get("appointment");

  const { activeClinicId, role, user } = useAuth();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [timeline, setTimeline] = useState<PatientClinicalTimeline | null>(null);
  const [appointmentsFallback, setAppointmentsFallback] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});

  // Modal criar ou editar (versionar) prontuário
  const [editorMode, setEditorMode] = useState<"create" | "edit" | null>(null);
  const [targetAppointmentId, setTargetAppointmentId] = useState<string>("");
  const [targetRecord, setTargetRecord] = useState<MedicalRecord | null>(null);
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [clinicalNotes, setClinicalNotes] = useState("");
  const [assessment, setAssessment] = useState("");
  const [plan, setPlan] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeClinicId || !patientId) return;
    setLoading(true);
    try {
      const pat = await apiFetch<Patient>(`/patients/${patientId}`);
      setPatient(pat);

      if (role === "MEDICO") {
        const tl = await apiFetch<PatientClinicalTimeline>(
          `/medical-records/patient/${patientId}/timeline`
        );
        setTimeline(tl);
      } else {
        setTimeline(null);
        const appts = await apiFetch<Appointment[]>(
          `/appointments?view=all&patient_id=${encodeURIComponent(patientId)}`
        );
        setAppointmentsFallback(appts);
      }
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar dados do paciente.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, patientId, role]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateRecord = (appointmentId: string) => {
    setEditorMode("create");
    setTargetAppointmentId(appointmentId);
    setTargetRecord(null);
    setChiefComplaint("");
    setClinicalNotes("");
    setAssessment("");
    setPlan("");
    setChangeReason("");
  };

  const openEditRecord = (record: MedicalRecord) => {
    setEditorMode("edit");
    setTargetRecord(record);
    setTargetAppointmentId(record.appointment_id);
    setChiefComplaint(record.latest_content.chief_complaint);
    setClinicalNotes(record.latest_content.clinical_notes);
    setAssessment(record.latest_content.assessment ?? "");
    setPlan(record.latest_content.plan ?? "");
    setChangeReason("");
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const content = {
        chief_complaint: chiefComplaint,
        clinical_notes: clinicalNotes,
        assessment: assessment || null,
        plan: plan || null,
      };
      if (editorMode === "create") {
        await apiFetch<MedicalRecord>("/medical-records", {
          method: "POST",
          body: { appointment_id: targetAppointmentId, content },
        });
        setFeedback({ type: "ok", text: "Registro de prontuário salvo (versão 1)." });
      } else if (editorMode === "edit" && targetRecord) {
        await apiFetch<MedicalRecord>(`/medical-records/${targetRecord.id}`, {
          method: "PUT",
          body: { content, change_reason: changeReason || undefined },
        });
        setFeedback({
          type: "ok",
          text: `Nova versão (v${targetRecord.current_version + 1}) registrada preservando a versão anterior.`,
        });
      }
      setEditorMode(null);
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao salvar prontuário.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        href="/pacientes"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Voltar para pacientes
      </Link>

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
          Carregando ficha do paciente...
        </div>
      ) : !patient ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Paciente não encontrado nesta clínica.
        </div>
      ) : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">{patient.name}</h1>
                <p className="mt-1 text-sm text-slate-600">
                  CPF: <span className="font-mono">{patient.cpf}</span> • Nascimento:{" "}
                  {formatDateBR(patient.birth_date)} • Tel.: {patient.phone}
                  {patient.email ? ` • ${patient.email}` : ""}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  patient.is_active
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {patient.is_active ? "Cadastro ativo" : "Cadastro inativo"}
              </span>
            </div>
          </section>

          {/* RN-13 / RN-64: Restrição de acesso ao prontuário */}
          {role !== "MEDICO" ? (
            <section className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-bold">
                    Prontuário eletrônico restrito a médicos da clínica (LGPD / RN-13 / RN-64)
                  </h2>
                  <p className="mt-1 text-sm">
                    Seu perfil atual possui acesso apenas aos dados cadastrais e ao histórico de
                    agendamentos. O conteúdo clínico é acessível exclusivamente pelos médicos da clínica.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-base font-bold text-slate-900">
                  Consultas registradas ({appointmentsFallback.length})
                </h2>
                {appointmentsFallback.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhuma consulta registrada.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 text-sm">
                    {appointmentsFallback.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {formatDateTimeBR(a.start_time)} —{" "}
                            {a.type === "PROCEDIMENTO"
                              ? `Exame/Procedimento: ${a.procedure_name ?? "Procedimento"}`
                              : a.doctor_name ?? "Consulta"}
                          </p>
                          <p className="text-xs text-slate-500">
                            {a.type === "PROCEDIMENTO"
                              ? a.doctor_name
                                ? `Responsável: ${a.doctor_name}`
                                : "Atendimento de exame / coleta"
                              : a.doctor_specialty ?? ""}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${APPOINTMENT_STATUS_META[a.status].badgeClass}`}
                        >
                          {APPOINTMENT_STATUS_META[a.status].label}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ) : (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Histórico Clínico Cronológico (Prontuário)
                  </h2>
                  <p className="text-xs text-slate-600">
                    Todos os acessos e alterações são auditados (RN-01) e criptografados (RN-02).
                  </p>
                </div>
              </div>

              {!timeline || timeline.entries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
                  Este paciente ainda não possui consultas registradas nesta clínica.
                </div>
              ) : (
                <div className="space-y-4">
                  {timeline.entries.map((entry) => {
                    const meta = APPOINTMENT_STATUS_META[entry.status];
                    const isOwnAppointment = user?.doctor_id === entry.doctor_id;
                    const rec = entry.medical_record;
                    const isAuthor = rec ? user?.doctor_id === rec.author_doctor_id : false;
                    const isHighlighted = preselectedAppointmentId === entry.appointment_id;
                    const showVersions = rec ? Boolean(expandedHistoryIds[rec.id]) : false;

                    return (
                      <article
                        key={entry.appointment_id}
                        className={`rounded-2xl border bg-white p-5 shadow-sm ${
                          isHighlighted ? "border-brand-500 ring-2 ring-brand-100" : "border-slate-200"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {formatDateTimeBR(entry.start_time)}
                              </span>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600">
                              {entry.doctor_name} • CRM {entry.doctor_crm}/{entry.doctor_crm_uf} •{" "}
                              {entry.doctor_specialty}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {!rec && entry.status === "REALIZADA" && isOwnAppointment && (
                              <button
                                type="button"
                                onClick={() => openCreateRecord(entry.appointment_id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                              >
                                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Registrar prontuário
                              </button>
                            )}
                            {rec && isAuthor && (
                              <button
                                type="button"
                                onClick={() => openEditRecord(rec)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Nova versão (Editar)
                              </button>
                            )}
                            {rec && !isAuthor && (
                              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                                Somente leitura (outro médico autor)
                              </span>
                            )}
                          </div>
                        </div>

                        {rec ? (
                          <div className="mt-4 space-y-3">
                            <div className="grid gap-3 text-sm sm:grid-cols-2">
                              <div className="rounded-xl bg-slate-50 p-3">
                                <h3 className="text-xs font-bold uppercase text-slate-500">
                                  Queixa principal / Anamnese
                                </h3>
                                <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                  {rec.latest_content.chief_complaint}
                                </p>
                              </div>
                              <div className="rounded-xl bg-slate-50 p-3">
                                <h3 className="text-xs font-bold uppercase text-slate-500">
                                  Evolução / Anotações clínicas
                                </h3>
                                <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                  {rec.latest_content.clinical_notes}
                                </p>
                              </div>
                              {rec.latest_content.assessment && (
                                <div className="rounded-xl bg-slate-50 p-3">
                                  <h3 className="text-xs font-bold uppercase text-slate-500">
                                    Hipótese diagnóstica
                                  </h3>
                                  <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                    {rec.latest_content.assessment}
                                  </p>
                                </div>
                              )}
                              {rec.latest_content.plan && (
                                <div className="rounded-xl bg-slate-50 p-3">
                                  <h3 className="text-xs font-bold uppercase text-slate-500">
                                    Conduta / Plano terapêutico
                                  </h3>
                                  <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                    {rec.latest_content.plan}
                                  </p>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                              <span>
                                Versão atual: <strong>v{rec.current_version}</strong> • Atualizado em{" "}
                                {formatDateTimeBR(rec.updated_at)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedHistoryIds((prev) => ({
                                    ...prev,
                                    [rec.id]: !prev[rec.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                              >
                                <History className="h-3.5 w-3.5" aria-hidden="true" />
                                Histórico ({rec.versions.length}{" "}
                                {rec.versions.length === 1 ? "versão" : "versões"})
                                {showVersions ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>

                            {showVersions && (
                              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                                {rec.versions.map((v) => (
                                  <div
                                    key={v.id}
                                    className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-800">
                                      <span>
                                        Versão {v.version_number} — {v.author_name}
                                      </span>
                                      <span className="text-slate-500">
                                        {formatDateTimeBR(v.created_at)}
                                      </span>
                                    </div>
                                    {v.change_reason && (
                                      <p className="mt-1 italic text-slate-600">
                                        Motivo: {v.change_reason}
                                      </p>
                                    )}
                                    <p className="mt-1.5 text-slate-700">
                                      <strong>Queixa:</strong> {v.content.chief_complaint}
                                    </p>
                                    <p className="mt-0.5 text-slate-700">
                                      <strong>Evolução:</strong> {v.content.clinical_notes}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="mt-3 text-xs text-slate-500">
                            {entry.status === "REALIZADA"
                              ? "Nenhum registro de prontuário lançado para esta consulta."
                              : "O prontuário só pode ser registrado após a consulta atingir o status 'Realizada' (RN-60)."}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Modal Criar / Editar Prontuário */}
      <Modal
        open={editorMode !== null}
        onClose={() => setEditorMode(null)}
        title={
          editorMode === "create"
            ? "Registrar prontuário da consulta"
            : `Editar prontuário (gerar v${(targetRecord?.current_version ?? 1) + 1})`
        }
        description="As versões anteriores permanecem preservadas com autoria e data (RN-62, RN-63)."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveRecord} className="space-y-4">
          <div>
            <label htmlFor="mr-complaint" className="block text-sm font-medium text-slate-700">
              Queixa principal / Anamnese *
            </label>
            <textarea
              id="mr-complaint"
              required
              rows={3}
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="mr-notes" className="block text-sm font-medium text-slate-700">
              Evolução / Anotações clínicas *
            </label>
            <textarea
              id="mr-notes"
              required
              rows={4}
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="mr-assessment" className="block text-sm font-medium text-slate-700">
                Hipótese diagnóstica (opcional)
              </label>
              <textarea
                id="mr-assessment"
                rows={2}
                value={assessment}
                onChange={(e) => setAssessment(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="mr-plan" className="block text-sm font-medium text-slate-700">
                Conduta / Plano terapêutico (opcional)
              </label>
              <textarea
                id="mr-plan"
                rows={2}
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {editorMode === "edit" && (
            <div>
              <label htmlFor="mr-reason" className="block text-sm font-medium text-slate-700">
                Motivo da alteração (registrado no histórico de versões)
              </label>
              <input
                id="mr-reason"
                type="text"
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
                placeholder="Ex.: Complementação de exame físico"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditorMode(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {submitting ? "Salvando..." : "Salvar prontuário"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function PatientDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando ficha do paciente...
        </div>
      }
    >
      <PatientDetailContent />
    </Suspense>
  );
}
