-- v3.11 E5: enlaces de solo lectura al plan de una ficha (PlanShare); solo añade una tabla
-- CreateTable
CREATE TABLE "PlanShare" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanShare_tokenHash_key" ON "PlanShare"("tokenHash");

-- CreateIndex
CREATE INDEX "PlanShare_userId_idx" ON "PlanShare"("userId");

-- CreateIndex
CREATE INDEX "PlanShare_expiresAt_idx" ON "PlanShare"("expiresAt");

-- AddForeignKey
ALTER TABLE "PlanShare" ADD CONSTRAINT "PlanShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

