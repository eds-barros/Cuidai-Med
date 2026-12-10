"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertOctagon,
  Droplets,
  HeartPulse,
  Pencil,
  Pill,
  Plus,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AllergyItem,
  CurrentInterventionItem,
  HealthProblemItem,
  PatientHealthSummaryPayload,
  PatientHealthSummaryResponse,
} from "@/lib/types";

interface Props {
  patientId: string;
  data: PatientHealthSummaryResponse | null;
  onUpdated: (updated: PatientHealthSummaryResponse) => void;
  onError: (message: string) => void;
}

export function PatientHealthSummaryBanner({
  patientId,
  data,
  onUpdated,
  onError,
}: Props) {
  const [editOpen, setEditOpen] = useState(false);
  const [bloodType, setBloodType] = useState("");
  const [problems, setProblems] = useState<HealthProblemItem[]>([]);
  const [allergies, setAllergies] = useState<AllergyItem[]>([]);
  const [interventions, setInterventions] = useState<CurrentInterventionItem[]>([]);
  const [background, setBackground] = useState("");
  const [saving, setSaving] = useState(false);

  const summary = data?.summary ?? {
    blood_type: null,
    problems: [],
    allergies: [],
    current_interventions: [],
    clinical_background: null,
  };

  const activeProblems = summary.problems.filter((p) => p.status === "ATIVO");

  const openEditor = () => {
    setBloodType(summary.blood_type ?? "");
    setProblems(summary.problems.map((p) => ({ ...p })));
    setAllergies(summary.allergies.map((a) => ({ ...a })));
    setInterventions(summary.current_interventions.map((i) => ({ ...i })));
    setBackground(summary.clinical_background ?? "");
    setEditOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: PatientHealthSummaryPayload = {
        blood_type: bloodType.trim() || null,
        problems: problems.filter((p) => p.name.trim().length >= 2),
        allergies: allergies.filter((a) => a.substance.trim().length >= 2),
        current_interventions: interventions.filter((i) => i.name.trim().length >= 2),
        clinical_background: background.trim() || null,
      };
      const updated = await apiFetch<PatientHealthSummaryResponse>(
        `/medical-records/patient/${patientId}/summary`,
        { method: "PUT", body: payload }
      );
      onUpdated(updated);
      setEditOpen(false);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Erro ao atualizar resumo clínico.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label="Acesso rápido aos problemas de saúde, alergias e intervenções atuais"
      className="space-y-3 rounded-2xl border border-brand-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <HeartPulse className="h-5 w-5 text-brand-600" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Resumo Clínico Longitudinal (Acesso Rápido — APS)
            </h2>
            <p className="text-xs text-slate-500">
              Problemas de saúde ativos, alergias e intervenções atuais do paciente.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {summary.blood_type && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-800">
              <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
              Tipo {summary.blood_type}
            </span>
          )}
          <button
            type="button"
            onClick={openEditor}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Atualizar resumo
          </button>
        </div>
      </div>

      {/* Alerta visual de Alergias */}
      {summary.allergies.length > 0 && (
        <div
          role="region"
          aria-label="Alertas de alergia"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-800">
            <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
            Alergias e Reações Adversas ({summary.allergies.length})
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {summary.allergies.map((al, idx) => (
              <span
                key={idx}
                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs text-rose-900"
              >
                <strong>{al.substance}</strong> ({al.severity})
                {al.reaction ? ` — ${al.reaction}` : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Grid de Problemas Ativos + Intervenções Atuais */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
            <Activity className="h-4 w-4 text-brand-600" aria-hidden="true" />
            Problemas de Saúde Ativos ({activeProblems.length})
          </div>
          {activeProblems.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              Nenhum problema ativo registrado.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {activeProblems.map((prob, idx) => (
                <li key={idx} className="rounded-lg bg-white px-2.5 py-1.5 text-xs shadow-sm">
                  <span className="font-semibold text-slate-900">{prob.name}</span>
                  {prob.code && (
                    <span className="ml-1.5 rounded bg-brand-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-brand-800">
                      {prob.code}
                    </span>
                  )}
                  {prob.notes && (
                    <p className="mt-0.5 text-[11px] text-slate-600">{prob.notes}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
            <Pill className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            Intervenções e Medicações Atuais ({summary.current_interventions.length})
          </div>
          {summary.current_interventions.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              Nenhuma medicação contínua ou terapia atual registrada.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {summary.current_interventions.map((item, idx) => (
                <li key={idx} className="rounded-lg bg-white px-2.5 py-1.5 text-xs shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{item.name}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {item.type}
                    </span>
                  </div>
                  {item.dosage_or_frequency && (
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      {item.dosage_or_frequency}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {summary.clinical_background && (
        <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
          <strong>Antecedentes clínicos / familiares:</strong> {summary.clinical_background}
        </p>
      )}

      {/* Modal de edição do Resumo Clínico */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Atualizar Resumo Clínico Longitudinal"
        description="Dados criptografados em repouso (LGPD) e auditados."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="sum-blood" className="block text-xs font-semibold text-slate-700">
                Tipo sanguíneo
              </label>
              <select
                id="sum-blood"
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Não informado</option>
                {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="sum-bg" className="block text-xs font-semibold text-slate-700">
                Antecedentes clínicos / cirúrgicos / familiares
              </label>
              <input
                id="sum-bg"
                type="text"
                value={background}
                onChange={(e) => setBackground(e.target.value)}
                placeholder="Ex.: Sem cirurgias prévias; histórico familiar de HAS"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Problemas de saúde */}
          <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-700">
                Problemas de Saúde (Lista de Problemas)
              </span>
              <button
                type="button"
                onClick={() =>
                  setProblems((prev) => [
                    ...prev,
                    { name: "", code: "", status: "ATIVO", notes: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800"
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar problema
              </button>
            </div>
            {problems.map((p, idx) => (
              <div key={idx} className="grid gap-2 rounded-lg bg-slate-50 p-2.5 sm:grid-cols-12">
                <input
                  type="text"
                  placeholder="Problema / Condição *"
                  value={p.name}
                  onChange={(e) =>
                    setProblems((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5"
                />
                <input
                  type="text"
                  placeholder="CID/CIAP"
                  value={p.code ?? ""}
                  onChange={(e) =>
                    setProblems((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, code: e.target.value } : it))
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-2"
                />
                <select
                  value={p.status}
                  onChange={(e) =>
                    setProblems((prev) =>
                      prev.map((it, i) =>
                        i === idx
                          ? { ...it, status: e.target.value as "ATIVO" | "RESOLVIDO" }
                          : it
                      )
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-2"
                >
                  <option value="ATIVO">Ativo</option>
                  <option value="RESOLVIDO">Resolvido</option>
                </select>
                <input
                  type="text"
                  placeholder="Obs."
                  value={p.notes ?? ""}
                  onChange={(e) =>
                    setProblems((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, notes: e.target.value } : it))
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                />
                <button
                  type="button"
                  onClick={() => setProblems((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remover problema"
                  className="flex items-center justify-center text-rose-600 hover:text-rose-800 sm:col-span-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Alergias */}
          <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/30 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-rose-800">
                Alergias e Reações Adversas
              </span>
              <button
                type="button"
                onClick={() =>
                  setAllergies((prev) => [
                    ...prev,
                    { substance: "", reaction: "", severity: "MODERADA" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-900"
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar alergia
              </button>
            </div>
            {allergies.map((a, idx) => (
              <div key={idx} className="grid gap-2 rounded-lg bg-white p-2.5 sm:grid-cols-12">
                <input
                  type="text"
                  placeholder="Substância / Medicamento *"
                  value={a.substance}
                  onChange={(e) =>
                    setAllergies((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, substance: e.target.value } : it))
                    )
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-4"
                />
                <input
                  type="text"
                  placeholder="Reação observada"
                  value={a.reaction ?? ""}
                  onChange={(e) =>
                    setAllergies((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, reaction: e.target.value } : it))
                    )
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-4"
                />
                <select
                  value={a.severity}
                  onChange={(e) =>
                    setAllergies((prev) =>
                      prev.map((it, i) =>
                        i === idx
                          ? {
                              ...it,
                              severity: e.target.value as "LEVE" | "MODERADA" | "GRAVE",
                            }
                          : it
                      )
                    )
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs sm:col-span-3"
                >
                  <option value="LEVE">Leve</option>
                  <option value="MODERADA">Moderada</option>
                  <option value="GRAVE">Grave</option>
                </select>
                <button
                  type="button"
                  onClick={() => setAllergies((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remover alergia"
                  className="flex items-center justify-center text-rose-600 hover:text-rose-800 sm:col-span-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Intervenções atuais */}
          <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-700">
                Medicações Contínuas e Intervenções Atuais
              </span>
              <button
                type="button"
                onClick={() =>
                  setInterventions((prev) => [
                    ...prev,
                    { name: "", type: "MEDICAMENTO", dosage_or_frequency: "", notes: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar intervenção
              </button>
            </div>
            {interventions.map((item, idx) => (
              <div key={idx} className="grid gap-2 rounded-lg bg-slate-50 p-2.5 sm:grid-cols-12">
                <input
                  type="text"
                  placeholder="Medicamento / Terapia *"
                  value={item.name}
                  onChange={(e) =>
                    setInterventions((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                />
                <select
                  value={item.type}
                  onChange={(e) =>
                    setInterventions((prev) =>
                      prev.map((it, i) =>
                        i === idx
                          ? {
                              ...it,
                              type: e.target.value as
                                | "MEDICAMENTO"
                                | "TERAPIA"
                                | "ACOMPANHAMENTO",
                            }
                          : it
                      )
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-3"
                >
                  <option value="MEDICAMENTO">Medicamento</option>
                  <option value="TERAPIA">Terapia</option>
                  <option value="ACOMPANHAMENTO">Acompanhamento</option>
                </select>
                <input
                  type="text"
                  placeholder="Posologia / Frequência"
                  value={item.dosage_or_frequency ?? ""}
                  onChange={(e) =>
                    setInterventions((prev) =>
                      prev.map((it, i) =>
                        i === idx ? { ...it, dosage_or_frequency: e.target.value } : it
                      )
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                />
                <button
                  type="button"
                  onClick={() => setInterventions((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remover intervenção"
                  className="flex items-center justify-center text-rose-600 hover:text-rose-800 sm:col-span-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {saving ? "Salvando..." : "Salvar resumo clínico"}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
