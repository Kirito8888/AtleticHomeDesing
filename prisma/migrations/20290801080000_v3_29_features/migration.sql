-- v3.29: catálogo de ejercicios (clave, equipo, músculos, alias y dificultad)
-- CreateEnum
CREATE TYPE "ExerciseDifficulty" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');

-- AlterTable
ALTER TABLE "Exercise" ADD COLUMN     "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "catalogKey" TEXT,
ADD COLUMN     "difficulty" "ExerciseDifficulty",
ADD COLUMN     "equipment" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "primaryDetail" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "secondaryDetail" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE UNIQUE INDEX "Exercise_catalogKey_key" ON "Exercise"("catalogKey");

