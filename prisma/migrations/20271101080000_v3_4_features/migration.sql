-- v3.4: solo añade columnas (NC1: nutrientes ampliados, azúcar y hora de la toma)
-- AlterTable
ALTER TABLE "FoodProduct" ADD COLUMN     "nutrients" JSONB;

-- AlterTable
ALTER TABLE "Macros" ADD COLUMN     "eatenAt" TIMESTAMP(3),
ADD COLUMN     "nutrients" JSONB,
ADD COLUMN     "sugarsG" DOUBLE PRECISION;

