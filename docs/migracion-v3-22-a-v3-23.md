# Migración técnica de v3.22.0 a v3.23.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

**Con migración:** `20290201080000_v3_23_features`. Añade las tablas `SavingsGoal`, `SavingsEntry`, `SubscriptionDismissal`, `SplitGroup`, `SplitMember`, `SplitExpense` y `SplitShare`, el tipo `SplitKind` y tres índices (`FinancialTransaction.tripId`, `FinancialTransaction.subscriptionId`, `Subscription.accountId`). No cambia ningún dato guardado. Sin variables nuevas. Desde una versión anterior se puede saltar directamente: `update.sh` aplica las migraciones que falten.

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

**`TERMS_VERSION` pasa a `2026-12-31`:** cada persona acepta de nuevo las condiciones al entrar. El consentimiento de salud no cambia.

**Volver atrás:** v3.22 funciona con las tablas nuevas, pero no las enseña ni las incluye en la exportación de la cuenta. Las suscripciones aceptadas desde un extracto siguen ahí.
