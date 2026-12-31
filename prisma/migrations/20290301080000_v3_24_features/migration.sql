-- v3.24 · tarjetas: FSRS, notas con huecos o imagen tapada, imágenes e historial de repasos (solo añade)
-- CreateEnum
CREATE TYPE "FlashcardNoteKind" AS ENUM ('CLOZE', 'IMAGE');

-- AlterTable
ALTER TABLE "Flashcard" ADD COLUMN     "backImageId" TEXT,
ADD COLUMN     "frontImageId" TEXT,
ADD COLUMN     "noteId" TEXT,
ADD COLUMN     "ord" INTEGER;

-- AlterTable
ALTER TABLE "FlashcardReview" ADD COLUMN     "difficulty" DOUBLE PRECISION,
ADD COLUMN     "stability" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "FlashcardNote" (
    "id" TEXT NOT NULL,
    "deckId" TEXT NOT NULL,
    "kind" "FlashcardNoteKind" NOT NULL,
    "text" TEXT NOT NULL,
    "extra" TEXT,
    "imageId" TEXT,
    "masks" JSONB,
    "hideAll" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FlashcardNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FlashcardImage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sourceSha" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlashcardImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FlashcardReviewLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "grade" INTEGER NOT NULL,
    "intervalDays" INTEGER NOT NULL,
    "stability" DOUBLE PRECISION NOT NULL,
    "difficulty" DOUBLE PRECISION NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlashcardReviewLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FlashcardNote_deckId_idx" ON "FlashcardNote"("deckId");

-- CreateIndex
CREATE INDEX "FlashcardNote_imageId_idx" ON "FlashcardNote"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "FlashcardImage_userId_sourceSha_key" ON "FlashcardImage"("userId", "sourceSha");

-- CreateIndex
CREATE INDEX "FlashcardReviewLog_userId_reviewedAt_idx" ON "FlashcardReviewLog"("userId", "reviewedAt");

-- CreateIndex
CREATE INDEX "FlashcardReviewLog_cardId_idx" ON "FlashcardReviewLog"("cardId");

-- CreateIndex
CREATE INDEX "Flashcard_frontImageId_idx" ON "Flashcard"("frontImageId");

-- CreateIndex
CREATE INDEX "Flashcard_backImageId_idx" ON "Flashcard"("backImageId");

-- CreateIndex
CREATE UNIQUE INDEX "Flashcard_noteId_ord_key" ON "Flashcard"("noteId", "ord");

-- AddForeignKey
ALTER TABLE "Flashcard" ADD CONSTRAINT "Flashcard_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "FlashcardNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Flashcard" ADD CONSTRAINT "Flashcard_frontImageId_fkey" FOREIGN KEY ("frontImageId") REFERENCES "FlashcardImage"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Flashcard" ADD CONSTRAINT "Flashcard_backImageId_fkey" FOREIGN KEY ("backImageId") REFERENCES "FlashcardImage"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlashcardNote" ADD CONSTRAINT "FlashcardNote_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "FlashcardDeck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlashcardNote" ADD CONSTRAINT "FlashcardNote_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "FlashcardImage"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlashcardImage" ADD CONSTRAINT "FlashcardImage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlashcardReviewLog" ADD CONSTRAINT "FlashcardReviewLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlashcardReviewLog" ADD CONSTRAINT "FlashcardReviewLog_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Flashcard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

