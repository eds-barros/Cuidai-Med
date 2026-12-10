"use client";

import React from "react";
import { QRCodeSVG } from "qrcode.react";
import type { ClinicalDocument } from "@/lib/types";

interface Props {
  document: ClinicalDocument;
}

function formatDateTimeSecondsBR(iso: string): string {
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

function formatLongDateBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(d);
}

function formatShortDateBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(d);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderFormattedBody(bodyText: string, doc: ClinicalDocument): React.ReactNode {
  const literals = [doc.patient_name, doc.patient_cpf_masked]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(escapeRegex);

  const patterns = [
    ...literals,
    "\\b\\d{2}/\\d{2}/\\d{4}\\b",
    "\\b\\d+\\s+dia\\(s\\)",
    "\\b\\d+\\s+dias?\\b",
  ];

  const regex = new RegExp(`(${patterns.join("|")})`, "g");
  const parts = bodyText.split(regex);

  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <strong key={idx} className="font-bold text-slate-950">
        {part}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function PrintableMedicalCertificate({ document: doc }: Props) {
  const code = doc.verification_code || doc.id.slice(0, 11).toUpperCase();
  const verificationUrl =
    doc.verification_url || `https://validar.iti.gov.br/?codigo=${code}`;
  const displayUrl = verificationUrl.replace(/^https?:\/\//, "");
  const signedAtText = formatDateTimeSecondsBR(doc.issued_at);
  const longDateText = formatLongDateBR(doc.issued_at);
  const shortDateText = formatShortDateBR(doc.issued_at);
  const clinicName = doc.clinic_name || "Clínica CuidaíMed";

  const isStandardAtestado = doc.document_type === "ATESTADO_MEDICO";

  return (
    <div
      id="printable-certificate-area"
      className="print-certificate-sheet mx-auto flex min-h-[760px] w-full max-w-[740px] flex-col justify-between rounded-xl border border-slate-200 bg-white px-8 py-8 text-slate-900 shadow-sm sm:px-11 sm:py-10"
    >
      {/* Topo: Cabeçalho + Corpo */}
      <div>
        {/* Cabeçalho 2 colunas (Logo/Clínica à esquerda | Caixa QR Code + Assinatura à direita) */}
        <header className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-start">
          {/* Esquerda: Marca e dados da unidade */}
          <div className="max-w-[260px] space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-base font-extrabold tracking-tight text-white">
                CM
              </span>
              <div className="leading-tight">
                <span className="block text-xl font-extrabold tracking-tight text-brand-700">
                  CuidaíMed
                </span>
                <span className="block text-[11px] font-medium tracking-wide text-slate-500">
                  saúde digital
                </span>
              </div>
            </div>

            <div className="pt-1 text-[11px] leading-relaxed text-slate-600">
              <p className="font-bold text-slate-900">{clinicName}</p>
              {doc.clinic_phone && <p>Telefone: {doc.clinic_phone}</p>}
            </div>
          </div>

          {/* Direita: Caixa de verificação com QR Code e código */}
          <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-3.5 sm:max-w-[380px] sm:flex-row sm:items-center">
            <div className="flex shrink-0 flex-col items-center">
              <div className="rounded border border-slate-100 bg-white p-1">
                <QRCodeSVG value={verificationUrl} size={74} level="M" />
              </div>
              <span className="mt-1.5 text-[10px] font-medium text-slate-500">
                Código de verificação
              </span>
              <span className="mt-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider text-slate-900">
                {code}
              </span>
            </div>

            <div className="space-y-2 text-[10.5px] leading-snug text-slate-700">
              <p>
                Documento assinado digitalmente em{" "}
                <strong className="text-slate-900">{signedAtText}</strong> por{" "}
                <strong className="text-slate-900">{doc.doctor_name}.</strong>
              </p>
              <p>
                Para validar a assinatura, acesse{" "}
                <strong className="text-slate-900">validar.iti.gov.br</strong>, leia o QR
                Code e utilize o código.
              </p>
              <p className="break-all">
                Para acessar o arquivo digital:{" "}
                <strong className="text-slate-900">{displayUrl}</strong>
              </p>
            </div>
          </div>
        </header>

        {/* Título centralizado */}
        <h1 className="mt-9 text-center text-lg font-bold tracking-tight text-slate-900">
          {doc.title || "Atestado Médico"}
        </h1>

        {/* Corpo do documento */}
        <div className="mt-8 space-y-5 text-[13px] leading-7 text-slate-800">
          {doc.body_text ? (
            <p className="whitespace-pre-wrap">
              {renderFormattedBody(doc.body_text, doc)}
            </p>
          ) : (
            <p>
              Atesto que o(a) paciente{" "}
              <strong className="text-slate-950">{doc.patient_name}</strong>, portador(a) do
              CPF <strong className="text-slate-950">{doc.patient_cpf_masked}</strong>, esteve
              sob cuidados médicos no dia{" "}
              <strong className="text-slate-950">{shortDateText}</strong>
              {isStandardAtestado && doc.days_off && doc.days_off > 0 ? (
                <>
                  {" "}
                  e deverá permanecer em repouso pelo período de{" "}
                  <strong className="text-slate-950">{doc.days_off} dia(s)</strong>.
                </>
              ) : (
                "."
              )}
            </p>
          )}

          {doc.cid_code && doc.cid_authorized && (
            <p className="pt-1 text-[13px] font-bold text-slate-950">
              CID: <span className="font-mono">{doc.cid_code}</span>
            </p>
          )}
        </div>
      </div>

      {/* Rodapé: Assinatura à direita + Selo ICP-Brasil embaixo */}
      <div className="mt-20">
        {/* Bloco do médico e data alinhados à direita */}
        <div className="pb-6 text-right text-[12px] leading-relaxed text-slate-800">
          <p className="font-bold text-slate-950">{doc.doctor_name}</p>
          {doc.doctor_specialty && (
            <p className="text-slate-700">{doc.doctor_specialty}</p>
          )}
          <p className="text-slate-700">
            CRM {doc.doctor_crm}/{doc.doctor_crm_uf}
          </p>
          <p className="mt-3 text-slate-600">{longDateText}.</p>
        </div>

        {/* Barra inferior ICP-Brasil */}
        <footer className="flex flex-col items-start gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center">
          <div className="flex shrink-0 items-center gap-2 pr-2">
            {/* Selo minimalista ICP-Brasil (SVG) */}
            <svg
              width="52"
              height="38"
              viewBox="0 0 64 46"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-label="Selo ICP-Brasil"
            >
              <text
                x="4"
                y="17"
                fill="#1e293b"
                fontFamily="Arial, sans-serif"
                fontWeight="900"
                fontSize="16"
                letterSpacing="-0.5"
              >
                ICP
              </text>
              <text
                x="4"
                y="29"
                fill="#334155"
                fontFamily="Arial, sans-serif"
                fontWeight="700"
                fontSize="11"
              >
                Brasil
              </text>
              <circle cx="13" cy="38" r="4.5" stroke="#1e293b" strokeWidth="2.2" />
              <path
                d="M17.5 38H44M36 38V42M41 38V41"
                stroke="#1e293b"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <p className="text-[10.5px] leading-relaxed text-slate-600">
            Assinado eletronicamente com certificado digital{" "}
            <strong className="text-slate-900">ICP-Brasil</strong>, nos termos da{" "}
            <strong className="text-slate-900">MP nº 2.200-2/2001</strong>,{" "}
            <strong className="text-slate-900">Resolução CFM nº 2.299/2021</strong> e{" "}
            <strong className="text-slate-900">Resolução CFM nº 2.381/2024</strong>.
          </p>
        </footer>
      </div>
    </div>
  );
}
