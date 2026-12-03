import "server-only";

import { z } from "zod";

import { ApiError } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/session";
import { notManaged } from "@/lib/managed/service";
import { ownFoodData } from "@/lib/nutrition/service";
import {
  DIRECT_DAYS,
  foodPayload,
  foodPayloadSchema,
  freeName,
  hashShareToken,
  isShareToken,
  linkExpiry,
  newShareToken,
  recipeFoodIds,
  recipePayload,
  recipePayloadSchema,
  SHARES_PER_DAY,
  shareSummary,
} from "@/lib/nutrition/share";
import { prisma } from "@/lib/prisma";
import { recordEvent, type AuditContext } from "@/lib/security/audit";
import type { Prisma } from "@/generated/prisma/client";

/**
 * v3.6 NC12 · Compartir alimentos propios y recetas **por copia**: con quien tiene vínculo (entrenadora o nutricionista
 * 1:1, o club: el staff con sus atletas y cada atleta con su staff, nunca atleta con atleta) o con un enlace de un solo
 * uso que caduca. La destinataria acepta (se crea una copia suya) o rechaza; nada se escribe sin aceptar. Sin chat.
 */

export const createShareSchema = z.object({
  kind: z.enum(["FOOD", "RECIPE"]),
  itemId: z.string().min(1).max(60),
  /** Destinataria con vínculo; sin ella, enlace de un solo uso. */
  toUserId: z.string().min(1).max(60).optional(),
  hours: z.number().int().min(1).max(168).optional(),
});

/** Personas con las que hay vínculo ACTIVO (sin fichas gestionadas ni cuentas con el tratamiento limitado). */
export async function shareRecipients(user: CurrentUser): Promise<Array<{ id: string; name: string; via: string }>> {
  const [links, myOrgs] = await Promise.all([
    prisma.coachAthlete.findMany({ where: { status: "ACTIVE", OR: [{ coachId: user.id }, { athleteId: user.id }] }, select: { coachId: true, athleteId: true } }),
    prisma.orgMember.findMany({ where: { userId: user.id, status: "ACTIVE" }, select: { orgId: true, role: true, org: { select: { name: true } } } }),
  ]);
  const via = new Map<string, string>();
  for (const l of links) via.set(l.coachId === user.id ? l.athleteId : l.coachId, l.coachId === user.id ? "Tu atleta o clienta" : "Tu entrenadora o nutricionista");
  if (myOrgs.length) {
    const others = await prisma.orgMember.findMany({ where: { orgId: { in: myOrgs.map((o) => o.orgId) }, status: "ACTIVE", userId: { not: user.id } }, select: { orgId: true, userId: true, role: true } });
    for (const m of others) {
      const mine = myOrgs.find((o) => o.orgId === m.orgId)!;
      const staff = (r: string) => r === "ADMIN" || r === "COACH";
      // Puerta 0.5: una atleta no ve a otras atletas del club; solo staff ↔ atleta y staff ↔ staff
      if (!staff(mine.role) && !staff(m.role)) continue;
      if (!via.has(m.userId)) via.set(m.userId, `Club «${mine.org.name}»`);
    }
  }
  const ids = [...via.keys()].filter((id) => id !== user.id);
  if (!ids.length) return [];
  const users = await prisma.user.findMany({ where: { id: { in: ids }, ...notManaged, processingRestrictedAt: null }, select: { id: true, name: true, email: true } });
  return users.map((u) => ({ id: u.id, name: u.name ?? u.email, via: via.get(u.id)! })).sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/** Foto saneada del alimento propio o la receta de la dueña (ajeno o inexistente → 404). */
async function snapshot(userId: string, kind: "FOOD" | "RECIPE", itemId: string) {
  if (kind === "FOOD") {
    const f = await prisma.foodProduct.findFirst({ where: { id: itemId, ownerId: userId, source: "own" } });
    if (!f) throw new ApiError(404, "Alimento no encontrado");
    const payload = foodPayload(f);
    return { name: payload.name, payload };
  }
  const r = await prisma.recipe.findFirst({ where: { id: itemId, userId } });
  if (!r) throw new ApiError(404, "Receta no encontrada");
  const ids = recipeFoodIds(r.items);
  const common = ids.length ? await prisma.foodProduct.findMany({ where: { id: { in: ids }, ownerId: null }, select: { id: true } }) : [];
  const payload = recipePayload(r, new Set(common.map((c) => c.id)));
  if (!payload) throw new ApiError(422, "La receta no se puede compartir (revisa sus ingredientes)");
  return { name: payload.name, payload };
}

/** Crea un envío: a una persona con vínculo (pendiente de aceptar) o un enlace de un solo uso (el token sale una vez). */
export async function createShare(user: CurrentUser, input: z.infer<typeof createShareSchema>, ctx: AuditContext = {}, now = new Date()) {
  const recent = await prisma.foodShare.count({ where: { fromUserId: user.id, createdAt: { gte: new Date(now.getTime() - 86_400_000) } } });
  if (recent >= SHARES_PER_DAY) throw new ApiError(429, "Has compartido mucho hoy; vuelve a intentarlo mañana");
  const { name, payload } = await snapshot(user.id, input.kind, input.itemId);
  if (input.toUserId) {
    // Lo de fuera de tus vínculos (incluido otro club) no existe para ti: 404
    const ok = (await shareRecipients(user)).some((r) => r.id === input.toUserId);
    if (!ok) throw new ApiError(404, "Persona no encontrada");
    const s = await prisma.foodShare.create({
      data: { fromUserId: user.id, toUserId: input.toUserId, kind: input.kind, name, payload: payload as Prisma.InputJsonValue, expiresAt: new Date(now.getTime() + DIRECT_DAYS * 86_400_000) },
      select: { id: true, expiresAt: true },
    });
    await recordEvent(user.id, "SHARE_LINK_CREATED", ctx, `${input.kind === "FOOD" ? "alimento" : "receta"} enviado por vínculo`);
    return { id: s.id, expiresAt: s.expiresAt, path: null };
  }
  const { token, hash } = newShareToken();
  const s = await prisma.foodShare.create({
    data: { fromUserId: user.id, kind: input.kind, name, payload: payload as Prisma.InputJsonValue, tokenHash: hash, expiresAt: linkExpiry(now, input.hours) },
    select: { id: true, expiresAt: true },
  });
  await recordEvent(user.id, "SHARE_LINK_CREATED", ctx, `${input.kind === "FOOD" ? "alimento" : "receta"} en enlace de un solo uso`);
  // Token en el fragmento (#): no viaja al servidor en la petición de la página ni queda en registros
  return { id: s.id, expiresAt: s.expiresAt, path: `/nutrition/recibir#${token}` };
}

/** Bandeja: lo recibido pendiente (no caducado), lo enviado (últimos 30) y con quién se puede compartir. */
export async function shareInbox(user: CurrentUser, now = new Date()) {
  const [received, sent, foods, recipes, recipients] = await Promise.all([
    prisma.foodShare.findMany({
      where: { toUserId: user.id, status: "PENDING", expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, kind: true, name: true, payload: true, createdAt: true, from: { select: { name: true, email: true } } },
    }),
    prisma.foodShare.findMany({
      where: { fromUserId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, kind: true, name: true, status: true, expiresAt: true, usedAt: true, tokenHash: true, createdAt: true, to: { select: { name: true, email: true } } },
    }),
    prisma.foodProduct.findMany({ where: { ownerId: user.id, source: "own" }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 300 }),
    prisma.recipe.findMany({ where: { userId: user.id }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 300 }),
    shareRecipients(user),
  ]);
  return {
    received: received.map((r) => ({ id: r.id, kind: r.kind, name: r.name, summary: shareSummary(r.kind, r.payload), from: r.from.name ?? r.from.email, createdAt: r.createdAt })),
    sent: sent.map((s) => ({
      id: s.id,
      kind: s.kind,
      name: s.name,
      to: s.to ? (s.to.name ?? s.to.email) : null,
      link: Boolean(s.tokenHash),
      status: s.status === "PENDING" && s.expiresAt <= now ? ("EXPIRED" as const) : s.status,
      expiresAt: s.expiresAt,
      createdAt: s.createdAt,
    })),
    foods,
    recipes,
    recipients,
  };
}

/** Copia un alimento (foto saneada) como alimento propio de `userId`. */
export async function copyFoodPayload(tx: Prisma.TransactionClient, userId: string, payload: unknown) {
  const p = foodPayloadSchema.parse(payload);
  const f = await tx.foodProduct.create({ data: ownFoodData(userId, { ...p, brand: p.brand ?? undefined }), select: { id: true, name: true } });
  return { id: f.id, name: f.name };
}

/** Copia una receta (foto saneada) como receta propia de `userId`; el nombre se hace libre si ya existe. */
export async function copyRecipePayload(tx: Prisma.TransactionClient, userId: string, payload: unknown) {
  const p = recipePayloadSchema.parse(payload);
  // Un foodId del catálogo común que ya no exista se quita; nunca se enlaza a un alimento con dueña
  const ids = recipeFoodIds(p.items);
  const common = new Set(ids.length ? (await tx.foodProduct.findMany({ where: { id: { in: ids }, ownerId: null }, select: { id: true } })).map((c) => c.id) : []);
  const items = p.items.map(({ foodId, ...rest }) => (foodId && common.has(foodId) ? { foodId, ...rest } : rest));
  const taken = new Set((await tx.recipe.findMany({ where: { userId, name: { startsWith: p.name.slice(0, 60) } }, select: { name: true } })).map((r) => r.name));
  const r = await tx.recipe.create({ data: { userId, name: freeName(p.name, taken), servings: p.servings, items }, select: { id: true, name: true } });
  return { id: r.id, name: r.name };
}

/** Crea la copia en la cuenta de la destinataria (dentro de la transacción que gasta el envío). */
async function copyTo(tx: Prisma.TransactionClient, userId: string, kind: "FOOD" | "RECIPE", payload: unknown) {
  const c = kind === "FOOD" ? await copyFoodPayload(tx, userId, payload) : await copyRecipePayload(tx, userId, payload);
  return { kind, ...c };
}

/** La destinataria acepta (copia) o rechaza un envío con vínculo. Ajeno, caducado o ya resuelto → 404. */
export async function respondShare(user: CurrentUser, id: string, action: "accept" | "reject", now = new Date()) {
  const s = await prisma.foodShare.findFirst({ where: { id, toUserId: user.id, status: "PENDING", expiresAt: { gt: now } } });
  if (!s) throw new ApiError(404, "No encontrado");
  if (action === "reject") {
    await prisma.foodShare.updateMany({ where: { id, status: "PENDING" }, data: { status: "REJECTED" } });
    return { ok: true, copy: null };
  }
  const copy = await prisma.$transaction(async (tx) => {
    const { count } = await tx.foodShare.updateMany({ where: { id, toUserId: user.id, status: "PENDING", expiresAt: { gt: now } }, data: { status: "ACCEPTED", usedAt: now, usedById: user.id } });
    if (!count) throw new ApiError(404, "No encontrado");
    return copyTo(tx, user.id, s.kind, s.payload);
  });
  return { ok: true, copy };
}

/** Quien envió anula un envío o enlace pendiente. Ajeno o ya resuelto → 404. */
export async function revokeShare(user: CurrentUser, id: string) {
  const { count } = await prisma.foodShare.updateMany({ where: { id, fromUserId: user.id, status: "PENDING" }, data: { status: "REVOKED" } });
  if (!count) throw new ApiError(404, "No encontrado");
}

/**
 * Enlace de un solo uso: `confirm: false` = vista previa (no lo gasta); `confirm: true` = lo gasta y crea la copia.
 * Inválido, caducado, ya usado o anulado → 404 con un único mensaje (no se dice cuál). El propio enlace → 409.
 */
export async function claimShare(user: CurrentUser, token: unknown, confirm: boolean, now = new Date()) {
  const gone = new ApiError(404, "Enlace no válido, caducado o ya usado");
  if (!isShareToken(token)) throw gone;
  const tokenHash = hashShareToken(token);
  const s = await prisma.foodShare.findFirst({
    where: { tokenHash, toUserId: null, status: "PENDING", usedAt: null, expiresAt: { gt: now } },
    select: { id: true, kind: true, name: true, payload: true, fromUserId: true, expiresAt: true, from: { select: { name: true, email: true } } },
  });
  if (!s) throw gone;
  if (s.fromUserId === user.id) throw new ApiError(409, "Es tu propio enlace: compártelo con otra persona");
  if (!confirm) return { kind: s.kind, name: s.name, summary: shareSummary(s.kind, s.payload), from: s.from.name ?? s.from.email, expiresAt: s.expiresAt, copy: null };
  const copy = await prisma.$transaction(async (tx) => {
    // Un solo uso: solo gana quien cambia la fila mientras sigue sin usar
    const { count } = await tx.foodShare.updateMany({ where: { id: s.id, usedAt: null, status: "PENDING", expiresAt: { gt: now } }, data: { status: "ACCEPTED", usedAt: now, usedById: user.id } });
    if (!count) throw gone;
    return copyTo(tx, user.id, s.kind, s.payload);
  });
  return { kind: s.kind, name: s.name, summary: shareSummary(s.kind, s.payload), from: s.from.name ?? s.from.email, expiresAt: s.expiresAt, copy };
}
