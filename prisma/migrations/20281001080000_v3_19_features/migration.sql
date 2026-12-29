-- v3.19 · Copias cifradas a Google Drive: solo añade una tabla y dos tipos de evento
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SecurityEventType" ADD VALUE 'BACKUP_CLOUD_LINKED';
ALTER TYPE "SecurityEventType" ADD VALUE 'BACKUP_CLOUD_UNLINKED';

-- CreateTable
CREATE TABLE "BackupCloudLink" (
    "id" TEXT NOT NULL DEFAULT 'google-drive',
    "tokenSealed" TEXT NOT NULL,
    "account" TEXT,
    "folderId" TEXT,
    "lastRunAt" TIMESTAMP(3),
    "lastOkAt" TIMESTAMP(3),
    "lastStamp" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackupCloudLink_pkey" PRIMARY KEY ("id")
);

