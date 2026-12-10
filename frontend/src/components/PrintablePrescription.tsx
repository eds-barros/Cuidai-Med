"use client";

import React from "react";
import { QRCodeSVG } from "qrcode.react";
import type { Prescription } from "@/lib/types";

interface Props {
  prescription: Prescription;
}

function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(d);
}

function formatDateTimeSecondsBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "America/Sao_Paulo",
  })
    .format(d)
    .replace(",", "");
}

function calculateAgeYears(birthDate: string | null | undefined, refIso: string): number | null {
  if (!birthDate) return null;
  const birth = new Date(birthDate.includes("T") ? birthDate : `${birthDate}T12:00:00`);
  const ref = new Date(refIso);
  if (Number.isNaN(birth.getTime()) || Number.isNaN(ref.getTime())) return null;
  let age = ref.getFullYear() - birth.getFullYear();
  const monthDiff = ref.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

function deriveAccessPin(prescription: Prescription): string {
  const seed = prescription.content_hash || prescription.verification_code || prescription.id;
  let acc = 0;
  for (let i = 0; i < seed.length; i += 1) {
    acc = (acc * 31 + seed.charCodeAt(i)) % 1000000;
  }
  return String(acc).padStart(6, "0");
}

export function PrintablePrescription({ prescription: rx }: Props) {
  const verificationCode = rx.verification_code || rx.id.slice(0, 12).toUpperCase();
  const verificationUrl =
    rx.verification_url ||
    `https://validar.iti.gov.br/?codigo=${encodeURIComponent(verificationCode)}`;
  const displayPortal = verificationUrl.replace(/^https?:\/\//, "").split("/verificar-receita")[0];
  const displayFullUrl = verificationUrl.replace(/^https?:\/\//, "");
  const accessPin = deriveAccessPin(rx);
  const clinicName = rx.clinic_name || "Clínica CuidaíMed";
  const ageYears =
    typeof rx.patient_age_years === "number"
      ? rx.patient_age_years
      : calculateAgeYears(rx.patient_birth_date, rx.issued_at);
  const issuedDate = formatDateBR(rx.issued_at);
  const signedDateTime = formatDateTimeSecondsBR(rx.signed_at || rx.issued_at);
  const isSuperseded = rx.status === "SUBSTITUIDA";

  return (
    <div
      id="printable-prescription-area"
      className="print-certificate-sheet mx-auto flex min-h-[780px] w-full max-w-[740px] flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-sm"
    >
      {/* Área superior (Cabeçalho + Dados + Prescrição) */}
      <div className="px-7 pt-7 sm:px-10 sm:pt-8">
        {/* 1. Cabeçalho 3 colunas: Logo | Código da Receita | QR Code + Código de Acesso */}
        <header className="grid grid-cols-1 items-center gap-4 border-b-2 border-slate-300 pb-4 sm:grid-cols-[130px_1fr_130px]">
          {/* Esquerda: Marca */}
          <div className="flex items-center gap-2 sm:flex-col sm:items-start sm:gap-1">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-brand-600 text-base font-extrabold tracking-tight text-white shadow-xs">
              CM
            </div>
            <div className="leading-tight">
              <p className="text-sm font-extrabold tracking-tight text-brand-700">CuidaíMed</p>
              <p className="text-[10px] font-medium text-slate-500">Receita Digital</p>
            </div>
          </div>

          {/* Centro: Código da Receita */}
          <div className="text-center">
            <p className="text-[11px] font-medium text-slate-600">Código da Receita:</p>
            <p className="mt-1 font-mono text-xl font-extrabold tracking-wide text-slate-950 sm:text-2xl">
              {verificationCode}
            </p>
            <p className="mt-1 text-[11px] text-slate-600">
              consulte este documento em{" "}
              <span className="font-medium text-slate-800">{displayPortal}</span>
            </p>
          </div>

          {/* Direita: QR Code + código de acesso */}
          <div className="flex flex-col items-center sm:items-end">
            <div className="flex flex-col items-center">
              <div className="rounded border border-slate-200 bg-white p-1">
                <QRCodeSVG value={verificationUrl} size={68} level="M" />
              </div>
              <span className="mt-1 text-[9.5px] text-slate-500">código de acesso</span>
              <span className="font-mono text-xs font-extrabold tracking-widest text-slate-950">
                {accessPin}
              </span>
            </div>
          </div>
        </header>

        {/* 2. Bloco Médico (esquerda) e Clínica/Consultório (direita) */}
        <section className="grid grid-cols-1 gap-4 border-b border-slate-200 py-3.5 text-[11.5px] leading-relaxed text-slate-700 sm:grid-cols-2">
          <div>
            <p className="text-[12.5px] font-bold text-slate-950">{rx.doctor_name}</p>
            <p>
              CRM: {rx.doctor_crm} {rx.doctor_crm_uf}
            </p>
            {rx.doctor_specialty && <p>Especialidade: {rx.doctor_specialty}</p>}
          </div>

          <div>
            <p className="text-[12.5px] font-bold text-slate-950">{clinicName}</p>
            {rx.clinic_phone && <p>Tel: {rx.clinic_phone}</p>}
            {rx.doctor_email && <p>E-mail: {rx.doctor_email}</p>}
          </div>
        </section>

        {/* 3. Bloco Paciente (esquerda) e CPF / Idade (direita) */}
        <section className="grid grid-cols-1 gap-2 border-b-2 border-slate-300 py-3 text-[12px] leading-relaxed text-slate-800 sm:grid-cols-2">
          <div>
            <p>
              <strong className="font-bold text-slate-950">Paciente:</strong>{" "}
              <span className="font-bold uppercase tracking-tight text-slate-950">
                {rx.patient_name}
              </span>
            </p>
          </div>

          <div className="space-y-0.5 sm:pl-4">
            <p>
              <strong className="font-bold text-slate-950">CPF:</strong>{" "}
              <span className="font-mono text-slate-900">{rx.patient_cpf_masked}</span>
            </p>
            {ageYears !== null && (
              <p>
                <strong className="font-bold text-slate-950">Idade:</strong> {ageYears} anos
              </p>
            )}
          </div>
        </section>

        {/* 4. Título centralizado */}
        <div className="mt-5 text-center">
          <h1 className="text-base font-extrabold uppercase tracking-wide text-slate-950">
            RECEITA DIGITAL
          </h1>
          {isSuperseded && (
            <p className="mt-1 inline-block rounded border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-bold uppercase text-amber-900">
              Receita substituída por versão retificada
              {rx.superseded_by_verification_code
                ? ` (${rx.superseded_by_verification_code})`
                : ""}
            </p>
          )}
        </div>

        {/* 5. Lista numerada de medicamentos (RN-50: medicamento, posologia e quantidade) */}
        <ol className="mt-7 space-y-6 text-[13px] text-slate-900">
          {rx.items.map((item, idx) => (
            <li key={idx} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex items-baseline gap-2.5">
                  <span className="w-5 shrink-0 font-bold text-slate-950">{idx + 1}.</span>
                  <span className="font-bold text-slate-950">{item.medication}</span>
                </div>
                <span className="shrink-0 text-[12px] font-medium text-slate-700">
                  [{item.quantity}]
                </span>
              </div>
              <p className="pl-7 text-[12.5px] font-semibold leading-relaxed text-slate-800">
                {item.dosage}
              </p>
            </li>
          ))}
        </ol>
      </div>

      {/* Área inferior: Data + Assinatura ICP-Brasil à direita + Faixa Orientações ao Farmacêutico */}
      <div className="mt-16">
        {/* 6. Data e bloco de assinatura digital à direita */}
        <div className="px-7 pb-5 sm:px-10">
          <div className="ml-auto max-w-[340px]">
            <p className="mb-4 text-right text-[12px] text-slate-700">{issuedDate}</p>

            <div className="flex items-center justify-end gap-3 pb-2.5">
              {/* Ícone de chave preta (estilo certificado digital) */}
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="shrink-0 text-slate-950"
              >
                <path
                  d="M15.5 3a5.5 5.5 0 0 0-4.96 7.88L3 18.42V21h3v-2h2v-2h2l1.62-1.62A5.5 5.5 0 1 0 15.5 3Zm1 4a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z"
                  fill="currentColor"
                />
              </svg>

              <div className="text-left leading-tight">
                <p className="text-[14px] font-bold text-slate-950">{rx.doctor_name}</p>
                <p className="mt-0.5 text-[10px] text-slate-600">
                  Assinado com certificado digital ICP-Brasil - {signedDateTime}
                </p>
              </div>
            </div>

            <div className="border-t border-slate-500 pt-1.5 text-left text-[10.5px] font-semibold text-slate-800">
              {rx.doctor_name}
              {rx.doctor_specialty ? ` • ${rx.doctor_specialty}` : ""}, CRM {rx.doctor_crm}{" "}
              {rx.doctor_crm_uf}
            </div>
          </div>
        </div>

        {/* 7. Rodapé com faixa suave: ORIENTAÇÕES AO FARMACÊUTICO */}
        <footer className="border-t border-slate-200 bg-[#f4f8ee] px-7 py-4 text-[11px] leading-relaxed text-slate-700 sm:px-10">
          <p className="font-extrabold uppercase tracking-wide text-slate-900">
            ORIENTAÇÕES AO FARMACÊUTICO
          </p>
          <p className="mt-1">Esta receita foi assinada com certificado digital ICP-Brasil.</p>
          <p>
            Para validar a assinatura acesse{" "}
            <span className="font-semibold text-blue-800 underline">validar.iti.gov.br</span>
          </p>
          <p className="break-all">
            Para verificar a autenticidade deste documento acesse{" "}
            <span className="font-semibold text-blue-800 underline">{displayFullUrl}</span>
          </p>
          {rx.content_hash && (
            <p className="mt-1 break-all font-mono text-[9.5px] text-slate-500">
              Hash SHA-256: {rx.content_hash}
            </p>
          )}
        </footer>
      </div>
    </div>
  );
}
