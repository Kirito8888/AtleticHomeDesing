-- v3.6 NC12 + NC13 + NC14: ámbito NUTRITION, compartir, menús, alérgenos y notas; solo añade (recipeId de MealPlanEntry pasa a opcional)
-- CreateEnum
CREATE TYPE "MealMenuStatus" AS ENUM ('DRAFT', 'SENT', 'PARTIAL', 'ACCEPTED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "FoodShareKind" AS ENUM ('FOOD', 'RECIPE');

-- CreateEnum
CREATE TYPE "FoodShareStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'REVOKED');

-- AlterTable
ALTER TABLE "FoodProduct" ADD COLUMN     "allergens" JSONB;

-- AlterTable
ALTER TABLE "MealPlanEntry" ADD COLUMN     "foodId" TEXT,
ADD COLUMN     "grams" DOUBLE PRECISION,
ADD COLUMN     "menuId" TEXT;

-- CreateTable
CREATE TABLE "MealMenu" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "days" INTEGER NOT NULL,
    "draft" JSONB NOT NULL,
    "payload" JSONB,
    "status" "MealMenuStatus" NOT NULL DEFAULT 'DRAFT',
    "acceptedDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "copied" JSONB,
    "sentAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MealMenu_pkey" PRIMARY KEY ("id")
);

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

-- CreateTable
CREATE TABLE "AllergyProfile" (
    "userId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AllergyProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "ProClientNote" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProClientNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MealMenu_clientId_status_idx" ON "MealMenu"("clientId", "status");

-- CreateIndex
CREATE INDEX "MealMenu_authorId_clientId_idx" ON "MealMenu"("authorId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "FoodShare_tokenHash_key" ON "FoodShare"("tokenHash");

-- CreateIndex
CREATE INDEX "FoodShare_toUserId_status_idx" ON "FoodShare"("toUserId", "status");

-- CreateIndex
CREATE INDEX "FoodShare_fromUserId_createdAt_idx" ON "FoodShare"("fromUserId", "createdAt");

-- CreateIndex
CREATE INDEX "FoodShare_expiresAt_idx" ON "FoodShare"("expiresAt");

-- CreateIndex
CREATE INDEX "ProClientNote_authorId_clientId_idx" ON "ProClientNote"("authorId", "clientId");

-- CreateIndex
CREATE INDEX "ProClientNote_clientId_idx" ON "ProClientNote"("clientId");

-- CreateIndex
CREATE INDEX "MealPlanEntry_menuId_idx" ON "MealPlanEntry"("menuId");

-- AddForeignKey
ALTER TABLE "MealPlanEntry" ADD CONSTRAINT "MealPlanEntry_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "FoodProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlanEntry" ADD CONSTRAINT "MealPlanEntry_menuId_fkey" FOREIGN KEY ("menuId") REFERENCES "MealMenu"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealMenu" ADD CONSTRAINT "MealMenu_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealMenu" ADD CONSTRAINT "MealMenu_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodShare" ADD CONSTRAINT "FoodShare_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodShare" ADD CONSTRAINT "FoodShare_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodShare" ADD CONSTRAINT "FoodShare_usedById_fkey" FOREIGN KEY ("usedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllergyProfile" ADD CONSTRAINT "AllergyProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProClientNote" ADD CONSTRAINT "ProClientNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProClientNote" ADD CONSTRAINT "ProClientNote_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Lo que `snapshot.sh --before` no puede quitar de la foto (valores de enum y NOT NULL): se repite en cada regeneración
-- AlterEnum
ALTER TYPE "CoachScope" ADD VALUE IF NOT EXISTS 'NUTRITION';

-- AlterTable
ALTER TABLE "MealPlanEntry" ALTER COLUMN "recipeId" DROP NOT NULL;
