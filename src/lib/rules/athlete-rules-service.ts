import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

import { type ActiveRule, parseRule, type RuleInput, ruleInputSchema, type RuleKind } from "./catalog";

/**
 * v3.7 AT1a · Reglas de aviso de la usuaria (`AthleteRule`). Solo la dueña (todas las consultas van por `userId`).
 * La UI («Ajustes → Mis reglas», importar/exportar) llega en AT1b.
 */

/** Reglas activas y válidas de varias personas (una consulta). Las inválidas o de un tipo desconocido se ignoran. */
export async function activeRulesMany(userIds: string[]): Promise<Map<string, ActiveRule[]>> {
  const out = new Map<string, ActiveRule[]>(userIds.map((id) => [id, []]));
  if (!userIds.length) return out;
  const rows = await prisma.athleteRule.findMany({ where: { userId: { in: userIds }, enabled: true }, orderBy: { createdAt: "asc" }, select: { userId: true, key: true, kind: true, params: true, message: true } });
  for (const r of rows) {
    const rule = parseRule(r);
    if (rule) out.get(r.userId)?.push(rule);
  }
  return out;
}

export async function activeRules(userId: string): Promise<ActiveRule[]> {
  return (await activeRulesMany([userId])).get(userId)!;
}

/** Primera regla activa de un tipo (para los sitios que necesitan un único parámetro: horas entre lanzamientos, tope, monotonía…). */
export async function activeRuleOf<K extends RuleKind>(userId: string, kind: K): Promise<Extract<ActiveRule, { kind: K }> | null> {
  return ((await activeRules(userId)).find((r) => r.kind === kind) as Extract<ActiveRule, { kind: K }> | undefined) ?? null;
}

/** Horas mínimas entre sesiones de lanzamiento (regla `throw-gap` activa) o `null` si no hay regla: sin aviso ni separación. */
export async function throwGapHours(userId: string): Promise<number | null> {
  return (await activeRuleOf(userId, "throw-gap"))?.params.hours ?? null;
}

export async function listRules(userId: string) {
  return prisma.athleteRule.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, key: true, kind: true, enabled: true, params: true, message: true, updatedAt: true } });
}

/** Crea o actualiza (por `key`) una regla validada con el catálogo. */
export async function upsertRule(userId: string, raw: unknown) {
  const r = ruleInputSchema.safeParse(raw);
  if (!r.success) throw new ApiError(400, r.error.issues[0]?.message ?? "Regla no válida");
  const v: RuleInput = r.data;
  const params = parseRule({ key: v.key, kind: v.kind, params: v.params })!.params as Prisma.InputJsonValue;
  const data = { kind: v.kind, enabled: v.enabled, params, message: v.message?.trim() || null };
  return prisma.athleteRule.upsert({ where: { userId_key: { userId, key: v.key } }, create: { userId, key: v.key, ...data }, update: data });
}

/** Activa o desactiva una regla propia (404 si no es suya). */
export async function setRuleEnabled(userId: string, key: string, enabled: boolean) {
  const { count } = await prisma.athleteRule.updateMany({ where: { userId, key }, data: { enabled } });
  if (!count) throw new ApiError(404, "Regla no encontrada");
}

export async function deleteRule(userId: string, key: string) {
  const { count } = await prisma.athleteRule.deleteMany({ where: { userId, key } });
  if (!count) throw new ApiError(404, "Regla no encontrada");
}
