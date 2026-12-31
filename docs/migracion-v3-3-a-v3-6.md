# Migración técnica de v3.3.0 a v3.6.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.6.0 cerrada (agrupa las versiones 3.4, 3.5 y 3.6).** Sirve desde v3.3.0 (o desde v3.2.0, que es lo que corre hoy el servidor: `update.sh` aplica en orden también `20271001080000_v3_3_features`); `update.sh` aplica las migraciones pendientes en orden.
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor; `dc` es `docker compose --env-file .env.production`.

**Migraciones (aditivas, sin borrados ni cambios de tipo):**
- `20271101080000_v3_4_features` (NC1–NC4): nutrientes ampliados, hora de la toma y alimentos de laboratorio (columnas y un índice único nuevos).
- `20271115080000_v3_4_nc10a` (NC10a): `RecoveryMetrics.leanMassKg` (Float, nullable), `RecoveryMetrics.bodyCompSource` (texto, nullable) y los valores `BODY_FAT_PCT` y `LEAN_MASS` del enum `HealthMetric`. **Va aparte** de la anterior por indicación expresa; no se edita. `EXPECTED_MIGRATION` de `doctor.sh` apunta a ella.

- `20271201080000_v3_5_features` (NC7–NC10): recurrentes, ayuno, objetivo de peso, biometría propia cifrada, series de Apple Salud y muestras de glucosa (tablas nuevas).
- `20280101080000_v3_6_features` (NC12–NC14): valor `NUTRITION` del enum `CoachScope`, compartir alimentos y recetas (`FoodShare`), menús de la profesional (`MealMenu`; `MealPlanEntry.recipeId` pasa a opcional y gana `foodId`, `grams`, `menuId`), `FoodProduct.allergens`, `AllergyProfile` y `ProClientNote` (las dos cifradas). `EXPECTED_MIGRATION` de `doctor.sh` apunta a ella.

**Dependencias nuevas:** ninguna. **Variables nuevas:** ninguna.
**Probado:** `snapshot.sh` + `test-migration.sh` (datos sintéticos conservados, esquema idéntico a `schema.prisma`). No probado en el servidor real.

## 1. Antes de actualizar

Copia de seguridad de la base (`update.sh` ya hace una en `backups-pre-update/`).

## 2. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- *Estado del servidor* muestra la migración `20271115080000_v3_4_nc10a` aplicada; `doctor.sh` sin ERROR.
- Con tu token de Apple, el Atajo de Salud admite `fatPct` y `leanMassKg` (mismo endpoint; prueba con «Probar envío» o `?dryRun=1`). Sin esos campos, todo sigue igual.
- `/nutrition/composition` → «% de grasa por fuente»: tras importar, la báscula aparece como línea de media de 7 días con su banda y el ISAK como puntos.
- `/nutrition/disponibilidad` (sin migración ni variables nuevas; `doctor.sh` la comprueba como página privada): con comida de 4 días y báscula o ISAK, sale la media. En Nutrición, «Lo que te queda hoy» y, en «Gasto», «Desplazamientos».
- Alergias (v3.6): `/nutrition/alergias` guarda tu lista cifrada; con un alimento de Open Food Facts que contenga ese alérgeno, al anotarlo sale el aviso (sin bloquear). Los productos ya guardados completan sus alérgenos al volver a consultarlos por código de barras o búsqueda; mientras tanto dicen «sin datos de alérgenos», nunca «sin alérgenos».
- Consentimientos: al subir `TERMS_VERSION` (`2026-12-07`) todas las cuentas vuelven a aceptar las condiciones. El permiso de nutrición de una profesional (`COACH_NUTRITION`) y el de alergias (`COACH_ALLERGIES`) los da cada atleta desde su vínculo o club y su página de alergias.
- `/recovery/women`: la disponibilidad energética dice si la masa libre de grasa sale del ISAK o es «aproximada (bioimpedancia)».

## 4. Volver atrás

Las tablas, columnas y valores nuevos no estorban a la versión anterior (salvo `recipeId` opcional en `MealPlanEntry`: filas con alimento suelto fallarían en el código antiguo); para revertir, restaura la copia de `backups-pre-update/`.

## Reparación v3.6.1

Si desplegaste a mitad de las versiones 3.5 o 3.6, aplica también `20280102080000_v3_6_1_repair` (`docker compose --env-file .env.production --profile tools run --rm migrate`). Es idempotente: crea solo lo que falte y en una base completa no hace nada. Haz antes una copia (`scripts/ops/backup-lifeos.sh`).

También `20280103080000_v3_6_2_repair` (columnas de `FoodProduct` de NC1B si desplegaste `v3_4` a mitad). Misma regla: idempotente y con copia previa.
