-- v3.21 · Tipo de serie, cluster y superseries: solo añade un tipo y cuatro columnas vacías
-- CreateEnum
CREATE TYPE "StrengthSetType" AS ENUM ('DROP', 'CLUSTER', 'AMRAP');

-- AlterTable
ALTER TABLE "StrengthSet" ADD COLUMN     "clusterReps" INTEGER,
ADD COLUMN     "clusterRestSec" INTEGER,
ADD COLUMN     "groupKey" INTEGER,
ADD COLUMN     "setType" "StrengthSetType";

