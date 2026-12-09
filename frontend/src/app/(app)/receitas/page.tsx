"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  Copy,
  FilePlus2,
  FileSignature,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  formatDateTimeBR,
  PRESCRIPTION_STATUS_META,
} from "@/lib/formatters";
import type { Appointment, Prescription, PrescriptionItem } from "@/lib/types";

const EMPTY_ITEM: PrescriptionItem = { medication: "", dosage: "", quantity: "" };

function ReceitasContent() {
  const searchParams = useSearchParams();
  const preselectedAppointment = searchParams.get("appointment") ?? "";
  const { activeClinicId, role, user } = useAuth();

  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [doctorAppointments, setDoctorAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal nova receita / retificação
  const [formOpen, setFormOpen] = useState(false);
  const [correctingFrom, setCorrectingFrom] = useState<Prescription | null>(null);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState("");
  const [items, setItems] = useState<PrescriptionItem[]>([{ ...EMPTY_ITEM }]);
  const [submitting, setSubmitting] = useState(false);

  // Modal documento assinada + QR Code (RN-53, RN-55)
  const [viewDoc, setViewDoc] = useState<Prescription | null>(null);

  const loadData = useCallback(async () => {
    if (!activeClinicId) return;
    setLoading(true);
    try {
      const prescList = await apiFetch<Prescription[]>("/prescriptions");
      setPrescriptions(prescList);

      if (role === "MEDICO" && user?.doctor_id) {
        const appts = await apiFetch<Appointment[]>(
          `/appointments?view=all&doctor_id=${encodeURIComponent(user.doctor_id)}`
        );
        setDoctorAppointments(appts.filter((a) => a.status !== "CANCELADA"));
      }
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar receitas.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, role, user?.doctor_id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setCorrectingFrom(null);
    setSelectedAppointmentId(
      preselectedAppointment || doctorAppointments[0]?.id || ""
    );
    setItems([{ ...EMPTY_ITEM }]);
    setFormOpen(true);
  };

  const openCorrectModal = (original: Prescription) => {
    setCorrectingFrom(original);
    setSelectedAppointmentId(original.appointment_id);
    setItems(original.items.map((i) => ({ ...i })));
    setFormOpen(true);
  };

  const updateItem = (idx: number, field: keyof PrescriptionItem, value: string) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      if (correctingFrom) {
        await apiFetch<Prescription>(`/prescriptions/${correctingFrom.id}/correct`, {
          method: "POST",
          body: { items },
        });
        setFeedback({
          type: "ok",
          text: "Rascunho de receita retificada criado. Assine via ICP-Brasil para substituir a anterior (RN-54).",
        });
      } else {
        await apiFetch<Prescription>("/prescriptions", {
          method: "POST",
          body: { appointment_id: selectedAppointmentId, items },
        });
        setFeedback({
          type: "ok",
          text: "Rascunho de receita salvo. Assine via ICP-Brasil antes de disponibilizar ao paciente (RN-53).",
        });
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao salvar receita.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSign = async (p: Prescription) => {
    setFeedback(null);
    try {
      const signed = await apiFetch<Prescription>(`/prescriptions/${p.id}/sign`, {
        method: "POST",
      });
      setFeedback({
        type: "ok",
        text: `Receita assinada com sucesso via ${signed.signature_provider}. Código verificador: ${signed.verification_code}.`,
      });
      await loadData();
      setViewDoc(signed);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao assinar receita.",
      });
    }
  };

  const handleOpenPatientDocument = async (p: Prescription) => {
    setFeedback(null);
    try {
      const verified = await apiFetch<Prescription>(
        `/prescriptions/${p.id}/patient-document`
      );
      setViewDoc(verified);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Não foi possível abrir a receita.",
      });
    }
  };

  const copyVerificationLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback({ type: "ok", text: "Link de verificação copiado para a área de transferência." });
    } catch {
      setFeedback({ type: "err", text: "Não foi possível copiar automaticamente." });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Receitas Digitais</h1>
          <p className="text-sm text-slate-600">
            Emissão vinculada à consulta, assinatura ICP-Brasil em nuvem e verificação por QR Code.
          </p>
        </div>

        {role === "MEDICO" && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            Nova receita
          </button>
        )}
      </div>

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
          Carregando receitas...
        </div>
      ) : prescriptions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          Nenhuma receita disponível nesta clínica.
        </div>
      ) : (
        <div className="space-y-4">
          {prescriptions.map((p) => {
            const meta = PRESCRIPTION_STATUS_META[p.status];
            const isAuthor = role === "MEDICO" && user?.doctor_id === p.doctor_id;

            return (
              <article
                key={p.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      {p.verification_code && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                          {p.verification_code}
                        </span>
                      )}
                      {p.supersedes_id && (
                        <span className="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">
                          Retificação vinculada
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-slate-900">
                      Paciente: {p.patient_name}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        (CPF {p.patient_cpf_masked})
                      </span>
                    </h2>
                    <p className="text-xs text-slate-600">
                      {p.doctor_name} • CRM {p.doctor_crm}/{p.doctor_crm_uf} • Emitida em{" "}
                      {formatDateTimeBR(p.issued_at)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {isAuthor && p.status === "RASCUNHO" && (
                      <button
                        type="button"
                        onClick={() => handleSign(p)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                      >
                        <FileSignature className="h-3.5 w-3.5" aria-hidden="true" />
                        Assinar (ICP-Brasil)
                      </button>
                    )}

                    {p.status !== "RASCUNHO" && (
                      <button
                        type="button"
                        onClick={() => handleOpenPatientDocument(p)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                        Receita &amp; QR Code
                      </button>
                    )}

                    {isAuthor && p.status === "ASSINADA" && !p.superseded_by_id && (
                      <button
                        type="button"
                        onClick={() => openCorrectModal(p)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Retificar
                      </button>
                    )}
                  </div>
                </div>

                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                  {p.items.map((item, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm"
                    >
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {idx + 1}. {item.medication}
                        </span>
                        <span className="text-xs font-medium text-slate-600">
                          Quantidade: {item.quantity}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-700">
                        Posologia: {item.dosage}
                      </p>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Retificar Receita (RN-50, RN-51, RN-54) */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={correctingFrom ? "Retificar receita assinada" : "Emitir nova receita"}
        description={
          correctingFrom
            ? "A receita assinada original permanece imutável; será gerada uma nova receita vinculada (RN-54)."
            : "Vincule a receita a uma consulta da sua agenda e informe medicamento, posologia e quantidade (RN-50)."
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          {!correctingFrom && (
            <div>
              <label htmlFor="rx-appt" className="block text-sm font-medium text-slate-700">
                Consulta vinculada *
              </label>
              <select
                id="rx-appt"
                required
                value={selectedAppointmentId}
                onChange={(e) => setSelectedAppointmentId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Selecione uma consulta</option>
                {doctorAppointments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatDateTimeBR(a.start_time)} — {a.patient_name} ({a.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800">
                Itens da receita ({items.length})
              </span>
              <button
                type="button"
                onClick={() => setItems((prev) => [...prev, { ...EMPTY_ITEM }])}
                className="inline-flex items-center gap-1 rounded-lg border border-brand-300 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Adicionar medicamento
              </button>
            </div>

            {items.map((item, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">Item {idx + 1}</span>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remover item ${idx + 1}`}
                      className="text-rose-600 hover:text-rose-800"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Medicamento *
                    </label>
                    <input
                      type="text"
                      required
                      value={item.medication}
                      onChange={(e) => updateItem(idx, "medication", e.target.value)}
                      placeholder="Ex.: Dipirona 500mg comprimido"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Quantidade *
                    </label>
                    <input
                      type="text"
                      required
                      value={item.quantity}
                      onChange={(e) => updateItem(idx, "quantity", e.target.value)}
                      placeholder="Ex.: 1 caixa"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Posologia *
                  </label>
                  <input
                    type="text"
                    required
                    value={item.dosage}
                    onChange={(e) => updateItem(idx, "dosage", e.target.value)}
                    placeholder="Ex.: Tomar 1 comprimido a cada 6 horas se dor"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
            ))}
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
              {submitting ? "Salvando..." : "Salvar rascunho"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Receita Assinada para Paciente + QR Code (RN-53, RN-55) */}
      <Modal
        open={viewDoc !== null}
        onClose={() => setViewDoc(null)}
        title="Receita Digital Assinada"
        maxWidthClass="max-w-2xl"
      >
        {viewDoc && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">
                    CuidaíMed • Receita Digital
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">
                    {viewDoc.doctor_name}
                  </h3>
                  <p className="text-sm text-slate-600">
                    CRM {viewDoc.doctor_crm}/{viewDoc.doctor_crm_uf}
                  </p>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <p>
                    <strong>Emitida:</strong> {formatDateTimeBR(viewDoc.issued_at)}
                  </p>
                  <p>
                    <strong>Assinada:</strong> {formatDateTimeBR(viewDoc.signed_at)}
                  </p>
                </div>
              </div>

              <div className="my-4 rounded-xl bg-slate-50 p-3 text-sm">
                <span className="font-semibold text-slate-900">Paciente:</span>{" "}
                {viewDoc.patient_name} •{" "}
                <span className="font-mono text-xs text-slate-600">
                  CPF {viewDoc.patient_cpf_masked}
                </span>
              </div>

              <ol className="space-y-3">
                {viewDoc.items.map((item, idx) => (
                  <li key={idx} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex justify-between gap-2 text-sm font-semibold text-slate-900">
                      <span>
                        {idx + 1}. {item.medication}
                      </span>
                      <span className="text-xs text-slate-600">{item.quantity}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700">{item.dosage}</p>
                  </li>
                ))}
              </ol>

              {/* Bloco de Autenticidade ICP-Brasil + QR Code (RN-55) */}
              {viewDoc.verification_url && (
                <div className="mt-5 flex flex-col items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row">
                  <div className="rounded-lg bg-white p-2 shadow-sm">
                    <QRCodeSVG value={viewDoc.verification_url} size={96} />
                  </div>
                  <div className="flex-1 space-y-1 text-xs text-emerald-950">
                    <p className="font-bold">Verificação pública de autenticidade</p>
                    <p>
                      Código:{" "}
                      <strong className="font-mono">{viewDoc.verification_code}</strong>
                    </p>
                    <p className="break-all text-emerald-800">{viewDoc.verification_url}</p>
                    {viewDoc.signature_certificate_info && (
                      <p className="text-[11px] text-emerald-900/80">
                        {viewDoc.signature_certificate_info}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="no-print flex flex-wrap justify-end gap-2">
              {viewDoc.verification_url && (
                <>
                  <button
                    type="button"
                    onClick={() => void copyVerificationLink(viewDoc.verification_url!)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copiar link
                  </button>
                  <Link
                    href={`/verificar-receita/${viewDoc.verification_code}`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                  >
                    Abrir verificação pública
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Imprimir / Salvar PDF
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function ReceitasPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando receitas...
        </div>
      }
    >
      <ReceitasContent />
    </Suspense>
  );
}
