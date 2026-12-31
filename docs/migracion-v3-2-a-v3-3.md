# Migración técnica de v3.2.0 a v3.3.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: cerrada (v3.3.0, 01/12/2026).** Sirve desde v3.2.0 (el servidor actual); `update.sh` aplica las migraciones pendientes en orden.
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor; `dc` es `docker compose --env-file .env.production`.

> **Antes de nada:** las fichas «sin cuenta» ya funcionan, pero **todavía no se pueden exportar ni borrar enteras** (Bloque E11, versión siguiente). No cargues datos reales de atletas sin cuenta hasta entonces. Si ya lo hiciste, anótalo: habrá que atender a mano cualquier petición de acceso o borrado.

**Migración (aditiva, sin borrados ni cambios de tipo):**
- `20271001080000_v3_3_features`: columna `User.managedById` (nullable, `onDelete: Restrict`, con índice) y tabla `ManagedAthlete` (única por `userId`; alias, año o categoría, disciplina, grupo, notas, `archivedAt`).

**Dependencias nuevas:** ninguna de aplicación (`cross-spawn` 7.1.2 es una actualización de una dependencia transitiva en el `package-lock.json`). **Variables nuevas:** ninguna.
**Probado:** `snapshot.sh --before 20271001080000_v3_3_features` + `test-migration.sh` (datos sintéticos conservados, esquema idéntico a `schema.prisma`). No probado en el servidor real.

## 1. Antes de actualizar

Copia de seguridad de la base (`update.sh` ya hace una en `backups-pre-update/`; comprueba que hay hueco en disco).

## 2. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- *Estado del servidor* muestra 3.3.0, `/api/health` ok y la migración `20271001080000_v3_3_features` aplicada.
- `doctor.sh` sin ERROR. Esperado sin sesión: `/api/coach/athletes`, `/api/nutrition/energy` y `/api/nutrition/day-plan` en 401; `/api/nutrition/energy/calibration` (solo POST) en 405; `/coach/athletes` redirige a `/login`.
- Como entrenadora: «Mis atletas» abre `/coach/athletes`; crear una ficha de prueba con un alias inventado, verla en la lista y archivarla.
- Nutrición → «Gasto»: aparece el basal (o dice qué dato falta) y «Plan por días» se abre sin activar nada más.

## 4. Marcha atrás

La migración es aditiva: volver a la imagen anterior con `update.sh` no la deshace; la columna y la tabla quedan sin uso y las fichas dejan de verse. Para devolver la base exacta, restaurar la copia previa.
