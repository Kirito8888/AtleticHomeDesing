# Migración técnica de v3.24.0 a v3.25.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20290401080000_v3_25_features`. Solo añade la tabla `PantryItem` (despensa). No cambia ningún dato guardado. Sin variables nuevas. Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

**Condiciones:** `TERMS_VERSION` pasa a `2027-01-01`; cada cuenta las acepta al entrar.

**IA:** «Describir una comida» usa la IA que tengas configurada (con `LOCAL_AI_ONLY=true`, solo la local) y sin ella lee el texto la propia app. «Receta desde una foto» usa solo la IA local y necesita un modelo que entienda imágenes.

**Volver atrás:** v3.24 funciona con la tabla nueva y la ignora.
