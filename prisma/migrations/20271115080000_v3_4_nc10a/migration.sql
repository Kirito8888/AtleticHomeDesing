-- NC10a: bioimpedancia de la bascula (solo añade columnas y valores de enum)
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "HealthMetric" ADD VALUE 'BODY_FAT_PCT';
ALTER TYPE "HealthMetric" ADD VALUE 'LEAN_MASS';

-- AlterTable
ALTER TABLE "RecoveryMetrics" ADD COLUMN     "bodyCompSource" TEXT,
ADD COLUMN     "leanMassKg" DOUBLE PRECISION;

