# Migración técnica de v3.8.x a v3.9.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.9.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.8.x (la última migración es `20280301080000_v3_8_features`).
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor; `dc` es `docker compose --env-file .env.production`.

**Migración: ninguna.** AT9 (plan en JSON), AT10 (exportar la semana) y AT11 (condiciones para competir) caben en el esquema de v3.8: `PlanMeso.version` ya existía y las condiciones son reglas de `AthleteRule` (v3.7). `EXPECTED_MIGRATION` sigue en `20280301080000_v3_8_features`.
**Si vienes de v3.7.x** (no desplegaste v3.8): sigue antes `docs/migracion-v3-7-a-v3-8.md`; `update.sh` aplica la migración de v3.8 y sube `TERMS_VERSION`.

**Dependencias nuevas:** ninguna. **Variables nuevas:** ninguna. **`TERMS_VERSION` sin cambios** (`2026-12-14`).
**Rutas nuevas** (ya en `doctor.sh`): `GET /api/training/week/export` (privada, GET → 401 sin sesión). La importación JSON usa la subida de plan de siempre.
**Probado:** ver el PR (`e2e.sh all`, Semgrep, licencias). No probado en el servidor real.

## 1. Antes de actualizar

Copia de seguridad de la base (`update.sh` ya hace una en `backups-pre-update/`).

## 2. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- *Estado del servidor* sigue mostrando `20280301080000_v3_8_features` como última migración; `doctor.sh` sin ERROR.
- `/training` → «Exportar la semana»: descarga markdown y JSON; sin marcar salud, no sale dolor ni medidas.
- Subir un JSON de ejemplo (`docs/formato-plan-json.md`) enseña la vista previa y no cambia nada hasta aceptar.
- «Hoy»: sin reglas `compete-*` no sale ninguna tarjeta de competición (es lo esperado).

## 4. Volver atrás

Sin cambios de esquema: basta con volver a la imagen de v3.8. Los planes importados desde JSON quedan como cualquier otro plan.
