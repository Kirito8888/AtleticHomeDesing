import "server-only";

import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { trashMeals } from "@/lib/account/trash";
import { dateOnly, toIsoDay } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";
import { prisma } from "@/lib/prisma";

import { shiftEatenAt } from "./entry-time";
import { clientKeySchema, mealTypeEnum } from "./service";

/**
 * v3.4 NC2 · Operaciones sobre varias tomas del diario. Siempre filtra por dueña: un id ajeno no existe.
 * Copiar es idempotente (clientKey por toma = `${clave}:${idOrigen}`); mover lo es por naturaleza;
 * borrar deja UNA entrada en la papelera (un «Deshacer» recupera todas).
 */
export const MAX_BULK = 200;

export const bulkSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("copy"), ids: z.array(z.string().min(1)).min(1).max(MAX_BULK), toDate: isoDate, toMealType: mealTypeEnum.optional(), clientKey: clientKeySchema }),
  z.object({ action: z.literal("move"), ids: z.array(z.string().min(1)).min(1).max(MAX_BULK), toDate: isoDate.optional(), toMealType: mealTypeEnum.optional() }).refine((d) => d.toDate || d.toMealType, "Indica el día o la comida de destino"),
  z.object({ action: z.literal("delete"), ids: z.array(z.string().min(1)).min(1).max(MAX_BULK) }),
]);
export type BulkInput = z.infer<typeof bulkSchema>;

const COPY = { foodProductId: true, customName: true, quantityG: true, kcal: true, proteinG: true, carbsG: true, fatG: true, fiberG: true, sugarsG: true, nutrients: true, ironMg: true, ironRich: true, calciumMg: true, vitDUg: true, b12Ug: true, magnesiumMg: true, sodiumMg: true, potassiumMg: true, date: true, mealType: true, eatenAt: true, id: true } as const;

export async function bulkEntries(userId: string, input: BulkInput) {
  const ids = [...new Set(input.ids)];
  const rows = await prisma.macros.findMany({ where: { userId, id: { in: ids } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }], select: COPY });
  if (!rows.length) throw new ApiError(404, "No se han encontrado esas tomas");

  if (input.action === "copy") {
    const toDay = input.toDate;
    const data = rows.map(({ id, date: _d, mealType, eatenAt, nutrients, ...rest }) => (void _d, {
      ...rest,
      nutrients: nutrients ?? Prisma.DbNull,
      userId,
      date: dateOnly(toDay),
      mealType: input.toMealType ?? mealType,
      eatenAt: shiftEatenAt(eatenAt, toDay),
      clientKey: input.clientKey ? `${input.clientKey}:${id}` : null,
    }));
    const { count } = await prisma.macros.createMany({ data, skipDuplicates: true });
    return { action: "copy" as const, copied: count, requested: rows.length };
  }

  if (input.action === "move") {
    const toDay = input.toDate;
    await prisma.$transaction(
      rows.map((r) =>
        prisma.macros.update({
          where: { id: r.id },
          data: { ...(toDay ? { date: dateOnly(toDay), eatenAt: shiftEatenAt(r.eatenAt, toDay) } : {}), ...(input.toMealType ? { mealType: input.toMealType } : {}) },
        }),
      ),
    );
    return { action: "move" as const, moved: rows.length };
  }

  const { id: trashId } = await trashMeals(userId, rows.map((r) => r.id));
  return { action: "delete" as const, deleted: rows.length, trashId, day: toIsoDay(rows[0].date) };
}
