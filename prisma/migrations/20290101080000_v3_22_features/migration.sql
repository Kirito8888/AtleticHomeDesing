-- v3.22: tareas que se repiten (solo añade)
-- CreateEnum
CREATE TYPE "TaskRepeat" AS ENUM ('DAY', 'WEEK', 'MONTH');

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "repeatAnchorDay" INTEGER,
ADD COLUMN     "repeatEvery" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "repeatNextId" TEXT,
ADD COLUMN     "repeatUnit" "TaskRepeat";

