
-- Lo que `snapshot.sh --before` no puede quitar de la foto (valores de enum y NOT NULL): se repite en cada regeneración
-- AlterEnum
ALTER TYPE "CoachScope" ADD VALUE IF NOT EXISTS 'NUTRITION';

-- AlterTable
ALTER TABLE "MealPlanEntry" ALTER COLUMN "recipeId" DROP NOT NULL;
