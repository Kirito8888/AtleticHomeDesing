-- v3.6 NC12: ámbito NUTRITION y alimentos/recetas compartidos por copia; solo añade
-- CreateEnum
CREATE TYPE "FoodShareKind" AS ENUM ('FOOD', 'RECIPE');

-- CreateEnum
CREATE TYPE "FoodShareStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'REVOKED');

-- AlterEnum
ALTER TYPE "CoachScope" ADD VALUE 'NUTRITION';

-- CreateTable
CREATE TABLE "FoodShare" (
    "id" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT,
    "kind" "FoodShareKind" NOT NULL,
    "name" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "tokenHash" TEXT,
    "status" "FoodShareStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "usedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FoodShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FoodShare_tokenHash_key" ON "FoodShare"("tokenHash");

-- CreateIndex
CREATE INDEX "FoodShare_toUserId_status_idx" ON "FoodShare"("toUserId", "status");

-- CreateIndex
CREATE INDEX "FoodShare_fromUserId_createdAt_idx" ON "FoodShare"("fromUserId", "createdAt");

-- CreateIndex
CREATE INDEX "FoodShare_expiresAt_idx" ON "FoodShare"("expiresAt");

-- AddForeignKey
ALTER TABLE "FoodShare" ADD CONSTRAINT "FoodShare_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodShare" ADD CONSTRAINT "FoodShare_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodShare" ADD CONSTRAINT "FoodShare_usedById_fkey" FOREIGN KEY ("usedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

