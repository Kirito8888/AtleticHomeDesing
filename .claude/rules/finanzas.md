---
paths:
  - "src/lib/finance/**"
  - "src/components/finance/**"
  - "src/app/**/finance/**"
---

# Finanzas

- **Nada escribe en las cuentas sin que la usuaria lo acepte.** Metas de ahorro, saldo previsto, propuestas de suscripción y gastos compartidos no crean asientos (`Posting`); lo vigilan `v323.int.test.ts` y `e2e:finanzas`.
- **Metas (`savings*.ts`):** la cuota cuenta el mes en curso y el de la fecha, y se calcula con lo ahorrado antes de este mes, para que no cambie al apuntar la aportación. Los apuntes se cambian con candado sobre la meta y nunca la dejan en negativo.
- **Saldo previsto (`forecast*.ts`):** balance de hoy menos suscripciones activas, viajes (presupuesto sin gastar, el día de la ida) y cuotas de club pendientes. **No adivina ingresos ni gasto diario** y la pantalla lo dice. Una suscripción sin apunte automático no avanza su `nextChargeDate`: usar `effectiveNextCharge`, nunca la fecha guardada.
- **Patrimonio (`net-worth.ts`):** el saldo inicial cuenta desde el primer movimiento de su cuenta (si no, un extracto anterior al alta daría meses en negativo). Antes del primer dato no hay serie, no es 0.
- **Suscripciones detectadas (`detect-subs.ts`):** solo propone. Al aceptar va con `autoPost: false`, porque el cobro ya llega con el extracto y se duplicaría. Aceptada o descartada se guarda en `SubscriptionDismissal` y no vuelve.
- **Gastos compartidos (`split*.ts`):** las personas son nombres escritos por la dueña, sin cuenta ni aviso; un pago es un `SplitExpense` de tipo `SETTLEMENT`. Sin cobros ni enlaces. Los saldos suman siempre 0.
- La IA no puede importar ninguno de estos módulos (`FORBIDDEN` en `src/test/architecture.ts`).
