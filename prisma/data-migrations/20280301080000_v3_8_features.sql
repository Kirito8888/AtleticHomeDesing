-- v3.8 AT7a · `BodyMeasure.data` (perímetros y pliegues en claro) pasa a opcional: el servidor la cifra en `sealed`
-- y la deja en null (`sealLegacyBodyMeasures`, idempotente). `snapshot.sh --before` no puede deshacer un DROP NOT NULL,
-- así que se repone aquí en cada regeneración (idempotente).
ALTER TABLE "BodyMeasure" ALTER COLUMN "data" DROP NOT NULL;
