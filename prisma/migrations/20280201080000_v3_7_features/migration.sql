-- añade la tabla AthleteRule (AT1a) y el conteo de lanzamientos por tipo (AT3: ThrowKind, TechnicalAttempt.kind|implementWeightG, TechnicalSession.quickCounts) (+ reglas activas desde los umbrales cambiados a mano)
-- CreateEnum
CREATE TYPE "ThrowKind" AS ENUM ('FULL', 'APPROACH', 'STANDING', 'WARMUP', 'DRILL');

-- AlterTable
ALTER TABLE "TechnicalAttempt" ADD COLUMN     "implementWeightG" INTEGER,
ADD COLUMN     "kind" "ThrowKind";

-- AlterTable
ALTER TABLE "TechnicalSession" ADD COLUMN     "quickCounts" JSONB;

-- CreateTable
CREATE TABLE "AthleteRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "params" JSONB NOT NULL,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AthleteRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AthleteRule_userId_idx" ON "AthleteRule"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AthleteRule_userId_key_key" ON "AthleteRule"("userId", "key");

-- AddForeignKey
ALTER TABLE "AthleteRule" ADD CONSTRAINT "AthleteRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- v3.7 AT1a · Puerta 0.2: los umbrales de «Mis reglas» dejan de tener valor por defecto.
-- Solo los que la usuaria cambió a mano (distintos del valor por defecto que tenían hasta v3.6, y dentro de su
-- rango válido) se convierten en reglas ACTIVAS de "AthleteRule"; el resto no se crea (sin regla = sin aviso).
-- Idempotente: ON CONFLICT ("userId","key") DO NOTHING; volver a ejecutarlo no duplica ni pisa reglas.
-- Los valores por defecto que aparecen aquí son los genéricos antiguos de prefs.ts, no datos de nadie.
WITH p AS (
  SELECT "userId", prefs::jsonb AS j FROM "AthleteProfile" WHERE prefs IS NOT NULL AND jsonb_typeof(prefs::jsonb) = 'object'
),
n AS (
  SELECT "userId",
    CASE WHEN jsonb_typeof(j->'squeezeMax') = 'number' THEN (j->>'squeezeMax')::numeric END AS squeeze,
    CASE WHEN jsonb_typeof(j->'heelMax') = 'number' THEN (j->>'heelMax')::numeric END AS heel,
    CASE WHEN jsonb_typeof(j->'feelingPainMax') = 'number' THEN (j->>'feelingPainMax')::numeric END AS feeling,
    CASE WHEN jsonb_typeof(j->'weightGainWeekKg') = 'number' THEN (j->>'weightGainWeekKg')::numeric END AS wgain,
    CASE WHEN jsonb_typeof(j->'weightBlockKg') = 'number' THEN (j->>'weightBlockKg')::numeric END AS wblock,
    CASE WHEN jsonb_typeof(j->'weightMinKg') = 'number' THEN (j->>'weightMinKg')::numeric END AS wmin,
    CASE WHEN jsonb_typeof(j->'bodyFatBlockPts') = 'number' THEN (j->>'bodyFatBlockPts')::numeric END AS fat,
    CASE WHEN jsonb_typeof(j->'hrvDropPct') = 'number' THEN (j->>'hrvDropPct')::numeric END AS hrv,
    CASE WHEN jsonb_typeof(j->'throwCapRatio') = 'number' THEN (j->>'throwCapRatio')::numeric END AS tcap,
    CASE WHEN jsonb_typeof(j->'throwMinHours') = 'number' THEN (j->>'throwMinHours')::numeric END AS tgap,
    CASE WHEN jsonb_typeof(j->'sprintVolumeRatio') = 'number' THEN (j->>'sprintVolumeRatio')::numeric END AS scap,
    CASE WHEN jsonb_typeof(j->'jumpCapRatio') = 'number' THEN (j->>'jumpCapRatio')::numeric END AS jcap,
    CASE WHEN jsonb_typeof(j->'kmRampPct') = 'number' THEN (j->>'kmRampPct')::numeric END AS kmpct,
    CASE WHEN jsonb_typeof(j->'kmRampMinKm') = 'number' THEN (j->>'kmRampMinKm')::numeric END AS kmmin,
    CASE WHEN jsonb_typeof(j->'monotonyMax') = 'number' THEN (j->>'monotonyMax')::numeric END AS mono,
    CASE WHEN jsonb_typeof(j->'sleepTargetH') = 'number' THEN (j->>'sleepTargetH')::numeric END AS stgt,
    CASE WHEN jsonb_typeof(j->'sleepDebtMaxH') = 'number' THEN (j->>'sleepDebtMaxH')::numeric END AS sdebt,
    CASE WHEN jsonb_typeof(j->'videoMinPct') = 'number' THEN (j->>'videoMinPct')::numeric END AS video
  FROM p
),
r ("userId", key, kind, params) AS (
  SELECT "userId", 'pain-squeezePain', 'pain-check', jsonb_build_object('field', 'squeezePain', 'max', squeeze, 'repeat', true) FROM n
    WHERE squeeze IS NOT NULL AND squeeze <> 3 AND squeeze BETWEEN 0 AND 10 AND squeeze = trunc(squeeze)
  UNION ALL SELECT "userId", 'pain-heelPain', 'pain-check', jsonb_build_object('field', 'heelPain', 'max', heel, 'repeat', false) FROM n
    WHERE heel IS NOT NULL AND heel <> 3 AND heel BETWEEN 0 AND 10 AND heel = trunc(heel)
  UNION ALL SELECT "userId", 'feeling', 'feeling-pain', jsonb_build_object('max', feeling) FROM n
    WHERE feeling IS NOT NULL AND feeling <> 4 AND feeling BETWEEN 0 AND 10 AND feeling = trunc(feeling)
  UNION ALL SELECT "userId", 'weight-up', 'weight-gain', jsonb_build_object('kg', wgain) FROM n
    WHERE wgain IS NOT NULL AND wgain <> 0.5 AND wgain BETWEEN 0 AND 5
  UNION ALL SELECT "userId", 'weight-block', 'weight-change', jsonb_build_object('kg', wblock) FROM n
    WHERE wblock IS NOT NULL AND wblock <> 1 AND wblock BETWEEN 0 AND 10
  UNION ALL SELECT "userId", 'weight-min', 'weight-min', jsonb_build_object('kg', wmin) FROM n
    WHERE wmin IS NOT NULL AND wmin BETWEEN 30 AND 250
  UNION ALL SELECT "userId", 'fat', 'fat-change', jsonb_build_object('pts', fat) FROM n
    WHERE fat IS NOT NULL AND fat <> 3 AND fat BETWEEN 0 AND 20
  UNION ALL SELECT "userId", 'hrv', 'hrv-drop', jsonb_build_object('pct', hrv) FROM n
    WHERE hrv IS NOT NULL AND hrv <> 3 AND hrv BETWEEN 0 AND 30
  UNION ALL SELECT "userId", 'throw-cap', 'throw-cap', jsonb_build_object('ratio', tcap) FROM n
    WHERE tcap IS NOT NULL AND tcap <> 1.3 AND tcap BETWEEN 1 AND 3
  UNION ALL SELECT "userId", 'throw-gap', 'throw-gap', jsonb_build_object('hours', tgap) FROM n
    WHERE tgap IS NOT NULL AND tgap <> 48 AND tgap BETWEEN 0 AND 168 AND tgap = trunc(tgap)
  UNION ALL SELECT "userId", 'fast-cap', 'sprint-cap', jsonb_build_object('ratio', scap) FROM n
    WHERE scap IS NOT NULL AND scap <> 1.3 AND scap BETWEEN 1 AND 3
  UNION ALL SELECT "userId", 'jump-cap', 'jump-cap', jsonb_build_object('ratio', jcap) FROM n
    WHERE jcap IS NOT NULL AND jcap <> 1.3 AND jcap BETWEEN 1 AND 3
  UNION ALL SELECT "userId", 'km-ramp', 'km-ramp', jsonb_build_object('pct', COALESCE(kmpct, 10), 'minKm', COALESCE(kmmin, 5)) FROM n
    WHERE (COALESCE(kmpct, 10) <> 10 OR COALESCE(kmmin, 5) <> 5) AND COALESCE(kmpct, 10) BETWEEN 1 AND 100 AND COALESCE(kmmin, 5) BETWEEN 0 AND 100
  UNION ALL SELECT "userId", 'monotony', 'monotony', jsonb_build_object('max', mono) FROM n
    WHERE mono IS NOT NULL AND mono <> 2 AND mono BETWEEN 1 AND 5
  UNION ALL SELECT "userId", 'sleep-debt', 'sleep-debt', jsonb_build_object('targetH', COALESCE(stgt, 8), 'maxH', COALESCE(sdebt, 5)) FROM n
    WHERE (COALESCE(stgt, 8) <> 8 OR COALESCE(sdebt, 5) <> 5) AND COALESCE(stgt, 8) BETWEEN 5 AND 12 AND COALESCE(sdebt, 5) BETWEEN 1 AND 30
  UNION ALL SELECT "userId", 'video-e', 'video-check', jsonb_build_object('focus', 'elbow', 'pct', video) FROM n
    WHERE video IS NOT NULL AND video <> 50 AND video BETWEEN 0 AND 100
  UNION ALL SELECT "userId", 'video-h', 'video-check', jsonb_build_object('focus', 'head', 'pct', video) FROM n
    WHERE video IS NOT NULL AND video <> 50 AND video BETWEEN 0 AND 100
)
INSERT INTO "AthleteRule" ("id", "userId", "key", "kind", "enabled", "params", "createdAt", "updatedAt")
SELECT 'mig' || replace(gen_random_uuid()::text, '-', ''), "userId", key, kind, true, params, now(), now() FROM r
ON CONFLICT ("userId", "key") DO NOTHING;
