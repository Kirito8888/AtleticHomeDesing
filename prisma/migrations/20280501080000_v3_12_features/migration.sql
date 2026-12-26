-- v3.12 E9: cuotas de las fichas sin cuenta (ManagedFee); solo añade una tabla
-- CreateTable
CREATE TABLE "ManagedFee" (
    "id" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "concept" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "dueDate" DATE NOT NULL,
    "status" "FeeStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagedFee_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ManagedFee_coachId_status_dueDate_idx" ON "ManagedFee"("coachId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "ManagedFee_userId_idx" ON "ManagedFee"("userId");

-- AddForeignKey
ALTER TABLE "ManagedFee" ADD CONSTRAINT "ManagedFee_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedFee" ADD CONSTRAINT "ManagedFee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

