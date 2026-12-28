-- v3.18 V3: marcas de las medidas en ThrowVideo (solo una columna nueva)
-- AlterTable
ALTER TABLE "ThrowVideo" ADD COLUMN IF NOT EXISTS     "measure" JSONB;

