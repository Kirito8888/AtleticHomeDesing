-- v3.6.2 · Reparación: el servidor desplegó v3_4 con NC1 y la migración se amplió después con NC1B (alimentos de laboratorio).
-- Prisma no reaplica una migración ya registrada. Crea solo lo que falte (idempotente: en una BD completa no hace nada). Solo aditiva.

ALTER TABLE "FoodProduct" ADD COLUMN IF NOT EXISTS "nameStatus" TEXT,
ADD COLUMN IF NOT EXISTS "originalName" TEXT,
ADD COLUMN IF NOT EXISTS "sourceRef" TEXT,
ADD COLUMN IF NOT EXISTS "sourceVersion" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "FoodProduct_source_sourceRef_key" ON "FoodProduct"("source", "sourceRef");
