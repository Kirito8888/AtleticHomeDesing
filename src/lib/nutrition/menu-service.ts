import "server-only";

import { z } from "zod";

import { ApiError } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/session";
import { dateOnly } from "@/lib/dates";
import {
  acceptMenuSchema,
  dayItems,
  daysToApply,
  type MenuDraft,
  type MenuPayload,
  menuDayMacros,
  menuDraftSchema,
  menuDayDate,
  menuPayloadSchema,
  menuSummary,
  MENUS_PER_DAY,
  nextStatus,
  itemMacros,
  itemName,
  type PayloadItem,
} from "@/lib/nutrition/menu";
import type { PlanMeal } from "@/lib/nutrition/planning";
import { resolveNutritionClient } from "@/lib/nutrition/pro-view";
import { foodPayload, recipeFoodIds, recipePayload } from "@/lib/nutrition/share";
import { menuWarnings, profileTagsOf } from "@/lib/nutrition/allergy-service";
import { copyFoodPayload, copyRecipePayload } from "@/lib/nutrition/share-service";
import { prisma } from "@/lib/prisma";
import { recordEvent, type AuditContext } from "@/lib/security/audit";
import type { Prisma } from "@/generated/prisma/client";

/**
 * v3.6 NC13 · Menús de una profesional para una clienta. La profesional compone un borrador (días × comidas con sus recetas
 * y alimentos) y lo envía: se congela una foto saneada (`payload`) y la clienta lo ve como **borrador**; hasta que lo acepta
 * (entero o por días) no existe ningún `MealPlanEntry`. Al aceptar se copian a su cuenta las recetas y los alimentos propios
 * de la profesional (una sola vez por menú) y los del catálogo común se enlazan. Una ficha gestionada (sin cuenta) no
 * acepta: la entrenadora dueña de la ficha lo aplica en su nombre. Sin IA, sin chat.
 *
 * Acceso de la profesional: la dueña de la ficha, o con vínculo ACTIVO + ámbito `NUTRITION` + consentimiento
 * (`resolveNutritionClient`: sin vínculo/otro club/art. 18 → 404; sin ámbito o consentimiento → 403).
 */

export const saveMenuSchema = menuDraftSchema;

type Access = { clientId: string; managed: boolean; archived: boolean };

/** Quién es la clienta para esta profesional. Ficha ajena o inexistente → 404. */
export async function resolveMenuClient(user: CurrentUser, clientId: string, mode: "read" | "write"): Promise<Access> {
  if ((user.role !== "COACH" && user.role !== "ADMIN") || !clientId || clientId === user.id) throw new ApiError(404, "No encontrado");
  const c = await prisma.user.findUnique({ where: { id: clientId }, select: { id: true, managedById: true, processingRestrictedAt: true, managedProfile: { select: { archivedAt: true } } } });
  if (!c) throw new ApiError(404, "No encontrado");
  if (c.managedById) {
    if (c.managedById !== user.id) throw new ApiError(404, "No encontrado");
    // v3.11 E11 · art. 18: con el tratamiento limitado no se leen ni se escriben menús (la ficha solo se conserva)
    if (c.processingRestrictedAt) throw new ApiError(403, "El tratamiento de esta ficha está limitado");
    const archived = Boolean(c.managedProfile?.archivedAt);
    if (archived && mode === "write") throw new ApiError(403, "La ficha está archivada");
    return { clientId, managed: true, archived };
  }
  await resolveNutritionClient(user, clientId);
  return { clientId, managed: false, archived: false };
}

/** Comprueba referencias del borrador y construye la foto congelada. Ajeno o inexistente → 404; sin macros → 422. */
async function buildPayload(authorId: string, draft: MenuDraft): Promise<MenuPayload> {
  const items = draft.days.flatMap((d) => Object.values(d.meals).flatMap((l) => l ?? []));
  const recipeIds = [...new Set(items.flatMap((i) => (i.kind === "RECIPE" ? [i.recipeId] : [])))];
  const foodIds = [...new Set(items.flatMap((i) => (i.kind === "FOOD" ? [i.foodId] : [])))];
  const [recipes, foods] = await Promise.all([
    recipeIds.length ? prisma.recipe.findMany({ where: { id: { in: recipeIds }, userId: authorId } }) : [],
    foodIds.length ? prisma.foodProduct.findMany({ where: { id: { in: foodIds }, OR: [{ ownerId: null }, { ownerId: authorId, source: "own" }] } }) : [],
  ]);
  if (recipes.length !== recipeIds.length) throw new ApiError(404, "Receta no encontrada");
  if (foods.length !== foodIds.length) throw new ApiError(404, "Alimento no encontrado");
  const linked = [...new Set(recipes.flatMap((r) => recipeFoodIds(r.items)))];
  const common = new Set(linked.length ? (await prisma.foodProduct.findMany({ where: { id: { in: linked }, ownerId: null }, select: { id: true } })).map((c) => c.id) : []);
  const out: MenuPayload = { recipes: {}, foods: {}, days: [] };
  for (const r of recipes) {
    const p = recipePayload(r, common);
    if (!p) throw new ApiError(422, `La receta «${r.name}» no se puede enviar (revisa sus ingredientes)`);
    out.recipes[r.id] = p;
  }
  for (const f of foods) {
    if (f.kcalPer100g == null || f.proteinPer100g == null || f.carbsPer100g == null || f.fatPer100g == null) throw new ApiError(422, `«${f.name}» no tiene macros completas`);
    out.foods[f.id] = { common: f.ownerId ? null : f.id, food: foodPayload(f) };
  }
  out.days = draft.days.map((d) => ({
    meals: Object.fromEntries(
      Object.entries(d.meals)
        .filter(([, l]) => l?.length)
        .map(([m, l]) => [m, l!.map((i): PayloadItem => (i.kind === "RECIPE" ? { kind: "RECIPE", ref: i.recipeId, servings: i.servings } : { kind: "FOOD", ref: i.foodId, grams: i.grams }))]),
    ),
  }));
  return menuPayloadSchema.parse(out);
}

const row = (m: { id: string; name: string; note: string | null; days: number; status: string; acceptedDays: number[]; sentAt: Date | null; decidedAt: Date | null; createdAt: Date }) => ({
  id: m.id,
  name: m.name,
  note: m.note,
  days: m.days,
  status: m.status,
  acceptedDays: m.acceptedDays,
  sentAt: m.sentAt,
  decidedAt: m.decidedAt,
  createdAt: m.createdAt,
});

// ── Profesional ────────────────────────────────────────────────────────────────────────────────────────────────

/** Menús que esta profesional ha hecho para la clienta (solo los suyos). */
export async function listMenusFor(user: CurrentUser, clientId: string) {
  const a = await resolveMenuClient(user, clientId, "read");
  const rows = await prisma.mealMenu.findMany({ where: { authorId: user.id, clientId }, orderBy: { updatedAt: "desc" }, take: 100 });
  return { managed: a.managed, archived: a.archived, menus: rows.map(row) };
}

export async function createMenu(user: CurrentUser, clientId: string, raw: unknown) {
  const a = await resolveMenuClient(user, clientId, "write");
  const draft = saveMenuSchema.parse(raw);
  await buildPayload(user.id, draft);
  if ((await prisma.mealMenu.count({ where: { authorId: user.id, clientId, status: "DRAFT" } })) >= 30) throw new ApiError(409, "Demasiados borradores para esta persona: borra alguno");
  const m = await prisma.mealMenu.create({ data: { authorId: user.id, clientId: a.clientId, name: draft.name, note: draft.note ?? null, days: draft.days.length, draft: draft as Prisma.InputJsonValue } });
  return { id: m.id };
}

async function ownMenu(user: CurrentUser, id: string) {
  const m = await prisma.mealMenu.findFirst({ where: { id, authorId: user.id } });
  if (!m) throw new ApiError(404, "No encontrado");
  // Mantiene el acceso a la clienta: sin consentimiento o vínculo, la profesional ya no gestiona el menú
  const a = await resolveMenuClient(user, m.clientId, "read");
  return { m, a };
}

export async function getMenuForAuthor(user: CurrentUser, id: string) {
  const { m, a } = await ownMenu(user, id);
  const payload = m.payload ? menuPayloadSchema.safeParse(m.payload).data : undefined;
  const draft = menuDraftSchema.parse(m.draft);
  return { ...row(m), clientId: m.clientId, managed: a.managed, archived: a.archived, draft, names: await draftNames(draft), summary: payload ? menuSummary(payload) : null };
}

/** Nombres de las recetas y alimentos de un borrador (para pintar el editor). */
async function draftNames(draft: MenuDraft): Promise<Record<string, string>> {
  const items = draft.days.flatMap((d) => Object.values(d.meals).flatMap((l) => l ?? []));
  const rIds = items.flatMap((i) => (i.kind === "RECIPE" ? [i.recipeId] : []));
  const fIds = items.flatMap((i) => (i.kind === "FOOD" ? [i.foodId] : []));
  const [rs, fs] = await Promise.all([
    rIds.length ? prisma.recipe.findMany({ where: { id: { in: rIds } }, select: { id: true, name: true } }) : [],
    fIds.length ? prisma.foodProduct.findMany({ where: { id: { in: fIds } }, select: { id: true, name: true } }) : [],
  ]);
  return Object.fromEntries([...rs, ...fs].map((x) => [x.id, x.name]));
}

/** Recetas propias de la profesional para el editor (los alimentos se buscan con la búsqueda de siempre). */
export const menuEditorRecipes = (user: CurrentUser) => prisma.recipe.findMany({ where: { userId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true, servings: true }, take: 300 });

/** Nombre de la clienta o ficha para la cabecera (misma comprobación de acceso que el resto). */
export async function menuClientName(user: CurrentUser, clientId: string) {
  await resolveMenuClient(user, clientId, "read");
  const c = await prisma.user.findUnique({ where: { id: clientId }, select: { name: true, email: true, managedProfile: { select: { alias: true } } } });
  return c?.managedProfile?.alias ?? c?.name ?? c?.email ?? "Clienta";
}

export async function updateMenu(user: CurrentUser, id: string, raw: unknown) {
  const { m } = await ownMenu(user, id);
  await resolveMenuClient(user, m.clientId, "write");
  if (m.status !== "DRAFT") throw new ApiError(409, "Solo se puede editar un borrador que aún no se ha enviado");
  const draft = saveMenuSchema.parse(raw);
  await buildPayload(user.id, draft);
  const { count } = await prisma.mealMenu.updateMany({ where: { id, authorId: user.id, status: "DRAFT" }, data: { name: draft.name, note: draft.note ?? null, days: draft.days.length, draft: draft as Prisma.InputJsonValue } });
  if (!count) throw new ApiError(409, "El menú ya no es un borrador");
}

export async function deleteMenu(user: CurrentUser, id: string) {
  const { m } = await ownMenu(user, id);
  if (m.status !== "DRAFT") throw new ApiError(409, "Solo se puede borrar un borrador: retira el menú si ya está enviado");
  await prisma.mealMenu.deleteMany({ where: { id, authorId: user.id, status: "DRAFT" } });
}

/** Congela la foto y deja el menú enviado. Si ya estaba enviado, no vuelve a enviarse (409). */
export async function sendMenu(user: CurrentUser, id: string, ctx: AuditContext = {}, now = new Date()) {
  const { m, a } = await ownMenu(user, id);
  await resolveMenuClient(user, m.clientId, "write");
  if (m.status !== "DRAFT") throw new ApiError(409, "Este menú ya se envió");
  if (a.managed) throw new ApiError(409, "Una ficha sin cuenta no recibe menús: aplícalo a su plan");
  const recent = await prisma.mealMenu.count({ where: { authorId: user.id, sentAt: { gte: new Date(now.getTime() - 86_400_000) } } });
  if (recent >= MENUS_PER_DAY) throw new ApiError(429, "Has enviado muchos menús hoy; vuelve a intentarlo mañana");
  const payload = await buildPayload(user.id, menuDraftSchema.parse(m.draft));
  const { count } = await prisma.mealMenu.updateMany({ where: { id, authorId: user.id, status: "DRAFT" }, data: { status: "SENT", payload: payload as Prisma.InputJsonValue, sentAt: now } });
  if (!count) throw new ApiError(409, "Este menú ya se envió");
  await recordEvent(user.id, "SHARE_LINK_CREATED", ctx, "menú de comidas enviado");
}

/** La profesional retira un menú enviado: lo ya aceptado se queda en el plan de la clienta. */
export async function withdrawMenu(user: CurrentUser, id: string) {
  const { m } = await ownMenu(user, id);
  if (m.status !== "SENT" && m.status !== "PARTIAL") throw new ApiError(409, "Solo se retira un menú enviado");
  await prisma.mealMenu.updateMany({ where: { id, authorId: user.id, status: { in: ["SENT", "PARTIAL"] } }, data: { status: "WITHDRAWN", decidedAt: new Date() } });
}

// ── Aplicar días al plan ───────────────────────────────────────────────────────────────────────────────────────

type CopiedMap = { recipes: Record<string, string>; foods: Record<string, string> };

/**
 * Aplica días de un menú al plan de `targetUserId`: copia (una vez) recetas y alimentos propios de la profesional, enlaza
 * los comunes y crea los `MealPlanEntry`. Candado por menú: dos aceptaciones a la vez no duplican entradas.
 */
async function applyDays(menuId: string, targetUserId: string, input: z.infer<typeof acceptMenuSchema>, guard: (m: { clientId: string; status: string }) => void, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`mealmenu:${menuId}`}, 0))`;
    const m = await tx.mealMenu.findUnique({ where: { id: menuId } });
    if (!m) throw new ApiError(404, "No encontrado");
    guard(m);
    if (m.status !== "SENT" && m.status !== "PARTIAL") throw new ApiError(409, "Este menú ya no está disponible");
    const payload = menuPayloadSchema.parse(m.payload);
    const idx = daysToApply(payload.days.length, m.acceptedDays, input.days);
    if (!idx.length) throw new ApiError(409, "Esos días ya están aceptados");
    const copied: CopiedMap = { recipes: {}, foods: {}, ...((m.copied as Partial<CopiedMap> | null) ?? {}) };
    const need = idx.flatMap((i) => dayItems(payload.days[i]!).map((x) => x.item));
    for (const it of need) {
      if (it.kind === "RECIPE") {
        if (copied.recipes[it.ref]) continue;
        copied.recipes[it.ref] = (await copyRecipePayload(tx, targetUserId, payload.recipes[it.ref])).id;
      } else {
        if (copied.foods[it.ref]) continue;
        const f = payload.foods[it.ref]!;
        if (f.common) {
          const ok = await tx.foodProduct.findFirst({ where: { id: f.common, ownerId: null }, select: { id: true } });
          copied.foods[it.ref] = ok ? ok.id : (await copyFoodPayload(tx, targetUserId, f.food)).id;
        } else copied.foods[it.ref] = (await copyFoodPayload(tx, targetUserId, f.food)).id;
      }
    }
    const data = idx.flatMap((i) =>
      dayItems(payload.days[i]!).map(({ meal, item }) => ({
        userId: targetUserId,
        menuId,
        date: dateOnly(menuDayDate(input.startDate, i)),
        mealType: meal,
        ...(item.kind === "RECIPE" ? { recipeId: copied.recipes[item.ref]!, servings: item.servings } : { foodId: copied.foods[item.ref]!, grams: item.grams, servings: 1 }),
      })),
    );
    if (data.length) await tx.mealPlanEntry.createMany({ data });
    const accepted = [...m.acceptedDays, ...idx].sort((a, b) => a - b);
    const status = nextStatus(payload.days.length, accepted);
    await tx.mealMenu.update({ where: { id: menuId }, data: { acceptedDays: accepted, status, copied: copied as Prisma.InputJsonValue, decidedAt: status === "ACCEPTED" ? now : m.decidedAt } });
    return { applied: idx.length, entries: data.length, status };
  });
}

/** La clienta acepta el menú entero o por días. Ajeno → 404. */
export async function acceptMenu(user: CurrentUser, id: string, raw: unknown) {
  const input = acceptMenuSchema.parse(raw);
  return applyDays(id, user.id, input, (m) => {
    if (m.clientId !== user.id) throw new ApiError(404, "No encontrado");
  });
}

/** Una ficha sin cuenta: la entrenadora dueña la aplica a su plan (si aún es borrador, se envía antes). */
export async function applyMenuToManaged(user: CurrentUser, id: string, raw: unknown, ctx: AuditContext = {}) {
  const input = acceptMenuSchema.parse(raw);
  const { m, a } = await ownMenu(user, id);
  await resolveMenuClient(user, m.clientId, "write");
  if (!a.managed) throw new ApiError(409, "Esta persona tiene cuenta: debe aceptarlo ella");
  if (m.status === "DRAFT") {
    const payload = await buildPayload(user.id, menuDraftSchema.parse(m.draft));
    await prisma.mealMenu.updateMany({ where: { id, authorId: user.id, status: "DRAFT" }, data: { status: "SENT", payload: payload as Prisma.InputJsonValue, sentAt: new Date() } });
    await recordEvent(user.id, "SHARE_LINK_CREATED", ctx, "menú de comidas aplicado a una ficha");
  }
  return applyDays(id, m.clientId, input, (x) => {
    if (x.clientId !== m.clientId) throw new ApiError(404, "No encontrado");
  });
}

export async function rejectMenu(user: CurrentUser, id: string) {
  const { count } = await prisma.mealMenu.updateMany({ where: { id, clientId: user.id, status: { in: ["SENT"] } }, data: { status: "REJECTED", decidedAt: new Date() } });
  if (!count) throw new ApiError(404, "No encontrado");
}

// ── Clienta ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Menús recibidos (enviados o ya resueltos; nunca el borrador de la profesional). */
export async function menuInbox(user: CurrentUser) {
  const rows = await prisma.mealMenu.findMany({
    where: { clientId: user.id, status: { not: "DRAFT" } },
    orderBy: { sentAt: "desc" },
    take: 50,
    select: { id: true, name: true, note: true, days: true, status: true, acceptedDays: true, sentAt: true, decidedAt: true, createdAt: true, payload: true, author: { select: { name: true, email: true } } },
  });
  return rows.map((r) => {
    const p = menuPayloadSchema.safeParse(r.payload).data;
    return { ...row(r), from: r.author.name ?? r.author.email, summary: p ? menuSummary(p) : null };
  });
}

/** Detalle de un menú recibido, día por día con sus macros. Ajeno, borrador o inexistente → 404. */
export async function menuDetail(user: CurrentUser, id: string) {
  const m = await prisma.mealMenu.findFirst({ where: { id, clientId: user.id, status: { not: "DRAFT" } }, include: { author: { select: { name: true, email: true } } } });
  if (!m) throw new ApiError(404, "No encontrado");
  const p = menuPayloadSchema.parse(m.payload);
  // v3.6 NC14 · aviso de alérgenos con la lista de la clienta (solo para ella; nunca se guarda en el menú)
  const warn = await menuWarnings(await profileTagsOf(user.id), p);
  return {
    ...row(m),
    from: m.author.name ?? m.author.email,
    openDays: daysToApply(p.days.length, m.acceptedDays),
    days: p.days.map((d, i) => ({
      index: i,
      accepted: m.acceptedDays.includes(i),
      macros: menuDayMacros(p, i),
      allergenWarning: warn[i]?.day ?? null,
      items: dayItems(d).map(({ meal, item }, k) => ({
        warning: warn[i]?.items[k] ?? null,
        meal: meal as PlanMeal,
        name: itemName(p, item),
        detail: item.kind === "RECIPE" ? `${item.servings} ${item.servings === 1 ? "ración" : "raciones"}` : `${Math.round(item.grams)} g`,
        kcal: Math.round(itemMacros(p, item)?.kcal ?? 0),
      })),
    })),
  };
}

/** Cuántos menús tiene pendientes de decidir (para el aviso del plan). */
export const pendingMenuCount = (userId: string) => prisma.mealMenu.count({ where: { clientId: userId, status: { in: ["SENT", "PARTIAL"] } } });
