"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, Plus, ShieldCheck, UserPlus, Users } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  formatDateTimeBR,
  formatPhoneInput,
  REMINDER_CHANNEL_LABELS,
  ROLE_LABELS,
} from "@/lib/formatters";
import type {
  AuditLog,
  Clinic,
  ClinicMember,
  ClinicRole,
  ReminderChannel,
} from "@/lib/types";

export default function ClinicaPage() {
  const { activeClinicId, role, refreshProfile } = useAuth();
  const [tab, setTab] = useState<"clinics" | "members" | "audit">("clinics");

  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [currentClinic, setCurrentClinic] = useState<Clinic | null>(null);
  const [members, setMembers] = useState<ClinicMember[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditFilter, setAuditFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Configurações da clínica ativa
  const [reminderChannel, setReminderChannel] = useState<ReminderChannel>("WHATSAPP");
  const [reminderHours, setReminderHours] = useState(24);

  // Modal nova clínica
  const [clinicModalOpen, setClinicModalOpen] = useState(false);
  const [newClinicName, setNewClinicName] = useState("");
  const [newClinicPhone, setNewClinicPhone] = useState("");

  // Modal novo membro
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberPassword, setMemberPassword] = useState("");
  const [memberRole, setMemberRole] = useState<ClinicRole>("SECRETARIA");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeClinicId || role !== "GESTOR") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const auditUrl = auditFilter
        ? `/audit-logs?entity_type=${encodeURIComponent(auditFilter)}`
        : "/audit-logs";
      const [clinicsData, curr, membersData, logsData] = await Promise.all([
        apiFetch<Clinic[]>("/clinics"),
        apiFetch<Clinic>("/clinics/current"),
        apiFetch<ClinicMember[]>("/clinics/current/members"),
        apiFetch<AuditLog[]>(auditUrl),
      ]);
      setClinics(clinicsData);
      setCurrentClinic(curr);
      setReminderChannel(curr.reminder_channel);
      setReminderHours(curr.reminder_hours_before);
      setMembers(membersData);
      setAuditLogs(logsData);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar dados da clínica.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, role, auditFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (role !== "GESTOR") {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
        Esta área é exclusiva para o perfil <strong>Gestor da clínica</strong> (RN-11).
      </div>
    );
  }

  const handleSaveReminderConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<Clinic>("/clinics/current", {
        method: "PATCH",
        body: {
          reminder_channel: reminderChannel,
          reminder_hours_before: reminderHours,
        },
      });
      setFeedback({ type: "ok", text: "Configuração de lembretes salva." });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao salvar configurações.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<Clinic>("/clinics", {
        method: "POST",
        body: {
          name: newClinicName,
          phone: newClinicPhone || undefined,
        },
      });
      setClinicModalOpen(false);
      setNewClinicName("");
      setNewClinicPhone("");
      setFeedback({ type: "ok", text: "Nova clínica criada na conta (RN-10)." });
      await refreshProfile();
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao criar clínica.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch<ClinicMember>("/clinics/current/members", {
        method: "POST",
        body: {
          name: memberName,
          email: memberEmail,
          password: memberPassword || undefined,
          role: memberRole,
        },
      });
      setMemberModalOpen(false);
      setMemberName("");
      setMemberEmail("");
      setMemberPassword("");
      setFeedback({ type: "ok", text: "Membro adicionado à clínica." });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao adicionar membro.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMember = async (member: ClinicMember) => {
    setFeedback(null);
    try {
      await apiFetch<ClinicMember>(`/clinics/current/members/${member.membership_id}`, {
        method: "PATCH",
        body: { is_active: !member.is_active },
      });
      setFeedback({
        type: "ok",
        text: member.is_active ? "Acesso inativado (RN-03)." : "Acesso reativado.",
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao atualizar membro.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Clínica, Equipe e Auditoria</h1>
          <p className="text-sm text-slate-600">
            Administração multi-clínica (RN-00/RN-10), permissões por perfil e trilha de auditoria (RN-01).
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "clinics"}
          onClick={() => setTab("clinics")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${
            tab === "clinics"
              ? "bg-brand-600 text-white"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Building2 className="h-4 w-4" aria-hidden="true" />
          Clínicas e Lembretes
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "members"}
          onClick={() => setTab("members")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${
            tab === "members"
              ? "bg-brand-600 text-white"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          Equipe ({members.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "audit"}
          onClick={() => setTab("audit")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${
            tab === "audit"
              ? "bg-brand-600 text-white"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Auditoria (RN-01)
        </button>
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
          Carregando informações...
        </div>
      ) : tab === "clinics" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Unidades da conta</h2>
              <button
                type="button"
                onClick={() => setClinicModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Nova clínica
              </button>
            </div>
            <ul className="space-y-2.5">
              {clinics.map((c) => (
                <li
                  key={c.id}
                  className={`rounded-xl border p-3.5 ${
                    c.id === currentClinic?.id
                      ? "border-brand-300 bg-brand-50/50"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{c.name}</span>
                    {c.id === currentClinic?.id && (
                      <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                        Ativa
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {c.phone || "Sem telefone"} • Lembrete:{" "}
                    {REMINDER_CHANNEL_LABELS[c.reminder_channel]} ({c.reminder_hours_before}h antes)
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              Lembretes de consulta — {currentClinic?.name}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Canal e antecedência padrão utilizados pelo adaptador de lembretes (RN-46).
            </p>
            <form onSubmit={handleSaveReminderConfig} className="mt-4 space-y-4">
              <div>
                <label htmlFor="rem-channel" className="block text-sm font-medium text-slate-700">
                  Canal padrão de envio
                </label>
                <select
                  id="rem-channel"
                  value={reminderChannel}
                  onChange={(e) => setReminderChannel(e.target.value as ReminderChannel)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="EMAIL">E-mail</option>
                  <option value="SMS">SMS</option>
                  <option value="NONE">Desativado (somente confirmação manual)</option>
                </select>
              </div>
              <div>
                <label htmlFor="rem-hours" className="block text-sm font-medium text-slate-700">
                  Antecedência (horas antes da consulta)
                </label>
                <input
                  id="rem-hours"
                  type="number"
                  min={1}
                  max={168}
                  value={reminderHours}
                  onChange={(e) => setReminderHours(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Salvar configuração
              </button>
            </form>
          </section>
        </div>
      ) : tab === "members" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Membros da clínica ativa</h2>
            <button
              type="button"
              onClick={() => setMemberModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Adicionar membro
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Nome</th>
                  <th className="py-2.5 pr-4">E-mail</th>
                  <th className="py-2.5 pr-4">Perfil</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {members.map((m) => (
                  <tr key={m.membership_id}>
                    <td className="py-3 pr-4 font-semibold text-slate-900">{m.name}</td>
                    <td className="py-3 pr-4 text-slate-600">{m.email}</td>
                    <td className="py-3 pr-4">{ROLE_LABELS[m.role]}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          m.is_active
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {m.is_active ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleMember(m)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {m.is_active ? "Inativar" : "Reativar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Trilha de Auditoria (RN-01)</h2>
              <p className="text-xs text-slate-600">
                Registra todo acesso e alteração em prontuários, receitas e cadastros da clínica.
              </p>
            </div>
            <select
              aria-label="Filtrar auditoria por entidade"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
            >
              <option value="">Todas as entidades</option>
              <option value="MEDICAL_RECORD">Prontuário</option>
              <option value="PRESCRIPTION">Receita</option>
              <option value="APPOINTMENT">Consulta</option>
              <option value="PATIENT">Paciente</option>
              <option value="DOCTOR">Médico</option>
              <option value="SPECIALTY">Especialidade</option>
              <option value="PROCEDURE">Procedimento / Exame</option>
              <option value="FINANCIAL">Financeiro</option>
              <option value="CLINIC">Clínica</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 font-semibold uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Data / Hora</th>
                  <th className="py-2 pr-3">Usuário</th>
                  <th className="py-2 pr-3">Ação</th>
                  <th className="py-2 pr-3">Entidade</th>
                  <th className="py-2">ID da Entidade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-slate-700">
                      {formatDateTimeBR(log.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">
                      {log.user_name ?? "Verificação pública"}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-800">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{log.entity_type}</td>
                    <td className="py-2.5 font-mono text-slate-500">{log.entity_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal Nova Clínica */}
      <Modal
        open={clinicModalOpen}
        onClose={() => setClinicModalOpen(false)}
        title="Criar nova clínica na conta"
      >
        <form onSubmit={handleCreateClinic} className="space-y-4">
          <div>
            <label htmlFor="new-clinic-name" className="block text-sm font-medium text-slate-700">
              Nome da clínica *
            </label>
            <input
              id="new-clinic-name"
              type="text"
              required
              value={newClinicName}
              onChange={(e) => setNewClinicName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-clinic-phone" className="block text-sm font-medium text-slate-700">
              Telefone (opcional)
            </label>
            <input
              id="new-clinic-phone"
              type="tel"
              value={newClinicPhone}
              onChange={(e) => setNewClinicPhone(formatPhoneInput(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setClinicModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Criar clínica
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Novo Membro */}
      <Modal
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title="Adicionar membro à clínica"
      >
        <form onSubmit={handleAddMember} className="space-y-4">
          <div>
            <label htmlFor="mem-name" className="block text-sm font-medium text-slate-700">
              Nome completo *
            </label>
            <input
              id="mem-name"
              type="text"
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="mem-email" className="block text-sm font-medium text-slate-700">
              E-mail *
            </label>
            <input
              id="mem-email"
              type="email"
              required
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="mem-role" className="block text-sm font-medium text-slate-700">
              Perfil *
            </label>
            <select
              id="mem-role"
              value={memberRole}
              onChange={(e) => setMemberRole(e.target.value as ClinicRole)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="SECRETARIA">Secretária / Recepcionista</option>
              <option value="MEDICO">Médico</option>
              <option value="GESTOR">Gestor da clínica</option>
            </select>
          </div>
          <div>
            <label htmlFor="mem-pass" className="block text-sm font-medium text-slate-700">
              Senha inicial (obrigatória para novos usuários)
            </label>
            <input
              id="mem-pass"
              type="password"
              minLength={8}
              value={memberPassword}
              onChange={(e) => setMemberPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMemberModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Adicionar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
