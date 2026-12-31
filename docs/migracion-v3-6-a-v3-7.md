# Migración técnica de v3.6.x a v3.7.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.7.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.6.x (la última migración desplegada es `20280103080000_v3_6_2_repair`).
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor; `dc` es `docker compose --env-file .env.production`.

**Migración (aditiva, sin borrados ni cambios de tipo):** `20280201080000_v3_7_features` (AT1a–AT4):
- Tabla `AthleteRule` (reglas de aviso por usuaria; `userId` + `key` única) y enum `ThrowKind`.
- `TechnicalAttempt.kind` e `implementWeightG` (opcionales) y `TechnicalSession.quickCounts` (Json, opcional).
- Conversión de datos idempotente (`prisma/data-migrations/20280201080000_v3_7_features.sql`): los umbrales de `prefs` distintos del valor por defecto antiguo pasan a reglas **activas**; el resto no se crea. `ON CONFLICT DO NOTHING`: repetirla no duplica ni pisa.

**Dependencias nuevas:** ninguna. **Variables nuevas:** ninguna. `TERMS_VERSION` no cambia.
**Probado:** cadena completa sobre BD vacía (`prisma migrate deploy` + diff con `schema.prisma` vacío) y `snapshot.sh --before 20280201080000_v3_7_features` + `test-migration.sh` (datos sintéticos conservados, esquema idéntico). No probado en el servidor real.

## 1. Antes de actualizar

Copia de seguridad de la base (`update.sh` ya hace una en `backups-pre-update/`). Si desplegaste a mano una versión intermedia de v3.7, avisa antes: una migración ya desplegada no se amplía y habría que repararla con una migración nueva.

## 2. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- *Estado del servidor* muestra `20280201080000_v3_7_features` aplicada; `doctor.sh` sin ERROR (comprueba `/settings/reglas` y `/api/settings/rules*`).
- `/settings/reglas`: si tenías umbrales cambiados a mano aparecen como reglas activas; si no, la lista está vacía y no hay avisos (es lo esperado).
- En «Hoy» sale una vez el aviso «Tus avisos ahora son reglas».
- Exportar e importar el JSON de reglas devuelve «sin cambios».
- Protocolo de lesión: la fase actual no cambia sola; la propuesta sale como borrador hasta «Aceptar».

## 4. Volver atrás

La tabla, el enum y las columnas nuevas no estorban a la versión anterior (que ignora `AthleteRule` y vuelve a leer los umbrales de `prefs`, que se conservan). Para revertir, restaura la copia de `backups-pre-update/`.
