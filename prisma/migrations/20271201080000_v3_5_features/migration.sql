-- solo añade tablas y columnas
-- CreateEnum
CREATE TYPE "RecurringKind" AS ENUM ('FOOD', 'MEAL', 'RECIPE');

-- CreateEnum
CREATE TYPE "RecurringRepeat" AS ENUM ('DAILY', 'WEEKDAYS', 'EVERY_N');

-- CreateEnum
CREATE TYPE "RecurringOutcome" AS ENUM ('LOGGED', 'SKIPPED');

-- CreateTable
CREATE TABLE "RecurringItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "RecurringKind" NOT NULL,
    "foodProductId" TEXT,
    "quantityG" DOUBLE PRECISION,
    "mealTemplateId" TEXT,
    "recipeId" TEXT,
    "servings" DOUBLE PRECISION,
    "mealType" "MealType" NOT NULL,
    "time" TEXT,
    "repeat" "RecurringRepeat" NOT NULL,
    "weekdays" INTEGER[],
    "everyN" INTEGER,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecurringItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringOccurrence" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "outcome" "RecurringOutcome" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecurringOccurrence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fast" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3),
    "targetMinutes" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Fast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FastSchedule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weekdays" INTEGER[],
    "startTime" TEXT NOT NULL,
    "targetMinutes" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FastSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeightGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetKg" DOUBLE PRECISION NOT NULL,
    "weeklyRateKg" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeightGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiomarkerDef" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BiomarkerDef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiomarkerEntry" (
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
CREATE TABLE "HealthDaily" (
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
CREATE TABLE "GlucoseSample" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "date" DATE NOT NULL,
    "mgdl" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "GlucoseSample_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecurringItem_userId_idx" ON "RecurringItem"("userId");

-- CreateIndex
CREATE INDEX "RecurringOccurrence_userId_date_idx" ON "RecurringOccurrence"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "RecurringOccurrence_itemId_date_key" ON "RecurringOccurrence"("itemId", "date");

-- CreateIndex
CREATE INDEX "Fast_userId_startAt_idx" ON "Fast"("userId", "startAt");

-- CreateIndex
CREATE UNIQUE INDEX "FastSchedule_userId_key" ON "FastSchedule"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeightGoal_userId_key" ON "WeightGoal"("userId");

-- CreateIndex
CREATE INDEX "BiomarkerDef_userId_idx" ON "BiomarkerDef"("userId");

-- CreateIndex
CREATE INDEX "BiomarkerEntry_userId_date_idx" ON "BiomarkerEntry"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "BiomarkerEntry_defId_date_key" ON "BiomarkerEntry"("defId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "HealthDaily_userId_date_key" ON "HealthDaily"("userId", "date");

-- CreateIndex
CREATE INDEX "GlucoseSample_userId_date_idx" ON "GlucoseSample"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "GlucoseSample_userId_at_key" ON "GlucoseSample"("userId", "at");

-- AddForeignKey
ALTER TABLE "RecurringItem" ADD CONSTRAINT "RecurringItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringItem" ADD CONSTRAINT "RecurringItem_foodProductId_fkey" FOREIGN KEY ("foodProductId") REFERENCES "FoodProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringItem" ADD CONSTRAINT "RecurringItem_mealTemplateId_fkey" FOREIGN KEY ("mealTemplateId") REFERENCES "MealTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringItem" ADD CONSTRAINT "RecurringItem_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringOccurrence" ADD CONSTRAINT "RecurringOccurrence_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "RecurringItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringOccurrence" ADD CONSTRAINT "RecurringOccurrence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fast" ADD CONSTRAINT "Fast_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FastSchedule" ADD CONSTRAINT "FastSchedule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeightGoal" ADD CONSTRAINT "WeightGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiomarkerDef" ADD CONSTRAINT "BiomarkerDef_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiomarkerEntry" ADD CONSTRAINT "BiomarkerEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiomarkerEntry" ADD CONSTRAINT "BiomarkerEntry_defId_fkey" FOREIGN KEY ("defId") REFERENCES "BiomarkerDef"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthDaily" ADD CONSTRAINT "HealthDaily_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GlucoseSample" ADD CONSTRAINT "GlucoseSample_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

