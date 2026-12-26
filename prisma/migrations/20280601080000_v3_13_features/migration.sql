-- v3.13 E10: reclamar la ficha (ManagedClaim) y alias de la cuota al reclamar (ManagedFee.claimedAlias); solo añade
-- AlterTable
ALTER TABLE "ManagedFee" ADD COLUMN     "claimedAlias" TEXT;

-- CreateTable
CREATE TABLE "ManagedClaim" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManagedClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ManagedClaim_userId_key" ON "ManagedClaim"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ManagedClaim_tokenHash_key" ON "ManagedClaim"("tokenHash");

-- AddForeignKey
ALTER TABLE "ManagedClaim" ADD CONSTRAINT "ManagedClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

