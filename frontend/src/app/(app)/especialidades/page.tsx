"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Power, Search, Stethoscope, Tags } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { Specialty } from "@/lib/types";

export default function EspecialidadesPage() {
  const { activeClinicId, role } = useAuth();
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal criar / editar especialidade
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Specialty | null>(null);
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadSpecialties = useCallback(async () => {
    if (!activeClinicId) return;
    setLoading(true);
    try {
      const data = await apiFetch<Specialty[]>(
        `/specialties?include_inactive=${includeInactive ? "true" : "false"}`
      );
      setSpecialties(data);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar especialidades.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, includeInactive]);

  useEffect(() => {
    void loadSpecialties();
  }, [loadSpecialties]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return specialties;
    return specialties.filter((s) => s.name.toLowerCase().includes(q));
  }, [specialties, search]);

  const openCreateModal = () => {
    setEditing(null);
    setName("");
    setModalOpen(true);
  };

  const openEditModal = (spec: Specialty) => {
    setEditing(spec);
    setName(spec.name);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      if (editing) {
        await apiFetch<Specialty>(`/specialties/${editing.id}`, {
          method: "PATCH",
          body: { name },
        });
        setFeedback({ type: "ok", text: "Especialidade atualizada com sucesso." });
      } else {
        await apiFetch<Specialty>("/specialties", {
          method: "POST",
          body: { name },
        });
        setFeedback({ type: "ok", text: "Especialidade cadastrada na clínica." });
      }
      setModalOpen(false);
      await loadSpecialties();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao salvar especialidade.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (spec: Specialty) => {
    setFeedback(null);
    try {
      if (spec.is_active) {
        if (
          !window.confirm(
            `Deseja inativar a especialidade "${spec.name}"? Os médicos já vinculados mantêm o histórico preservado (RN-03).`
          )
        ) {
          return;
        }
        await apiFetch<Specialty>(`/specialties/${spec.id}/deactivate`, {
          method: "POST",
        });
        setFeedback({ type: "ok", text: `Especialidade "${spec.name}" inativada.` });
      } else {
        await apiFetch<Specialty>(`/specialties/${spec.id}`, {
          method: "PATCH",
          body: { is_active: true },
        });
        setFeedback({ type: "ok", text: `Especialidade "${spec.name}" reativada.` });
      }
      await loadSpecialties();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao alterar status da especialidade.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Especialidades Médicas</h1>
          <p className="text-sm text-slate-600">
            Cadastre e gerencie a lista de especialidades disponíveis para médicos e agenda desta clínica.
          </p>
        </div>

        {role === "GESTOR" && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nova especialidade
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Buscar especialidade"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar especialidade (ex.: Cardiologia, Pediatria)..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-600"
          />
          Exibir inativas
        </label>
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
          Carregando especialidades...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          Nenhuma especialidade encontrada.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((spec) => (
            <article
              key={spec.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Tags className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">{spec.name}</h2>
                    <p className="text-xs text-slate-500">
                      {spec.doctors_count}{" "}
                      {spec.doctors_count === 1 ? "médico ativo" : "médicos ativos"}
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    spec.is_active
                      ? "bg-emerald-50 text-emerald-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {spec.is_active ? "Ativa" : "Inativa"}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <Link
                  href={`/medicos?especialidade=${encodeURIComponent(spec.name)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                >
                  <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                  Ver médicos
                </Link>

                {role === "GESTOR" && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(spec)}
                      aria-label={`Editar ${spec.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(spec)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        spec.is_active
                          ? "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                          : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      <Power className="h-3 w-3" aria-hidden="true" />
                      {spec.is_active ? "Inativar" : "Reativar"}
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Criar / Editar Especialidade */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Editar especialidade" : "Cadastrar nova especialidade"}
        description="As especialidades cadastradas ficam disponíveis no cadastro de médicos e nos filtros da agenda."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="spec-name" className="block text-sm font-medium text-slate-700">
              Nome da especialidade *
            </label>
            <input
              id="spec-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Cardiologia, Pediatria, Nutrologia"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {submitting ? "Salvando..." : editing ? "Salvar alteração" : "Cadastrar"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
