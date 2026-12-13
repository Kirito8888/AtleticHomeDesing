-- v3.8 AT5: control de la mañana (zonas propias, síntomas y control diario cifrados)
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

-- CreateIndex
CREATE INDEX "BodyZone_userId_idx" ON "BodyZone"("userId");

-- CreateIndex
CREATE INDEX "MorningSymptom_userId_idx" ON "MorningSymptom"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MorningCheck_userId_date_key" ON "MorningCheck"("userId", "date");

-- AddForeignKey
ALTER TABLE "BodyZone" ADD CONSTRAINT "BodyZone_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MorningSymptom" ADD CONSTRAINT "MorningSymptom_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MorningCheck" ADD CONSTRAINT "MorningCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

