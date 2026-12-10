"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  Clock,
  FlaskConical,
  Info,
  Pencil,
  Plus,
  Power,
  Search,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { PROCEDURE_CATEGORY_LABELS } from "@/lib/formatters";
import type { Procedure, ProcedureCategory } from "@/lib/types";

const CATEGORIES: ProcedureCategory[] = [
  "EXAME_LABORATORIAL",
  "EXAME_IMAGEM",
  "EXAME_CARDIOLOGICO",
  "PROCEDIMENTO_CLINICO",
  "OUTRO",
];

export default function ProcedimentosPage() {
  const { activeClinicId, role } = useAuth();
  const [procedures, setProcedures] = useState<Procedure[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal criar / editar procedimento
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Procedure | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ProcedureCategory>("EXAME_LABORATORIAL");
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [preparationNotes, setPreparationNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadProcedures = useCallback(async () => {
    if (!activeClinicId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        include_inactive: includeInactive ? "true" : "false",
      });
      if (selectedCategory) qs.set("category", selectedCategory);
      const data = await apiFetch<Procedure[]>(`/procedures?${qs.toString()}`);
      setProcedures(data);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar procedimentos.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, includeInactive, selectedCategory]);

  useEffect(() => {
    void loadProcedures();
  }, [loadProcedures]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return procedures;
    return procedures.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.preparation_notes && p.preparation_notes.toLowerCase().includes(q))
    );
  }, [procedures, search]);

  const openCreateModal = () => {
    setEditing(null);
    setName("");
    setCategory("EXAME_LABORATORIAL");
    setDurationMinutes(20);
    setPreparationNotes("");
    setModalOpen(true);
  };

  const openEditModal = (proc: Procedure) => {
    setEditing(proc);
    setName(proc.name);
    setCategory(proc.category);
    setDurationMinutes(proc.default_duration_minutes);
    setPreparationNotes(proc.preparation_notes ?? "");
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const body = {
        name,
        category,
        default_duration_minutes: durationMinutes,
        preparation_notes: preparationNotes.trim() || null,
      };
      if (editing) {
        await apiFetch<Procedure>(`/procedures/${editing.id}`, {
          method: "PATCH",
          body,
        });
        setFeedback({ type: "ok", text: "Procedimento atualizado com sucesso." });
      } else {
        await apiFetch<Procedure>("/procedures", {
          method: "POST",
          body,
        });
        setFeedback({ type: "ok", text: "Procedimento/exame cadastrado na clínica." });
      }
      setModalOpen(false);
      await loadProcedures();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao salvar procedimento.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (proc: Procedure) => {
    setFeedback(null);
    try {
      if (proc.is_active) {
        if (
          !window.confirm(
            `Deseja inativar "${proc.name}"? Os agendamentos já registrados permanecerão preservados (RN-03).`
          )
        ) {
          return;
        }
        await apiFetch<Procedure>(`/procedures/${proc.id}/deactivate`, { method: "POST" });
        setFeedback({ type: "ok", text: `Procedimento "${proc.name}" inativado.` });
      } else {
        await apiFetch<Procedure>(`/procedures/${proc.id}`, {
          method: "PATCH",
          body: { is_active: true },
        });
        setFeedback({ type: "ok", text: `Procedimento "${proc.name}" reativado.` });
      }
      await loadProcedures();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao atualizar status.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Procedimentos e Exames</h1>
          <p className="text-sm text-slate-600">
            Cadastre exames (exame de sangue, raio-x, tomografia, ultrassom etc.) e agende diretamente na agenda da clínica.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/agenda?agendar=procedimento"
            className="inline-flex items-center gap-2 rounded-xl border border-violet-300 bg-violet-50 px-4 py-2.5 text-sm font-semibold text-violet-900 hover:bg-violet-100"
          >
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            Agendar procedimento
          </Link>
          {role === "GESTOR" && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Novo procedimento
            </button>
          )}
        </div>
      </div>

      {/* Filtros de busca e categoria */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Buscar procedimento ou exame"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome ou preparo (ex.: sangue, raio-x, jejum)..."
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
            Exibir inativos
          </label>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoria">
          <button
            type="button"
            onClick={() => setSelectedCategory("")}
            aria-pressed={selectedCategory === ""}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              selectedCategory === ""
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-slate-300 bg-slate-50 text-slate-700 hover:border-brand-400"
            }`}
          >
            Todas as categorias
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              aria-pressed={selectedCategory === cat}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                selectedCategory === cat
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:border-brand-400"
              }`}
            >
              {PROCEDURE_CATEGORY_LABELS[cat]}
            </button>
          ))}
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

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando procedimentos e exames...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          Nenhum procedimento encontrado para o filtro selecionado.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((proc) => (
            <article
              key={proc.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                      <FlaskConical className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">{proc.name}</h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full bg-violet-50 px-2.5 py-0.5 font-semibold text-violet-800">
                          {PROCEDURE_CATEGORY_LABELS[proc.category]}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {proc.default_duration_minutes} min
                        </span>
                      </div>
                    </div>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      proc.is_active
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {proc.is_active ? "Ativo" : "Inativo"}
                  </span>
                </div>

                {proc.preparation_notes && (
                  <div className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                    <span>
                      <strong>Preparo:</strong> {proc.preparation_notes}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {proc.is_active ? (
                  <Link
                    href={`/agenda?agendar=procedimento&procedure_id=${encodeURIComponent(proc.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-100"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agendar exame
                  </Link>
                ) : (
                  <span className="text-xs text-slate-400">Inativo para novos agendamentos</span>
                )}

                {role === "GESTOR" && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(proc)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(proc)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        proc.is_active
                          ? "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                          : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      <Power className="h-3 w-3" aria-hidden="true" />
                      {proc.is_active ? "Inativar" : "Reativar"}
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Criar / Editar Procedimento */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Editar procedimento / exame" : "Cadastrar procedimento ou exame"}
        description="Procedimentos cadastrados ficam disponíveis para agendamento na agenda da clínica."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="proc-name" className="block text-sm font-medium text-slate-700">
              Nome do procedimento / exame *
            </label>
            <input
              id="proc-name"
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Exame de Sangue, Raio-X de Tórax, Tomografia"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="proc-category" className="block text-sm font-medium text-slate-700">
                Categoria *
              </label>
              <select
                id="proc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ProcedureCategory)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {PROCEDURE_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="proc-duration" className="block text-sm font-medium text-slate-700">
                Duração padrão (minutos) *
              </label>
              <input
                id="proc-duration"
                type="number"
                required
                min={5}
                max={240}
                step={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="proc-prep" className="block text-sm font-medium text-slate-700">
              Orientações de preparo (opcional)
            </label>
            <textarea
              id="proc-prep"
              rows={3}
              value={preparationNotes}
              onChange={(e) => setPreparationNotes(e.target.value)}
              placeholder="Ex.: Jejum de 8 horas; retirar objetos metálicos; trazer exames anteriores"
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
              {submitting ? "Salvando..." : editing ? "Salvar alterações" : "Cadastrar"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
