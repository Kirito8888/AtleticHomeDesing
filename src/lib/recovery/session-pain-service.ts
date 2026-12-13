import "server-only";

import { ApiError } from "@/lib/api";
import { dateOnly, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { ensureHealthConsent } from "@/lib/privacy/service";
import { openJson, sealJson } from "@/lib/security/data-key";
import { notFromStrava } from "@/lib/strava/policy";

import { shouldApply, type StoredZone } from "./morning";
import { type Moment, MOMENTS, painInputSchema, type SessionPainView, type StoredPain } from "./session-pain";

/**
 * v3.8 AT6 · Dolor por zona de una sesión (durante, a la hora, al día siguiente). Salud (art. 9), cifrado con `sealJson`;
 * en claro solo sesión, momento, fecha y clave. Solo la dueña (todo va por `userId`; lo ajeno = 404). Nunca la IA, el
 * informe, el `.ics` ni la entrenadora (solo ve avisos `pain` con consentimiento, por `staffAlerts`).
 */

const sessionNotFound = () => new ApiError(404, "Sesión no encontrada");
const zoneNotFound = () => new ApiError(404, "Zona no encontrada");

/** Sesión propia, hecha y no importada de un origen privado (no traen dolor: contarlas inventaría datos). */
async function ownCompleted(userId: string, sessionId: string) {
  const s = await prisma.trainingSession.findFirst({ where: { id: sessionId, userId, status: "COMPLETED", ...notFromStrava }, select: { id: true, date: true } });
  if (!s) throw sessionNotFound();
  return s;
}

/**
 * Guarda el dolor de un momento (sustituye al anterior de ese momento). Idempotente para la bandeja sin red: la misma
 * `clientKey` no se aplica dos veces y un envío con `savedAt` anterior al guardado no lo pisa. Zona ajena → 404.
 */
export async function savePain(userId: string, raw: unknown) {
  const i = painInputSchema.parse(raw);
  const s = await ownCompleted(userId, i.sessionId);
  const mine = new Set((await prisma.bodyZone.findMany({ where: { userId }, select: { id: true } })).map((z) => z.id));
  if (Object.keys(i.zones).some((k) => !mine.has(k))) throw zoneNotFound();
  await ensureHealthConsent(userId);
  const savedAt = i.savedAt ?? Date.now();
  const applied = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`session-pain:${i.sessionId}:${i.moment}`}, 0))`;
    const prev = await tx.sessionPain.findUnique({ where: { sessionId_moment: { sessionId: i.sessionId, moment: i.moment } } });
    const prevData = prev ? openJson<StoredPain>(prev.data) : null;
    if (!shouldApply(prev && prevData ? { clientKey: prev.clientKey, savedAt: prevData.savedAt ?? 0 } : null, { clientKey: i.clientKey, savedAt })) return false;
    const data = sealJson({ zones: i.zones, savedAt } satisfies StoredPain);
    await tx.sessionPain.upsert({
      where: { sessionId_moment: { sessionId: i.sessionId, moment: i.moment } },
      create: { userId, sessionId: i.sessionId, moment: i.moment, date: s.date, data, clientKey: i.clientKey ?? null },
      update: { data, clientKey: i.clientKey ?? null },
    });
    return true;
  });
  return { ok: true, applied };
}

const open = (r: { data: string }): Record<string, number> => openJson<StoredPain>(r.data).zones ?? {};

/** Lo anotado de una sesión por momento (descifrado). */
export async function painForSession(userId: string, sessionId: string): Promise<SessionPainView> {
  const rows = await prisma.sessionPain.findMany({ where: { userId, sessionId } });
  return Object.fromEntries(rows.map((r) => [r.moment, open(r)]));
}

/** Zonas con dolor registrado en varias sesiones, por sesión (para el escalón de AT2 y las reglas). */
export async function painForSessions(userId: string, sessionIds: string[]): Promise<Map<string, SessionPainView>> {
  const out = new Map<string, SessionPainView>();
  if (!sessionIds.length) return out;
  for (const r of await prisma.sessionPain.findMany({ where: { userId, sessionId: { in: sessionIds } } })) out.set(r.sessionId, { ...out.get(r.sessionId), [r.moment]: open(r) });
  return out;
}

/** Ids de las zonas propias ligadas a una zona del cuerpo de lesión (`StoredZone.area`), no archivadas. */
export async function zonesForArea(userId: string, area: string): Promise<string[]> {
  const rows = await prisma.bodyZone.findMany({ where: { userId }, select: { id: true, data: true } });
  return rows.filter((r) => openJson<StoredZone>(r.data).area === area).map((r) => r.id);
}

/**
 * Para las reglas de aviso (AT1): dolor por sesión de varias personas, como filas {fecha, momento, zonas}.
 * Lo usa solo `lib/rules/alerts-service.ts`; `lib/ai/**` no lo alcanza (`FORBIDDEN`).
 */
export async function sessionPainForRules(userIds: string[], from: string, to: string) {
  const rows = await prisma.sessionPain.findMany({ where: { userId: { in: userIds }, date: { gte: dateOnly(from), lte: dateOnly(to) } }, select: { userId: true, date: true, moment: true, data: true } });
  return new Map(userIds.map((u) => [u, rows.filter((r) => r.userId === u).map((r) => ({ date: toIsoDay(r.date), moment: r.moment as Moment, zones: open(r) }))]));
}

/** Exportación (solo con `sensitive=1`): nombres de zona descifrados. */
export async function exportSessionPain(userId: string) {
  const [rows, zones] = await Promise.all([prisma.sessionPain.findMany({ where: { userId }, orderBy: [{ date: "asc" }, { moment: "asc" }] }), prisma.bodyZone.findMany({ where: { userId }, select: { id: true, data: true } })]);
  const zn = new Map(zones.map((z) => [z.id, openJson<StoredZone>(z.data).name]));
  return rows.map((r) => ({ date: toIsoDay(r.date), sessionId: r.sessionId, moment: r.moment, zones: Object.entries(open(r)).map(([id, pain]) => ({ zone: zn.get(id) ?? "(borrada)", pain })) }));
}

export { MOMENTS };

/** Dolor de sesiones que ya no existen (borradas y fuera de la papelera de 7 días). Lo llama la limpieza diaria. */
export async function purgeOrphanPain(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - 8 * 24 * 3600e3);
  const old = await prisma.sessionPain.findMany({ where: { createdAt: { lt: before } }, select: { id: true, sessionId: true } });
  if (!old.length) return 0;
  const alive = new Set((await prisma.trainingSession.findMany({ where: { id: { in: [...new Set(old.map((o) => o.sessionId))] } }, select: { id: true } })).map((s) => s.id));
  const ids = old.filter((o) => !alive.has(o.sessionId)).map((o) => o.id);
  if (!ids.length) return 0;
  return (await prisma.sessionPain.deleteMany({ where: { id: { in: ids } } })).count;
}
