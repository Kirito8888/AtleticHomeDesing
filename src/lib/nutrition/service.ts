import "server-only";
import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { addDays, dateOnly, toIsoDay, today } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";
import { env } from "@/lib/env";
import { entryNutrients, foodNutrients, legacyEntryColumns, netCarbs, type NutrientKey, type NutrientMap, sanitizeNutrients, scaleNutrients } from "@/lib/nutrition/nutrients";
import { upsertOffFood } from "@/lib/nutrition/off-store";
import { ownFoodAllergens } from "@/lib/nutrition/allergens";
import { createOffClient, macrosForQuantity, OffError, type NormalizedFood } from "@/lib/nutrition/openfoodfacts";
import { LAB_SOURCES } from "@/lib/nutrition/reference/sources";
import { prisma } from "@/lib/prisma";
import { getPrefs, updatePrefs } from "@/lib/rules/prefs-service";

import { carbDay } from "./carbs";
import { type Remaining, remainingToday } from "./remaining";
import { eatenAtFromTime, timeSchema } from "./entry-time";
import { DEFAULT_DAY_PLAN, type DayPlan, type Flex, type Floors, type FloorsG, floorsInGrams, isDayPlan, planFor } from "./energy-plan";
import { energyProfile, energyTargetForDay, planOnlyForDay } from "./energy-service";
import { pruneDayTargets, resolveDayTarget, type SessionKind, sessionKind, weekdayOf } from "./macro-rules";

/** Un producto de OFF se considera fresco durante 30 días. */
const CACHE_TTL_DAYS = 30;

function off() {
  const e = env();
  return createOffClient({ baseUrl: e.OFF_BASE_URL, userAgent: e.OFF_USER_AGENT });
}

/** Guarda los resultados de OFF; los códigos que ya son de un alimento propio se quedan fuera (no se pisan ni se muestran). */
async function cacheProducts(foods: NormalizedFood[]) {
  const saved = await Promise.all(foods.filter((f) => f.barcode).map((f) => upsertOffFood(f)));
  return saved.filter((p): p is NonNullable<typeof p> => p != null);
}

/**
 * Busca en OpenFoodFacts y cachea los resultados. Si OFF falla o limita,
 * cae a la caché local para que el registro de comidas no se bloquee.
 */
/** v1.10 · Catálogo local (marcas españolas sincronizadas, caché y alimentos propios de `userId`). */
export async function searchLocalFoods(userId: string | null, query: string, take = 20) {
  const words = query.split(/\s+/).filter((w) => w.length > 1).slice(0, 6);
  if (!words.length) return [];
  const match = words.map((w) => ({
    OR: [
      { name: { contains: w, mode: "insensitive" as const } },
      { brand: { contains: w, mode: "insensitive" as const } },
      // NC1B: el nombre original de la fuente (inglés) también cuenta, aunque haya traducción
      { originalName: { contains: w, mode: "insensitive" as const } },
    ],
  }));
  const lab = { source: { in: [...LAB_SOURCES] }, ownerId: null };
  // Orden: propios → genéricos de laboratorio (CIQUAL/USDA) → resto (OFF). Dos consultas para que el límite no deje fuera a los genéricos.
  const [first, rest] = await Promise.all([
    prisma.foodProduct.findMany({ where: { OR: [lab, ...(userId ? [{ ownerId: userId }] : [])], AND: match }, take: 60, omit: { raw: true } }),
    prisma.foodProduct.findMany({
      where: { ownerId: null, source: { notIn: [...LAB_SOURCES] }, AND: match },
      take,
      omit: { raw: true },
      orderBy: [{ kcalPer100g: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    }),
  ]);
  // Propios primero; luego los de laboratorio con el nombre más corto (el más genérico) delante
  first.sort((a, b) => Number(Boolean(b.ownerId)) - Number(Boolean(a.ownerId)) || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return [...first, ...rest].slice(0, take);
}

/**
 * v1.10 · Primero el catálogo local (sin red, y sin gastar el límite de OFF de 10 búsquedas por
 * minuto); OpenFoodFacts en línea solo si en local hay pocos resultados o se pide otra página.
 * Si OFF falla o limita, se queda con lo local para que el registro de comidas no se bloquee.
 */
export async function searchFoods(query: string, page: number, userId: string | null = null) {
  const local = page === 1 ? await searchLocalFoods(userId, query) : [];
  if (local.length >= 8) return { source: "local" as const, count: local.length, products: local };
  try {
    const result = await off().search(query, page);
    const cached = await cacheProducts(result.products);
    const ids = new Set(local.map((p) => p.id));
    return { source: "openfoodfacts" as const, count: result.count, products: [...local, ...cached.filter((p) => !ids.has(p.id))] };
  } catch (err) {
    if (!(err instanceof OffError)) throw err;
    return { source: "cache" as const, warning: err.message, count: local.length, products: local };
  }
}

/** v1.10 · Alimento propio (por 100 g), p. ej. a partir de la etiqueta leída con OCR. Solo lo ve su dueño. */
export const ownFoodSchema = z.object({
  name: z.string().trim().min(1).max(120),
  brand: z.string().trim().max(80).nullish(),
  kcalPer100g: z.number().min(0).max(1000),
  proteinPer100g: z.number().min(0).max(100),
  carbsPer100g: z.number().min(0).max(100),
  sugarsPer100g: z.number().min(0).max(100).nullish(),
  fatPer100g: z.number().min(0).max(100),
  satFatPer100g: z.number().min(0).max(100).nullish(),
  fiberPer100g: z.number().min(0).max(100).nullish(),
  saltPer100g: z.number().min(0).max(100).nullish(),
  ironPer100g: z.number().min(0).max(1000).nullish(),
  calciumPer100g: z.number().min(0).max(10_000).nullish(),
  vitDPer100g: z.number().min(0).max(10_000).nullish(),
  b12Per100g: z.number().min(0).max(10_000).nullish(),
  magnesiumPer100g: z.number().min(0).max(10_000).nullish(),
  sodiumPer100g: z.number().min(0).max(40_000).nullish(),
  potassiumPer100g: z.number().min(0).max(40_000).nullish(),
  /** v3.4 NC1 · La etiqueta da los hidratos con la fibra incluida (p. ej. de EE. UU.): se resta para guardarlos netos. */
  labelIncludesFiber: z.boolean().optional(),
  /** v3.4 NC3 · Todos los nutrientes del catálogo por 100 g (claves de `nutrients.ts`; ausente = «sin datos»). */
  nutrients: z.record(z.string(), z.number().finite().min(0).max(1_000_000)).optional(),
  /** v3.4 NC3 · Código de barras propio de la dueña (va en `raw.barcode`, no en la columna común y única). */
  barcode: z.string().regex(/^\d{6,14}$/, "El código debe tener entre 6 y 14 cifras").nullish(),
  /** v3.6 NC14 · Alérgenos declarados por la dueña (etiquetas de OFF). Ausentes = «sin datos», nunca «sin alérgenos». */
  allergenTags: z.array(z.string()).max(14).optional(),
  allergenTraces: z.array(z.string()).max(14).optional(),
});

export async function createOwnFood(userId: string, input: z.infer<typeof ownFoodSchema>) {
  if (input.barcode) {
    const dup = await prisma.foodProduct.findFirst({ where: { ownerId: userId, source: "own", raw: { path: ["barcode"], equals: input.barcode } }, select: { id: true } });
    if (dup) throw new ApiError(409, "Ya tienes un alimento propio con ese código de barras", { code: "barcode_taken" });
  }
  return prisma.foodProduct.create({ data: ownFoodData(userId, input) });
}

/** Fila de un alimento propio (también la usa la copia de un alimento compartido, v3.6 NC12). */
export function ownFoodData(userId: string, input: z.infer<typeof ownFoodSchema>) {
  const { labelIncludesFiber, nutrients: extra, barcode, allergenTags, allergenTraces, ...food } = input;
  // El JSON manda sobre las columnas antiguas; las columnas se rellenan desde el mapa para los lectores viejos.
  const map: NutrientMap = { ...legacyFoodMap(food), ...sanitizeNutrients(extra) };
  if (map.sodium == null && map.salt != null) map.sodium = Math.round((map.salt / 2.5) * 1000);
  const carbs = netCarbs(food.carbsPer100g, map.fiber, labelIncludesFiber);
  return {
      ...food,
      brand: food.brand || null,
      carbsPer100g: carbs,
      sugarsPer100g: map.sugars ?? null,
      satFatPer100g: map.saturatedFat ?? null,
      fiberPer100g: map.fiber ?? null,
      saltPer100g: map.salt ?? null,
      ironPer100g: map.iron ?? null,
      calciumPer100g: map.calcium ?? null,
      vitDPer100g: map.vitaminD ?? null,
      b12Per100g: map.vitaminB12 ?? null,
      magnesiumPer100g: map.magnesium ?? null,
      sodiumPer100g: map.sodium ?? null,
      potassiumPer100g: map.potassium ?? null,
      nutrients: map as Prisma.InputJsonValue,
      raw: barcode ? { barcode } : undefined,
      allergens: allergenTags || allergenTraces ? (ownFoodAllergens(allergenTags, allergenTraces) as unknown as Prisma.InputJsonValue) : undefined,
      ownerId: userId,
      source: "own",
  } satisfies Prisma.FoodProductUncheckedCreateInput;
}

/** Mapa de nutrientes a partir de los campos antiguos del formulario (solo los presentes). */
function legacyFoodMap(f: z.infer<typeof ownFoodSchema>): NutrientMap {
  const m: NutrientMap = {};
  const put = (k: NutrientKey, v: number | null | undefined) => {
    if (v != null) m[k] = v;
  };
  put("sugars", f.sugarsPer100g);
  put("saturatedFat", f.satFatPer100g);
  put("fiber", f.fiberPer100g);
  put("salt", f.saltPer100g);
  put("iron", f.ironPer100g);
  put("calcium", f.calciumPer100g);
  put("vitaminD", f.vitDPer100g);
  put("vitaminB12", f.b12Per100g);
  put("magnesium", f.magnesiumPer100g);
  put("sodium", f.sodiumPer100g);
  put("potassium", f.potassiumPer100g);
  return m;
}

export async function deleteOwnFood(userId: string, id: string) {
  const { count } = await prisma.foodProduct.deleteMany({ where: { id, ownerId: userId } });
  if (!count) throw new ApiError(404, "Alimento no encontrado");
}

export async function getFoodByBarcode(barcode: string, userId?: string) {
  // v3.4 NC3 · Un alimento propio de la dueña con ese código va primero (nunca el de otra persona)
  if (userId) {
    const own = await prisma.foodProduct.findFirst({ where: { ownerId: userId, source: "own", raw: { path: ["barcode"], equals: barcode } } });
    if (own) return own;
  }
  const cached = await prisma.foodProduct.findUnique({ where: { barcode } });
  // El catálogo por código es común: un alimento propio (con dueña) nunca se sirve ni se sobrescribe aquí
  if (cached?.ownerId) throw new ApiError(404, "Producto no encontrado", { code: "off_not_found" });
  // Solo OFF se refresca; un producto guardado antes de NC1 (sin nutrientes) se vuelve a pedir una vez
  if (cached && (cached.source !== "openfoodfacts" || (cached.fetchedAt > addDays(new Date(), -CACHE_TTL_DAYS) && cached.nutrients != null && cached.allergens != null))) return cached;
  try {
    const { food, raw } = await off().product(barcode);
    const saved = await upsertOffFood(food, { raw });
    if (saved) return saved;
    if (cached) return cached;
    throw new ApiError(404, "Producto no encontrado", { code: "off_not_found" });
  } catch (err) {
    if (err instanceof OffError) {
      if (cached) return cached; // mejor un dato algo antiguo que ninguno
      throw new ApiError(err.status, err.message, { code: err.status === 404 ? "off_not_found" : "off_down" });
    }
    throw err;
  }
}

export const mealTypeEnum = z.enum(["BREAKFAST", "MID_MORNING", "LUNCH", "SNACK", "DINNER", "PRE_WORKOUT", "POST_WORKOUT", "OTHER"]);

/** v3.2 J · uuid del cliente: reenviar la misma toma desde la bandeja no la duplica. */
export const clientKeySchema = z.string().trim().min(1).max(120).optional();

/** v3.4 NC1 · Hora de la toma (instante ISO con zona); opcional. El día sigue siendo `date`. */
export const eatenAtSchema = z.iso.datetime({ offset: true }).transform((v) => new Date(v)).optional();

/** v3.4 NC2 · `time` («HH:mm», Madrid) es la forma sencilla de poner la hora; si vienen las dos, manda `eatenAt`. */
const timeField = timeSchema.optional();

export const createEntrySchema = z.union([
  z.object({
    date: isoDate,
    mealType: mealTypeEnum,
    foodProductId: z.string().optional(),
    barcode: z.string().optional(),
    quantityG: z.number().positive().max(5000),
    ironRich: z.boolean().optional(),
    clientKey: clientKeySchema,
    eatenAt: eatenAtSchema,
    time: timeField,
  }).refine((d) => d.foodProductId || d.barcode, "Indica foodProductId o barcode"),
  z.object({
    date: isoDate,
    mealType: mealTypeEnum,
    customName: z.string().trim().min(1).max(200),
    quantityG: z.number().positive().max(5000),
    kcal: z.number().min(0).max(10_000),
    proteinG: z.number().min(0).max(1000),
    carbsG: z.number().min(0).max(1000),
    fatG: z.number().min(0).max(1000),
    fiberG: z.number().min(0).max(500).nullish(),
    sugarsG: z.number().min(0).max(1000).nullish(),
    ironRich: z.boolean().optional(),
    clientKey: clientKeySchema,
    eatenAt: eatenAtSchema,
    time: timeField,
  }),
]);

export async function createEntry(userId: string, input: z.infer<typeof createEntrySchema>) {
  const { clientKey } = input;
  if (clientKey) {
    const dup = await findEntry(userId, clientKey);
    if (dup) return dup;
  }
  try {
    return await insertEntry(userId, input);
  } catch (err) {
    // Dos reenvíos a la vez de la misma toma: gana el primero
    if (clientKey && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const dup = await findEntry(userId, clientKey);
      if (dup) return dup;
    }
    throw err;
  }
}

const entryInclude = { foodProduct: { select: { name: true, brand: true, imageUrl: true } } } as const;
const findEntry = (userId: string, clientKey: string) => prisma.macros.findUnique({ where: { userId_clientKey: { userId, clientKey } }, include: entryInclude });

async function insertEntry(userId: string, input: z.infer<typeof createEntrySchema>) {
  const date = dateOnly(input.date);
  if ("customName" in input) {
    const { date: _d, time, ...rest } = input;
    void _d;
    return prisma.macros.create({ data: { userId, date, ...rest, eatenAt: rest.eatenAt ?? (time ? eatenAtFromTime(input.date, time) : undefined) }, include: entryInclude });
  }
  const product = input.foodProductId
    ? await prisma.foodProduct.findUnique({ where: { id: input.foodProductId } })
    : await getFoodByBarcode(input.barcode!, userId);
  // Los alimentos propios de otra persona no existen para ti
  if (!product || (product.ownerId && product.ownerId !== userId)) throw new ApiError(404, "Producto no encontrado");
  if (product.kcalPer100g == null) throw new ApiError(422, "El producto no tiene datos nutricionales; regístralo manualmente");
  // Foto de los nutrientes de la toma (solo los que trae el alimento: lo que falta queda «sin datos»)
  const nutrients = scaleNutrients(foodNutrients(product), input.quantityG);
  return prisma.macros.create({
    data: {
      userId,
      date,
      mealType: input.mealType,
      foodProductId: product.id,
      quantityG: input.quantityG,
      ...macrosForQuantity(product, input.quantityG),
      ...legacyEntryColumns(nutrients),
      nutrients: nutrients as Prisma.InputJsonValue,
      eatenAt: input.eatenAt ?? (input.time ? eatenAtFromTime(input.date, input.time) : undefined),
      ironRich: input.ironRich ?? false,
      clientKey: input.clientKey,
    },
    include: entryInclude,
  });
}

/** v3.4 NC1 · Azúcar y fibra del día con cuántas tomas traen el dato; sin ninguna, `value: null` («sin datos»). */
export function dayExtras(list: NutrientMap[]) {
  const sum = (k: "sugars" | "fiber") => {
    const known = list.filter((m) => m[k] != null);
    return { value: known.length ? Math.round(known.reduce((a, m) => a + (m[k] ?? 0), 0) * 10) / 10 : null, known: known.length, of: list.length };
  };
  return { sugarsG: sum("sugars"), fiberG: sum("fiber") };
}

/** Diario de un día: entradas, totales y objetivo efectivo (manual > regla por sesión > regla por día > base). */
export type EnergyBreakdown = {
  bmr: number;
  baseKcal: number;
  /** NE3 · desplazamiento del día (cambia el factor de actividad); «base» = el de siempre. */
  commute?: "bike" | "car" | "base";
  sessionsKcal: number;
  adjustKcal: number;
  method: "cunningham" | "mifflin" | null;
  sessions: Array<{ title: string; kcal: number; source: string; planned: boolean }>;
  warnings: string[];
  floorsG: FloorsG | null;
};
/** NE2: lo que necesita el editor de un día (unidades por macro) sin otra consulta. */
export type PlanCtx = { weightKg: number | null; floors: Floors; flex: Flex; kind: SessionKind; autoKcal: number | null; plan: DayPlan; custom: boolean };

/**
 * Día del diario. `viewer: "pro"` (v3.6 NC12, vista de la profesional con ámbito NUTRITION): nunca calcula ni devuelve
 * el modelo de energía (basal de Cunningham = ISAK cifrado), el plan de macros (g/kg revela el peso) ni «lo que queda»;
 * si el objetivo del día saldría de ellos, `goal` = null y `goalHidden` = true.
 */
export async function getDay(userId: string, day: string, opts: { viewer?: "owner" | "pro" } = {}) {
  const pro = opts.viewer === "pro";
  const date = dateOnly(day);
  const dayEnd = new Date(date.getTime() + 86_400_000);
  const [entries, goal, daySessions, competitions, prefs] = await Promise.all([
    prisma.macros.findMany({
      where: { userId, date },
      orderBy: [{ eatenAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      include: { foodProduct: { select: { name: true, brand: true, imageUrl: true, barcode: true } } },
    }),
    prisma.nutritionGoal.findFirst({ where: { userId, effectiveFrom: { lte: date } }, orderBy: { effectiveFrom: "desc" } }),
    prisma.trainingSession.findMany({
      where: { userId, date, status: { in: ["COMPLETED", "PLANNED"] } },
      select: {
        type: true,
        durationSec: true,
        sessionRpe: true,
        technical: { select: { event: true } },
        strength: { select: { id: true } },
        track: { select: { modality: true, distanceM: true, _count: { select: { intervals: true } } } },
      },
    }),
    prisma.calendarEvent.count({ where: { userId, type: "COMPETITION", startAt: { gte: date, lt: dayEnd } } }),
    getPrefs(userId),
  ]);
  const trained = daySessions.length;
  // Hidratos antiguos (solo si no hay reglas nuevas): lanzamientos, gimnasio o descanso.
  const legacyKind = carbDay(daySessions.map((s) => ({ event: s.technical?.event ?? null, strength: Boolean(s.strength) || s.type === "STRENGTH" })));
  const kind = sessionKind(
    daySessions.map((s) => ({
      type: s.type,
      hasStrength: Boolean(s.strength),
      hasTechnical: s.technical != null,
      durationSec: s.durationSec,
      sessionRpe: s.sessionRpe,
      track: s.track ? { modality: s.track.modality, distanceM: s.track.distanceM, intervals: s.track._count.intervals } : null,
    })),
    competitions > 0,
    prefs,
  );
  let resolved = resolveDayTarget({ base: goal, trained: trained > 0, kind, isoDay: day, prefs, legacyKind });
  // Bloque NE: con el modelo de energía activo (y sin objetivo marcado a mano) el objetivo sale de basal + actividad + sesiones.
  // Bloque NE2: un plan de macros (el de la fecha o el de su día de la semana) reparte las kcal con los mínimos de la usuaria.
  let energy: EnergyBreakdown | null = null;
  let planCtx: PlanCtx | null = null;
  let goalHidden = false;
  if (pro && resolved.source !== "manual") {
    if (prefs.energyModel.enabled || planFor(prefs, day, weekdayOf(day)) || isDayPlan(prefs.nutritionDayTargets[day])) {
      resolved = { ...resolved, goal: null };
      goalHidden = true;
    }
  } else if (resolved.source !== "manual") {
    const dayPlan = planFor(prefs, day, weekdayOf(day));
    const custom = isDayPlan(prefs.nutritionDayTargets[day]);
    const ctxBase = { floors: prefs.macroFloors, flex: prefs.macroPlan.flex, kind, custom };
    if (prefs.energyModel.enabled) {
      const e = await energyTargetForDay(userId, day);
      if (e) {
        const d = e.day;
        const w = e.weightKg;
        // Con «reglas», proteína y grasa son las del objetivo resuelto y los hidratos absorben la diferencia de kcal.
        const protein = resolved.goal?.proteinG ?? Math.round(1.8 * (w ?? 70));
        const fat = resolved.goal?.fatG ?? Math.round(1 * (w ?? 70));
        const m = d.macros ?? { kcal: d.energy.targetKcal, proteinG: protein, fatG: fat, carbsG: Math.max(0, Math.round((d.energy.targetKcal - protein * 4 - fat * 9) / 4)) };
        resolved = { ...resolved, goal: { kcal: m.kcal, proteinG: m.proteinG, carbsG: m.carbsG, fatG: m.fatG, fiberG: goal?.fiberG ?? null }, source: "energy", label: d.plan && d.macros ? "Plan de macros con tu gasto del día" : "Calculado: basal + actividad + sesiones" };
        energy = { bmr: d.energy.bmr, baseKcal: d.energy.baseKcal, commute: d.neat.mode, sessionsKcal: d.energy.sessionsKcal, adjustKcal: d.energy.adjustKcal, method: e.method, sessions: d.sessions.map((s) => ({ title: s.title, kcal: s.kcal, source: s.source, planned: s.planned })), warnings: d.warnings, floorsG: d.floorsG };
        planCtx = { ...ctxBase, weightKg: w, autoKcal: d.energy.targetKcal, plan: d.plan ?? DEFAULT_DAY_PLAN };
      }
    } else if (dayPlan) {
      const autoKcal = resolved.goal?.kcal ?? null;
      const { result, weightKg } = await planOnlyForDay(userId, dayPlan, kind, autoKcal);
      planCtx = { ...ctxBase, weightKg, autoKcal, plan: dayPlan };
      if (result.ok) {
        resolved = { ...resolved, goal: { kcal: result.kcal, proteinG: result.proteinG, carbsG: result.carbsG, fatG: result.fatG, fiberG: goal?.fiberG ?? null }, source: "plan", label: "Plan de macros" };
        energy = { bmr: 0, baseKcal: 0, sessionsKcal: 0, adjustKcal: 0, method: null, sessions: [], warnings: result.warnings, floorsG: result.floorsG };
      }
    }
  }
  const totals = entries.reduce(
    (t, e) => ({
      kcal: t.kcal + e.kcal,
      proteinG: t.proteinG + e.proteinG,
      carbsG: t.carbsG + e.carbsG,
      fatG: t.fatG + e.fatG,
      fiberG: t.fiberG + (e.fiberG ?? 0),
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 },
  );
  const r1 = (x: number) => Math.round(x * 10) / 10;
  // NE3 · «Lo que te queda hoy»: solo hoy o días futuros y con objetivo; el mínimo de hidratos es el del día (macroFloors)
  let remaining: Remaining | null = null;
  if (!pro && resolved.goal && day >= toIsoDay(today())) {
    const g = resolved.goal;
    const weightKg = energy ? (planCtx?.weightKg ?? null) : (await energyProfile(userId)).weightKg;
    const carbsFloorG = energy?.floorsG?.carbsG ?? (weightKg ? floorsInGrams(prefs.macroFloors, weightKg, kind, g.kcal).carbsG : null);
    remaining = remainingToday({ goal: g, eaten: { kcal: totals.kcal, proteinG: totals.proteinG, carbsG: totals.carbsG, fatG: totals.fatG }, carbsFloorG });
  }
  const extra = dayExtras(entries.map((e) => entryNutrients(e)));
  return {
    date: day,
    isTrainingDay: trained > 0,
    carbDay: legacyKind,
    carbsAdjusted: resolved.legacyCarbDay,
    target: { source: resolved.source, kind: resolved.kind, label: resolved.label },
    entries,
    totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, r1(v)])),
    /** v3.4 NC1 · Azúcar y fibra del día: suma de lo conocido y en cuántas tomas hay dato (null = sin datos, nunca 0). */
    extra,
    goal: resolved.goal,
    goalHidden,
    energy,
    planCtx,
    remaining,
  };
}

/** Marca (o cambia) a mano el objetivo de una fecha; prevalece sobre las reglas. Poda las de hace más de 90 días. */
export async function setDayTarget(userId: string, day: string, t: { kcal: number; proteinG: number; carbsG: number; fatG: number } | DayPlan) {
  const prefs = await getPrefs(userId);
  const nutritionDayTargets = pruneDayTargets({ ...prefs.nutritionDayTargets, [day]: t }, toIsoDay(today()));
  await updatePrefs(userId, { nutritionDayTargets });
}

/** Vuelve al objetivo automático de esa fecha. */
export async function clearDayTarget(userId: string, day: string) {
  const prefs = await getPrefs(userId);
  const { [day]: _removed, ...rest } = prefs.nutritionDayTargets;
  void _removed;
  await updatePrefs(userId, { nutritionDayTargets: rest });
}

/**
 * Lo que necesita el editor por unidades de un día, **en cualquier modo** (también sin el modelo de energía ni objetivo
 * general): el peso, los mínimos y, si no hay kcal automáticas, el plan parte con kcal fijas para poder repartir.
 */
export async function dayPlanCtx(userId: string, day: string): Promise<PlanCtx> {
  const d = await getDay(userId, day);
  if (d.planCtx) return d.planCtx;
  const [prefs, profile] = await Promise.all([getPrefs(userId), energyProfile(userId)]);
  const autoKcal = d.goal?.kcal ?? null;
  const entry = prefs.nutritionDayTargets[day];
  const plan: DayPlan = isDayPlan(entry) ? entry : autoKcal == null ? { ...DEFAULT_DAY_PLAN, kcal: { mode: "fixed", value: 2200 } } : DEFAULT_DAY_PLAN;
  return { weightKg: profile.weightKg, floors: prefs.macroFloors, flex: prefs.macroPlan.flex, kind: d.target.kind, autoKcal, plan, custom: isDayPlan(entry) };
}
