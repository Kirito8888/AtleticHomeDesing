# Migración técnica de v3.12.0 a v3.13.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.13.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.12.0 (última migración `20280501080000_v3_12_features`); desde una anterior, lee también las guías intermedias.
> Marcadores: `<RUTA_DE_LA_APP>` es el directorio del repositorio en el servidor.

**Migración (aditiva, sin borrados ni cambios de tipo):** `20280601080000_v3_13_features` crea la tabla `ManagedClaim` (enlace para reclamar una ficha; solo el hash del token) y añade a `ManagedFee` la columna opcional `claimedAlias`.

**Dependencias nuevas:** ninguna. **Variables nuevas:** ninguna.
**`TERMS_VERSION` sube a `2026-12-26`** (reclamar una ficha: qué hereda la atleta y qué conserva la entrenadora): **todas las cuentas, ADMIN incluida, verán la pantalla de aceptación al entrar.** Hasta aceptar, los envíos automáticos con token pueden dar error.

## 1. Antes de actualizar

Copia de seguridad de la base (`update.sh` ya hace una en `backups-pre-update/`). **No despliegues una versión intermedia de v3.13:** una migración ya aplicada no se amplía.

## 2. Actualizar

```bash
cd <RUTA_DE_LA_APP>
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- *Estado del servidor* muestra `20280601080000_v3_13_features` aplicada; `doctor.sh` sin ERROR (comprueba también `/reclamar`).
- `AUTH_URL` se abre desde fuera de tu red: con ella se construye el enlace.
- En una ficha de prueba: «Pasar a tener cuenta» crea el enlace; ábrelo en una ventana privada.

## 4. Qué cambia para quien ya la usa

- **Con el registro cerrado, una entrenadora puede dar de alta cuentas**, pero solo la de cada ficha suya, una vez y con rol de atleta. Hasta ahora solo invitaba la administración.
- Al reclamarse, la ficha desaparece de «Mis atletas» como ficha y vuelve como atleta con cuenta, con los permisos que ella dé.

## 5. Volver atrás

La imagen v3.12 funciona con el esquema nuevo. Las cuentas ya creadas siguen siendo cuentas; en v3.12, las cuotas de fichas reclamadas salen en el resumen como «Ficha» y no se pueden cambiar hasta volver a v3.13. Los enlaces pendientes dejan de abrirse.
