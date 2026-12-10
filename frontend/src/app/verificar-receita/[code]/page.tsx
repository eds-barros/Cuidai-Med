"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { formatAgeBR, formatDateTimeBR, PRESCRIPTION_STATUS_META } from "@/lib/formatters";
import type { PublicPrescriptionVerification } from "@/lib/types";

export default function VerifyPrescriptionPage() {
  const params = useParams<{ code: string }>();
  const code = params?.code ?? "";
  const [data, setData] = useState<PublicPrescriptionVerification | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!code) return;
    setLoading(true);
    setError(null);
    apiFetch<PublicPrescriptionVerification>(
      `/public/prescriptions/verify/${encodeURIComponent(code)}`,
      { skipAuth: true }
    )
      .then(setData)
      .catch((err) => {
        setError(
          err instanceof ApiError
            ? err.message
            : "Não foi possível validar o código desta receita."
        );
      })
      .finally(() => setLoading(false));
  }, [code]);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 font-bold text-white">
              CM
            </span>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Verificação de Receita Digital
              </h1>
              <p className="text-xs text-slate-600">
                Validação pública de autenticidade ICP-Brasil (CuidaíMed)
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="text-xs font-semibold text-brand-700 hover:underline"
          >
            Acessar sistema
          </Link>
        </div>

        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Validando assinatura digital para o código <strong className="font-mono">{code}</strong>...
          </div>
        )}

        {error && !loading && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-6 w-6 shrink-0 text-rose-600" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-rose-900">
                  Receita não encontrada ou inválida
                </h2>
                <p className="mt-1 text-sm text-rose-700">{error}</p>
              </div>
            </div>
          </div>
        )}

        {data && !loading && (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div
              className={`flex items-start gap-3 rounded-xl border p-4 ${
                !data.valid
                  ? "border-rose-200 bg-rose-50 text-rose-900"
                  : data.status === "SUBSTITUIDA"
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
              }`}
            >
              {!data.valid ? (
                <ShieldAlert className="h-6 w-6 shrink-0" aria-hidden="true" />
              ) : data.status === "SUBSTITUIDA" ? (
                <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" />
              )}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">
                    {data.valid ? "Assinatura Digital Verificada" : "Falha de Integridade"}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${PRESCRIPTION_STATUS_META[data.status].badgeClass}`}
                  >
                    {PRESCRIPTION_STATUS_META[data.status].label}
                  </span>
                </div>
                <p className="text-sm">{data.message}</p>
                {data.superseded_by_verification_code && (
                  <p className="text-sm font-medium">
                    Nova receita substituta:{" "}
                    <Link
                      href={`/verificar-receita/${data.superseded_by_verification_code}`}
                      className="font-mono underline"
                    >
                      {data.superseded_by_verification_code}
                    </Link>
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Médico Prescritor
                </h2>
                <p className="mt-1 font-semibold text-slate-900">{data.doctor_name}</p>
                <p className="text-sm text-slate-600">
                  CRM {data.doctor_crm}/{data.doctor_crm_uf}
                </p>
              </div>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Paciente
                </h2>
                <p className="mt-1 font-semibold text-slate-900">{data.patient_name}</p>
                <p className="text-sm text-slate-600">
                  CPF: {data.patient_cpf_masked}
                  {formatAgeBR(data.patient_age_years)
                    ? ` • Idade: ${formatAgeBR(data.patient_age_years)}`
                    : ""}
                </p>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Itens Prescritos
              </h2>
              <ul className="space-y-2.5">
                {data.items.map((item, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {idx + 1}. {item.medication}
                      </span>
                      <span className="text-xs font-medium text-slate-600">
                        Qtd.: {item.quantity}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700">{item.dosage}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5 border-t border-slate-200 pt-4 text-xs text-slate-600">
              <p>
                <strong>Código verificador:</strong>{" "}
                <span className="font-mono text-slate-900">{data.verification_code}</span>
              </p>
              <p>
                <strong>Emitida em:</strong> {formatDateTimeBR(data.issued_at)} •{" "}
                <strong>Assinada em:</strong> {formatDateTimeBR(data.signed_at)}
              </p>
              {data.signature_certificate_info && (
                <p>
                  <strong>Certificado:</strong> {data.signature_certificate_info}
                </p>
              )}
              {data.content_hash && (
                <p className="break-all">
                  <strong>Hash SHA-256:</strong>{" "}
                  <span className="font-mono">{data.content_hash}</span>
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
