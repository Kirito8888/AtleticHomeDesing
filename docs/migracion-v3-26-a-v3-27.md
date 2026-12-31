# Migración técnica de v3.26.0 a v3.27.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20290601080000_v3_27_features`. Solo añade: las tablas `RunUp` y `RunUpCheck` y la columna `Trip.travel`. No cambia ningún dato guardado. Sin variables ni dependencias nuevas. Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

**Condiciones:** `TERMS_VERSION` no cambia.

**Volver atrás:** v3.26 funciona con las tablas y la columna nuevas y las ignora.
