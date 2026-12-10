"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Lock, MapPin, Search } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatAgeBR, formatDateBR } from "@/lib/formatters";
import type { Patient } from "@/lib/types";

export default function ProntuarioHubPage() {
  const { activeClinicId, role } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPatients = useCallback(async () => {
    if (!activeClinicId || role !== "MEDICO") {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : "";
      const data = await apiFetch<Patient[]>(`/patients${qs}`);
      setPatients(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar pacientes.");
    } finally {
      setLoading(false);
    }
  }, [activeClinicId, role, search]);

  useEffect(() => {
    const t = setTimeout(() => void loadPatients(), 150);
    return () => clearTimeout(t);
  }, [loadPatients]);

  if (role !== "MEDICO") {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
        <div>
          <h1 className="text-base font-bold">
            Prontuário Eletrônico restrito a médicos da clínica (LGPD / RN-13 / RN-64)
          </h1>
          <p className="mt-1 text-sm">
            Somente médicos ativos da clínica podem acessar o prontuário eletrônico dos pacientes.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Prontuário Eletrônico do Paciente (PEP)
        </h1>
        <p className="text-sm text-slate-600">
          Selecione um paciente para acessar problemas ativos, alergias, evoluções com sinais vitais, prescrições, atestados, exames e encaminhamentos.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label="Buscar paciente pelo nome ou CPF"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar paciente por nome, CPF ou telefone..."
          className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando pacientes...
        </div>
      ) : patients.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          Nenhum paciente ativo encontrado nesta clínica.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {patients.map((p) => {
            const ageText = formatAgeBR(p.age_years, p.birth_date);
            const primaryAddr =
              (p.addresses ?? []).find((a) => a.is_primary) ?? (p.addresses ?? [])[0];
            return (
              <article
                key={p.id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{p.name}</h2>
                    {ageText && (
                      <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                        {ageText}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    CPF <span className="font-mono">{p.cpf}</span> • Nasc.:{" "}
                    {formatDateBR(p.birth_date)} • {p.phone}
                  </p>
                  {primaryAddr && (
                    <p className="mt-1 flex items-center gap-1 truncate text-xs text-slate-500">
                      <MapPin className="h-3 w-3 shrink-0 text-brand-600" aria-hidden="true" />
                      {primaryAddr.label}: {primaryAddr.city}/{primaryAddr.state}
                      {(p.addresses?.length ?? 0) > 1
                        ? ` (+${(p.addresses?.length ?? 0) - 1})`
                        : ""}
                    </p>
                  )}
                </div>
                <Link
                  href={`/pacientes/${p.id}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                  Abrir PEP
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
