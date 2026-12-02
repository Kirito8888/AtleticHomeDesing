# Migración técnica de v3.3.0 a v3.4

> **Estado: v3.4 en curso (sin cerrar).** Sirve desde v3.3.0; `update.sh` aplica las migraciones pendientes en orden.
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor; `dc` es `docker compose --env-file .env.production`.

**Migraciones (aditivas, sin borrados ni cambios de tipo):**
- `20271101080000_v3_4_features` (NC1–NC4): nutrientes ampliados, hora de la toma y alimentos de laboratorio (columnas y un índice único nuevos).
- `20271115080000_v3_4_nc10a` (NC10a): `RecoveryMetrics.leanMassKg` (Float, nullable), `RecoveryMetrics.bodyCompSource` (texto, nullable) y los valores `BODY_FAT_PCT` y `LEAN_MASS` del enum `HealthMetric`. **Va aparte** de la anterior por indicación expresa; no se edita. `EXPECTED_MIGRATION` de `doctor.sh` apunta a ella.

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
- `/recovery/women`: la disponibilidad energética dice si la masa libre de grasa sale del ISAK o es «aproximada (bioimpedancia)».

## 4. Volver atrás

Las columnas y valores nuevos no estorban a la versión anterior; para revertir, restaura la copia de `backups-pre-update/`.
