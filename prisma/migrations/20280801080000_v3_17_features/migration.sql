-- v3.17 V2: suelta y fps de grabación en ThrowVideo (solo columnas nuevas)
-- AlterTable
ALTER TABLE "ThrowVideo" ADD COLUMN IF NOT EXISTS     "captureFps" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS     "releaseS" DOUBLE PRECISION;

