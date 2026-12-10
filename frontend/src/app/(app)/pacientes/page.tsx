"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, MapPin, Search, UserMinus, UserPlus } from "lucide-react";
import { Modal } from "@/components/Modal";
import { PatientAddressesEditor } from "@/components/PatientAddressesEditor";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  ADDRESS_TYPE_LABELS,
  formatAddressSummary,
  formatAgeBR,
  formatCPFInput,
  formatDateBR,
  formatPhoneInput,
  isValidCPF,
} from "@/lib/formatters";
import type {
  DuplicateCheckResult,
  Patient,
  PatientAddressInput,
} from "@/lib/types";

export default function PacientesPage() {
  const { activeClinicId, role } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal cadastro / edição
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [addresses, setAddresses] = useState<PatientAddressInput[]>([]);
  const [duplicatePatient, setDuplicatePatient] = useState<Patient | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadPatients = useCallback(async () => {
    if (!activeClinicId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        include_inactive: includeInactive ? "true" : "false",
      });
      if (search.trim()) qs.set("q", search.trim());
      const data = await apiFetch<Patient[]>(`/patients?${qs.toString()}`);
      setPatients(data);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao carregar pacientes.",
      });
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, includeInactive, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPatients();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadPatients]);

  const openCreateModal = () => {
    setEditing(null);
    setName("");
    setCpf("");
    setBirthDate("");
    setPhone("");
    setEmail("");
    setAddresses([]);
    setDuplicatePatient(null);
    setModalOpen(true);
  };

  const openEditModal = (patient: Patient) => {
    setEditing(patient);
    setName(patient.name);
    setCpf(patient.cpf);
    setBirthDate(patient.birth_date ?? "");
    setPhone(patient.phone);
    setEmail(patient.email ?? "");
    setAddresses(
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
    setDuplicatePatient(null);
    setModalOpen(true);
  };

  // RN-31: checagem preventiva de duplicidade por CPF na clínica
  const handleCheckCpfDuplicate = async (rawCpf: string) => {
    if (editing || !isValidCPF(rawCpf)) {
      setDuplicatePatient(null);
      return;
    }
    try {
      const res = await apiFetch<DuplicateCheckResult>(
        `/patients/check-duplicate?cpf=${encodeURIComponent(rawCpf)}`
      );
      setDuplicatePatient(res.duplicate ? res.existing_patient : null);
    } catch {
      // ignora erro transitório na checagem de digitação
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing && duplicatePatient) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const cleanedAddresses = addresses.map((a) => ({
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

      if (editing) {
        await apiFetch<Patient>(`/patients/${editing.id}`, {
          method: "PATCH",
          body: {
            name,
            cpf,
            birth_date: birthDate || null,
            phone,
            email: email || null,
            addresses: cleanedAddresses,
          },
        });
        setFeedback({ type: "ok", text: "Cadastro do paciente atualizado." });
      } else {
        await apiFetch<Patient>("/patients", {
          method: "POST",
          body: {
            name,
            cpf,
            birth_date: birthDate || null,
            phone,
            email: email || null,
            addresses: cleanedAddresses,
          },
        });
        setFeedback({ type: "ok", text: "Paciente cadastrado com sucesso." });
      }
      setModalOpen(false);
      await loadPatients();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.detail && typeof err.detail === "object") {
        const existing = (err.detail as { existing_patient?: Patient }).existing_patient;
        if (existing) {
          setDuplicatePatient(existing);
          return;
        }
      }
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao salvar paciente.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async (patient: Patient) => {
    if (
      !window.confirm(
        `Inativar o paciente ${patient.name}? O histórico de consultas será preservado (RN-32).`
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      await apiFetch<Patient>(`/patients/${patient.id}/deactivate`, { method: "POST" });
      setFeedback({ type: "ok", text: "Paciente inativado preservando o histórico." });
      await loadPatients();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Erro ao inativar paciente.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Pacientes</h1>
          <p className="text-sm text-slate-600">
            Cadastro protegido por criptografia (LGPD) e verificação automática de duplicidade por CPF.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Novo paciente
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Buscar paciente por nome, CPF ou telefone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, CPF ou telefone..."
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
          Carregando pacientes...
        </div>
      ) : patients.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          Nenhum paciente encontrado nesta clínica.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-3">Paciente</th>
                  <th className="px-4 py-3">CPF</th>
                  <th className="px-4 py-3">Contato / Endereço</th>
                  <th className="px-4 py-3">Nascimento / Idade</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {patients.map((p) => {
                  const ageText = formatAgeBR(p.age_years, p.birth_date);
                  const addrList = p.addresses ?? [];
                  const primaryAddr = addrList.find((a) => a.is_primary) ?? addrList[0];

                  return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/pacientes/${p.id}`}
                          className="text-brand-700 hover:underline"
                        >
                          {p.name}
                        </Link>
                        {ageText && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {ageText}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{p.cpf}</td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{p.phone}</div>
                      {p.email && <div className="text-xs text-slate-500">{p.email}</div>}
                      {primaryAddr && (
                        <div
                          className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"
                          title={formatAddressSummary(primaryAddr)}
                        >
                          <MapPin className="h-3 w-3 shrink-0 text-brand-600" aria-hidden="true" />
                          <span className="max-w-[240px] truncate">
                            {primaryAddr.label}: {primaryAddr.city}/{primaryAddr.state}
                          </span>
                          {addrList.length > 1 && (
                            <span className="shrink-0 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                              +{addrList.length - 1}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{formatDateBR(p.birth_date)}</div>
                      {ageText && (
                        <div className="text-xs font-semibold text-slate-600">{ageText}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          p.is_active
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {p.is_active ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-2">
                        <Link
                          href={`/pacientes/${p.id}`}
                          className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                        >
                          {role === "MEDICO" ? "Prontuário" : "Detalhes"}
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Editar
                        </button>
                        {p.is_active && (role === "GESTOR" || role === "SECRETARIA") && (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                            Inativar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Cadastro/Edição Paciente */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Editar paciente" : "Cadastrar novo paciente"}
        description="A duplicidade é verificada automaticamente pelo CPF dentro da clínica (RN-31)."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {duplicatePatient && (
            <div
              role="alert"
              className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                <div className="space-y-2">
                  <p className="font-semibold">
                    Duplicidade bloqueada: já existe um paciente com este CPF nesta clínica.
                  </p>
                  <div className="rounded-lg border border-amber-200 bg-white p-3 text-xs text-slate-700">
                    <p className="font-bold text-slate-900">{duplicatePatient.name}</p>
                    <p>CPF: {duplicatePatient.cpf} • Tel.: {duplicatePatient.phone}</p>
                    <p>Status: {duplicatePatient.is_active ? "Ativo" : "Inativo"}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/pacientes/${duplicatePatient.id}`}
                      onClick={() => setModalOpen(false)}
                      className="rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900"
                    >
                      Abrir cadastro existente
                    </Link>
                    <button
                      type="button"
                      onClick={() => openEditModal(duplicatePatient)}
                      className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
                    >
                      Editar cadastro existente
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="pat-name" className="block text-sm font-medium text-slate-700">
              Nome completo *
            </label>
            <input
              id="pat-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pat-cpf" className="block text-sm font-medium text-slate-700">
                CPF *
              </label>
              <input
                id="pat-cpf"
                type="text"
                required
                value={cpf}
                onChange={(e) => {
                  const formatted = formatCPFInput(e.target.value);
                  setCpf(formatted);
                  if (formatted.replace(/\D/g, "").length === 11) {
                    void handleCheckCpfDuplicate(formatted);
                  } else {
                    setDuplicatePatient(null);
                  }
                }}
                onBlur={() => void handleCheckCpfDuplicate(cpf)}
                placeholder="000.000.000-00"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="pat-birth" className="block text-sm font-medium text-slate-700">
                Data de nascimento{" "}
                {birthDate && formatAgeBR(null, birthDate) && (
                  <span className="ml-1 font-semibold text-brand-700">
                    ({formatAgeBR(null, birthDate)})
                  </span>
                )}
              </label>
              <input
                id="pat-birth"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pat-phone" className="block text-sm font-medium text-slate-700">
                Telefone / WhatsApp *
              </label>
              <input
                id="pat-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
                placeholder="(11) 99999-8888"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pat-email" className="block text-sm font-medium text-slate-700">
                E-mail (opcional)
              </label>
              <input
                id="pat-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <PatientAddressesEditor addresses={addresses} onChange={setAddresses} />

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
              disabled={submitting || Boolean(!editing && duplicatePatient)}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Salvando..." : editing ? "Salvar alterações" : "Cadastrar paciente"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
