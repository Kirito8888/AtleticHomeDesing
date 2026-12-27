-- v3.16 V1: vídeos de lanzamientos (tabla ThrowVideo)
-- CreateTable
CREATE TABLE "ThrowVideo" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "attemptId" TEXT,
    "path" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "readyAt" TIMESTAMP(3),
    "trashItemId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ThrowVideo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ThrowVideo_attemptId_key" ON "ThrowVideo"("attemptId");

-- CreateIndex
CREATE INDEX "ThrowVideo_userId_sessionId_idx" ON "ThrowVideo"("userId", "sessionId");

-- CreateIndex
CREATE INDEX "ThrowVideo_trashItemId_idx" ON "ThrowVideo"("trashItemId");

-- AddForeignKey
ALTER TABLE "ThrowVideo" ADD CONSTRAINT "ThrowVideo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

