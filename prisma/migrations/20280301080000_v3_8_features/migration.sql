-- solo añade tablas y columnas
-- CreateEnum
CREATE TYPE "SessionPainMoment" AS ENUM ('DURING', 'HOUR', 'NEXT_DAY');

-- AlterTable
ALTER TABLE "BodyMeasure" ADD COLUMN     "sealed" TEXT,
ALTER COLUMN "data" DROP NOT NULL;

-- AlterTable
ALTER TABLE "TrainingSession" ADD COLUMN     "closedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ProgressPhoto" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sunday" DATE NOT NULL,
    "path" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BodyZone" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BodyZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MorningSymptom" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MorningSymptom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MorningCheck" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "data" TEXT NOT NULL,
    "clientKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MorningCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionPain" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "moment" "SessionPainMoment" NOT NULL,
    "date" DATE NOT NULL,
    "data" TEXT NOT NULL,
    "clientKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SessionPain_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProgressPhoto_userId_sunday_idx" ON "ProgressPhoto"("userId", "sunday");

-- CreateIndex
CREATE INDEX "BodyZone_userId_idx" ON "BodyZone"("userId");

-- CreateIndex
CREATE INDEX "MorningSymptom_userId_idx" ON "MorningSymptom"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MorningCheck_userId_date_key" ON "MorningCheck"("userId", "date");

-- CreateIndex
CREATE INDEX "SessionPain_userId_date_idx" ON "SessionPain"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "SessionPain_sessionId_moment_key" ON "SessionPain"("sessionId", "moment");

-- AddForeignKey
ALTER TABLE "ProgressPhoto" ADD CONSTRAINT "ProgressPhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BodyZone" ADD CONSTRAINT "BodyZone_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MorningSymptom" ADD CONSTRAINT "MorningSymptom_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MorningCheck" ADD CONSTRAINT "MorningCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionPain" ADD CONSTRAINT "SessionPain_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- v3.8 AT7a · `BodyMeasure.data` (perímetros y pliegues en claro) pasa a opcional: el servidor la cifra en `sealed`
-- y la deja en null (`sealLegacyBodyMeasures`, idempotente). `snapshot.sh --before` no puede deshacer un DROP NOT NULL,
-- así que se repone aquí en cada regeneración (idempotente).
ALTER TABLE "BodyMeasure" ALTER COLUMN "data" DROP NOT NULL;
