-- v3.26 clubes: solo añade tablas y columnas
-- CreateEnum
CREATE TYPE "RidePoint" AS ENUM ('CLUB', 'STATION', 'PARKING', 'ASK');

-- CreateEnum
CREATE TYPE "RideLeg" AS ENUM ('BOTH', 'GO', 'BACK');

-- AlterTable
ALTER TABLE "OrgEvent" ADD COLUMN     "capacity" INTEGER,
ADD COLUMN     "seriesId" TEXT;

-- AlterTable
ALTER TABLE "OrgEventResponse" ADD COLUMN     "yesAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OrgAttendance" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "present" BOOLEAN NOT NULL,
    "markedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgNotice" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgRide" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "driverMemberId" TEXT NOT NULL,
    "seats" INTEGER NOT NULL,
    "point" "RidePoint" NOT NULL,
    "leg" "RideLeg" NOT NULL DEFAULT 'BOTH',
    "departTime" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgRide_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgRideSeat" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgRideSeat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrgAttendance_memberId_idx" ON "OrgAttendance"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "OrgAttendance_eventId_memberId_key" ON "OrgAttendance"("eventId", "memberId");

-- CreateIndex
CREATE INDEX "OrgNotice_orgId_createdAt_idx" ON "OrgNotice"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "OrgRide_driverMemberId_idx" ON "OrgRide"("driverMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "OrgRide_eventId_driverMemberId_key" ON "OrgRide"("eventId", "driverMemberId");

-- CreateIndex
CREATE INDEX "OrgRideSeat_memberId_idx" ON "OrgRideSeat"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "OrgRideSeat_rideId_memberId_key" ON "OrgRideSeat"("rideId", "memberId");

-- CreateIndex
CREATE INDEX "OrgEvent_seriesId_idx" ON "OrgEvent"("seriesId");

-- AddForeignKey
ALTER TABLE "OrgAttendance" ADD CONSTRAINT "OrgAttendance_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OrgEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgAttendance" ADD CONSTRAINT "OrgAttendance_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "OrgMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgNotice" ADD CONSTRAINT "OrgNotice_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgRide" ADD CONSTRAINT "OrgRide_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OrgEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgRide" ADD CONSTRAINT "OrgRide_driverMemberId_fkey" FOREIGN KEY ("driverMemberId") REFERENCES "OrgMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgRideSeat" ADD CONSTRAINT "OrgRideSeat_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "OrgRide"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgRideSeat" ADD CONSTRAINT "OrgRideSeat_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "OrgMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

