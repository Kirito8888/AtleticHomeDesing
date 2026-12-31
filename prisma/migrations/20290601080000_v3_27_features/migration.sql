-- v3.27: talonamiento (RunUp, RunUpCheck) y plan de cambio de huso (Trip.travel)
-- AlterTable
ALTER TABLE "Trip" ADD COLUMN     "travel" JSONB;

-- CreateTable
CREATE TABLE "RunUp" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "event" "TechnicalEvent" NOT NULL,
    "name" TEXT NOT NULL,
    "steps" INTEGER,
    "marks" JSONB NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RunUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RunUpCheck" (
    "id" TEXT NOT NULL,
    "runUpId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "distanceM" DOUBLE PRECISION NOT NULL,
    "windMs" DOUBLE PRECISION,
    "offsetCm" INTEGER,
    "place" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RunUpCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RunUp_userId_idx" ON "RunUp"("userId");

-- CreateIndex
CREATE INDEX "RunUpCheck_runUpId_date_idx" ON "RunUpCheck"("runUpId", "date");

-- AddForeignKey
ALTER TABLE "RunUp" ADD CONSTRAINT "RunUp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunUpCheck" ADD CONSTRAINT "RunUpCheck_runUpId_fkey" FOREIGN KEY ("runUpId") REFERENCES "RunUp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

