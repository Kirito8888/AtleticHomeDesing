# Migración técnica de v3.10.x a v3.11.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.11.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.8.0 o posterior (la última migración desplegada es `20280301080000_v3_8_features`; v3.9 y v3.10 no tienen).
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor; `dc` es `docker compose --env-file .env.production`.

**Migración (aditiva, sin borrados ni cambios de tipo):** `20280401080000_v3_11_features` crea la tabla `PlanShare` (enlaces de solo lectura al plan de una ficha: hash del token, caducidad y fecha) con sus índices y su clave ajena a `User` (en cascada). No toca ninguna tabla existente.

**Dependencias nuevas:** ninguna. **Variables nuevas:** ninguna. **`TERMS_VERSION` sin cambios.**
**Probado:** cadena completa sobre BD vacía (diff vacío), `test-migration.sh` sobre copia con datos sintéticos y E2E. No probado en el servidor real.

## 1. Antes de actualizar

Copia de seguridad de la base (`update.sh` ya hace una en `backups-pre-update/`). **No despliegues una versión intermedia de v3.11:** una migración ya aplicada no se amplía.

## 2. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- *Estado del servidor* muestra `20280401080000_v3_11_features` aplicada; `doctor.sh` sin ERROR y con «Enlaces públicos con token: uno inventado → 404».
- `/coach/athletes` → una ficha → «Entregar a la atleta»: el PDF se descarga (necesita Chromium en la imagen, como el informe de nutrición; si falta, «Abrir para imprimir» sigue funcionando).
- Crea un enlace, ábrelo en una ventana privada y revócalo: debe dar 404.
- El enlace se construye con `AUTH_URL`: **si la atleta no puede llegar a ese dominio desde fuera de tu red, el enlace no le servirá.** El PDF sí.

## 4. Qué cambia para quien ya la usa

- Una entrenadora con fichas no puede eliminar su cuenta hasta borrarlas (respuesta 409 con el número).
- En una ficha, los días con borrador dejan de contar como «plan activo».

## 5. Volver atrás

La tabla nueva no estorba a v3.10: la imagen anterior funciona con el esquema nuevo. Los enlaces creados dejan de abrirse hasta volver a v3.11.
