# Migración técnica de v3.11.0 a v3.12.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.12.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.11.0 (última migración `20280401080000_v3_11_features`); desde una anterior, lee también las guías intermedias.
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor.

**Migración (aditiva, sin borrados ni cambios de tipo):** `20280501080000_v3_12_features` crea la tabla `ManagedFee` (cuotas de las fichas sin cuenta) con dos índices y dos claves ajenas a `User` (en cascada). No toca ninguna tabla existente.

**Dependencias nuevas:** ninguna. **Variables nuevas:** ninguna. **`TERMS_VERSION` sin cambios.**
**Probado:** cadena completa sobre BD vacía (diff vacío), `test-migration.sh` sobre copia con datos sintéticos y E2E. No probado en el servidor real.

## 1. Antes de actualizar

Copia de seguridad de la base (`update.sh` ya hace una en `backups-pre-update/`). **No despliegues una versión intermedia de v3.12:** una migración ya aplicada no se amplía.

## 2. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- *Estado del servidor* muestra `20280501080000_v3_12_features` aplicada; `doctor.sh` sin ERROR.
- `/coach/athletes`: sale «Para revisar» y el botón «Cuotas» (con alguna ficha).
- Una ficha con sesiones planificadas de los últimos 14 días: sale «Por anotar».

## 4. Qué cambia para quien ya la usa

- **Comparativa de `/coach`:** una sesión marcada «no hecha» cuenta ahora en contra del cumplimiento, como en la página del plan. Antes se excluía del cálculo, así que el porcentaje de una atleta que se salta sesiones **bajará** sin que haya cambiado nada en sus datos.
- «Aviso de fichas sin registro» nace apagado: no avisa hasta que pongas los días.
- Al borrar una ficha se borran sus cuotas; los ingresos que aceptaste en Finanzas se quedan.

## 5. Volver atrás

La tabla nueva no estorba a v3.11: la imagen anterior funciona con el esquema nuevo. Las cuotas dejan de verse hasta volver a v3.12; los ingresos ya aceptados siguen en Finanzas.
