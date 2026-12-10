-- CreateEnum
CREATE TYPE "ClinicalDocumentType" AS ENUM ('ATESTADO_MEDICO', 'DECLARACAO_COMPARECIMENTO', 'LAUDO_RELATORIO', 'OUTRO');

-- CreateEnum
CREATE TYPE "ClinicalDocumentStatus" AS ENUM ('EMITIDO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "ExamRequestUrgency" AS ENUM ('ROTINA', 'URGENTE');

-- CreateEnum
CREATE TYPE "ExamRequestStatus" AS ENUM ('SOLICITADO', 'REALIZADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "ReferralPriority" AS ENUM ('ROTINA', 'PRIORITARIO', 'URGENCIA');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('ATIVO', 'CONCLUIDO', 'CANCELADO');

-- CreateTable
CREATE TABLE "patient_health_summaries" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "summary_encrypted" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_health_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_documents" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "appointment_id" TEXT,
    "author_doctor_id" TEXT NOT NULL,
    "document_type" "ClinicalDocumentType" NOT NULL,
    "title" TEXT NOT NULL,
    "content_encrypted" TEXT NOT NULL,
    "doctor_name_snapshot" TEXT NOT NULL,
    "doctor_crm_snapshot" TEXT NOT NULL,
    "doctor_crm_uf_snapshot" VARCHAR(2) NOT NULL,
    "patient_name_snapshot" TEXT NOT NULL,
    "patient_cpf_masked_snapshot" TEXT NOT NULL,
    "status" "ClinicalDocumentStatus" NOT NULL DEFAULT 'EMITIDO',
    "cancel_reason" TEXT,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinical_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_requests" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "appointment_id" TEXT,
    "author_doctor_id" TEXT NOT NULL,
    "urgency" "ExamRequestUrgency" NOT NULL DEFAULT 'ROTINA',
    "content_encrypted" TEXT NOT NULL,
    "doctor_name_snapshot" TEXT NOT NULL,
    "doctor_crm_snapshot" TEXT NOT NULL,
    "doctor_crm_uf_snapshot" VARCHAR(2) NOT NULL,
    "patient_name_snapshot" TEXT NOT NULL,
    "patient_cpf_masked_snapshot" TEXT NOT NULL,
    "status" "ExamRequestStatus" NOT NULL DEFAULT 'SOLICITADO',
    "cancel_reason" TEXT,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exam_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_referrals" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "appointment_id" TEXT,
    "author_doctor_id" TEXT NOT NULL,
    "target_specialty" TEXT NOT NULL,
    "target_service" TEXT NOT NULL,
    "priority" "ReferralPriority" NOT NULL DEFAULT 'ROTINA',
    "content_encrypted" TEXT NOT NULL,
    "doctor_name_snapshot" TEXT NOT NULL,
    "doctor_crm_snapshot" TEXT NOT NULL,
    "doctor_crm_uf_snapshot" VARCHAR(2) NOT NULL,
    "patient_name_snapshot" TEXT NOT NULL,
    "patient_cpf_masked_snapshot" TEXT NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'ATIVO',
    "cancel_reason" TEXT,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinical_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "patient_health_summaries_patient_id_key" ON "patient_health_summaries"("patient_id");

-- CreateIndex
CREATE INDEX "patient_health_summaries_clinic_id_patient_id_idx" ON "patient_health_summaries"("clinic_id", "patient_id");

-- CreateIndex
CREATE INDEX "clinical_documents_clinic_id_patient_id_issued_at_idx" ON "clinical_documents"("clinic_id", "patient_id", "issued_at");

-- CreateIndex
CREATE INDEX "exam_requests_clinic_id_patient_id_issued_at_idx" ON "exam_requests"("clinic_id", "patient_id", "issued_at");

-- CreateIndex
CREATE INDEX "clinical_referrals_clinic_id_patient_id_issued_at_idx" ON "clinical_referrals"("clinic_id", "patient_id", "issued_at");

-- AddForeignKey
ALTER TABLE "patient_health_summaries" ADD CONSTRAINT "patient_health_summaries_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_health_summaries" ADD CONSTRAINT "patient_health_summaries_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_author_doctor_id_fkey" FOREIGN KEY ("author_doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_requests" ADD CONSTRAINT "exam_requests_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_requests" ADD CONSTRAINT "exam_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_requests" ADD CONSTRAINT "exam_requests_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_requests" ADD CONSTRAINT "exam_requests_author_doctor_id_fkey" FOREIGN KEY ("author_doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_referrals" ADD CONSTRAINT "clinical_referrals_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_referrals" ADD CONSTRAINT "clinical_referrals_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_referrals" ADD CONSTRAINT "clinical_referrals_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_referrals" ADD CONSTRAINT "clinical_referrals_author_doctor_id_fkey" FOREIGN KEY ("author_doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
