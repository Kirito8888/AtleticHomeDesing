# Migración técnica de v3.14.0 a v3.15.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.15.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.14.0; desde una anterior, lee también las guías intermedias.

**Sin migración de base de datos ni variables nuevas.** Última migración: `20280601080000_v3_13_features`.
**`TERMS_VERSION` sube a `2026-12-27`:** todas las cuentas, ADMIN incluida, vuelven a aceptar las condiciones al entrar.

## 1. Lo que cambia nada más actualizar

- **El consentimiento de salud anterior deja de valer**, porque la app lo anotaba sola. Se pide en la pantalla de condiciones (casilla opcional) o al ir a guardar el primer dato de salud.
- **Hasta que cada persona lo dé, no se guarda salud nueva:** recuperación, lesiones, dolor, ciclo, alergias… Lo que ya había sigue ahí y se puede ver, exportar y borrar.
- **El Atajo de Apple Salud recibe un error 403 hasta entonces.** Entra en la app y acepta el mismo día. Los envíos de esos días se recuperan con el `export.xml` o repitiendo el Atajo.

## 2. Actualizar

```bash
./scripts/update.sh
bash scripts/ops/doctor.sh --all
```

## 3. Comprobar

- Al entrar sale la pantalla de condiciones con el apartado «Datos de salud (opcional)».
- `/legal/aviso` y `/legal/fichas` enseñan tus datos. Si no salen, rellena `LEGAL_NAME`, `LEGAL_NIF`, `LEGAL_ADDRESS` y `LEGAL_EMAIL` en `.env.production`.

## 4. Volver atrás

La versión anterior funciona sin cambios. Lo que alguien haya borrado al retirar su consentimiento solo está en las copias de seguridad.
