import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { MealType } from "@/generated/prisma/enums";
import { ApiError } from "@/lib/api";
import { checkFoodIds, groupWarning, profileTagsOf } from "@/lib/nutrition/allergy-service";
import { foodNutrients, legacyEntryColumns, scaleNutrients } from "@/lib/nutrition/nutrients";
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

const MAX_FAVORITES = 50;

/** Campos nutricionales que se copian tal cual (sin recalcular: mismos totales que el original). */
const copyFields = {
  foodProductId: true,
  customName: true,
  quantityG: true,
  kcal: true,
  proteinG: true,
  carbsG: true,
  fatG: true,
  fiberG: true,
} as const;

/** v3.4 NC1 · Al copiar una toma se copia también su foto de nutrientes (la hora no: es otro día). */
const copyEntryFields = { ...copyFields, sugarsG: true, nutrients: true, ironMg: true, calciumMg: true, vitDUg: true, b12Ug: true, magnesiumMg: true, sodiumMg: true, potassiumMg: true } as const;

/** Copia las entradas de una comida de `fromDay` a `toDay` (p. ej. "repetir el desayuno de ayer"). */
export async function copyMeal(userId: string, fromDay: string, toDay: string, mealType: MealType, toMealType = mealType, clientKey?: string) {
  const entries = await prisma.macros.findMany({
    where: { userId, date: dateOnly(fromDay), mealType },
    orderBy: { createdAt: "asc" },
    select: { ...copyEntryFields, id: true },
  });
  if (!entries.length) throw new ApiError(404, "No hay nada registrado en esa comida");
  // v3.4 NC2 · con clientKey (bandeja sin red) reenviar no duplica: una clave por toma de origen
  const { count } = await prisma.macros.createMany({
    data: entries.map(({ id, ...e }) => ({ ...e, nutrients: e.nutrients ?? Prisma.DbNull, userId, date: dateOnly(toDay), mealType: toMealType, clientKey: clientKey ? `${clientKey}:${id}` : null })),
    skipDuplicates: Boolean(clientKey),
  });
  return { copied: count };
}

/** Comidas del día anterior que se pueden repetir, con el aviso de alérgenos de cada una (v3.13.1). */
export async function mealsOfPreviousDay(userId: string, day: string) {
  const from = addDays(dateOnly(day), -1);
  const [rows, tags] = await Promise.all([prisma.macros.findMany({ where: { userId, date: from }, select: { mealType: true, kcal: true, foodProductId: true } }), profileTagsOf(userId)]);
  const byFood = await checkFoodIds(tags, rows.flatMap((r) => (r.foodProductId ? [r.foodProductId] : [])));
  const meals = [...new Set(rows.map((r) => r.mealType))].map((mealType) => {
    const list = rows.filter((r) => r.mealType === mealType);
    return { mealType, items: list.length, kcal: Math.round(list.reduce((a, r) => a + r.kcal, 0)), warning: groupWarning(tags, list.map((r) => r.foodProductId), byFood) };
  });
  return { fromDay: toIsoDay(from), meals };
}

/** Guarda una comida de un día como favorita (sobrescribe si ya existe con ese nombre). */
export async function saveMealTemplate(userId: string, name: string, day: string, mealType: MealType) {
  const entries = await prisma.macros.findMany({ where: { userId, date: dateOnly(day), mealType }, orderBy: { createdAt: "asc" }, select: copyFields });
  if (!entries.length) throw new ApiError(404, "No hay nada registrado en esa comida");
  const existing = await prisma.mealTemplate.findUnique({ where: { userId_name: { userId, name } }, select: { id: true } });
  if (!existing && (await prisma.mealTemplate.count({ where: { userId } })) >= MAX_FAVORITES) {
    throw new ApiError(400, `Máximo ${MAX_FAVORITES} comidas favoritas`);
  }
  return prisma.$transaction(async (tx) => {
    if (existing) await tx.mealTemplate.delete({ where: { id: existing.id } });
    return tx.mealTemplate.create({
      data: { userId, name, mealType, items: { create: entries } },
      include: { _count: { select: { items: true } } },
    });
  });
}

/** Vuelca una plantilla en `day`, en su toma o en `mealType` si se indica. */
export async function applyMealTemplate(userId: string, templateId: string, day: string, mealType?: MealType) {
  const tpl = await prisma.mealTemplate.findFirst({ where: { id: templateId, userId }, include: { items: { include: { foodProduct: true } } } });
  if (!tpl) throw new ApiError(404, "Comida favorita no encontrada");
  const target = mealType ?? tpl.mealType ?? "OTHER";
  const { count } = await prisma.macros.createMany({
    data: tpl.items.map(({ id: _id, templateId: _t, foodProduct, ...item }) => {
      void _id;
      void _t;
      // v3.4 NC1: la plantilla no guarda nutrientes; se sacan del alimento (si sigue existiendo) para la cantidad de la plantilla
      const n = foodProduct ? scaleNutrients(foodNutrients(foodProduct), item.quantityG) : null;
      const cols = n ? legacyEntryColumns(n) : null;
      return { ...item, ...(n && cols ? { ...cols, fiberG: item.fiberG ?? cols.fiberG, ironMg: item.ironMg ?? cols.ironMg, nutrients: n as Prisma.InputJsonValue } : {}), userId, date: dateOnly(day), mealType: target };
    }),
  });
  return { added: count, mealType: target };
}

/** Plantillas (comidas habituales) de la usuaria, con su toma, kcal y los nombres de sus alimentos. */
export async function listMealTemplates(userId: string) {
  const rows = await prisma.mealTemplate.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    include: { items: { select: { kcal: true, customName: true, foodProductId: true, foodProduct: { select: { name: true } } } } },
  });
  // v3.10.3 · NC14: aviso de alérgenos con la lista de la dueña (nunca bloquea; se calcula al leer, no se guarda)
  const tags = await profileTagsOf(userId);
  const byFood = await checkFoodIds(tags, rows.flatMap((t) => t.items.flatMap((i) => (i.foodProductId ? [i.foodProductId] : []))));
  return rows.map((t) => ({
    warning: groupWarning(tags, t.items.map((i) => i.foodProductId), byFood),
    id: t.id,
    name: t.name,
    mealType: t.mealType,
    items: t.items.length,
    kcal: Math.round(t.items.reduce((a, i) => a + i.kcal, 0)),
    foods: t.items.map((i) => i.foodProduct?.name ?? i.customName ?? "Alimento"),
  }));
}
