"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  CheckCircle2,
  FileSignature,
  FileText,
  FlaskConical,
  Plus,
  Printer,
  Send,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { PrintableMedicalCertificate } from "@/components/PrintableMedicalCertificate";
import { PrintablePrescription } from "@/components/PrintablePrescription";
import { ApiError, apiFetch } from "@/lib/api";
import {
  CLINICAL_DOCUMENT_TYPE_LABELS,
  formatAgeBR,
  formatDateTimeBR,
  PRESCRIPTION_STATUS_META,
} from "@/lib/formatters";
import type {
  ClinicalDocument,
  ClinicalDocumentType,
  ClinicalReferral,
  ExamRequest,
  Prescription,
  Procedure,
  RequestedExamItem,
  Specialty,
} from "@/lib/types";

interface Props {
  activeTab: "prescriptions" | "documents" | "exams" | "referrals";
  patientId: string;
  patientName: string;
  prescriptions: Prescription[];
  documents: ClinicalDocument[];
  examRequests: ExamRequest[];
  referrals: ClinicalReferral[];
  procedures: Procedure[];
  specialties: Specialty[];
  onRefresh: () => Promise<void>;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}

export function PatientClinicalActions({
  activeTab,
  patientId,
  patientName,
  prescriptions,
  documents,
  examRequests,
  referrals,
  procedures,
  specialties,
  onRefresh,
  onFeedback,
}: Props) {
  // --- Modal Atestado / Documento Clínico ---
  const [docOpen, setDocOpen] = useState(false);
  const [docType, setDocType] = useState<ClinicalDocumentType>("ATESTADO_MEDICO");
  const [docTitle, setDocTitle] = useState("Atestado Médico");
  const [docBody, setDocBody] = useState("");
  const [docDaysOff, setDocDaysOff] = useState<string>("1");
  const [docCid, setDocCid] = useState("");
  const [docCidAuth, setDocCidAuth] = useState(false);
  const [printDoc, setPrintDoc] = useState<ClinicalDocument | null>(null);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  // --- Modal Solicitação de Exames ---
  const [examOpen, setExamOpen] = useState(false);
  const [examUrgency, setExamUrgency] = useState<"ROTINA" | "URGENTE">("ROTINA");
  const [examIndication, setExamIndication] = useState("");
  const [examItems, setExamItems] = useState<RequestedExamItem[]>([
    { name: "", preparation_notes: "" },
  ]);
  const [examNotes, setExamNotes] = useState("");
  const [printExam, setPrintExam] = useState<ExamRequest | null>(null);

  // --- Modal Encaminhamento RAS ---
  const [refOpen, setRefOpen] = useState(false);
  const [refSpecialty, setRefSpecialty] = useState("Cardiologia");
  const [refService, setRefService] = useState(
    "Ambulatório de Especialidades — Rede de Atenção à Saúde"
  );
  const [refPriority, setRefPriority] = useState<"ROTINA" | "PRIORITARIO" | "URGENCIA">("ROTINA");
  const [refReason, setRefReason] = useState("");
  const [refSummary, setRefSummary] = useState("");
  const [refHypothesis, setRefHypothesis] = useState("");
  const [printRef, setPrintRef] = useState<ClinicalReferral | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const handleEmitDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await apiFetch<ClinicalDocument>(
        `/medical-records/patient/${patientId}/documents`,
        {
          method: "POST",
          body: {
            document_type: docType,
            title: docTitle,
            body_text: docBody,
            days_off: docType === "ATESTADO_MEDICO" && docDaysOff ? Number(docDaysOff) : null,
            cid_code: docCidAuth && docCid.trim() ? docCid.trim() : null,
            cid_authorized: docCidAuth,
          },
        }
      );
      setDocOpen(false);
      onFeedback({ type: "ok", text: "Documento clínico emitido e registrado no prontuário." });
      await onRefresh();
      setPrintDoc(created);
    } catch (err) {
      onFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao emitir documento clínico.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateExamRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = examItems.filter((i) => i.name.trim().length >= 2);
    if (cleaned.length === 0) {
      onFeedback({ type: "err", text: "Adicione ao menos um exame à solicitação." });
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiFetch<ExamRequest>(
        `/medical-records/patient/${patientId}/exam-requests`,
        {
          method: "POST",
          body: {
            urgency: examUrgency,
            clinical_indication: examIndication,
            exams: cleaned,
            notes: examNotes || null,
          },
        }
      );
      setExamOpen(false);
      onFeedback({ type: "ok", text: "Solicitação de exames registrada no prontuário." });
      await onRefresh();
      setPrintExam(created);
    } catch (err) {
      onFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao registrar solicitação de exames.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExamStatus = async (req: ExamRequest, nextStatus: "REALIZADO") => {
    try {
      await apiFetch(`/medical-records/exam-requests/${req.id}/status`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      onFeedback({ type: "ok", text: "Solicitação marcada como realizada." });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao atualizar status.",
      });
    }
  };

  const handleCreateReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await apiFetch<ClinicalReferral>(
        `/medical-records/patient/${patientId}/referrals`,
        {
          method: "POST",
          body: {
            target_specialty: refSpecialty,
            target_service: refService,
            priority: refPriority,
            reason: refReason,
            clinical_summary: refSummary,
            diagnostic_hypothesis: refHypothesis || null,
          },
        }
      );
      setRefOpen(false);
      onFeedback({ type: "ok", text: "Encaminhamento registrado no prontuário." });
      await onRefresh();
      setPrintRef(created);
    } catch (err) {
      onFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao criar encaminhamento.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReferralStatus = async (ref: ClinicalReferral, nextStatus: "CONCLUIDO") => {
    try {
      await apiFetch(`/medical-records/referrals/${ref.id}/status`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      onFeedback({ type: "ok", text: "Encaminhamento marcado como concluído." });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao atualizar encaminhamento.",
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* ABA PRESCRIÇÕES */}
      {activeTab === "prescriptions" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Prescrições de Medicamentos e Receitas Digitais ({prescriptions.length})
              </h2>
              <p className="text-xs text-slate-600">
                Receitas vinculadas às consultas deste paciente com assinatura ICP-Brasil e QR Code.
              </p>
            </div>
            <Link
              href="/receitas"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <FileSignature className="h-4 w-4" aria-hidden="true" />
              Emitir / Assinar receita
            </Link>
          </div>

          {prescriptions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              Nenhuma prescrição emitida para este paciente nesta clínica.
            </div>
          ) : (
            <div className="space-y-3">
              {prescriptions.map((rx) => (
                <article
                  key={rx.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${PRESCRIPTION_STATUS_META[rx.status].badgeClass}`}
                      >
                        {PRESCRIPTION_STATUS_META[rx.status].label}
                      </span>
                      <span className="text-xs text-slate-600">
                        {formatDateTimeBR(rx.issued_at)} • {rx.doctor_name} (CRM {rx.doctor_crm}/
                        {rx.doctor_crm_uf})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {rx.verification_code && (
                        <Link
                          href={`/verificar-receita/${rx.verification_code}`}
                          target="_blank"
                          className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                        >
                          {rx.verification_code}
                        </Link>
                      )}
                      {rx.status !== "RASCUNHO" && (
                        <button
                          type="button"
                          onClick={() => setPrintRx(rx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          Visualizar / Imprimir
                        </button>
                      )}
                    </div>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {rx.items.map((item, idx) => (
                      <li key={idx} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                        <strong>
                          {idx + 1}. {item.medication}
                        </strong>{" "}
                        ({item.quantity}) — {item.dosage}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ABA ATESTADOS E DOCUMENTOS CLÍNICOS */}
      {activeTab === "documents" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Atestados, Declarações e Laudos Clínicos ({documents.length})
              </h2>
              <p className="text-xs text-slate-600">
                Documentos emitidos pelo médico e armazenados criptografados no prontuário.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const todayBR = new Intl.DateTimeFormat("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  timeZone: "America/Sao_Paulo",
                }).format(new Date());
                setDocType("ATESTADO_MEDICO");
                setDocTitle("Atestado Médico");
                setDocBody(
                  `Atesto que o(a) paciente ${patientName}, esteve sob cuidados médicos no dia ${todayBR} e deverá permanecer em repouso pelo período de 1 dia(s).`
                );
                setDocDaysOff("1");
                setDocCid("");
                setDocCidAuth(false);
                setDocOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Emitir documento
            </button>
          </div>

          {documents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              Nenhum atestado ou documento clínico emitido ainda.
            </div>
          ) : (
            <div className="space-y-3">
              {documents.map((d) => (
                <article
                  key={d.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                          {CLINICAL_DOCUMENT_TYPE_LABELS[d.document_type]}
                        </span>
                        <span className="text-xs text-slate-500">
                          {formatDateTimeBR(d.issued_at)}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-slate-900">{d.title}</h3>
                      <p className="text-xs text-slate-600">
                        {d.doctor_name} • CRM {d.doctor_crm}/{d.doctor_crm_uf}
                        {d.days_off ? ` • Afastamento: ${d.days_off} dia(s)` : ""}
                        {d.cid_code ? ` • CID: ${d.cid_code}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintDoc(d)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      Visualizar / Imprimir
                    </button>
                  </div>
                  <p className="mt-2.5 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                    {d.body_text}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ABA SOLICITAÇÃO DE EXAMES */}
      {activeTab === "exams" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Solicitações de Exames e Métodos Diagnósticos ({examRequests.length})
              </h2>
              <p className="text-xs text-slate-600">
                Solicite exames laboratoriais, de imagem ou complementares integrados ao catálogo da clínica.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setExamUrgency("ROTINA");
                setExamIndication("");
                setExamItems([
                  procedures[0]
                    ? {
                        name: procedures[0].name,
                        preparation_notes: procedures[0].preparation_notes ?? "",
                      }
                    : { name: "", preparation_notes: "" },
                ]);
                setExamNotes("");
                setExamOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-700"
            >
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
              Nova solicitação de exames
            </button>
          </div>

          {examRequests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              Nenhuma solicitação de exames registrada para este paciente.
            </div>
          ) : (
            <div className="space-y-3">
              {examRequests.map((req) => (
                <article
                  key={req.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            req.urgency === "URGENTE"
                              ? "bg-rose-50 text-rose-800"
                              : "bg-violet-50 text-violet-800"
                          }`}
                        >
                          {req.urgency === "URGENTE" ? "Urgente" : "Rotina"}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            req.status === "REALIZADO"
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {req.status}
                        </span>
                        <span className="text-xs text-slate-500">
                          {formatDateTimeBR(req.issued_at)} • {req.doctor_name} (CRM{" "}
                          {req.doctor_crm}/{req.doctor_crm_uf})
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-700">
                        <strong>Indicação clínica:</strong> {req.clinical_indication}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {req.status === "SOLICITADO" && (
                        <>
                          <Link
                            href="/agenda?agendar=procedimento"
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-100"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                            Agendar na agenda
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleExamStatus(req, "REALIZADO")}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Marcar realizado
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setPrintExam(req)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        Guia
                      </button>
                    </div>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {req.exams.map((ex, idx) => (
                      <li key={idx} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                        <strong>
                          {idx + 1}. {ex.name}
                        </strong>
                        {ex.preparation_notes && (
                          <span className="ml-2 text-slate-600">
                            — Preparo: {ex.preparation_notes}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ABA ENCAMINHAMENTOS (RAS) */}
      {activeTab === "referrals" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Encaminhamentos na Rede de Atenção à Saúde ({referrals.length})
              </h2>
              <p className="text-xs text-slate-600">
                Referenciamento estruturado para especialidades, ambulatórios, CAPS, UPA ou hospitais.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRefSpecialty(specialties[0]?.name ?? "Cardiologia");
                setRefService("Ambulatório de Especialidades — Rede de Atenção à Saúde");
                setRefPriority("ROTINA");
                setRefReason("");
                setRefSummary("");
                setRefHypothesis("");
                setRefOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Novo encaminhamento
            </button>
          </div>

          {referrals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              Nenhum encaminhamento registrado para este paciente.
            </div>
          ) : (
            <div className="space-y-3">
              {referrals.map((r) => (
                <article
                  key={r.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-800">
                          {r.target_specialty}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            r.priority === "URGENCIA"
                              ? "bg-rose-50 text-rose-800"
                              : r.priority === "PRIORITARIO"
                                ? "bg-amber-50 text-amber-900"
                                : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          Prioridade: {r.priority}
                        </span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                          {r.status}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-slate-900">{r.target_service}</h3>
                      <p className="text-xs text-slate-500">
                        {formatDateTimeBR(r.issued_at)} • {r.doctor_name} (CRM {r.doctor_crm}/
                        {r.doctor_crm_uf})
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {r.status === "ATIVO" && (
                        <button
                          type="button"
                          onClick={() => void handleReferralStatus(r, "CONCLUIDO")}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Concluir
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPrintRef(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        Guia
                      </button>
                    </div>
                  </div>
                  <div className="mt-2.5 space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                    <p>
                      <strong>Motivo:</strong> {r.reason}
                    </p>
                    <p>
                      <strong>Resumo clínico:</strong> {r.clinical_summary}
                    </p>
                    {r.diagnostic_hypothesis && (
                      <p>
                        <strong>Hipótese diagnóstica:</strong> {r.diagnostic_hypothesis}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* MODAL EMITIR ATESTADO / DOCUMENTO */}
      <Modal
        open={docOpen}
        onClose={() => setDocOpen(false)}
        title="Emitir Documento Clínico"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleEmitDocument} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tipo *</label>
              <select
                value={docType}
                onChange={(e) => {
                  const t = e.target.value as ClinicalDocumentType;
                  setDocType(t);
                  setDocTitle(CLINICAL_DOCUMENT_TYPE_LABELS[t]);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ATESTADO_MEDICO">Atestado Médico</option>
                <option value="DECLARACAO_COMPARECIMENTO">Declaração de Comparecimento</option>
                <option value="LAUDO_RELATORIO">Laudo / Relatório Clínico</option>
                <option value="OUTRO">Outro Documento</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Título *</label>
              <input
                type="text"
                required
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {docType === "ATESTADO_MEDICO" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Dias de afastamento
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={docDaysOff}
                  onChange={(e) => setDocDaysOff(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  CID-10 (somente se autorizado pelo paciente)
                </label>
                <input
                  type="text"
                  value={docCid}
                  onChange={(e) => setDocCid(e.target.value)}
                  placeholder="Ex.: J06.9"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
                <label className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={docCidAuth}
                    onChange={(e) => setDocCidAuth(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  Paciente autorizou inclusão do CID
                </label>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Texto do documento *
            </label>
            <textarea
              required
              rows={5}
              value={docBody}
              onChange={(e) => setDocBody(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDocOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
            >
              {submitting ? "Emitindo..." : "Emitir documento"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL SOLICITAR EXAMES */}
      <Modal
        open={examOpen}
        onClose={() => setExamOpen(false)}
        title="Solicitar Exames e Métodos Diagnósticos"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateExamRequest} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Urgência</label>
              <select
                value={examUrgency}
                onChange={(e) => setExamUrgency(e.target.value as "ROTINA" | "URGENTE")}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ROTINA">Rotina</option>
                <option value="URGENTE">Urgente</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Indicação clínica *
              </label>
              <input
                type="text"
                required
                value={examIndication}
                onChange={(e) => setExamIndication(e.target.value)}
                placeholder="Ex.: Investigação diagnóstica / rastreamento"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Atalho para adicionar exames do catálogo da clínica */}
          {procedures.length > 0 && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
              <p className="text-xs font-semibold text-violet-900">
                Adicionar rapidamente do catálogo da clínica:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {procedures.slice(0, 8).map((proc) => (
                  <button
                    key={proc.id}
                    type="button"
                    onClick={() =>
                      setExamItems((prev) => {
                        const filtered = prev.filter((i) => i.name.trim().length > 0);
                        return [
                          ...filtered,
                          {
                            name: proc.name,
                            preparation_notes: proc.preparation_notes ?? "",
                          },
                        ];
                      })
                    }
                    className="rounded-full border border-violet-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-900 hover:bg-violet-100"
                  >
                    + {proc.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-700">
                Exames solicitados ({examItems.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setExamItems((prev) => [...prev, { name: "", preparation_notes: "" }])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar linha
              </button>
            </div>
            {examItems.map((item, idx) => (
              <div key={idx} className="grid gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  required
                  placeholder="Nome do exame *"
                  value={item.name}
                  onChange={(e) =>
                    setExamItems((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                    )
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:col-span-6"
                />
                <input
                  type="text"
                  placeholder="Preparo / observação"
                  value={item.preparation_notes ?? ""}
                  onChange={(e) =>
                    setExamItems((prev) =>
                      prev.map((it, i) =>
                        i === idx ? { ...it, preparation_notes: e.target.value } : it
                      )
                    )
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:col-span-5"
                />
                {examItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setExamItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex items-center justify-center text-rose-600 sm:col-span-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Observações gerais (opcional)
            </label>
            <textarea
              rows={2}
              value={examNotes}
              onChange={(e) => setExamNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setExamOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white"
            >
              {submitting ? "Salvando..." : "Emitir solicitação"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL ENCAMINHAMENTO RAS */}
      <Modal
        open={refOpen}
        onClose={() => setRefOpen(false)}
        title="Encaminhamento na Rede de Atenção à Saúde"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateReferral} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Especialidade / Área de destino *
              </label>
              <select
                value={refSpecialty}
                onChange={(e) => setRefSpecialty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {specialties.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
                <option value="Saúde Mental / CAPS">Saúde Mental / CAPS</option>
                <option value="Urgência / UPA / Pronto-Socorro">
                  Urgência / UPA / Pronto-Socorro
                </option>
                <option value="Atenção Hospitalar">Atenção Hospitalar</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Prioridade *</label>
              <select
                value={refPriority}
                onChange={(e) =>
                  setRefPriority(e.target.value as "ROTINA" | "PRIORITARIO" | "URGENCIA")
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ROTINA">Rotina</option>
                <option value="PRIORITARIO">Prioritário</option>
                <option value="URGENCIA">Urgência</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Ponto / Unidade de destino na rede *
            </label>
            <input
              type="text"
              required
              value={refService}
              onChange={(e) => setRefService(e.target.value)}
              placeholder="Ex.: Ambulatório de Especialidades, Hospital Municipal, CAPS"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Motivo do encaminhamento *
            </label>
            <input
              type="text"
              required
              value={refReason}
              onChange={(e) => setRefReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Resumo clínico do caso *
            </label>
            <textarea
              required
              rows={4}
              value={refSummary}
              onChange={(e) => setRefSummary(e.target.value)}
              placeholder="História clínica, achados relevantes, tratamentos já tentados..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Hipótese diagnóstica (opcional)
            </label>
            <input
              type="text"
              value={refHypothesis}
              onChange={(e) => setRefHypothesis(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRefOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
            >
              {submitting ? "Salvando..." : "Emitir encaminhamento"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAIS DE IMPRESSÃO / VISUALIZAÇÃO */}
      <Modal
        open={printDoc !== null}
        onClose={() => setPrintDoc(null)}
        title={printDoc?.title ?? "Documento Clínico"}
        maxWidthClass="max-w-4xl"
      >
        {printDoc && (
          <div className="space-y-4">
            <PrintableMedicalCertificate document={printDoc} />
            <div className="no-print flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrintDoc(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                <Printer className="h-4 w-4" /> Imprimir / Salvar PDF
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={printExam !== null}
        onClose={() => setPrintExam(null)}
        title="Guia de Solicitação de Exames"
        maxWidthClass="max-w-2xl"
      >
        {printExam && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 p-5 text-sm">
              <p className="text-xs font-bold uppercase text-violet-700">
                CuidaíMed • Solicitação de Exames ({printExam.urgency})
              </p>
              <p className="mt-2 text-xs text-slate-600">
                Paciente: <strong>{printExam.patient_name}</strong>
                {formatAgeBR(printExam.patient_age_years)
                  ? ` (${formatAgeBR(printExam.patient_age_years)})`
                  : ""}{" "}
                • CPF {printExam.patient_cpf_masked} • Data: {formatDateTimeBR(printExam.issued_at)}
              </p>
              <p className="mt-3 text-xs text-slate-800">
                <strong>Indicação clínica:</strong> {printExam.clinical_indication}
              </p>
              <ol className="mt-4 space-y-2">
                {printExam.exams.map((ex, i) => (
                  <li key={i} className="rounded-lg border border-slate-200 p-2.5 text-xs">
                    <strong>
                      {i + 1}. {ex.name}
                    </strong>
                    {ex.preparation_notes && (
                      <p className="mt-0.5 text-slate-600">Preparo: {ex.preparation_notes}</p>
                    )}
                  </li>
                ))}
              </ol>
              {printExam.notes && (
                <p className="mt-3 text-xs text-slate-700">Obs.: {printExam.notes}</p>
              )}
              <div className="mt-6 border-t border-slate-200 pt-3 text-xs text-slate-700">
                <p className="font-bold">{printExam.doctor_name}</p>
                <p>
                  CRM {printExam.doctor_crm}/{printExam.doctor_crm_uf}
                </p>
              </div>
            </div>
            <div className="no-print flex justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
              >
                <Printer className="h-4 w-4" /> Imprimir / Salvar PDF
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={printRef !== null}
        onClose={() => setPrintRef(null)}
        title="Guia de Encaminhamento (RAS)"
        maxWidthClass="max-w-2xl"
      >
        {printRef && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 p-5 text-sm">
              <p className="text-xs font-bold uppercase text-brand-700">
                CuidaíMed • Encaminhamento — Prioridade {printRef.priority}
              </p>
              <h3 className="mt-1 text-base font-bold text-slate-900">
                Destino: {printRef.target_specialty} — {printRef.target_service}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Paciente: <strong>{printRef.patient_name}</strong>
                {formatAgeBR(printRef.patient_age_years)
                  ? ` (${formatAgeBR(printRef.patient_age_years)})`
                  : ""}{" "}
                • CPF {printRef.patient_cpf_masked} • Data: {formatDateTimeBR(printRef.issued_at)}
              </p>
              <div className="mt-4 space-y-2 text-xs text-slate-800">
                <p>
                  <strong>Motivo:</strong> {printRef.reason}
                </p>
                <p className="whitespace-pre-wrap">
                  <strong>Resumo clínico:</strong> {printRef.clinical_summary}
                </p>
                {printRef.diagnostic_hypothesis && (
                  <p>
                    <strong>Hipótese diagnóstica:</strong> {printRef.diagnostic_hypothesis}
                  </p>
                )}
              </div>
              <div className="mt-6 border-t border-slate-200 pt-3 text-xs text-slate-700">
                <p className="font-bold">{printRef.doctor_name}</p>
                <p>
                  CRM {printRef.doctor_crm}/{printRef.doctor_crm_uf}
                </p>
              </div>
            </div>
            <div className="no-print flex justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
              >
                <Printer className="h-4 w-4" /> Imprimir / Salvar PDF
              </button>
            </div>
          </div>
        )}
      </Modal>
      <Modal
        open={printRx !== null}
        onClose={() => setPrintRx(null)}
        title="Receita Digital Assinada"
        maxWidthClass="max-w-4xl"
      >
        {printRx && (
          <div className="space-y-4">
            <PrintablePrescription prescription={printRx} />
            <div className="no-print flex flex-wrap justify-end gap-2">
              {printRx.verification_code && (
                <Link
                  href={`/verificar-receita/${printRx.verification_code}`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                >
                  Abrir verificação pública
                </Link>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir / Salvar PDF
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
