"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  FilePlus2,
  FileSignature,
  FileText,
  FlaskConical,
  History,
  Lock,
  MapPin,
  Pencil,
  Send,
  Star,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { PatientAddressesEditor } from "@/components/PatientAddressesEditor";
import { PatientClinicalActions } from "@/components/PatientClinicalActions";
import { PatientHealthSummaryBanner } from "@/components/PatientHealthSummaryBanner";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  ADDRESS_TYPE_LABELS,
  APPOINTMENT_STATUS_META,
  calculateIMC,
  formatAddressSummary,
  formatAgeBR,
  formatDateBR,
  formatDateTimeBR,
} from "@/lib/formatters";
import type {
  Appointment,
  ClinicalDocument,
  ClinicalReferral,
  ExamRequest,
  MedicalRecord,
  Patient,
  PatientAddressInput,
  PatientClinicalTimeline,
  PatientHealthSummaryResponse,
  Prescription,
  Procedure,
  Specialty,
  VitalSigns,
} from "@/lib/types";

type PepTab = "timeline" | "prescriptions" | "documents" | "exams" | "referrals";

function PatientDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const patientId = params?.id ?? "";
  const preselectedAppointmentId = searchParams.get("appointment");

  const { activeClinicId, role, user } = useAuth();
  const [activeTab, setActiveTab] = useState<PepTab>("timeline");
  const [patient, setPatient] = useState<Patient | null>(null);
  const [addressesModalOpen, setAddressesModalOpen] = useState(false);
  const [addressDrafts, setAddressDrafts] = useState<PatientAddressInput[]>([]);
  const [savingAddresses, setSavingAddresses] = useState(false);
  const [timeline, setTimeline] = useState<PatientClinicalTimeline | null>(null);
  const [healthSummary, setHealthSummary] = useState<PatientHealthSummaryResponse | null>(null);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [documents, setDocuments] = useState<ClinicalDocument[]>([]);
  const [examRequests, setExamRequests] = useState<ExamRequest[]>([]);
  const [referrals, setReferrals] = useState<ClinicalReferral[]>([]);
  const [procedures, setProcedures] = useState<Procedure[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [appointmentsFallback, setAppointmentsFallback] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});

  // Modal criar ou editar (versionar) evolução com anamnese, exame objetivo e variáveis clínicas
  const [editorMode, setEditorMode] = useState<"create" | "edit" | null>(null);
  const [targetAppointmentId, setTargetAppointmentId] = useState<string>("");
  const [targetRecord, setTargetRecord] = useState<MedicalRecord | null>(null);
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [clinicalNotes, setClinicalNotes] = useState("");
  const [physicalExam, setPhysicalExam] = useState("");
  const [cidCode, setCidCode] = useState("");
  const [assessment, setAssessment] = useState("");
  const [plan, setPlan] = useState("");
  const [changeReason, setChangeReason] = useState("");

  // Sinais vitais / Variáveis clínicas
  const [bp, setBp] = useState("");
  const [hr, setHr] = useState("");
  const [rr, setRr] = useState("");
  const [temp, setTemp] = useState("");
  const [spo2, setSpo2] = useState("");
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [glucose, setGlucose] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeClinicId || !patientId) return;
    setLoading(true);
    try {
      const pat = await apiFetch<Patient>(`/patients/${patientId}`);
      setPatient(pat);

      if (role === "MEDICO") {
        const [tl, sum, rxList, docsList, examsList, refsList, procsList, specsList] =
          await Promise.all([
            apiFetch<PatientClinicalTimeline>(
              `/medical-records/patient/${patientId}/timeline`
            ),
            apiFetch<PatientHealthSummaryResponse>(
              `/medical-records/patient/${patientId}/summary`
            ),
            apiFetch<Prescription[]>(
              `/prescriptions?patient_id=${encodeURIComponent(patientId)}`
            ),
            apiFetch<ClinicalDocument[]>(
              `/medical-records/patient/${patientId}/documents`
            ),
            apiFetch<ExamRequest[]>(
              `/medical-records/patient/${patientId}/exam-requests`
            ),
            apiFetch<ClinicalReferral[]>(
              `/medical-records/patient/${patientId}/referrals`
            ),
            apiFetch<Procedure[]>("/procedures"),
            apiFetch<Specialty[]>("/specialties"),
          ]);
        setTimeline(tl);
        setHealthSummary(sum);
        setPrescriptions(rxList);
        setDocuments(docsList);
        setExamRequests(examsList);
        setReferrals(refsList);
        setProcedures(procsList);
        setSpecialties(specsList);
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

  const resetVitals = (v?: VitalSigns | null) => {
    setBp(v?.blood_pressure ?? "");
    setHr(v?.heart_rate_bpm ? String(v.heart_rate_bpm) : "");
    setRr(v?.respiratory_rate_rpm ? String(v.respiratory_rate_rpm) : "");
    setTemp(v?.temperature_c ? String(v.temperature_c) : "");
    setSpo2(v?.oxygen_saturation_pct ? String(v.oxygen_saturation_pct) : "");
    setWeight(v?.weight_kg ? String(v.weight_kg) : "");
    setHeight(v?.height_cm ? String(v.height_cm) : "");
    setGlucose(v?.capillary_glucose_mg_dl ? String(v.capillary_glucose_mg_dl) : "");
  };

  const openCreateRecord = (appointmentId: string) => {
    setEditorMode("create");
    setTargetAppointmentId(appointmentId);
    setTargetRecord(null);
    setChiefComplaint("");
    setClinicalNotes("");
    setPhysicalExam("");
    setCidCode("");
    setAssessment("");
    setPlan("");
    setChangeReason("");
    resetVitals(null);
  };

  const openEditRecord = (record: MedicalRecord) => {
    setEditorMode("edit");
    setTargetRecord(record);
    setTargetAppointmentId(record.appointment_id);
    setChiefComplaint(record.latest_content.chief_complaint);
    setClinicalNotes(record.latest_content.clinical_notes);
    setPhysicalExam(record.latest_content.physical_exam ?? "");
    setCidCode(record.latest_content.cid_code ?? "");
    setAssessment(record.latest_content.assessment ?? "");
    setPlan(record.latest_content.plan ?? "");
    setChangeReason("");
    resetVitals(record.latest_content.vital_signs);
  };

  const buildVitalsPayload = (): VitalSigns | null => {
    const vitals: VitalSigns = {
      blood_pressure: bp.trim() || null,
      heart_rate_bpm: hr ? Number(hr) : null,
      respiratory_rate_rpm: rr ? Number(rr) : null,
      temperature_c: temp ? Number(temp.replace(",", ".")) : null,
      oxygen_saturation_pct: spo2 ? Number(spo2) : null,
      weight_kg: weight ? Number(weight.replace(",", ".")) : null,
      height_cm: height ? Number(height.replace(",", ".")) : null,
      capillary_glucose_mg_dl: glucose ? Number(glucose) : null,
    };
    const hasAny = Object.values(vitals).some((val) => val !== null && val !== undefined);
    return hasAny ? vitals : null;
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const content = {
        chief_complaint: chiefComplaint,
        clinical_notes: clinicalNotes,
        physical_exam: physicalExam.trim() || null,
        vital_signs: buildVitalsPayload(),
        cid_code: cidCode.trim() ? cidCode.trim().toUpperCase() : null,
        assessment: assessment.trim() || null,
        plan: plan.trim() || null,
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

  const openAddressesModal = () => {
    if (!patient) return;
    setAddressDrafts(
      (patient.addresses ?? []).map((a) => ({
        address_type: a.address_type,
        label: a.label,
        zip_code: a.zip_code ?? "",
        street: a.street,
        number: a.number ?? "",
        complement: a.complement ?? "",
        neighborhood: a.neighborhood ?? "",
        city: a.city,
        state: a.state,
        is_primary: a.is_primary,
      }))
    );
    setAddressesModalOpen(true);
  };

  const handleSaveAddresses = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    setSavingAddresses(true);
    setFeedback(null);
    try {
      const cleaned = addressDrafts.map((a) => ({
        address_type: a.address_type,
        label: a.label?.trim() || ADDRESS_TYPE_LABELS[a.address_type],
        zip_code: a.zip_code?.trim() || null,
        street: a.street.trim(),
        number: a.number?.trim() || null,
        complement: a.complement?.trim() || null,
        neighborhood: a.neighborhood?.trim() || null,
        city: a.city.trim(),
        state: a.state,
        is_primary: a.is_primary,
      }));
      const updated = await apiFetch<Patient>(`/patients/${patient.id}`, {
        method: "PATCH",
        body: { addresses: cleaned },
      });
      setPatient(updated);
      setAddressesModalOpen(false);
      setFeedback({ type: "ok", text: "Endereços do paciente atualizados com sucesso." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao salvar endereços.",
      });
    } finally {
      setSavingAddresses(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        href={role === "MEDICO" ? "/prontuario" : "/pacientes"}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {role === "MEDICO" ? "Voltar para lista de prontuários" : "Voltar para pacientes"}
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
          Carregando Prontuário Eletrônico do Paciente...
        </div>
      ) : !patient ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Paciente não encontrado nesta clínica.
        </div>
      ) : (
        <>
          {/* Cabeçalho Administrativo do Paciente */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-brand-700">
                  {role === "MEDICO"
                    ? "Prontuário Eletrônico do Paciente (PEP)"
                    : "Cadastro do Paciente"}
                </span>
                <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold text-slate-900">{patient.name}</h1>
                  {formatAgeBR(patient.age_years, patient.birth_date) && (
                    <span className="rounded-full border border-brand-200 bg-brand-50 px-3 py-0.5 text-sm font-bold text-brand-800">
                      {formatAgeBR(patient.age_years, patient.birth_date)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  CPF: <span className="font-mono">{patient.cpf}</span> • Nascimento:{" "}
                  {formatDateBR(patient.birth_date)} • Tel.: {patient.phone}
                  {patient.email ? ` • ${patient.email}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openAddressesModal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <MapPin className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                  Gerenciar endereços ({patient.addresses?.length ?? 0})
                </button>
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
            </div>

            {/* Endereços cadastrados do paciente (Residencial, Trabalho, etc.) */}
            {(patient.addresses?.length ?? 0) > 0 ? (
              <div className="mt-4 grid gap-2 border-t border-slate-100 pt-3.5 sm:grid-cols-2">
                {patient.addresses!.map((addr) => (
                  <div
                    key={addr.id}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs"
                  >
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-600"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">{addr.label}</span>
                        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                          {ADDRESS_TYPE_LABELS[addr.address_type]}
                        </span>
                        {addr.is_primary && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800">
                            <Star className="h-2.5 w-2.5 fill-brand-600 text-brand-600" />
                            Principal
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-slate-600">{formatAddressSummary(addr)}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>Nenhum endereço cadastrado para este paciente.</span>
                <button
                  type="button"
                  onClick={openAddressesModal}
                  className="font-semibold text-brand-700 hover:underline"
                >
                  + Cadastrar endereço
                </button>
              </div>
            )}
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
                    agendamentos. O conteúdo clínico (anamnese, sinais vitais, problemas de saúde,
                    atestados, exames e encaminhamentos) é acessível exclusivamente pelos médicos da clínica.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-base font-bold text-slate-900">
                  Agendamentos registrados ({appointmentsFallback.length})
                </h2>
                {appointmentsFallback.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhum agendamento registrado.</p>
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
            <>
              {/* Acesso Rápido: Problemas de Saúde, Alergias e Intervenções Atuais */}
              <PatientHealthSummaryBanner
                patientId={patient.id}
                data={healthSummary}
                onUpdated={(updated) => {
                  setHealthSummary(updated);
                  setFeedback({ type: "ok", text: "Resumo clínico longitudinal atualizado." });
                }}
                onError={(msg) => setFeedback({ type: "err", text: msg })}
              />

              {/* Abas do Prontuário Eletrônico Completo */}
              <div
                className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
                role="tablist"
                aria-label="Seções do prontuário eletrônico"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "timeline"}
                  onClick={() => setActiveTab("timeline")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold sm:text-sm ${
                    activeTab === "timeline"
                      ? "bg-brand-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                  Anamnese &amp; Evolução ({timeline?.entries.length ?? 0})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "prescriptions"}
                  onClick={() => setActiveTab("prescriptions")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold sm:text-sm ${
                    activeTab === "prescriptions"
                      ? "bg-brand-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <FileSignature className="h-4 w-4" aria-hidden="true" />
                  Prescrições ({prescriptions.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "documents"}
                  onClick={() => setActiveTab("documents")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold sm:text-sm ${
                    activeTab === "documents"
                      ? "bg-brand-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Atestados &amp; Docs ({documents.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "exams"}
                  onClick={() => setActiveTab("exams")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold sm:text-sm ${
                    activeTab === "exams"
                      ? "bg-brand-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <FlaskConical className="h-4 w-4" aria-hidden="true" />
                  Exames ({examRequests.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "referrals"}
                  onClick={() => setActiveTab("referrals")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold sm:text-sm ${
                    activeTab === "referrals"
                      ? "bg-brand-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Encaminhamentos ({referrals.length})
                </button>
              </div>

              {activeTab === "timeline" ? (
                <section className="space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Histórico Clínico Cronológico — Anamnese, Exame Objetivo e Variáveis Clínicas
                    </h2>
                    <p className="text-xs text-slate-600">
                      Todos os acessos e alterações são auditados (RN-01), criptografados (RN-02) e versionados (RN-62/RN-63).
                    </p>
                  </div>

                  {!timeline || timeline.entries.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
                      Este paciente ainda não possui consultas registradas nesta clínica.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {timeline.entries.map((entry) => {
                        const meta = APPOINTMENT_STATUS_META[entry.status];
                        const isOwnAppointment = Boolean(
                          entry.doctor_id && user?.doctor_id === entry.doctor_id
                        );
                        const rec = entry.medical_record;
                        const isAuthor = rec ? user?.doctor_id === rec.author_doctor_id : false;
                        const isHighlighted = preselectedAppointmentId === entry.appointment_id;
                        const showVersions = rec ? Boolean(expandedHistoryIds[rec.id]) : false;
                        const vitals = rec?.latest_content.vital_signs;
                        const imc = calculateIMC(vitals?.weight_kg, vitals?.height_cm);

                        return (
                          <article
                            key={entry.appointment_id}
                            className={`rounded-2xl border bg-white p-5 shadow-sm ${
                              isHighlighted
                                ? "border-brand-500 ring-2 ring-brand-100"
                                : "border-slate-200"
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
                                  {rec?.latest_content.cid_code && (
                                    <span className="rounded-md bg-brand-50 px-2 py-0.5 font-mono text-xs font-semibold text-brand-800">
                                      CID {rec.latest_content.cid_code}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 text-xs text-slate-600">
                                  {entry.doctor_name
                                    ? `${entry.doctor_name} • CRM ${entry.doctor_crm}/${entry.doctor_crm_uf} • ${entry.doctor_specialty}`
                                    : "Procedimento / Exame sem médico vinculado"}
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
                                    Registrar evolução clínica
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
                                {/* Variáveis Clínicas / Sinais Vitais */}
                                {vitals && (
                                  <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-3">
                                    <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-brand-800">
                                      <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                                      Variáveis Clínicas / Sinais Vitais
                                    </div>
                                    <div className="flex flex-wrap gap-2 text-xs">
                                      {vitals.blood_pressure && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                                          <strong>PA:</strong> {vitals.blood_pressure}
                                        </span>
                                      )}
                                      {vitals.heart_rate_bpm && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                                          <strong>FC:</strong> {vitals.heart_rate_bpm} bpm
                                        </span>
                                      )}
                                      {vitals.respiratory_rate_rpm && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                                          <strong>FR:</strong> {vitals.respiratory_rate_rpm} irpm
                                        </span>
                                      )}
                                      {vitals.temperature_c && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                                          <strong>Temp.:</strong>{" "}
                                          {String(vitals.temperature_c).replace(".", ",")} °C
                                        </span>
                                      )}
                                      {vitals.oxygen_saturation_pct && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                                          <strong>SpO₂:</strong> {vitals.oxygen_saturation_pct}%
                                        </span>
                                      )}
                                      {vitals.weight_kg && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                                          <strong>Peso:</strong>{" "}
                                          {String(vitals.weight_kg).replace(".", ",")} kg
                                        </span>
                                      )}
                                      {vitals.height_cm && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                                          <strong>Altura:</strong> {vitals.height_cm} cm
                                        </span>
                                      )}
                                      {imc && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-brand-800 shadow-sm">
                                          IMC: {imc} kg/m²
                                        </span>
                                      )}
                                      {vitals.capillary_glucose_mg_dl && (
                                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">
                                          <strong>Glicemia:</strong>{" "}
                                          {vitals.capillary_glucose_mg_dl} mg/dL
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}

                                <div className="grid gap-3 text-sm sm:grid-cols-2">
                                  <div className="rounded-xl bg-slate-50 p-3">
                                    <h3 className="text-xs font-bold uppercase text-slate-500">
                                      Queixa principal
                                    </h3>
                                    <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                      {rec.latest_content.chief_complaint}
                                    </p>
                                  </div>
                                  <div className="rounded-xl bg-slate-50 p-3">
                                    <h3 className="text-xs font-bold uppercase text-slate-500">
                                      Anamnese / História clínica
                                    </h3>
                                    <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                      {rec.latest_content.clinical_notes}
                                    </p>
                                  </div>
                                  {rec.latest_content.physical_exam && (
                                    <div className="rounded-xl bg-slate-50 p-3 sm:col-span-2">
                                      <h3 className="text-xs font-bold uppercase text-slate-500">
                                        Exame objetivo / Exame físico
                                      </h3>
                                      <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                        {rec.latest_content.physical_exam}
                                      </p>
                                    </div>
                                  )}
                                  {rec.latest_content.assessment && (
                                    <div className="rounded-xl bg-slate-50 p-3">
                                      <h3 className="text-xs font-bold uppercase text-slate-500">
                                        Avaliação / Hipótese diagnóstica
                                      </h3>
                                      <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                        {rec.latest_content.assessment}
                                      </p>
                                    </div>
                                  )}
                                  {rec.latest_content.plan && (
                                    <div className="rounded-xl bg-slate-50 p-3">
                                      <h3 className="text-xs font-bold uppercase text-slate-500">
                                        Plano terapêutico / Conduta
                                      </h3>
                                      <p className="mt-1 whitespace-pre-wrap text-slate-900">
                                        {rec.latest_content.plan}
                                      </p>
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                                  <span>
                                    Versão atual: <strong>v{rec.current_version}</strong> •
                                    Atualizado em {formatDateTimeBR(rec.updated_at)}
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
                                          <strong>Anamnese:</strong> {v.content.clinical_notes}
                                        </p>
                                        {v.content.physical_exam && (
                                          <p className="mt-0.5 text-slate-700">
                                            <strong>Exame objetivo:</strong>{" "}
                                            {v.content.physical_exam}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <p className="mt-3 text-xs text-slate-500">
                                {entry.status === "REALIZADA"
                                  ? "Nenhum registro clínico lançado para esta consulta."
                                  : "A evolução clínica pode ser registrada assim que a consulta atingir o status 'Realizada' (RN-60)."}
                              </p>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              ) : (
                <PatientClinicalActions
                  activeTab={activeTab}
                  patientId={patient.id}
                  patientName={patient.name}
                  prescriptions={prescriptions}
                  documents={documents}
                  examRequests={examRequests}
                  referrals={referrals}
                  procedures={procedures}
                  specialties={specialties}
                  onRefresh={loadData}
                  onFeedback={setFeedback}
                />
              )}
            </>
          )}
        </>
      )}

      {/* Modal Criar / Editar Evolução Clínica com Sinais Vitais & Exame Objetivo */}
      <Modal
        open={editorMode !== null}
        onClose={() => setEditorMode(null)}
        title={
          editorMode === "create"
            ? "Registrar Evolução Clínica (Anamnese, Exame Objetivo e Variáveis)"
            : `Editar Prontuário (gerar v${(targetRecord?.current_version ?? 1) + 1})`
        }
        description="As versões anteriores permanecem preservadas com autoria e data (RN-62, RN-63)."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveRecord} className="space-y-4">
          <fieldset className="rounded-xl border border-brand-200 bg-brand-50/30 p-3.5">
            <legend className="px-1 text-xs font-bold uppercase text-brand-800">
              Variáveis Clínicas / Sinais Vitais (opcional)
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  Pressão Arterial
                </label>
                <input
                  type="text"
                  value={bp}
                  onChange={(e) => setBp(e.target.value)}
                  placeholder="120/80 mmHg"
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  FC (bpm)
                </label>
                <input
                  type="number"
                  value={hr}
                  onChange={(e) => setHr(e.target.value)}
                  placeholder="72"
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  FR (irpm)
                </label>
                <input
                  type="number"
                  value={rr}
                  onChange={(e) => setRr(e.target.value)}
                  placeholder="16"
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  Temp. (°C)
                </label>
                <input
                  type="text"
                  value={temp}
                  onChange={(e) => setTemp(e.target.value)}
                  placeholder="36,5"
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  SpO₂ (%)
                </label>
                <input
                  type="number"
                  value={spo2}
                  onChange={(e) => setSpo2(e.target.value)}
                  placeholder="98"
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  Peso (kg)
                </label>
                <input
                  type="text"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="68,5"
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  Altura (cm)
                </label>
                <input
                  type="text"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  placeholder="170"
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  Glicemia (mg/dL)
                </label>
                <input
                  type="number"
                  value={glucose}
                  onChange={(e) => setGlucose(e.target.value)}
                  placeholder="95"
                  className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          <div>
            <label htmlFor="mr-complaint" className="block text-sm font-medium text-slate-700">
              Queixa principal *
            </label>
            <textarea
              id="mr-complaint"
              required
              rows={2}
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="mr-notes" className="block text-sm font-medium text-slate-700">
              Anamnese / História da doença atual *
            </label>
            <textarea
              id="mr-notes"
              required
              rows={3}
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="mr-exam" className="block text-sm font-medium text-slate-700">
              Exame objetivo / Exame físico
            </label>
            <textarea
              id="mr-exam"
              rows={3}
              value={physicalExam}
              onChange={(e) => setPhysicalExam(e.target.value)}
              placeholder="Estado geral, ausculta cardiopulmonar, abdome, exame neurológico..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="mr-cid" className="block text-sm font-medium text-slate-700">
                CID-10 / CIAP-2
              </label>
              <input
                id="mr-cid"
                type="text"
                value={cidCode}
                onChange={(e) => setCidCode(e.target.value)}
                placeholder="Ex.: G44.2"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mr-assessment" className="block text-sm font-medium text-slate-700">
                Avaliação / Hipótese diagnóstica
              </label>
              <input
                id="mr-assessment"
                type="text"
                value={assessment}
                onChange={(e) => setAssessment(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="mr-plan" className="block text-sm font-medium text-slate-700">
              Plano terapêutico / Conduta (medicamentos, terapias e orientações)
            </label>
            <textarea
              id="mr-plan"
              rows={3}
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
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
                placeholder="Ex.: Complementação de exame objetivo"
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
              {submitting ? "Salvando..." : "Salvar evolução clínica"}
            </button>
          </div>
        </form>
      </Modal>
      {/* Modal Gerenciar Endereços do Paciente */}
      <Modal
        open={addressesModalOpen}
        onClose={() => setAddressesModalOpen(false)}
        title={`Endereços de ${patient?.name ?? "paciente"}`}
        description="Cadastre um ou mais endereços (residencial, trabalho, correspondência) e escolha o principal."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveAddresses} className="space-y-4">
          <PatientAddressesEditor
            addresses={addressDrafts}
            onChange={setAddressDrafts}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddressesModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingAddresses}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {savingAddresses ? "Salvando..." : "Salvar endereços"}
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
          Carregando Prontuário Eletrônico...
        </div>
      }
    >
      <PatientDetailContent />
    </Suspense>
  );
}
