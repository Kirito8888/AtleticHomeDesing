# Migración técnica de v3.9.x a v3.10.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.10.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.9.x (la última migración es `20280301080000_v3_8_features`).
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor; `dc` es `docker compose --env-file .env.production`.

**Migración: ninguna.** AT12 (medir), AT13 (memo por petición y `zod` fuera del cliente), AT13b (proxy sin BD) y AT14 (deuda) no tocan el esquema ni añaden índices. `EXPECTED_MIGRATION` sigue en `20280301080000_v3_8_features`.
**Si vienes de v3.8.x o anterior** (no desplegaste v3.9 o v3.8): sigue antes `docs/migracion-v3-8-a-v3-9.md` (y `docs/migracion-v3-7-a-v3-8.md` si el servidor sigue en v3.7); `update.sh` aplica en orden lo que falte.

**Dependencias nuevas:** ninguna (solo `typescript-eslint` 8.71 → 8.76, de desarrollo: no entra en la imagen). **Variables nuevas:** ninguna. **`TERMS_VERSION` sin cambios** (`2026-12-14`).
**Rutas nuevas:** ninguna. `doctor.sh` no cambia sus listas.
**Fichero nuevo en el repo:** `prisma/closed-migrations.json` (huellas de las migraciones cerradas; solo lo leen los tests, no el servidor).
**Probado:** ver el PR (`e2e.sh all`, Semgrep, licencias, contraste). No probado en el servidor real.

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

- *Estado del servidor* sigue mostrando `20280301080000_v3_8_features` como última migración; `doctor.sh` sin ERROR (páginas privadas sin sesión → `/login`, API privadas → 401).
- **Revocación (AT13b):** entra en dos navegadores, pulsa «Cerrar todas las sesiones» en uno y recarga el otro: debe ir a `/login` sin bucle y sin enseñar datos. Con sesión válida, `/login` te lleva a «Hoy».
- «Hoy», `/training`, `/recovery` y `/nutrition` cargan igual que antes (nada visible cambia).

**Qué cambia en la práctica [Seguro]:** tras una revocación se pierde el `callbackUrl` (vuelves a «Hoy», no a la página donde estabas). Un token revocado sigue pasando el proxy, pero el layout de la app, las páginas y la API lo rechazan antes de leer datos.

## 4. Volver atrás

Sin cambios de esquema: basta con volver a la imagen de v3.9.
