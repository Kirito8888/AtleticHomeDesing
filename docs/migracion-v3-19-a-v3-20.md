# Migración técnica de v3.19.0 a v3.20.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.20.0 cerrada (propuesta; el número lo decide la usuaria).** Desde v3.18.x se puede saltar directamente aquí: `update.sh` aplica las dos migraciones.

**Con migración:** `20281101080000_v3_20_features` (solo añade la tabla `BackupCloudClient` y un tipo de evento). Sin variables nuevas: `GOOGLE_DRIVE_CLIENT_ID` y `GOOGLE_DRIVE_CLIENT_SECRET` dejan de usarse.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

Después, en *Administración → Copias de seguridad*, sigue los pasos de la tarjeta «Subirlas solas a Google Drive». Para comprobar que las copias sirven: `docs/migracion-v3-18-a-v3-19.md` § 3.

**Volver atrás:** v3.19 funciona con la tabla nueva, pero vuelve a leer las claves de las variables de entorno.
