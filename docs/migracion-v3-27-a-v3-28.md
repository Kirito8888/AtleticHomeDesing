# Migración técnica de v3.27.0 a v3.28.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20290701080000_v3_28_features`. Solo añade las tablas `ThrowVideoShare` y `ThrowVideoComment`. No cambia ningún dato guardado y ningún vídeo queda compartido. Sin variables ni dependencias nuevas. Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

**Condiciones:** `TERMS_VERSION` = `2027-01-03`. Al entrar, cada persona vuelve a aceptarlas.

**Volver atrás:** v3.27 funciona con las tablas nuevas y las ignora; mientras tanto nadie ve los vídeos compartidos.
