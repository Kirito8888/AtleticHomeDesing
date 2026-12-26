import "server-only";

import { z } from "zod";

import { COACH_ALLERGIES, allergiesConsented } from "@/lib/coach/allergy-consent";
import {
  type AllergenCheck,
  warningText,
  type AllergyProfileData,
  allergenCheck,
  combineChecks,
  isAllergenTag,
  MAX_ALLERGY_ITEMS,
  MAX_OTHER,
  MAX_OTHER_LEN,
  readFoodAllergens,
} from "@/lib/nutrition/allergens";
import { dayItems, type MenuDraft, type MenuPayload } from "@/lib/nutrition/menu";
import { recipeFoodIds } from "@/lib/nutrition/share";
import { ensureHealthConsent, recordConsent } from "@/lib/privacy/service";
import { prisma } from "@/lib/prisma";
import type { AuditContext } from "@/lib/security/audit";
import { dataKeyConfigured, openJson, sealJson } from "@/lib/security/data-key";

/**
 * v3.6 NC14 · Alergias e intolerancias de la usuaria. **Salud (art. 9):** todo va cifrado en `AllergyProfile.data`. Solo la
 * dueña lo lee y lo escribe; la profesional solo ve la lista con el ámbito `NUTRITION`, `COACH_NUTRITION` **y**
 * `COACH_ALLERGIES` (`proAllergies`), y nunca puede cambiarla. Nada de esto llega a la IA, el informe ni el `.ics`.
 */

export const allergyInputSchema = z.object({
  items: z
    .array(z.object({ tag: z.string().refine(isAllergenTag, "Alérgeno no válido"), kind: z.enum(["ALLERGY", "INTOLERANCE"]) }))
    .max(MAX_ALLERGY_ITEMS),
  other: z.array(z.string().trim().min(1).max(MAX_OTHER_LEN)).max(MAX_OTHER).default([]),
  /** Dejar que mi profesional (con acceso a mi nutrición) vea esta lista. */
  share: z.boolean().optional(),
});

const EMPTY: AllergyProfileData = { items: [], other: [] };

export function parseStored(sealed: string | null | undefined): AllergyProfileData {
  if (!sealed) return EMPTY;
  const v = openJson<Partial<AllergyProfileData>>(sealed);
  return {
    items: (v.items ?? []).filter((i) => isAllergenTag(i.tag) && (i.kind === "ALLERGY" || i.kind === "INTOLERANCE")),
    other: (v.other ?? []).slice(0, MAX_OTHER),
  };
}

/** Lista de la dueña y si la comparte. Sin clave de cifrado en el servidor, lista vacía (no bloquea el diario). */
export async function getAllergyProfile(userId: string) {
  const [row, shared] = await Promise.all([
    dataKeyConfigured() ? prisma.allergyProfile.findUnique({ where: { userId }, select: { data: true, updatedAt: true } }) : null,
    allergiesConsented([userId]),
  ]);
  return { ...parseStored(row?.data), shared: shared.has(userId), updatedAt: row?.updatedAt ?? null, encryption: dataKeyConfigured() };
}

export async function saveAllergyProfile(userId: string, input: unknown, ctx: AuditContext = {}) {
  const i = allergyInputSchema.parse(input);
  const seen = new Set<string>();
  const items = i.items.filter((x) => !seen.has(x.tag) && seen.add(x.tag)) as AllergyProfileData["items"];
  await ensureHealthConsent(userId);
  const data = sealJson({ items, other: [...new Set(i.other)] } satisfies AllergyProfileData);
  await prisma.allergyProfile.upsert({ where: { userId }, create: { userId, data }, update: { data } });
  if (i.share !== undefined) {
    const now = (await allergiesConsented([userId])).has(userId);
    if (now !== i.share) await recordConsent(userId, COACH_ALLERGIES, i.share, ctx);
  }
}

/** Borra la lista y retira el consentimiento de compartirla. */
export async function deleteAllergyProfile(userId: string, ctx: AuditContext = {}) {
  await prisma.allergyProfile.deleteMany({ where: { userId } });
  if ((await allergiesConsented([userId])).has(userId)) await recordConsent(userId, COACH_ALLERGIES, false, ctx);
}

/** Para la exportación (solo con `sensitive=1`): lista descifrada. */
export async function exportAllergies(userId: string) {
  const row = await prisma.allergyProfile.findUnique({ where: { userId }, select: { data: true } });
  return row ? parseStored(row.data) : null;
}

/** Restauración: reescribe la lista si la cuenta no tiene ninguna. */
export async function restoreAllergies(userId: string, data: unknown) {
  const p = allergyInputSchema.safeParse(data);
  if (!p.success) return false;
  if (await prisma.allergyProfile.findUnique({ where: { userId }, select: { userId: true } })) return false;
  await prisma.allergyProfile.create({ data: { userId, data: sealJson({ items: p.data.items, other: p.data.other }) } });
  return true;
}

/** Etiquetas de la lista de la dueña (vacío si no hay lista o el servidor no puede abrirla). */
export async function profileTagsOf(userId: string): Promise<string[]> {
  if (!dataKeyConfigured()) return [];
  const row = await prisma.allergyProfile.findUnique({ where: { userId }, select: { data: true } });
  return parseStored(row?.data).items.map((i) => i.tag);
}

// ── Cruces ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Aviso por alimento (id → cruce) para una lista de etiquetas. */
export async function checkFoodIds(tags: string[], foodIds: string[]): Promise<Map<string, AllergenCheck>> {
  const out = new Map<string, AllergenCheck>();
  const ids = [...new Set(foodIds)];
  if (!tags.length || !ids.length) return out;
  const foods = await prisma.foodProduct.findMany({ where: { id: { in: ids } }, select: { id: true, allergens: true } });
  const byId = new Map(foods.map((f) => [f.id, f.allergens]));
  for (const id of ids) out.set(id, allergenCheck(tags, readFoodAllergens(byId.get(id))));
  return out;
}

/** Aviso de una receta: unión de sus ingredientes; uno sin alimento enlazado o sin datos la deja «sin datos». */
export function checkRecipeItems(tags: string[], items: unknown, byFood: Map<string, AllergenCheck>): AllergenCheck {
  if (!tags.length) return { contains: [], traces: [], unknown: false };
  const list = Array.isArray(items) ? (items as { foodId?: string }[]) : [];
  if (!list.length) return { contains: [], traces: [], unknown: false };
  return combineChecks(list.map((it) => (it.foodId && byFood.get(it.foodId)) || { contains: [], traces: [], unknown: true }));
}

/**
 * Aviso de un grupo de alimentos (comida favorita): unión de sus elementos; uno sin alimento enlazado (anotado a mano) o sin datos
 * lo deja «sin datos». `foodIds` lleva un elemento por línea, `null` si no hay alimento. Sin lista de la usuaria, null.
 */
export function groupWarning(tags: string[], foodIds: (string | null)[], byFood: Map<string, AllergenCheck>): string | null {
  if (!tags.length || !foodIds.length) return null;
  return warningText(combineChecks(foodIds.map((id) => (id && byFood.get(id)) || { contains: [], traces: [], unknown: true })));
}

/** v3.13.1 · Cruce de cada toma del diario (id de toma → cruce) para avisar al copiarla. Anotada a mano o sin datos = «sin datos». Sin lista, vacío. */
export async function entryChecks(tags: string[], entries: { id: string; foodProductId: string | null }[]): Promise<Record<string, AllergenCheck>> {
  if (!tags.length || !entries.length) return {};
  const byFood = await checkFoodIds(tags, entries.flatMap((e) => (e.foodProductId ? [e.foodProductId] : [])));
  return Object.fromEntries(entries.map((e) => [e.id, (e.foodProductId && byFood.get(e.foodProductId)) || { contains: [], traces: [], unknown: true }]));
}

/** Avisos de varias recetas (id de receta → cruce). */
export async function checkRecipes(tags: string[], recipes: { id: string; items: unknown }[]): Promise<Map<string, AllergenCheck>> {
  const out = new Map<string, AllergenCheck>();
  if (!tags.length || !recipes.length) return out;
  const byFood = await checkFoodIds(tags, recipes.flatMap((r) => recipeFoodIds(r.items)));
  for (const r of recipes) out.set(r.id, checkRecipeItems(tags, r.items, byFood));
  return out;
}


/**
 * Avisos de un menú congelado (NC13) con una lista de etiquetas: por día, el texto de cada elemento (en el orden de `dayItems`)
 * y el del día. Un alimento sin datos en la foto, o un ingrediente de receta sin alimento enlazado, queda «sin datos».
 */
export async function menuWarnings(tags: string[], payload: MenuPayload): Promise<{ items: (string | null)[]; day: string | null }[]> {
  if (!tags.length) return payload.days.map((d) => ({ items: dayItems(d).map(() => null), day: null }));
  const byFood = await checkFoodIds(
    tags,
    Object.values(payload.recipes).flatMap((r) => recipeFoodIds(r.items)),
  );
  const recipeChecks = new Map(Object.entries(payload.recipes).map(([id, r]) => [id, checkRecipeItems(tags, r.items, byFood)]));
  const foodCheck = (ref: string): AllergenCheck => {
    const f = payload.foods[ref]?.food;
    if (!f || (!f.allergenTags && !f.allergenTraces)) return { contains: [], traces: [], unknown: true };
    return allergenCheck(tags, { tags: (f.allergenTags ?? []) as never, traces: (f.allergenTraces ?? []) as never, known: true });
  };
  return payload.days.map((d) => {
    const checks = dayItems(d).map(({ item }) => (item.kind === "RECIPE" ? (recipeChecks.get(item.ref) ?? { contains: [], traces: [], unknown: true }) : foodCheck(item.ref)));
    return { items: checks.map(warningText), day: warningText(combineChecks(checks)) };
  });
}

/**
 * Avisos del borrador de la profesional (antes de enviar) con las alergias que la clienta le comparte. Clave
 * `día:comida:posición:id` → texto; la comida y el alimento se leen tal cual están hoy (el envío congela otra foto).
 */
export async function draftWarnings(authorId: string, tags: string[], draft: MenuDraft): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!tags.length) return out;
  const all = draft.days.flatMap((d) => Object.values(d.meals).flatMap((l) => l ?? []));
  const recipeIds = [...new Set(all.flatMap((i) => (i.kind === "RECIPE" ? [i.recipeId] : [])))];
  const recipes = recipeIds.length ? await prisma.recipe.findMany({ where: { id: { in: recipeIds }, userId: authorId }, select: { id: true, items: true } }) : [];
  const [recipeChecks, foodChecks] = await Promise.all([
    checkRecipes(tags, recipes),
    checkFoodIds(tags, all.flatMap((i) => (i.kind === "FOOD" ? [i.foodId] : []))),
  ]);
  draft.days.forEach((d, di) => {
    for (const [meal, list] of Object.entries(d.meals)) {
      (list ?? []).forEach((it, k) => {
        const c = it.kind === "RECIPE" ? recipeChecks.get(it.recipeId) : foodChecks.get(it.foodId);
        const t = c ? warningText(c) : null;
        if (t) out[`${di}:${meal}:${k}:${it.kind === "RECIPE" ? it.recipeId : it.foodId}`] = t;
      });
    }
  });
  return out;
}

/** Avisos del plan semanal de la dueña (id de entrada → texto). Sin lista de alergias, vacío. */
export async function planWarnings(userId: string, entryIds: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const tags = await profileTagsOf(userId);
  if (!tags.length || !entryIds.length) return out;
  const rows = await prisma.mealPlanEntry.findMany({ where: { userId, id: { in: entryIds } }, select: { id: true, foodId: true, recipe: { select: { id: true, items: true } } } });
  const [recipeChecks, foodChecks] = await Promise.all([
    checkRecipes(tags, rows.flatMap((r) => (r.recipe ? [r.recipe] : []))),
    checkFoodIds(tags, rows.flatMap((r) => (r.foodId ? [r.foodId] : []))),
  ]);
  for (const r of rows) {
    const c = r.recipe ? recipeChecks.get(r.recipe.id) : r.foodId ? foodChecks.get(r.foodId) : null;
    const t = c ? warningText(c) : null;
    if (t) out[r.id] = t;
  }
  return out;
}

/** Aviso de una receta de la dueña (para usarla o planificarla). */
export async function recipeWarning(userId: string, recipe: { id: string; items: unknown }): Promise<string | null> {
  const tags = await profileTagsOf(userId);
  if (!tags.length) return null;
  const c = (await checkRecipes(tags, [recipe])).get(recipe.id);
  return c ? warningText(c) : null;
}
