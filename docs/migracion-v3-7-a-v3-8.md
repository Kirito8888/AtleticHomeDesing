# Migración técnica de v3.7.x a v3.8.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.8.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.7.x (la última migración desplegada es `20280201080000_v3_7_features`).
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor; `dc` es `docker compose --env-file .env.production`.

**Migración (aditiva, sin borrados ni cambios de tipo):** `20280301080000_v3_8_features` (AT5–AT8):
- Enum `SessionPainMoment` y tablas `BodyZone`, `MorningSymptom`, `MorningCheck` (control de la mañana, cifradas), `SessionPain` (dolor por sesión, cifrado) y `ProgressPhoto` (fotos de progreso; el fichero va cifrado en `progress/`).
- `TrainingSession.closedAt` (opcional) y `BodyMeasure.sealed` (opcional); `BodyMeasure.data` pasa a admitir null (`DROP NOT NULL`, repuesto en `prisma/data-migrations/20280301080000_v3_8_features.sql`, idempotente).
- Las medidas antiguas en claro se cifran solas (`sealLegacyBodyMeasures`, idempotente) al abrir el domingo y en cada pasada del planificador; después `data` queda en null.

**Dependencias nuevas:** ninguna. **Variables nuevas:** ninguna (hace falta la clave de cifrado de salud ya existente).
**`TERMS_VERSION` sube a `2026-12-14`** (zonas, dolor de sesión, medidas y fotos): todas las cuentas, ADMIN incluida, verán la pantalla de condiciones al entrar. La política de privacidad y el texto de `COACH_RECOVERY` están actualizados.
**Probado:** ver el PR (cadena completa sobre BD vacía, `snapshot.sh --before 20280301080000_v3_8_features` + `test-migration.sh`, `e2e.sh all`). No probado en el servidor real.

## 1. Antes de actualizar

Copia de seguridad de la base (`update.sh` ya hace una en `backups-pre-update/`). **Si desplegaste a mano una versión intermedia de v3.8, avisa antes:** una migración ya desplegada no se amplía y habría que repararla con una migración nueva con `IF NOT EXISTS`.

## 2. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- *Estado del servidor* muestra `20280301080000_v3_8_features` aplicada; `doctor.sh` sin ERROR (comprueba `/recovery/manana`, `/recovery/domingo` y las rutas nuevas).
- Al entrar se piden de nuevo las condiciones.
- `/recovery/manana`: sin zonas ni síntomas propios no se pregunta nada (es lo esperado).
- Cerrar una sesión en `/training/<id>/cerrar`: el dolor llega vacío.
- `/recovery/domingo`: si había medidas anteriores aparecen y, en la base, `BodyMeasure.data` queda en null.

## 4. Volver atrás

Las tablas y columnas nuevas no estorban a v3.7. **Salvedad:** las medidas ya cifradas (`sealed`) no las lee v3.7 (esperaba `data`); para volver atrás con medidas intactas, restaura la copia de `backups-pre-update/`.
