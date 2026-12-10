-- CreateEnum
CREATE TYPE "AppointmentType" AS ENUM ('CONSULTA', 'PROCEDIMENTO');

-- CreateEnum
CREATE TYPE "ProcedureCategory" AS ENUM ('EXAME_LABORATORIAL', 'EXAME_IMAGEM', 'EXAME_CARDIOLOGICO', 'PROCEDIMENTO_CLINICO', 'OUTRO');

-- AlterEnum
ALTER TYPE "AuditEntityType" ADD VALUE 'PROCEDURE';

-- DropForeignKey
ALTER TABLE "appointments" DROP CONSTRAINT "appointments_doctor_id_fkey";

-- AlterTable
ALTER TABLE "appointments"
    ADD COLUMN "type" "AppointmentType" NOT NULL DEFAULT 'CONSULTA',
    ADD COLUMN "procedure_id" TEXT,
    ALTER COLUMN "doctor_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "procedures" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_normalized" TEXT NOT NULL,
    "category" "ProcedureCategory" NOT NULL DEFAULT 'EXAME_LABORATORIAL',
    "default_duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "preparation_notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deactivated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "procedures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "procedures_clinic_id_idx" ON "procedures"("clinic_id");

-- CreateIndex
CREATE UNIQUE INDEX "procedures_clinic_id_name_normalized_key" ON "procedures"("clinic_id", "name_normalized");

-- CreateIndex
CREATE INDEX "appointments_procedure_id_start_time_idx" ON "appointments"("procedure_id", "start_time");

-- AddForeignKey
ALTER TABLE "procedures" ADD CONSTRAINT "procedures_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_procedure_id_fkey" FOREIGN KEY ("procedure_id") REFERENCES "procedures"("id") ON DELETE SET NULL ON UPDATE CASCADE;
