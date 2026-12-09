-- AlterEnum
ALTER TYPE "AuditEntityType" ADD VALUE 'SPECIALTY';

-- CreateTable
CREATE TABLE "specialties" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_normalized" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deactivated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "specialties_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "specialties_clinic_id_idx" ON "specialties"("clinic_id");

-- CreateIndex
CREATE UNIQUE INDEX "specialties_clinic_id_name_normalized_key" ON "specialties"("clinic_id", "name_normalized");

-- AddForeignKey
ALTER TABLE "specialties" ADD CONSTRAINT "specialties_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
