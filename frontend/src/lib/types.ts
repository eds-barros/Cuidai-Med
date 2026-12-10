export type ClinicRole = "GESTOR" | "MEDICO" | "SECRETARIA";

export type AppointmentStatus =
  | "AGENDADA"
  | "CONFIRMADA"
  | "REALIZADA"
  | "FALTOU"
  | "CANCELADA";

export type AppointmentType = "CONSULTA" | "PROCEDIMENTO";

export type ProcedureCategory =
  | "EXAME_LABORATORIAL"
  | "EXAME_IMAGEM"
  | "EXAME_CARDIOLOGICO"
  | "PROCEDIMENTO_CLINICO"
  | "OUTRO";

export type ReminderChannel = "NONE" | "WHATSAPP" | "EMAIL" | "SMS";
export type ReminderStatus = "NAO_APLICAVEL" | "PENDENTE" | "ENVIADO" | "FALHOU";
export type PrescriptionStatus = "RASCUNHO" | "ASSINADA" | "SUBSTITUIDA";

export interface ClinicMembershipSummary {
  clinic_id: string;
  clinic_name: string;
  role: ClinicRole;
  is_active: boolean;
}

export interface UserProfile {
  id: string;
  account_id: string;
  name: string;
  email: string;
  doctor_id: string | null;
  clinics: ClinicMembershipSummary[];
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: UserProfile;
}

export interface Clinic {
  id: string;
  account_id: string;
  name: string;
  phone: string | null;
  timezone: string;
  reminder_channel: ReminderChannel;
  reminder_hours_before: number;
  is_active: boolean;
  deactivated_at: string | null;
  created_at: string;
}

export interface ClinicMember {
  membership_id: string;
  clinic_id: string;
  user_id: string;
  name: string;
  email: string;
  role: ClinicRole;
  is_active: boolean;
  created_at: string;
}

export interface Specialty {
  id: string;
  clinic_id: string;
  name: string;
  is_active: boolean;
  deactivated_at: string | null;
  doctors_count: number;
  created_at: string;
}

export interface Doctor {
  id: string;
  account_id: string;
  user_id: string | null;
  name: string;
  crm: string;
  crm_uf: string;
  specialty: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  deactivated_at: string | null;
  clinic_link_id: string | null;
  clinic_link_active: boolean | null;
  default_slot_minutes: number | null;
  working_days: number[] | null;
  work_start_time: string | null;
  work_end_time: string | null;
  created_at: string;
}

export type AddressType = "RESIDENCIAL" | "TRABALHO" | "CORRESPONDENCIA" | "OUTRO";

export interface PatientAddress {
  id: string;
  address_type: AddressType;
  label: string;
  zip_code: string | null;
  street: string;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
  city: string;
  state: string;
  is_primary: boolean;
}

export interface PatientAddressInput {
  address_type: AddressType;
  label?: string;
  zip_code?: string;
  street: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city: string;
  state: string;
  is_primary: boolean;
}

export interface Patient {
  id: string;
  clinic_id: string;
  name: string;
  cpf: string;
  cpf_masked: string;
  birth_date: string | null;
  age_years?: number | null;
  phone: string;
  email: string | null;
  addresses?: PatientAddress[];
  is_active: boolean;
  deactivated_at: string | null;
  created_at: string;
}

export interface DuplicateCheckResult {
  duplicate: boolean;
  existing_patient: Patient | null;
}

export interface Procedure {
  id: string;
  clinic_id: string;
  name: string;
  category: ProcedureCategory;
  default_duration_minutes: number;
  preparation_notes: string | null;
  is_active: boolean;
  deactivated_at: string | null;
  created_at: string;
}

export interface Appointment {
  id: string;
  clinic_id: string;
  type: AppointmentType;
  doctor_id: string | null;
  doctor_name: string | null;
  doctor_crm: string | null;
  doctor_crm_uf: string | null;
  doctor_specialty: string | null;
  procedure_id: string | null;
  procedure_name: string | null;
  procedure_category: ProcedureCategory | null;
  procedure_preparation_notes: string | null;
  patient_id: string;
  patient_name: string;
  patient_phone: string;
  patient_birth_date?: string | null;
  patient_age_years?: number | null;
  start_time: string;
  end_time: string;
  status: AppointmentStatus;
  cancel_reason: string | null;
  cancelled_at: string | null;
  confirmed_at: string | null;
  confirmation_note: string | null;
  reminder_channel: ReminderChannel;
  reminder_scheduled_for: string | null;
  reminder_sent_at: string | null;
  reminder_status: ReminderStatus;
  notes: string | null;
  has_medical_record: boolean;
  prescriptions_count: number;
  created_at: string;
}

export interface ReminderDispatchResult {
  appointment_id: string;
  sent: boolean;
  provider: string;
  channel: string;
  external_id: string;
  message_preview: string;
  sent_at: string;
}

export interface VitalSigns {
  blood_pressure?: string | null;
  heart_rate_bpm?: number | null;
  respiratory_rate_rpm?: number | null;
  temperature_c?: number | null;
  oxygen_saturation_pct?: number | null;
  weight_kg?: number | null;
  height_cm?: number | null;
  capillary_glucose_mg_dl?: number | null;
}

export interface ClinicalContent {
  chief_complaint: string;
  clinical_notes: string;
  physical_exam?: string | null;
  vital_signs?: VitalSigns | null;
  cid_code?: string | null;
  assessment?: string | null;
  plan?: string | null;
}

export interface HealthProblemItem {
  name: string;
  code?: string | null;
  status: "ATIVO" | "RESOLVIDO";
  onset_date?: string | null;
  notes?: string | null;
}

export interface AllergyItem {
  substance: string;
  reaction?: string | null;
  severity: "LEVE" | "MODERADA" | "GRAVE";
}

export interface CurrentInterventionItem {
  name: string;
  type: "MEDICAMENTO" | "TERAPIA" | "ACOMPANHAMENTO";
  dosage_or_frequency?: string | null;
  notes?: string | null;
}

export interface PatientHealthSummaryPayload {
  blood_type?: string | null;
  problems: HealthProblemItem[];
  allergies: AllergyItem[];
  current_interventions: CurrentInterventionItem[];
  clinical_background?: string | null;
}

export interface PatientHealthSummaryResponse {
  patient_id: string;
  clinic_id: string;
  version: number;
  summary: PatientHealthSummaryPayload;
  updated_at: string | null;
}

export type ClinicalDocumentType =
  | "ATESTADO_MEDICO"
  | "DECLARACAO_COMPARECIMENTO"
  | "LAUDO_RELATORIO"
  | "OUTRO";

export interface ClinicalDocument {
  id: string;
  clinic_id: string;
  clinic_name?: string;
  clinic_phone?: string | null;
  patient_id: string;
  appointment_id: string | null;
  author_doctor_id: string;
  document_type: ClinicalDocumentType;
  title: string;
  body_text: string;
  days_off: number | null;
  cid_code: string | null;
  cid_authorized: boolean;
  doctor_name: string;
  doctor_specialty?: string | null;
  doctor_crm: string;
  doctor_crm_uf: string;
  patient_name: string;
  patient_cpf_masked: string;
  patient_age_years?: number | null;
  verification_code?: string | null;
  verification_url?: string | null;
  status: "EMITIDO" | "CANCELADO";
  cancel_reason: string | null;
  issued_at: string;
}

export interface RequestedExamItem {
  name: string;
  preparation_notes?: string | null;
}

export interface ExamRequest {
  id: string;
  clinic_id: string;
  patient_id: string;
  appointment_id: string | null;
  author_doctor_id: string;
  urgency: "ROTINA" | "URGENTE";
  clinical_indication: string;
  exams: RequestedExamItem[];
  notes: string | null;
  doctor_name: string;
  doctor_crm: string;
  doctor_crm_uf: string;
  patient_name: string;
  patient_cpf_masked: string;
  patient_age_years?: number | null;
  status: "SOLICITADO" | "REALIZADO" | "CANCELADO";
  cancel_reason: string | null;
  issued_at: string;
}

export interface ClinicalReferral {
  id: string;
  clinic_id: string;
  patient_id: string;
  appointment_id: string | null;
  author_doctor_id: string;
  target_specialty: string;
  target_service: string;
  priority: "ROTINA" | "PRIORITARIO" | "URGENCIA";
  reason: string;
  clinical_summary: string;
  diagnostic_hypothesis: string | null;
  doctor_name: string;
  doctor_crm: string;
  doctor_crm_uf: string;
  patient_name: string;
  patient_cpf_masked: string;
  patient_age_years?: number | null;
  status: "ATIVO" | "CONCLUIDO" | "CANCELADO";
  cancel_reason: string | null;
  issued_at: string;
}

export interface MedicalRecordVersion {
  id: string;
  version_number: number;
  author_user_id: string;
  author_name: string;
  content: ClinicalContent;
  change_reason: string | null;
  created_at: string;
}

export interface MedicalRecord {
  id: string;
  clinic_id: string;
  patient_id: string;
  appointment_id: string;
  appointment_start_time: string | null;
  author_doctor_id: string;
  author_doctor_name: string;
  author_doctor_crm: string;
  author_doctor_crm_uf: string;
  current_version: number;
  latest_content: ClinicalContent;
  versions: MedicalRecordVersion[];
  created_at: string;
  updated_at: string;
}

export interface PatientTimelineEntry {
  appointment_id: string;
  start_time: string;
  end_time: string;
  status: AppointmentStatus;
  doctor_id: string | null;
  doctor_name: string;
  doctor_crm: string;
  doctor_crm_uf: string;
  doctor_specialty: string;
  medical_record: MedicalRecord | null;
}

export interface PatientClinicalTimeline {
  patient_id: string;
  patient_name: string;
  patient_age_years?: number | null;
  clinic_id: string;
  entries: PatientTimelineEntry[];
}

export interface PrescriptionItem {
  medication: string;
  dosage: string;
  quantity: string;
}

export interface Prescription {
  id: string;
  clinic_id: string;
  clinic_name?: string | null;
  clinic_phone?: string | null;
  appointment_id: string;
  doctor_id: string;
  patient_id: string;
  issued_at: string;
  status: PrescriptionStatus;
  doctor_name: string;
  doctor_specialty?: string | null;
  doctor_email?: string | null;
  doctor_crm: string;
  doctor_crm_uf: string;
  patient_name: string;
  patient_cpf_masked: string;
  patient_birth_date?: string | null;
  patient_age_years?: number | null;
  items: PrescriptionItem[];
  content_hash: string | null;
  verification_code: string | null;
  verification_url: string | null;
  signature_provider: string | null;
  signature_certificate_info: string | null;
  signed_at: string | null;
  supersedes_id: string | null;
  superseded_by_id: string | null;
  superseded_by_verification_code: string | null;
  created_at: string;
}

export interface PublicPrescriptionVerification {
  valid: boolean;
  status: PrescriptionStatus;
  verification_code: string;
  doctor_name: string;
  doctor_crm: string;
  doctor_crm_uf: string;
  patient_name: string;
  patient_cpf_masked: string;
  patient_age_years?: number | null;
  issued_at: string;
  signed_at: string | null;
  signature_provider: string | null;
  signature_certificate_info: string | null;
  content_hash: string | null;
  items: PrescriptionItem[];
  superseded_by_verification_code: string | null;
  message: string;
}

export type FinancialEntryType = "RECEBER" | "PAGAR";
export type FinancialStatus = "PENDENTE" | "QUITADO" | "CANCELADO";

export type FinancialCategory =
  | "CONSULTA_PARTICULAR"
  | "EXAME_PARTICULAR"
  | "PLANO_SAUDE_CONSULTA"
  | "PLANO_SAUDE_EXAME"
  | "OUTRO_RECEBIMENTO"
  | "MATERIAL_EXPEDIENTE"
  | "MATERIAL_PROCEDIMENTO"
  | "PATRIMONIO"
  | "DESPESA_FIXA"
  | "OUTRA_DESPESA";

export type PaymentMethod =
  | "PIX"
  | "DINHEIRO"
  | "CARTAO_CREDITO"
  | "CARTAO_DEBITO"
  | "BOLETO"
  | "TRANSFERENCIA"
  | "CONVENIO"
  | "OUTRO";

export interface FinancialEntry {
  id: string;
  clinic_id: string;
  type: FinancialEntryType;
  category: FinancialCategory;
  description: string;
  counterparty: string | null;
  amount_cents: number;
  due_date: string;
  status: FinancialStatus;
  is_overdue: boolean;
  settled_at: string | null;
  payment_method: PaymentMethod | null;
  appointment_id: string | null;
  patient_id: string | null;
  patient_name: string | null;
  patient_age_years?: number | null;
  notes: string | null;
  cancel_reason: string | null;
  cancelled_at: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface FinancialSummary {
  receivable_pending_cents: number;
  receivable_settled_cents: number;
  receivable_overdue_cents: number;
  payable_pending_cents: number;
  payable_settled_cents: number;
  payable_overdue_cents: number;
  balance_realized_cents: number;
  balance_projected_cents: number;
  receivable_count: number;
  payable_count: number;
}

export interface AuditLog {
  id: string;
  clinic_id: string;
  user_id: string | null;
  user_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface DashboardAlertItem {
  severity: "info" | "warning" | "danger";
  title: string;
  detail: string;
  href: string;
}

export interface DashboardDailyPoint {
  date: string;
  label: string;
  consultas: number;
  procedimentos: number;
  realizadas: number;
  faltas: number;
  total: number;
}

export interface DashboardStatusItem {
  status: AppointmentStatus;
  label: string;
  count: number;
  pct: number;
}

export interface DashboardUpcomingAppointment {
  id: string;
  type: AppointmentType;
  start_time: string;
  status: AppointmentStatus;
  patient_id: string;
  patient_name: string;
  patient_age_years?: number | null;
  doctor_name: string | null;
  doctor_specialty: string | null;
  procedure_name: string | null;
  confirmed: boolean;
  reminder_sent: boolean;
}

export interface DashboardBreakdownItem {
  name: string;
  total: number;
  completed: number;
  no_show: number;
}

export interface DashboardAgendaMetrics {
  today_total: number;
  today_consultas: number;
  today_procedimentos: number;
  today_confirmed: number;
  today_pending_confirmation: number;
  today_completed: number;
  period_total: number;
  period_consultas: number;
  period_procedimentos: number;
  period_completed: number;
  period_no_show: number;
  period_cancelled: number;
  period_confirmed: number;
  period_scheduled: number;
  no_show_rate_pct: number;
  confirmation_rate_pct: number;
  reminders_sent_period: number;
  unconfirmed_upcoming_count: number;
  daily_series: DashboardDailyPoint[];
  status_breakdown: DashboardStatusItem[];
  upcoming_appointments: DashboardUpcomingAppointment[];
  by_specialty: DashboardBreakdownItem[];
  by_doctor: DashboardBreakdownItem[];
}

export interface DashboardEntityCounts {
  active_patients: number;
  new_patients_period: number;
  active_doctors: number;
  active_specialties: number;
  active_procedures: number;
  prescriptions_signed_period: number;
  prescriptions_draft_count: number;
}

export interface DashboardDueFinancialItem {
  id: string;
  type: FinancialEntryType;
  category: FinancialCategory;
  description: string;
  counterparty: string | null;
  amount_cents: number;
  due_date: string;
  is_overdue: boolean;
}

export interface DashboardFinancialMetrics {
  can_view_payables: boolean;
  receivable_settled_cents: number;
  receivable_pending_cents: number;
  receivable_overdue_cents: number;
  receivable_overdue_count: number;
  payable_settled_cents: number | null;
  payable_pending_cents: number | null;
  payable_overdue_cents: number | null;
  payable_overdue_count: number | null;
  net_settled_cents: number | null;
  projected_balance_cents: number | null;
  upcoming_due_entries: DashboardDueFinancialItem[];
}

export interface DashboardClinicalMetrics {
  my_appointments_today: number;
  my_completed_period: number;
  my_pending_records_count: number;
  my_draft_prescriptions_count: number;
  documents_issued_period: number;
  pending_exam_requests_count: number;
  active_referrals_count: number;
}

export interface DashboardAuditEntry {
  id: string;
  action: string;
  entity_type: string;
  user_name: string | null;
  created_at: string;
}

export interface DashboardOverview {
  clinic_id: string;
  clinic_name: string;
  role: ClinicRole;
  period_days: number;
  reference_date: string;
  agenda: DashboardAgendaMetrics;
  entities: DashboardEntityCounts;
  financial: DashboardFinancialMetrics | null;
  clinical: DashboardClinicalMetrics | null;
  alerts: DashboardAlertItem[];
  recent_audit: DashboardAuditEntry[];
}
