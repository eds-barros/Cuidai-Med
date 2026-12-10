-- AlterEnum
ALTER TYPE "AuditEntityType" ADD VALUE 'FINANCIAL';

-- CreateEnum
CREATE TYPE "FinancialEntryType" AS ENUM ('RECEBER', 'PAGAR');

-- CreateEnum
CREATE TYPE "FinancialStatus" AS ENUM ('PENDENTE', 'QUITADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "FinancialCategory" AS ENUM (
    'CONSULTA_PARTICULAR',
    'EXAME_PARTICULAR',
    'PLANO_SAUDE_CONSULTA',
    'PLANO_SAUDE_EXAME',
    'OUTRO_RECEBIMENTO',
    'MATERIAL_EXPEDIENTE',
    'MATERIAL_PROCEDIMENTO',
    'PATRIMONIO',
    'DESPESA_FIXA',
    'OUTRA_DESPESA'
);

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM (
    'PIX',
    'DINHEIRO',
    'CARTAO_CREDITO',
    'CARTAO_DEBITO',
    'BOLETO',
    'TRANSFERENCIA',
    'CONVENIO',
    'OUTRO'
);

-- CreateTable
CREATE TABLE "financial_entries" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "type" "FinancialEntryType" NOT NULL,
    "category" "FinancialCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "counterparty" TEXT,
    "amount_cents" INTEGER NOT NULL,
    "due_date" TIMESTAMP(3) NOT NULL,
    "status" "FinancialStatus" NOT NULL DEFAULT 'PENDENTE',
    "settled_at" TIMESTAMP(3),
    "payment_method" "PaymentMethod",
    "appointment_id" TEXT,
    "patient_id" TEXT,
    "notes" TEXT,
    "cancel_reason" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financial_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "financial_entries_clinic_id_type_due_date_idx" ON "financial_entries"("clinic_id", "type", "due_date");

-- CreateIndex
CREATE INDEX "financial_entries_clinic_id_status_idx" ON "financial_entries"("clinic_id", "status");

-- AddForeignKey
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
