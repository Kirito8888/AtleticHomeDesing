import "server-only";
import { cache } from "react";

import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

import { type ActiveRule, parseRule, type RuleInput, ruleInputSchema, type RuleKind } from "./catalog";
import { buildRulesFile, diffRules, parseRulesFile, RULES_FILE_MAX_CHARS } from "./rules-file";

/**
 * v3.7 AT1a · Reglas de aviso de la usuaria (`AthleteRule`). Solo la dueña (todas las consultas van por `userId`).
 * La UI («Ajustes → Mis reglas», importar/exportar) llega en AT1b.
 */

/** Reglas activas y válidas de varias personas (una consulta). Las inválidas o de un tipo desconocido se ignoran. */
export async function activeRulesMany(userIds: string[]): Promise<Map<string, ActiveRule[]>> {
  // AT13 · una sola persona: la lectura se comparte en la petición (avisos, tope semanal, competir… en «Hoy»)
  if (userIds.length === 1) return new Map([[userIds[0], await activeRules(userIds[0])]]);
  return readActiveRules(userIds);
}

async function readActiveRules(userIds: string[]): Promise<Map<string, ActiveRule[]>> {
  const out = new Map<string, ActiveRule[]>(userIds.map((id) => [id, []]));
  if (!userIds.length) return out;
  const rows = await prisma.athleteRule.findMany({ where: { userId: { in: userIds }, enabled: true }, orderBy: { createdAt: "asc" }, select: { userId: true, key: true, kind: true, params: true, message: true } });
  for (const r of rows) {
    const rule = parseRule(r);
    if (rule) out.get(r.userId)?.push(rule);
  }
  return out;
}

/** Reglas activas de una persona. AT13: memoizada por petición (`React.cache`); ninguna ruta escribe reglas y las vuelve a leer en el mismo render. */
export const activeRules = cache(async (userId: string): Promise<ActiveRule[]> => (await readActiveRules([userId])).get(userId)!);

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

/** Alta: 409 si la clave ya existe (la edición va por `upsertRule`). */
export async function createRule(userId: string, raw: unknown) {
  const key = (raw as { key?: unknown } | null)?.key;
  if (typeof key === "string" && (await prisma.athleteRule.findUnique({ where: { userId_key: { userId, key } }, select: { id: true } }))) {
    throw new ApiError(409, "Ya tienes una regla con esa clave");
  }
  return upsertRule(userId, raw);
}

/** Edita una regla propia existente (404 si no es suya). */
export async function updateRule(userId: string, key: string, patch: { enabled?: boolean; params?: unknown; message?: string | null }) {
  const cur = await prisma.athleteRule.findUnique({ where: { userId_key: { userId, key } }, select: { kind: true, enabled: true, params: true, message: true } });
  if (!cur) throw new ApiError(404, "Regla no encontrada");
  return upsertRule(userId, {
    key,
    kind: cur.kind,
    enabled: patch.enabled ?? cur.enabled,
    params: patch.params ?? cur.params,
    message: patch.message === undefined ? cur.message : patch.message,
  });
}

/** Fichero de exportación de todas las reglas propias. */
export async function exportRulesFile(userId: string, extra: { notice: string; exportedAt: string }) {
  const rows = await listRules(userId);
  return buildRulesFile(rows, extra);
}

/** Importación con vista previa (`accept=false`) o aplicación (`accept=true`, recalcula el diff en el servidor). No borra las que faltan. */
export async function importRules(userId: string, file: unknown, accept: boolean) {
  if (JSON.stringify(file ?? null).length > RULES_FILE_MAX_CHARS) throw new ApiError(400, "El fichero es demasiado grande");
  const parsed = parseRulesFile(file);
  if (!parsed.ok) throw new ApiError(400, parsed.error);
  const run = async (tx: Pick<typeof prisma, "athleteRule">) => {
    const current = await tx.athleteRule.findMany({ where: { userId }, select: { key: true, kind: true, enabled: true, params: true, message: true } });
    const diff = diffRules(current, parsed.rules);
    if (accept) {
      for (const r of [...diff.added, ...diff.changed.map((c) => c.after)]) {
        const data = { kind: r.kind, enabled: r.enabled, params: r.params as Prisma.InputJsonValue, message: r.message };
        await tx.athleteRule.upsert({ where: { userId_key: { userId, key: r.key } }, create: { userId, key: r.key, ...data }, update: data });
      }
    }
    return diff;
  };
  const diff = accept ? await prisma.$transaction((tx) => run(tx)) : await run(prisma);
  return {
    applied: accept,
    added: diff.added,
    changed: diff.changed.map((c) => ({ key: c.after.key, before: c.before, after: c.after })),
    same: diff.same.length,
    invalid: parsed.invalid,
  };
}
