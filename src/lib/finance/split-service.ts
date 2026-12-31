import "server-only";

import type { z } from "zod";

import { ApiError } from "@/lib/api";
import { dateOnly, toIsoDay } from "@/lib/dates";
import { equalShares, settleUp, splitBalances } from "@/lib/finance/split";
import { MAX_PEOPLE, type splitGroupPatchSchema, type splitGroupSchema, type SplitMovementInput } from "@/lib/finance/split-schema";
import { prisma } from "@/lib/prisma";

const ME = "Yo";
const MAX_GROUPS = 50;
const MAX_MOVEMENTS = 2000;
const sameName = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

/** Grupos de la dueña con movimientos, saldos y pagos para quedar en paz. Nadie más los ve. */
export async function listSplitGroups(userId: string) {
  const rows = await prisma.splitGroup.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { members: { orderBy: [{ order: "asc" }, { id: "asc" }] }, expenses: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: { shares: { select: { memberId: true, amountCents: true } } } } },
  });
  return rows.map((g) => {
    const name = new Map(g.members.map((m) => [m.id, m.name]));
    const balances = splitBalances(g.members.map((m) => m.id), g.expenses);
    const used = new Set(g.expenses.flatMap((e) => [e.paidById, ...e.shares.map((s) => s.memberId)]));
    return {
      id: g.id,
      name: g.name,
      members: g.members.map((m) => ({ id: m.id, name: m.name, isMe: m.isMe, balanceCents: balances.get(m.id) ?? 0, removable: !m.isMe && !used.has(m.id) })),
      debts: settleUp(balances).map((d) => ({ ...d, from: name.get(d.fromId)!, to: name.get(d.toId)! })),
      totalCents: g.expenses.filter((e) => e.kind === "EXPENSE").reduce((a, e) => a + e.amountCents, 0),
      movements: g.expenses.map((e) => ({
        id: e.id,
        kind: e.kind,
        date: toIsoDay(e.date),
        description: e.description,
        amountCents: e.amountCents,
        paidBy: name.get(e.paidById)!,
        shares: e.shares.map((s) => ({ name: name.get(s.memberId)!, amountCents: s.amountCents })),
      })),
    };
  });
}
export type SplitGroupView = Awaited<ReturnType<typeof listSplitGroups>>[number];

export async function createSplitGroup(userId: string, g: z.infer<typeof splitGroupSchema>) {
  const names = [ME, ...g.people];
  if (names.some((n, i) => names.findIndex((x) => sameName(x, n)) !== i)) throw new ApiError(400, "Hay dos personas con el mismo nombre («Yo» ya está incluido)");
  if ((await prisma.splitGroup.count({ where: { userId } })) >= MAX_GROUPS) throw new ApiError(409, `Como mucho ${MAX_GROUPS} grupos`);
  return prisma.splitGroup.create({ data: { userId, name: g.name, members: { create: names.map((name, order) => ({ name, order, isMe: order === 0 })) } }, select: { id: true } });
}

/** Lee el grupo con candado: añadir o quitar personas y apuntar gastos a la vez no se pisan. */
async function withGroup<T>(userId: string, id: string, run: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], members: Array<{ id: string; name: string; isMe: boolean; order: number }>) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.splitGroup.updateMany({ where: { id, userId }, data: { updatedAt: new Date() } });
    if (!count) throw new ApiError(404, "Grupo no encontrado");
    return run(tx, await tx.splitMember.findMany({ where: { groupId: id }, select: { id: true, name: true, isMe: true, order: true } }));
  });
}

export async function updateSplitGroup(userId: string, id: string, p: z.infer<typeof splitGroupPatchSchema>) {
  await withGroup(userId, id, async (tx, members) => {
    if (p.name) await tx.splitGroup.update({ where: { id }, data: { name: p.name } });
    if (p.addPerson) {
      if (members.length >= MAX_PEOPLE) throw new ApiError(409, `Como mucho ${MAX_PEOPLE} personas por grupo`);
      if (members.some((m) => sameName(m.name, p.addPerson!))) throw new ApiError(400, "Ya hay alguien con ese nombre");
      await tx.splitMember.create({ data: { groupId: id, name: p.addPerson, order: Math.max(...members.map((m) => m.order)) + 1 } });
    }
    if (p.removePerson) {
      const m = members.find((x) => x.id === p.removePerson);
      if (!m) throw new ApiError(404, "Persona no encontrada");
      if (m.isMe) throw new ApiError(409, "Tú no puedes salir del grupo: bórralo");
      if ((await tx.splitExpense.count({ where: { paidById: m.id } })) + (await tx.splitShare.count({ where: { memberId: m.id } }))) throw new ApiError(409, `${m.name} tiene apuntes en el grupo: bórralos antes`);
      await tx.splitMember.delete({ where: { id: m.id } });
    }
  });
}

export async function deleteSplitGroup(userId: string, id: string) {
  const { count } = await prisma.splitGroup.deleteMany({ where: { id, userId } });
  if (!count) throw new ApiError(404, "Grupo no encontrado");
}

/** Apunta un gasto (a partes iguales o a medida) o un pago entre dos personas. No toca las cuentas ni los movimientos. */
export async function addSplitMovement(userId: string, groupId: string, m: SplitMovementInput) {
  return withGroup(userId, groupId, async (tx, members) => {
    if ((await tx.splitExpense.count({ where: { groupId } })) >= MAX_MOVEMENTS) throw new ApiError(409, "Este grupo ya tiene demasiados apuntes: abre otro");
    let shares: Array<{ memberId: string; amountCents: number }>;
    if (m.kind === "SETTLEMENT") {
      if (m.paidById === m.toId) throw new ApiError(400, "Elige dos personas distintas");
      shares = [{ memberId: m.toId, amountCents: m.amountCents }];
    } else if (m.shares) {
      shares = m.shares;
      const sum = shares.reduce((a, s) => a + s.amountCents, 0);
      if (sum !== m.amountCents) throw new ApiError(400, "El reparto no suma el total del gasto");
    } else shares = equalShares(m.amountCents, [...new Set(m.memberIds ?? [])]);
    if (!shares.length) throw new ApiError(400, "Elige quién participa");
    if (new Set(shares.map((s) => s.memberId)).size !== shares.length) throw new ApiError(400, "Hay una persona repetida en el reparto");
    const known = new Set(members.map((x) => x.id));
    if (![m.paidById, ...shares.map((s) => s.memberId)].every((x) => known.has(x))) throw new ApiError(400, "Alguna persona no es de este grupo");
    return tx.splitExpense.create({
      data: { groupId, paidById: m.paidById, kind: m.kind, date: dateOnly(m.date), description: m.kind === "EXPENSE" ? m.description : "Pago", amountCents: m.amountCents, shares: { create: shares } },
      select: { id: true },
    });
  });
}

export async function deleteSplitMovement(userId: string, groupId: string, expenseId: string) {
  const { count } = await prisma.splitExpense.deleteMany({ where: { id: expenseId, groupId, group: { userId } } });
  if (!count) throw new ApiError(404, "Apunte no encontrado");
}
