# Migración técnica de v3.20.0 a v3.21.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20281201080000_v3_21_features`. Solo añade el tipo `StrengthSetType` y cuatro columnas vacías a `StrengthSet` (`setType`, `clusterReps`, `clusterRestSec`, `groupKey`). No cambia ninguna serie guardada. Sin variables ni rutas nuevas. Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

Después, en una sesión de fuerza nueva, abre «Calentamiento, superserie y discos» y guarda tu barra y tus discos. Hasta entonces la calculadora no sale.

**Volver atrás:** v3.20 funciona con las columnas nuevas, pero no las lee. Si editas allí una sesión con superseries o tipos de serie, los pierde.
