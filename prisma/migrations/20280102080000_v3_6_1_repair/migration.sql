-- v3.6.1 · Reparación: el servidor desplegó v3_5 y v3_6 a mitad de versión y Prisma no reaplica una migración ya registrada.
-- Crea solo lo que falte (idempotente: en una BD completa no hace nada). Solo aditiva.

-- CreateEnum
DO $$ BEGIN CREATE TYPE "MealMenuStatus" AS ENUM ('DRAFT', 'SENT', 'PARTIAL', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AlterTable
ALTER TABLE "FoodProduct" ADD COLUMN IF NOT EXISTS "allergens" JSONB;

-- AlterTable
ALTER TABLE "MealPlanEntry" ADD COLUMN IF NOT EXISTS "foodId" TEXT,
ADD COLUMN IF NOT EXISTS "grams" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "menuId" TEXT,
ALTER COLUMN "recipeId" DROP NOT NULL;

-- CreateTable
CREATE TABLE IF NOT EXISTS "MealMenu" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "days" INTEGER NOT NULL,
    "draft" JSONB NOT NULL,
    "payload" JSONB,
    "status" "MealMenuStatus" NOT NULL DEFAULT 'DRAFT',
    "acceptedDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "copied" JSONB,
    "sentAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MealMenu_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WeightGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetKg" DOUBLE PRECISION NOT NULL,
    "weeklyRateKg" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeightGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "BiomarkerDef" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BiomarkerDef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "BiomarkerEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "defId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BiomarkerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "HealthDaily" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "steps" INTEGER,
    "hrAvg" INTEGER,
    "hrMin" INTEGER,
    "hrMax" INTEGER,
    "tempC" DOUBLE PRECISION,
    "respRate" DOUBLE PRECISION,
    "spo2Avg" DOUBLE PRECISION,
    "spo2Min" DOUBLE PRECISION,
    "glucoseAvg" DOUBLE PRECISION,
    "glucoseMin" DOUBLE PRECISION,
    "glucoseMax" DOUBLE PRECISION,
    "glucoseCount" INTEGER,
    "activeKcal" INTEGER,
    "basalKcal" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthDaily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "GlucoseSample" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "date" DATE NOT NULL,
    "mgdl" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "GlucoseSample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AllergyProfile" (
    "userId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AllergyProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ProClientNote" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProClientNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MealMenu_clientId_status_idx" ON "MealMenu"("clientId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MealMenu_authorId_clientId_idx" ON "MealMenu"("authorId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "WeightGoal_userId_key" ON "WeightGoal"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BiomarkerDef_userId_idx" ON "BiomarkerDef"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BiomarkerEntry_userId_date_idx" ON "BiomarkerEntry"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "BiomarkerEntry_defId_date_key" ON "BiomarkerEntry"("defId", "date");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "HealthDaily_userId_date_key" ON "HealthDaily"("userId", "date");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "GlucoseSample_userId_date_idx" ON "GlucoseSample"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "GlucoseSample_userId_at_key" ON "GlucoseSample"("userId", "at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ProClientNote_authorId_clientId_idx" ON "ProClientNote"("authorId", "clientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ProClientNote_clientId_idx" ON "ProClientNote"("clientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MealPlanEntry_menuId_idx" ON "MealPlanEntry"("menuId");

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "MealPlanEntry" ADD CONSTRAINT "MealPlanEntry_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "FoodProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "MealPlanEntry" ADD CONSTRAINT "MealPlanEntry_menuId_fkey" FOREIGN KEY ("menuId") REFERENCES "MealMenu"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "MealMenu" ADD CONSTRAINT "MealMenu_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "MealMenu" ADD CONSTRAINT "MealMenu_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "WeightGoal" ADD CONSTRAINT "WeightGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "BiomarkerDef" ADD CONSTRAINT "BiomarkerDef_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "BiomarkerEntry" ADD CONSTRAINT "BiomarkerEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "BiomarkerEntry" ADD CONSTRAINT "BiomarkerEntry_defId_fkey" FOREIGN KEY ("defId") REFERENCES "BiomarkerDef"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "HealthDaily" ADD CONSTRAINT "HealthDaily_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "GlucoseSample" ADD CONSTRAINT "GlucoseSample_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "AllergyProfile" ADD CONSTRAINT "AllergyProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "ProClientNote" ADD CONSTRAINT "ProClientNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "ProClientNote" ADD CONSTRAINT "ProClientNote_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

