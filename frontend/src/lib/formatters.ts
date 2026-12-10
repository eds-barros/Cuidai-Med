import type {
  AddressType,
  AppointmentStatus,
  ClinicRole,
  ClinicalDocumentType,
  FinancialCategory,
  PatientAddress,
  PaymentMethod,
  PrescriptionStatus,
  ProcedureCategory,
  ReminderChannel,
} from "./types";

export const BRAZILIAN_UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO",
  "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI",
  "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

export const MEDICAL_SPECIALTIES = [
  "Cardiologia",
  "Clínica Médica",
  "Dermatologia",
  "Endocrinologia",
  "Gastroenterologia",
  "Geriatria",
  "Ginecologia e Obstetrícia",
  "Neurologia",
  "Oftalmologia",
  "Ortopedia e Traumatologia",
  "Otorrinolaringologia",
  "Pediatria",
  "Pneumologia",
  "Psiquiatria",
  "Reumatologia",
  "Urologia",
] as const;

export const WEEKDAYS_PT: { value: number; short: string; label: string }[] = [
  { value: 0, short: "Dom", label: "Domingo" },
  { value: 1, short: "Seg", label: "Segunda-feira" },
  { value: 2, short: "Ter", label: "Terça-feira" },
  { value: 3, short: "Qua", label: "Quarta-feira" },
  { value: 4, short: "Qui", label: "Quinta-feira" },
  { value: 5, short: "Sex", label: "Sexta-feira" },
  { value: 6, short: "Sáb", label: "Sábado" },
];

export const ROLE_LABELS: Record<ClinicRole, string> = {
  GESTOR: "Gestor da clínica",
  MEDICO: "Médico",
  SECRETARIA: "Secretária / Recepcionista",
};

export const APPOINTMENT_STATUS_META: Record<
  AppointmentStatus,
  { label: string; badgeClass: string }
> = {
  AGENDADA: {
    label: "Agendada",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
  },
  CONFIRMADA: {
    label: "Confirmada",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  REALIZADA: {
    label: "Realizada",
    badgeClass: "bg-brand-50 text-brand-800 border-brand-200",
  },
  FALTOU: {
    label: "Faltou",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
  },
  CANCELADA: {
    label: "Cancelada",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
  },
};

export const PRESCRIPTION_STATUS_META: Record<
  PrescriptionStatus,
  { label: string; badgeClass: string }
> = {
  RASCUNHO: {
    label: "Rascunho (não assinada)",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
  },
  ASSINADA: {
    label: "Assinada ICP-Brasil",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  SUBSTITUIDA: {
    label: "Substituída por retificação",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
  },
};

export const REMINDER_CHANNEL_LABELS: Record<ReminderChannel, string> = {
  NONE: "Desativado",
  WHATSAPP: "WhatsApp",
  EMAIL: "E-mail",
  SMS: "SMS",
};

export const PROCEDURE_CATEGORY_LABELS: Record<ProcedureCategory, string> = {
  EXAME_LABORATORIAL: "Exame Laboratorial",
  EXAME_IMAGEM: "Exame de Imagem",
  EXAME_CARDIOLOGICO: "Exame Cardiológico",
  PROCEDIMENTO_CLINICO: "Procedimento Clínico",
  OUTRO: "Outro",
};

export const RECEIVABLE_CATEGORIES: FinancialCategory[] = [
  "CONSULTA_PARTICULAR",
  "EXAME_PARTICULAR",
  "PLANO_SAUDE_CONSULTA",
  "PLANO_SAUDE_EXAME",
  "OUTRO_RECEBIMENTO",
];

export const PAYABLE_CATEGORIES: FinancialCategory[] = [
  "MATERIAL_EXPEDIENTE",
  "MATERIAL_PROCEDIMENTO",
  "PATRIMONIO",
  "DESPESA_FIXA",
  "OUTRA_DESPESA",
];

export const FINANCIAL_CATEGORY_LABELS: Record<FinancialCategory, string> = {
  CONSULTA_PARTICULAR: "Consulta particular",
  EXAME_PARTICULAR: "Exame / Procedimento particular",
  PLANO_SAUDE_CONSULTA: "Plano de saúde — Consultas",
  PLANO_SAUDE_EXAME: "Plano de saúde — Exames / Procedimentos",
  OUTRO_RECEBIMENTO: "Outros recebimentos",
  MATERIAL_EXPEDIENTE: "Material de expediente",
  MATERIAL_PROCEDIMENTO: "Materiais / Insumos para procedimentos",
  PATRIMONIO: "Patrimônio / Equipamentos",
  DESPESA_FIXA: "Despesas fixas (aluguel, energia, internet)",
  OUTRA_DESPESA: "Outras despesas",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  PIX: "Pix",
  DINHEIRO: "Dinheiro",
  CARTAO_CREDITO: "Cartão de Crédito",
  CARTAO_DEBITO: "Cartão de Débito",
  BOLETO: "Boleto Bancário",
  TRANSFERENCIA: "Transferência / TED",
  CONVENIO: "Repasse de Plano de Saúde",
  OUTRO: "Outro",
};

export function formatCentsBRL(cents: number): string {
  return formatBRL(cents / 100);
}

export function parseBRLToCents(raw: string): number {
  const cleaned = raw.replace(/[R$\s]/g, "").trim();
  if (!cleaned) return 0;
  // Se tiver vírgula, assume padrão brasileiro (1.250,50)
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 100);
}

export const CLINICAL_DOCUMENT_TYPE_LABELS: Record<ClinicalDocumentType, string> = {
  ATESTADO_MEDICO: "Atestado Médico",
  DECLARACAO_COMPARECIMENTO: "Declaração de Comparecimento",
  LAUDO_RELATORIO: "Laudo / Relatório Clínico",
  OUTRO: "Outro Documento Clínico",
};

export const ADDRESS_TYPE_LABELS: Record<AddressType, string> = {
  RESIDENCIAL: "Residencial",
  TRABALHO: "Trabalho",
  CORRESPONDENCIA: "Correspondência",
  OUTRO: "Outro",
};

export function formatCEPInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function calculateAgeYears(birthDate?: string | null): number | null {
  if (!birthDate) return null;
  const iso = birthDate.length === 10 ? `${birthDate}T12:00:00` : birthDate;
  const birth = new Date(iso);
  if (Number.isNaN(birth.getTime())) return null;
  const todayStr = toISODateLocal(new Date());
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const by = birth.getFullYear();
  const bm = birth.getMonth() + 1;
  const bd = birth.getDate();
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export function formatAgeBR(
  ageYears?: number | null,
  birthDate?: string | null
): string | null {
  const resolved =
    typeof ageYears === "number" && Number.isFinite(ageYears) && ageYears >= 0
      ? ageYears
      : calculateAgeYears(birthDate);
  if (resolved === null) return null;
  return resolved === 1 ? "1 ano" : `${resolved} anos`;
}

export function formatAddressSummary(addr: Pick<
  PatientAddress,
  "street" | "number" | "complement" | "neighborhood" | "city" | "state" | "zip_code"
>): string {
  const streetPart = [
    addr.street,
    addr.number ? `, ${addr.number}` : "",
    addr.complement ? ` (${addr.complement})` : "",
  ].join("");
  const locPart = [
    addr.neighborhood || "",
    `${addr.city}/${addr.state}`,
  ]
    .filter(Boolean)
    .join(" — ");
  const cepPart = addr.zip_code ? ` • CEP ${addr.zip_code}` : "";
  return `${streetPart} — ${locPart}${cepPart}`;
}

export function calculateIMC(
  weightKg?: number | null,
  heightCm?: number | null
): string | null {
  if (!weightKg || !heightCm || heightCm <= 0) return null;
  const hMeters = heightCm / 100;
  const imc = weightKg / (hMeters * hMeters);
  if (!Number.isFinite(imc)) return null;
  return imc.toFixed(1).replace(".", ",");
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

export function formatCPFInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function isValidCPF(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  if (rem !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  return rem === Number(digits[10]);
}

export function formatPhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(d);
}

export function formatTimeBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Sao_Paulo",
  }).format(d);
}

export function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  return `${formatDateBR(iso)} às ${formatTimeBR(iso)}`;
}

export function formatWorkingDays(days: number[] | null | undefined): string {
  if (!days || days.length === 0) return "Sem dias configurados";
  return days
    .map((d) => WEEKDAYS_PT.find((w) => w.value === d)?.short ?? String(d))
    .join(", ");
}

export function toISODateLocal(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(date);
  return parts;
}
