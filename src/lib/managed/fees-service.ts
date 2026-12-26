import "server-only";

import type { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { parseAmount } from "@/lib/clubs/fees";
import { dateOnly, today, toIsoDay } from "@/lib/dates";
import { createTransaction } from "@/lib/finance/service";
import { prisma } from "@/lib/prisma";

import { feeIncomeKey, type feeIncomeSchema, type fichaFeeCreateSchema, type fichaFeeUpdateSchema, incomeDescription, mentionsAlias, monthSummary } from "./fees";
import { ownedFicha } from "./portfolio";

/**
 * v3.12 E9 · Cuotas de las fichas (sin cobro). Solo la entrenadora que lleva la ficha (ajena → 404). Con el tratamiento limitado
 * (art. 18) → 403; una ficha archivada no admite cuotas nuevas, pero las que quedaron se pueden cobrar o borrar.
 */
type Coach = { id: string };

async function feeFicha(coach: Coach, fichaId: string) {
  const f = await ownedFicha(coach, fichaId);
  if (f.user.processingRestrictedAt) throw new ApiError(403, "El tratamiento de esta ficha está limitado (art. 18)");
  return f;
}
async function ownFee(coach: Coach, fichaId: string, feeId: string) {
  const fee = await prisma.managedFee.findFirst({ where: { id: feeId, userId: fichaId, coachId: coach.id }, include: { user: { select: { processingRestrictedAt: true } } } });
  if (!fee) throw new ApiError(404, "Cuota no encontrada");
  // v3.13 E10 · La atleta reclamó su ficha: el apunte sigue siendo de la entrenadora (cobrar, pasar a Finanzas o borrar)
  if (fee.claimedAlias !== null) {
    if (fee.user.processingRestrictedAt) throw new ApiError(403, "La atleta ha limitado el tratamiento de sus datos (art. 18)");
    return { alias: fee.claimedAlias, fee };
  }
  return { alias: (await feeFicha(coach, fichaId)).alias, fee };
}

type Row = { id: string; userId: string; concept: string; amountCents: number; dueDate: Date; status: "PENDING" | "PAID"; paidAt: Date | null };
/** Qué cuotas ya están en Finanzas: se mira el movimiento, no una marca; si lo borras, la cuota vuelve a poder pasarse. */
async function shape(coachId: string, rows: Row[]) {
  const paid = rows.filter((r) => r.status === "PAID");
  const txs = paid.length ? await prisma.financialTransaction.findMany({ where: { userId: coachId, importHash: { in: paid.map((r) => feeIncomeKey(r.id)) } }, select: { importHash: true } }) : [];
  const done = new Set(txs.map((t) => t.importHash));
  return rows.map((r) => ({ id: r.id, fichaId: r.userId, concept: r.concept, amountCents: r.amountCents, dueDate: toIsoDay(r.dueDate), status: r.status, paidAt: r.paidAt ? toIsoDay(r.paidAt) : null, inFinance: done.has(feeIncomeKey(r.id)) }));
}

export async function listFichaFees(coach: Coach, fichaId: string) {
  await feeFicha(coach, fichaId);
  return shape(coach.id, await prisma.managedFee.findMany({ where: { userId: fichaId, coachId: coach.id }, orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }] }));
}

export async function createFichaFee(coach: Coach, fichaId: string, input: z.infer<typeof fichaFeeCreateSchema>) {
  const f = await feeFicha(coach, fichaId);
  if (f.archivedAt) throw new ApiError(403, "La ficha está archivada: reactívala para apuntar cuotas");
  return prisma.managedFee.create({ data: { coachId: coach.id, userId: fichaId, concept: input.concept, amountCents: parseAmount(input.amount)!, dueDate: dateOnly(input.dueDate) }, select: { id: true } });
}

export async function setFichaFeeStatus(coach: Coach, fichaId: string, feeId: string, input: z.infer<typeof fichaFeeUpdateSchema>) {
  const { fee } = await ownFee(coach, fichaId, feeId);
  const paidAt = input.paidAt ?? toIsoDay(today());
  if (input.status === "PAID" && paidAt > toIsoDay(today())) throw new ApiError(400, "La fecha de pago no puede ser futura");
  if (input.status === "PENDING" && (await hasIncome(coach.id, feeId))) throw new ApiError(409, "Ya está apuntada en Finanzas: borra antes ese ingreso");
  await prisma.managedFee.update({ where: { id: fee.id }, data: { status: input.status, paidAt: input.status === "PAID" ? dateOnly(paidAt) : null } });
}

/** Borra el apunte. Si ya pasó a Finanzas, ese ingreso se queda: son las cuentas de la entrenadora. */
export async function deleteFichaFee(coach: Coach, fichaId: string, feeId: string) {
  const { fee } = await ownFee(coach, fichaId, feeId);
  await prisma.managedFee.delete({ where: { id: fee.id } });
}

const hasIncome = async (coachId: string, feeId: string) => (await prisma.financialTransaction.count({ where: { userId: coachId, importHash: feeIncomeKey(feeId) } })) > 0;

/**
 * «Aceptar» el borrador del ingreso: crea el movimiento en las finanzas de la entrenadora con el importe de la cuota. Una sola vez
 * por cuota (huella única). **El movimiento no lleva el alias ni el id de la ficha**: sobrevive a su borrado (art. 17).
 */
export async function acceptFeeIncome(coach: Coach, fichaId: string, feeId: string, input: z.infer<typeof feeIncomeSchema>) {
  const { alias, fee } = await ownFee(coach, fichaId, feeId);
  if (fee.status !== "PAID") throw new ApiError(409, "Márcala antes como pagada");
  if (mentionsAlias(input.description, alias)) throw new ApiError(400, "Quita el alias de la descripción: el ingreso se queda en tus finanzas aunque borres la ficha");
  const account = await prisma.financialAccount.findFirst({ where: { id: input.accountId, userId: coach.id }, select: { type: true } });
  if (account && account.type !== "ASSET" && account.type !== "LIABILITY") throw new ApiError(400, "Elige la cuenta donde entró el dinero");
  if (await hasIncome(coach.id, feeId)) throw new ApiError(409, "Esta cuota ya está en Finanzas");
  try {
    return await createTransaction(
      coach.id,
      { mode: "simple", kind: "INCOME", date: input.date, description: input.description, amountCents: fee.amountCents, moneyAccountId: input.accountId, categoryId: input.categoryId ?? null },
      { importHash: feeIncomeKey(feeId) },
    );
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ApiError(409, "Esta cuota ya está en Finanzas");
    throw e;
  }
}

/** Resumen de un mes de todas sus fichas (las limitadas por el art. 18 quedan fuera y se dice cuántas son). */
export async function feesMonth(coach: Coach, month: string) {
  const start = dateOnly(`${month}-01`);
  const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const [rows, restricted] = await Promise.all([
    prisma.managedFee.findMany({
      where: { coachId: coach.id, user: { processingRestrictedAt: null }, OR: [{ status: "PENDING", dueDate: { lt: next } }, { status: "PAID", paidAt: { gte: start, lt: next } }] },
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
      include: { user: { select: { managedProfile: { select: { alias: true } } } } },
    }),
    prisma.managedFee.findMany({ where: { coachId: coach.id, user: { processingRestrictedAt: { not: null } } }, distinct: ["userId"], select: { userId: true } }),
  ]);
  const alias = new Map(rows.map((r) => [r.id, r.claimedAlias ?? r.user.managedProfile?.alias ?? "Ficha"]));
  const fees = (await shape(coach.id, rows)).map((f) => ({ ...f, alias: alias.get(f.id)!, draft: incomeDescription(f.concept, alias.get(f.id)!) }));
  return { ...monthSummary(fees, month), restricted: restricted.length };
}
