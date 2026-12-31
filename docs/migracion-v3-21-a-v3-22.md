# Migración técnica de v3.21.0 a v3.22.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20290101080000_v3_22_features`. Solo añade el tipo `TaskRepeat` y cuatro columnas a `Task` (`repeatUnit`, `repeatEvery`, `repeatAnchorDay`, `repeatNextId`). No cambia ninguna tarea guardada. Sin variables nuevas; una página nueva (`/recovery/habits`). Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

Después, en el móvil: cierra y abre la app instalada (para que coja el nuevo trabajador de servicio) y, en Recuperación → «Esta noche», pon tu hora de levantarte.

**Volver atrás:** v3.21 funciona con las columnas nuevas, pero las ignora: las tareas dejan de repetirse mientras tanto.
