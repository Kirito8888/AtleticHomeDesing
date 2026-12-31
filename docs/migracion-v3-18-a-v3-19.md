# Migración técnica de v3.18.x a v3.19.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.19.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.18.x; desde una anterior, lee también las guías intermedias.

**Con migración:** `20281001080000_v3_19_features` (solo añade la tabla `BackupCloudLink` y dos tipos de evento). **Variables nuevas, opcionales:** `GOOGLE_DRIVE_CLIENT_ID` y `GOOGLE_DRIVE_CLIENT_SECRET`. Sin dependencias ni cambios de condiciones.

## 1. Actualizar

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

## 2. Conectar Google Drive

Desde la v3.20 se hace entero en *Administración → Copias de seguridad*, sin tocar `.env.production`. Lo que más se olvida es **publicar la aplicación** en Google: «En pruebas», el permiso caduca a los 7 días.

## 3. Comprobarlo

1. Unos minutos después de conectar, recarga *Administración*: debe decir «Copia más nueva en Drive» con la fecha de la última.
2. En Drive, la carpeta «Atlenza · copias cifradas» tiene los ficheros `.age`.
3. **Baja uno de Drive a tu ordenador y ábrelo con tu clave privada** (`docs/servidor-backups.md`). Hasta que no lo hagas, no sabes si la copia sirve.
4. Pasados 8 días, mira que sigue subiendo.

## 4. Volver atrás

La versión anterior funciona con la tabla nueva, pero deja de subir copias. Lo que hay en Drive se queda.
