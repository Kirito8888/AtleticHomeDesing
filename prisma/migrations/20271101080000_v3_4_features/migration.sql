-- solo añade tablas y columnas
-- AlterTable
ALTER TABLE "FoodProduct" ADD COLUMN     "nameStatus" TEXT,
ADD COLUMN     "nutrients" JSONB,
ADD COLUMN     "originalName" TEXT,
ADD COLUMN     "sourceRef" TEXT,
ADD COLUMN     "sourceVersion" TEXT;

-- AlterTable
ALTER TABLE "Macros" ADD COLUMN     "eatenAt" TIMESTAMP(3),
ADD COLUMN     "nutrients" JSONB,
ADD COLUMN     "sugarsG" DOUBLE PRECISION;

-- CreateIndex
CREATE UNIQUE INDEX "FoodProduct_source_sourceRef_key" ON "FoodProduct"("source", "sourceRef");

