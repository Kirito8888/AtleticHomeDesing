import "server-only";

import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { moneySummary } from "@/lib/finance/balances";
import { detectSubscriptions } from "@/lib/finance/detect-subs";
import { forecast, HORIZONS } from "@/lib/finance/forecast";
import { netWorthSeries } from "@/lib/finance/net-worth";
import { savingsGoals } from "@/lib/finance/savings-service";
import { listAccounts } from "@/lib/finance/service";
import { listTrips } from "@/lib/finance/trips-service";
import { prisma } from "@/lib/prisma";

/** Saldo previsto: balance de hoy menos suscripciones activas, viajes con presupuesto y cuotas de club pendientes. Solo lectura. */
export async function financeForecast(userId: string, today: string) {
  const end = addDays(dateOnly(today), HORIZONS[HORIZONS.length - 1]);
  const [accounts, subs, trips, fees, goals] = await Promise.all([
    listAccounts(userId),
    prisma.subscription.findMany({ where: { userId, isActive: true, account: { isArchived: false } }, select: { name: true, amountCents: true, interval: true, nextChargeDate: true, autoPost: true } }),
    listTrips(userId),
    prisma.orgFee.findMany({ where: { member: { userId, status: "ACTIVE" }, status: "PENDING", currency: "EUR", dueDate: { lte: end } }, select: { concept: true, amountCents: true, dueDate: true, org: { select: { name: true } } } }),
    savingsGoals(userId),
  ]);
  const { netCents, money } = moneySummary(accounts);
  return {
    hasAccounts: money.length > 0,
    balanceCents: netCents,
    /** Reembolsos que aún deben: se dicen aparte porque no tienen fecha. */
    reimbursementCents: trips.reduce((a, t) => a + t.pendingCents, 0),
    ...forecast({
      balanceCents: netCents,
      today,
      subscriptions: subs.map((s) => ({ ...s, nextChargeDate: toIsoDay(s.nextChargeDate) })),
      trips,
      fees: fees.map((f) => ({ concept: `${f.org.name}: ${f.concept}`, amountCents: f.amountCents, dueDate: toIsoDay(f.dueDate) })),
      goals,
    }),
  };
}

/**
 * Patrimonio al cierre de cada mes (cuentas archivadas incluidas). El mes en curso llega hasta hoy.
 * El saldo inicial cuenta desde el primer movimiento de su cuenta: al importar un extracto anterior al alta,
 * esos meses saldrían en negativo y con un salto falso. El último cierre no cambia.
 */
export async function netWorthHistory(userId: string, today: string, months = 12) {
  const rows = await prisma.$queryRaw<Array<{ month: string; type: "ASSET" | "LIABILITY"; total: bigint }>>`
    SELECT to_char(x.day, 'YYYY-MM') AS month, x.type, SUM(x.cents)::bigint AS total
    FROM (
      SELECT a."type"::text AS type, p."amountCents" AS cents,
             CASE WHEN t."kind" = 'OPENING_BALANCE' THEN MIN(t."date") OVER (PARTITION BY a.id) ELSE t."date" END AS day
      FROM "Posting" p
      JOIN "FinancialTransaction" t ON t.id = p."transactionId"
      JOIN "FinancialAccount" a ON a.id = p."accountId"
      WHERE t."userId" = ${userId} AND a."type" IN ('ASSET', 'LIABILITY') AND t."date" <= ${dateOnly(today)}
    ) x
    GROUP BY 1, 2`;
  return netWorthSeries(rows.map((r) => ({ month: r.month, type: r.type, cents: Number(r.total) })), today.slice(0, 7), months);
}

/** Días de movimientos que se miran: lo justo para ver dos cobros anuales. */
const DETECT_DAYS = 800;

/** Pagos que se repiten y no están entre las suscripciones. Solo propone. */
export async function detectedSubscriptions(userId: string, today: string) {
  const [txs, subs, dismissed] = await Promise.all([
    prisma.financialTransaction.findMany({
      where: { userId, kind: "EXPENSE", subscriptionId: null, date: { gte: addDays(dateOnly(today), -DETECT_DAYS), lte: dateOnly(today) } },
      orderBy: { date: "desc" },
      take: 5000,
      select: { date: true, description: true, payee: true, postings: { select: { amountCents: true, categoryId: true, accountId: true, account: { select: { type: true, isArchived: true } } } } },
    }),
    prisma.subscription.findMany({ where: { userId }, select: { name: true, amountCents: true } }),
    prisma.subscriptionDismissal.findMany({ where: { userId }, select: { key: true } }),
  ]);
  return detectSubscriptions(
    txs.map((t) => {
      const money = t.postings.filter((p) => p.account.type === "ASSET" || p.account.type === "LIABILITY");
      const from = money.find((p) => p.amountCents < 0);
      return {
        date: toIsoDay(t.date),
        description: t.payee ? `${t.payee} ${t.description}` : t.description,
        amountCents: -money.reduce((a, p) => a + p.amountCents, 0),
        accountId: from && !from.account.isArchived ? from.accountId : null,
        categoryId: t.postings.find((p) => p.account.type === "EXPENSE")?.categoryId ?? null,
      };
    }),
    subs,
    dismissed.map((d) => d.key),
    today,
  );
}

export async function dismissDetected(userId: string, key: string) {
  await prisma.subscriptionDismissal.upsert({ where: { userId_key: { userId, key } }, create: { userId, key }, update: {} });
}
