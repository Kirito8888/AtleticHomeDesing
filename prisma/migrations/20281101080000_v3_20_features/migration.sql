-- v3.20 · Cliente de Google Drive desde el panel: solo añade una tabla y un tipo de evento
-- AlterEnum
ALTER TYPE "SecurityEventType" ADD VALUE 'BACKUP_CLOUD_CONFIGURED';

-- CreateTable
CREATE TABLE "BackupCloudClient" (
    "id" TEXT NOT NULL DEFAULT 'google-drive',
    "clientId" TEXT NOT NULL,
    "secretSealed" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BackupCloudClient_pkey" PRIMARY KEY ("id")
);

