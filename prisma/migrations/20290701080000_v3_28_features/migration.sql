-- v3.28 · compartir un vídeo con la entrenadora: solo añade dos tablas
-- CreateTable
CREATE TABLE "ThrowVideoShare" (
    "id" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ThrowVideoShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThrowVideoComment" (
    "id" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "atMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ThrowVideoComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ThrowVideoShare_coachId_createdAt_idx" ON "ThrowVideoShare"("coachId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ThrowVideoShare_videoId_coachId_key" ON "ThrowVideoShare"("videoId", "coachId");

-- CreateIndex
CREATE INDEX "ThrowVideoComment_videoId_createdAt_idx" ON "ThrowVideoComment"("videoId", "createdAt");

-- CreateIndex
CREATE INDEX "ThrowVideoComment_authorId_idx" ON "ThrowVideoComment"("authorId");

-- AddForeignKey
ALTER TABLE "ThrowVideoShare" ADD CONSTRAINT "ThrowVideoShare_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "ThrowVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThrowVideoShare" ADD CONSTRAINT "ThrowVideoShare_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThrowVideoComment" ADD CONSTRAINT "ThrowVideoComment_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "ThrowVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThrowVideoComment" ADD CONSTRAINT "ThrowVideoComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

