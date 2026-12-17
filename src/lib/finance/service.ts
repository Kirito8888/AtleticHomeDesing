import "server-only";
import { z } from "zod";

import type { FinancialAccountType } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";
import {
  assertBalanced,
  budgetState,
  buildSimplePostings,
  LedgerError,
  nextOccurrence,
  periodWindow,
  type PostingInput,
} from "@/lib/finance/ledger";
import { archivedMessage, assertTransferShape, LinesChangedError, planLineEdit, type LineInput } from "@/lib/finance/edit-lines";
import { prisma } from "@/lib/prisma";
import { sportBalance, sportReport } from "@/lib/finance/sport";
import { FREQUENT_WINDOW_DAYS, topCategories } from "@/lib/finance/top-categories";

const DEFAULT_ACCOUNTS: Array<{ name: string; type: FinancialAccountType }> = [
  { name: "Gastos", type: "EXPENSE" },
  { name: "Ingresos", type: "INCOME" },
  { name: "Saldo inicial", type: "EQUITY" },
];

/** Cuentas de contrapartida por defecto, creadas la primera vez que se usan. */
export async function ensureDefaultAccounts(userId: string) {
  const existing = await prisma.financialAccount.findMany({
    where: { userId, name: { in: DEFAULT_ACCOUNTS.map((a) => a.name) } },
  });
  const missing = DEFAULT_ACCOUNTS.filter((d) => !existing.some((e) => e.name === d.name));
  if (missing.length) {
    await prisma.financialAccount.createMany({ data: missing.map((m) => ({ ...m, userId })), skipDuplicates: true });
  }
  const all = await prisma.financialAccount.findMany({ where: { userId, name: { in: DEFAULT_ACCOUNTS.map((a) => a.name) } } });
  const byType = (t: FinancialAccountType) => all.find((a) => a.type === t)!;
  return { expense: byType("EXPENSE"), income: byType("INCOME"), equity: byType("EQUITY") };
}

/** Cuentas con saldo. ASSET: positivo = dinero disponible; LIABILITY: negativo = deuda. */
export async function listAccounts(userId: string) {
  await ensureDefaultAccounts(userId);
  const [accounts, sums] = await Promise.all([
    prisma.financialAccount.findMany({ where: { userId }, orderBy: [{ type: "asc" }, { name: "asc" }] }),
    prisma.posting.groupBy({ by: ["accountId"], where: { account: { userId } }, _sum: { amountCents: true } }),
  ]);
  const balance = new Map(sums.map((s) => [s.accountId, s._sum.amountCents ?? 0]));
  return accounts.map((a) => ({ ...a, balanceCents: balance.get(a.id) ?? 0 }));
}

const BASIC_CATEGORIES: Array<{ name: string; kind: "EXPENSE" | "INCOME" }> = [
  { name: "Comida", kind: "EXPENSE" },
  { name: "Transporte", kind: "EXPENSE" },
  { name: "Deporte", kind: "EXPENSE" },
  { name: "Casa", kind: "EXPENSE" },
  { name: "Ocio", kind: "EXPENSE" },
  { name: "Otros", kind: "EXPENSE" },
  { name: "Nómina", kind: "INCOME" },
  { name: "Becas y premios", kind: "INCOME" },
  { name: "Otros ingresos", kind: "INCOME" },
];

/** Categorías básicas, solo si la persona aún no tiene ninguna. */
export async function ensureBasicCategories(userId: string) {
  if (await prisma.financialCategory.count({ where: { userId } })) return;
  await prisma.financialCategory.createMany({ data: BASIC_CATEGORIES.map((c) => ({ ...c, userId })), skipDuplicates: true });
}

/** Cuenta nueva; con saldo inicial distinto de 0 registra el asiento contra «Saldo inicial». */
export async function createAccount(
  userId: string,
  input: { name: string; type: FinancialAccountType; institution?: string | null; openingBalanceCents?: number },
) {
  const { openingBalanceCents, ...data } = input;
  const account = await prisma.financialAccount.create({ data: { ...data, userId } });
  if (openingBalanceCents) {
    const { equity } = await ensureDefaultAccounts(userId);
    await createTransaction(userId, {
      mode: "split",
      kind: "OPENING_BALANCE",
      date: toIsoDay(today()),
      description: `Saldo inicial ${account.name}`,
      postings: [
        { accountId: account.id, amountCents: openingBalanceCents },
        { accountId: equity.id, amountCents: -openingBalanceCents },
      ],
    });
  }
  return account;
}

const cents = z.number().int().positive().max(1_000_000_000);

/** Gasto deportivo (material, viajes de competición, licencias) y competición asociada. */
const sportFields = { sport: z.boolean().optional(), eventId: z.string().max(40).nullish() };
export const sportTagSchema = z.object(sportFields);

/** La competición debe ser del usuario. */
export async function assertOwnEvent(userId: string, eventId: string | null | undefined) {
  if (eventId && !(await prisma.calendarEvent.count({ where: { id: eventId, userId } }))) throw new ApiError(400, "La competición no existe o no es tuya");
}

export const createTransactionSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("simple"),
    kind: z.enum(["EXPENSE", "INCOME", "TRANSFER"]),
    date: isoDate,
    description: z.string().trim().min(1).max(300),
    payee: z.string().max(200).nullish(),
    amountCents: cents,
    moneyAccountId: z.string(),
    /** Opcional en gastos/ingresos (por defecto "Gastos"/"Ingresos"); obligatoria en transferencias. */
    counterAccountId: z.string().optional(),
    categoryId: z.string().nullish(),
    ...sportFields,
  }),
  z.object({
    mode: z.literal("split"),
    kind: z.enum(["INCOME", "EXPENSE", "TRANSFER", "OPENING_BALANCE", "ADJUSTMENT"]),
    date: isoDate,
    description: z.string().trim().min(1).max(300),
    payee: z.string().max(200).nullish(),
    postings: z
      .array(
        z.object({
          accountId: z.string(),
          amountCents: z.number().int(),
          categoryId: z.string().nullish(),
          memo: z.string().max(200).nullish(),
        }),
      )
      .min(2)
      .max(50),
    ...sportFields,
  }),
]);

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

async function assertOwnership(userId: string, postings: PostingInput[]) {
  const accountIds = [...new Set(postings.map((p) => p.accountId))];
  const categoryIds = [...new Set(postings.flatMap((p) => (p.categoryId ? [p.categoryId] : [])))];
  const [accounts, categories] = await Promise.all([
    prisma.financialAccount.count({ where: { userId, id: { in: accountIds } } }),
    prisma.financialCategory.count({ where: { userId, id: { in: categoryIds } } }),
  ]);
  if (accounts !== accountIds.length) throw new ApiError(400, "Alguna cuenta no existe o no es tuya");
  if (categories !== categoryIds.length) throw new ApiError(400, "Alguna categoría no existe o no es tuya");
}

type Db = Pick<typeof prisma, "financialAccount">;

/** 409 si alguna de las cuentas está archivada: en ellas no se anota ni se edita nada (C4). */
export async function assertActiveAccounts(userId: string, accountIds: string[], db: Db = prisma) {
  const archived = await db.financialAccount.findFirst({ where: { userId, id: { in: accountIds }, isArchived: true }, select: { name: true } });
  if (archived) throw new ApiError(409, archivedMessage(archived.name));
}

export async function createTransaction(
  userId: string,
  input: CreateTransactionInput,
  extra: { subscriptionId?: string; importHash?: string } = {},
) {
  let postings: PostingInput[];
  try {
    if (input.mode === "simple") {
      let counter = input.counterAccountId;
      if (!counter) {
        if (input.kind === "TRANSFER") throw new ApiError(400, "Una transferencia necesita cuenta destino");
        const defaults = await ensureDefaultAccounts(userId);
        counter = input.kind === "EXPENSE" ? defaults.expense.id : defaults.income.id;
      }
      postings = buildSimplePostings({
        kind: input.kind,
        amountCents: input.amountCents,
        moneyAccountId: input.moneyAccountId,
        counterAccountId: counter,
        categoryId: input.categoryId,
      });
    } else {
      postings = input.postings;
    }
    assertBalanced(postings);
  } catch (err) {
    if (err instanceof LedgerError) throw new ApiError(400, err.message);
    throw err;
  }
  await assertOwnership(userId, postings);
  await assertActiveAccounts(userId, postings.map((p) => p.accountId));
  await assertOwnEvent(userId, input.eventId);

  return prisma.financialTransaction.create({
    data: {
      userId,
      date: dateOnly(input.date),
      kind: input.kind,
      description: input.description,
      payee: input.payee ?? null,
      sport: Boolean(input.sport) || Boolean(input.eventId),
      eventId: input.eventId ?? null,
      subscriptionId: extra.subscriptionId ?? null,
      importHash: extra.importHash ?? null,
      postings: {
        create: postings.map((p) => ({
          accountId: p.accountId,
          amountCents: p.amountCents,
          categoryId: p.categoryId ?? null,
          memo: p.memo ?? null,
        })),
      },
    },
    include: { postings: true },
  });
}

const updateSimpleSchema = z.object({
  kind: z.enum(["EXPENSE", "INCOME"]),
  date: isoDate,
  description: z.string().trim().min(1).max(300),
  payee: z.string().max(200).nullish(),
  amountCents: cents,
  moneyAccountId: z.string(),
  categoryId: z.string().nullish(),
  ...sportFields,
});

/** Transferencias y asientos partidos: se reenvían las líneas que ya existen (mismos ids), con lo que se quiera cambiar. */
const updateLinesSchema = z.object({
  mode: z.literal("lines"),
  date: isoDate,
  description: z.string().trim().min(1).max(300),
  payee: z.string().max(200).nullish(),
  lines: z
    .array(
      z.object({
        id: z.string(),
        accountId: z.string(),
        amountCents: z.number().int(),
        categoryId: z.string().nullish(),
        memo: z.string().max(200).nullish(),
      }),
    )
    .min(2)
    .max(50),
  ...sportFields,
});

export const updateTransactionSchema = z.union([updateLinesSchema, updateSimpleSchema]);
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

const isMoney = (type: string) => type === "ASSET" || type === "LIABILITY";

/**
 * Edita un movimiento. Las líneas se reescriben en una sola transacción de BD:
 * los saldos se suman al leer, así que cuentas y consolidado quedan al día en el mismo instante.
 * Gasto/ingreso simple: rama clásica. Transferencia o asiento partido: `mode: "lines"`.
 */
export async function updateTransaction(userId: string, id: string, input: UpdateTransactionInput) {
  const current = await prisma.financialTransaction.findFirst({ where: { id, userId }, include: { postings: { include: { account: { select: { type: true, isArchived: true, name: true } } } } } });
  if (!current) throw new ApiError(404, "Transacción no encontrada");
  if (current.kind === "OPENING_BALANCE") throw new ApiError(409, "Una apertura de cuenta no se edita");
  const archivedLeg = current.postings.find((p) => p.account.isArchived);
  if (archivedLeg) throw new ApiError(409, archivedMessage(archivedLeg.account.name));
  const isSimple =
    (current.kind === "EXPENSE" || current.kind === "INCOME") &&
    current.postings.length === 2 &&
    current.postings.some((p) => !isMoney(p.account.type)) &&
    current.postings.some((p) => isMoney(p.account.type));
  if ("mode" in input) return updateLines(userId, current, isSimple, input);
  if (!isSimple) throw new ApiError(409, "Este movimiento no se edita aquí");
  return updateSimple(userId, id, current, input);
}

async function updateSimple(
  userId: string,
  id: string,
  current: { kind: string; postings: Array<{ accountId: string; account: { type: string } }> },
  input: z.infer<typeof updateSimpleSchema>,
) {
  const counterLeg = current.postings.find((p) => !isMoney(p.account.type))!;
  let counterAccountId = counterLeg.accountId;
  if (input.kind !== current.kind) {
    const defaults = await ensureDefaultAccounts(userId);
    counterAccountId = input.kind === "EXPENSE" ? defaults.expense.id : defaults.income.id;
  }
  let postings: PostingInput[];
  try {
    postings = buildSimplePostings({ kind: input.kind, amountCents: input.amountCents, moneyAccountId: input.moneyAccountId, counterAccountId, categoryId: input.categoryId });
    assertBalanced(postings);
  } catch (err) {
    if (err instanceof LedgerError) throw new ApiError(400, err.message);
    throw err;
  }
  await assertOwnership(userId, postings);
  await assertActiveAccounts(userId, postings.map((p) => p.accountId));
  await assertOwnEvent(userId, input.eventId);
  const [, updated] = await prisma.$transaction([
    prisma.posting.deleteMany({ where: { transactionId: id } }),
    prisma.financialTransaction.update({
      where: { id },
      data: {
        kind: input.kind,
        date: dateOnly(input.date),
        description: input.description,
        payee: input.payee ?? null,
        sport: Boolean(input.sport) || Boolean(input.eventId),
        eventId: input.eventId ?? null,
        postings: { create: postings.map((p) => ({ accountId: p.accountId, amountCents: p.amountCents, categoryId: p.categoryId ?? null, memo: p.memo ?? null })) },
      },
      include: { postings: true },
    }),
  ]);
  return updated;
}

async function updateLines(
  userId: string,
  current: { id: string; kind: string; postings: Array<{ id: string; accountId: string }> },
  isSimple: boolean,
  input: z.infer<typeof updateLinesSchema>,
) {
  if (isSimple) throw new ApiError(409, "Los gastos e ingresos simples se editan con importe y cuenta");
  const lines: LineInput[] = input.lines.map((l) => ({ id: l.id, accountId: l.accountId, amountCents: l.amountCents, categoryId: l.categoryId ?? null, memo: l.memo ?? null }));
  try {
    planLineEdit(current.postings, lines);
  } catch (err) {
    if (err instanceof LinesChangedError) throw new ApiError(409, err.message);
    if (err instanceof LedgerError) throw new ApiError(400, err.message);
    throw err;
  }
  const accountIds = [...new Set(lines.map((l) => l.accountId))];
  await assertOwnership(userId, lines);
  await assertActiveAccounts(userId, accountIds);
  await assertOwnEvent(userId, input.eventId);
  if (current.kind === "TRANSFER") {
    const types = new Map((await prisma.financialAccount.findMany({ where: { userId, id: { in: accountIds } }, select: { id: true, type: true } })).map((a) => [a.id, a.type]));
    try {
      assertTransferShape(lines, (aid) => types.get(aid));
    } catch (err) {
      if (err instanceof LedgerError) throw new ApiError(400, err.message);
      throw err;
    }
  }
  return prisma.$transaction(async (tx) => {
    // Se vuelven a leer las líneas dentro de la transacción: si cambiaron entre medias, no se escribe nada.
    const now = await tx.posting.findMany({ where: { transactionId: current.id }, select: { id: true } });
    try {
      planLineEdit(now, lines);
    } catch (err) {
      if (err instanceof LinesChangedError) throw new ApiError(409, "El movimiento cambió mientras lo editabas: recarga");
      throw err;
    }
    for (const l of lines) {
      await tx.posting.update({ where: { id: l.id }, data: { accountId: l.accountId, amountCents: l.amountCents, categoryId: l.categoryId ?? null, memo: l.memo ?? null } });
    }
    const updated = await tx.financialTransaction.update({
      where: { id: current.id },
      data: { date: dateOnly(input.date), description: input.description, payee: input.payee ?? null, sport: Boolean(input.sport) || Boolean(input.eventId), eventId: input.eventId ?? null },
      include: { postings: true },
    });
    const sum = updated.postings.reduce((a, p) => a + p.amountCents, 0);
    if (sum !== 0) throw new ApiError(400, `El asiento no cuadra: la suma es ${sum} céntimos`);
    return updated;
  });
}

/** Archiva o reactiva una cuenta de dinero. Sigue contando en el balance; solo deja de admitir apuntes. */
export async function setAccountArchived(userId: string, id: string, isArchived: boolean) {
  const acc = await prisma.financialAccount.findFirst({ where: { id, userId } });
  if (!acc) throw new ApiError(404, "Cuenta no encontrada");
  if (!isMoney(acc.type)) throw new ApiError(409, "Solo se archivan cuentas de dinero");
  const updated = await prisma.financialAccount.update({ where: { id }, data: { isArchived } });
  const sum = await prisma.posting.aggregate({ where: { accountId: id }, _sum: { amountCents: true } });
  return { ...updated, balanceCents: sum._sum.amountCents ?? 0 };
}

export interface TransactionFilter {
  accountId?: string;
  kind?: "EXPENSE" | "INCOME";
  from?: string;
  to?: string;
  limit?: number;
}

/** Historial: más recientes primero, siempre acotado al usuario. */
export async function listTransactions(userId: string, f: TransactionFilter = {}) {
  return prisma.financialTransaction.findMany({
    where: {
      userId,
      kind: f.kind,
      date: { gte: f.from ? dateOnly(f.from) : undefined, lte: f.to ? dateOnly(f.to) : undefined },
      postings: f.accountId ? { some: { accountId: f.accountId } } : undefined,
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: f.limit ?? 100,
    include: { postings: { include: { account: { select: { name: true, type: true, isArchived: true } }, category: { select: { name: true } } } }, receipts: { select: { id: true, mime: true } } },
  });
}

/** Estado de cada presupuesto en su periodo actual, incluyendo subcategorías. */
export async function budgetsStatus(userId: string, ref = today()) {
  const [budgets, categories] = await Promise.all([
    prisma.budget.findMany({
      where: { userId, startDate: { lte: ref }, OR: [{ endDate: null }, { endDate: { gte: ref } }] },
      include: { category: true },
    }),
    prisma.financialCategory.findMany({ where: { userId }, select: { id: true, parentId: true } }),
  ]);

  const descendants = (id: string): string[] => [
    id,
    ...categories.filter((c) => c.parentId === id).flatMap((c) => descendants(c.id)),
  ];

  // Un `groupBy` por ventana distinta (no por presupuesto): los presupuestos del mismo periodo la comparten.
  const windows = new Map<string, { start: Date; end: Date }>();
  for (const b of budgets) {
    const w = periodWindow(b.period, ref);
    windows.set(`${w.start.getTime()}|${w.end.getTime()}`, w);
  }
  const spentByWindow = new Map<string, Map<string | null, number>>();
  await Promise.all(
    [...windows].map(async ([key, { start, end }]) => {
      const rows = await prisma.posting.groupBy({
        by: ["categoryId"],
        _sum: { amountCents: true },
        where: { account: { userId, type: "EXPENSE" }, transaction: { date: { gte: start, lte: end } } },
      });
      spentByWindow.set(key, new Map(rows.map((r) => [r.categoryId, r._sum.amountCents ?? 0])));
    }),
  );

  return budgets.map((b) => {
    const { start, end } = periodWindow(b.period, ref);
    const spentOf = spentByWindow.get(`${start.getTime()}|${end.getTime()}`)!;
    const spentCents = descendants(b.categoryId).reduce((sum, id) => sum + (spentOf.get(id) ?? 0), 0);
    return {
      id: b.id,
      category: { id: b.category.id, name: b.category.name, color: b.category.color, icon: b.category.icon },
      period: b.period,
      window: { start: toIsoDay(start), end: toIsoDay(end) },
      budgetCents: b.amountCents,
      spentCents,
      remainingCents: b.amountCents - spentCents,
      alertThresholdPct: b.alertThresholdPct,
      ...budgetState(spentCents, b.amountCents, b.alertThresholdPct),
    };
  });
}

/** Flujo de caja mensual: ingresos, gastos y neto de los últimos N meses. */
/** v2.11 B2 (N10) · Categorías más usadas en los últimos 90 días, por tipo (ids). */
export async function frequentCategories(userId: string, todayIso: string) {
  const rows = await prisma.posting.findMany({
    where: {
      categoryId: { not: null },
      transaction: { userId, kind: { in: ["EXPENSE", "INCOME"] }, date: { gte: addDays(dateOnly(todayIso), -FREQUENT_WINDOW_DAYS) } },
    },
    select: { transactionId: true, category: { select: { id: true, name: true, kind: true } } },
  });
  return topCategories(rows.flatMap((r) => (r.category ? [{ transactionId: r.transactionId, categoryId: r.category.id, name: r.category.name, kind: r.category.kind }] : [])));
}

export async function cashflow(userId: string, months: number) {
  const now = today();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  const rows = await prisma.$queryRaw<Array<{ month: Date; type: FinancialAccountType; total: bigint }>>`
    SELECT date_trunc('month', t."date")::date AS month, a."type", SUM(p."amountCents")::bigint AS total
    FROM "Posting" p
    JOIN "FinancialTransaction" t ON t.id = p."transactionId"
    JOIN "FinancialAccount" a ON a.id = p."accountId"
    WHERE t."userId" = ${userId} AND t."date" >= ${from} AND a."type" IN ('INCOME', 'EXPENSE')
    GROUP BY 1, 2
    ORDER BY 1`;

  const out: Array<{ month: string; incomeCents: number; expenseCents: number; netCents: number }> = [];
  for (let i = 0; i < months; i++) {
    const m = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
    const key = toIsoDay(m).slice(0, 7);
    const pick = (type: FinancialAccountType) =>
      Number(rows.find((r) => toIsoDay(r.month).slice(0, 7) === key && r.type === type)?.total ?? 0);
    // Ingresos se acreditan (negativo) → se invierte el signo para mostrarlos en positivo.
    const incomeCents = -pick("INCOME") || 0; // evita "-0,00 €" cuando no hay ingresos
    const expenseCents = pick("EXPENSE");
    out.push({ month: key, incomeCents, expenseCents, netCents: incomeCents - expenseCents });
  }
  return out;
}

/** Gasto por categoría en un rango (para gráficos de tarta/barras). */
export async function spendingByCategory(userId: string, from: Date, to: Date) {
  const rows = await prisma.posting.groupBy({
    by: ["categoryId"],
    where: { account: { userId, type: "EXPENSE" }, transaction: { date: { gte: from, lte: to } } },
    _sum: { amountCents: true },
  });
  const cats = await prisma.financialCategory.findMany({
    where: { userId, id: { in: rows.flatMap((r) => (r.categoryId ? [r.categoryId] : [])) } },
  });
  return rows
    .map((r) => ({
      categoryId: r.categoryId,
      name: cats.find((c) => c.id === r.categoryId)?.name ?? "Sin categoría",
      color: cats.find((c) => c.id === r.categoryId)?.color ?? null,
      totalCents: r._sum.amountCents ?? 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents);
}

/**
 * Contabiliza las suscripciones autoPost vencidas (una transacción por cada
 * cobro pendiente) y avanza nextChargeDate. Idempotente: solo procesa fechas ≤ hoy.
 */
export async function runDueSubscriptions(userId: string) {
  const now = today();
  const due = await prisma.subscription.findMany({
    where: { userId, isActive: true, autoPost: true, nextChargeDate: { lte: now }, account: { isArchived: false } },
  });
  const posted: Array<{ subscriptionId: string; date: string; transactionId: string }> = [];
  for (const sub of due) {
    let next = sub.nextChargeDate;
    const anchor = next.getUTCDate();
    const dates: Date[] = [];
    while (next <= now) {
      dates.push(next);
      next = nextOccurrence(next, sub.interval, anchor);
    }
    // Reserva optimista: si otra ejecución (tarea programada o botón) ya avanzó
    // la fecha, no se cobra dos veces.
    const claim = await prisma.subscription.updateMany({
      where: { id: sub.id, nextChargeDate: sub.nextChargeDate },
      data: { nextChargeDate: next },
    });
    if (!claim.count) continue;
    for (const date of dates) {
      const tx = await createTransaction(
        userId,
        {
          mode: "simple",
          kind: "EXPENSE",
          date: toIsoDay(date),
          description: sub.name,
          amountCents: sub.amountCents,
          moneyAccountId: sub.accountId,
          categoryId: sub.categoryId,
        },
        { subscriptionId: sub.id },
      );
      posted.push({ subscriptionId: sub.id, date: toIsoDay(date), transactionId: tx.id });
    }
  }
  return posted;
}

/** Suscripciones con coste mensualizado y próximos cobros (30 días). */
export async function subscriptionsOverview(userId: string) {
  const subs = await prisma.subscription.findMany({
    where: { userId },
    orderBy: { nextChargeDate: "asc" },
    include: { category: { select: { name: true, color: true } }, account: { select: { name: true } } },
  });
  const perMonth = { WEEKLY: 52 / 12, MONTHLY: 1, QUARTERLY: 1 / 3, YEARLY: 1 / 12 } as const;
  const active = subs.filter((s) => s.isActive);
  const monthlyCents = Math.round(active.reduce((a, s) => a + s.amountCents * perMonth[s.interval], 0));
  const horizon = addDays(today(), 30);
  return {
    subscriptions: subs,
    monthlyCents,
    yearlyCents: monthlyCents * 12,
    upcoming: active.filter((s) => s.nextChargeDate <= horizon),
  };
}

/** Gastos marcados como deportivos → informe por temporada y competición. */
export async function sportExpenses(userId: string) {
  const txs = await prisma.financialTransaction.findMany({
    where: { userId, sport: true, kind: "EXPENSE" },
    select: { date: true, eventId: true, postings: { select: { amountCents: true, account: { select: { type: true } } } } },
  });
  const eventIds = [...new Set(txs.flatMap((t) => (t.eventId ? [t.eventId] : [])))];
  const events = eventIds.length ? await prisma.calendarEvent.findMany({ where: { userId, id: { in: eventIds } }, select: { id: true, title: true } }) : [];
  const title = new Map(events.map((e) => [e.id, e.title]));
  return sportReport(
    txs.map((t) => ({
      date: toIsoDay(t.date),
      // Importe del gasto: lo que sale de la cuenta de dinero
      amountCents: Math.abs(t.postings.filter((p) => p.account.type === "ASSET" || p.account.type === "LIABILITY").reduce((a, p) => a + p.amountCents, 0)),
      eventId: t.eventId && title.has(t.eventId) ? t.eventId : null,
      eventTitle: t.eventId ? (title.get(t.eventId) ?? null) : null,
    })),
  );
}

/** Ingresos (becas, premios, patrocinios) y gastos deportivos → saldo por temporada y previsión. */
export async function sportSeasonBalance(userId: string, today: string) {
  const txs = await prisma.financialTransaction.findMany({
    where: { userId, sport: true, kind: { in: ["INCOME", "EXPENSE"] } },
    select: { date: true, kind: true, postings: { select: { amountCents: true, account: { select: { type: true } } } } },
  });
  return sportBalance(
    txs.map((t) => ({
      date: toIsoDay(t.date),
      kind: t.kind as "INCOME" | "EXPENSE",
      amountCents: Math.abs(t.postings.filter((p) => p.account.type === "ASSET" || p.account.type === "LIABILITY").reduce((a, p) => a + p.amountCents, 0)),
    })),
    today,
  );
}
