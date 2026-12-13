import "server-only";

import { ApiError } from "@/lib/api";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { ensureHealthConsent } from "@/lib/privacy/service";
import { readPrefs } from "@/lib/rules/prefs";
import { openJson, sealJson } from "@/lib/security/data-key";
import { ensureLoadsUpToDate, refreshReadiness } from "@/lib/training/service";

import {
  hrvMean,
  type LegacyRow,
  MAX_SYMPTOMS,
  MAX_ZONES,
  morningInputSchema,
  shouldApply,
  type StoredCheck,
  type StoredSymptom,
  type StoredZone,
  type Symptom,
  symptomInputSchema,
  symptomPatchSchema,
  type Zone,
  zoneInputSchema,
  zoneLabel,
  zonePatchSchema,
} from "./morning";

/**
 * v3.8 AT5 · Control de la mañana. Salud (art. 9), cifrado con `sealJson`; en claro solo la fecha.
 * Solo la dueña (todo va por `userId`; lo ajeno = 404). La entrenadora lo lee solo por `GET /api/recovery/morning?athleteId=`,
 * que pasa por `resolveAthleteId(…, "RECOVERY")` (exige `COACH_RECOVERY`). Nunca la IA, el informe ni el `.ics`.
 */

const zoneNotFound = () => new ApiError(404, "Zona no encontrada");
const symptomNotFound = () => new ApiError(404, "Síntoma no encontrado");

const openZone = (r: { id: string; data: string }): Zone => ({ id: r.id, ...openJson<StoredZone>(r.data) });
const openSymptom = (r: { id: string; data: string }): Symptom => ({ id: r.id, ...openJson<StoredSymptom>(r.data) });

export async function listZones(userId: string): Promise<Zone[]> {
  return (await prisma.bodyZone.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })).map(openZone);
}
export async function listSymptoms(userId: string): Promise<Symptom[]> {
  return (await prisma.morningSymptom.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })).map(openSymptom);
}

export async function createZone(userId: string, input: unknown) {
  const i = zoneInputSchema.parse(input);
  await ensureHealthConsent(userId);
  if ((await prisma.bodyZone.count({ where: { userId } })) >= MAX_ZONES) throw new ApiError(409, `Máximo ${MAX_ZONES} zonas`);
  return prisma.bodyZone.create({ data: { userId, data: sealJson({ ...i, archived: false } satisfies StoredZone) }, select: { id: true } });
}

export async function updateZone(userId: string, id: string, patch: unknown) {
  const p = zonePatchSchema.parse(patch);
  const row = await prisma.bodyZone.findFirst({ where: { id, userId } });
  if (!row) throw zoneNotFound();
  const next: StoredZone = { ...openJson<StoredZone>(row.data), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) };
  await prisma.bodyZone.updateMany({ where: { id, userId }, data: { data: sealJson(next) } });
  return { ok: true };
}

export async function deleteZone(userId: string, id: string) {
  const { count } = await prisma.bodyZone.deleteMany({ where: { id, userId } });
  if (!count) throw zoneNotFound();
}

export async function createSymptom(userId: string, input: unknown) {
  const i = symptomInputSchema.parse(input);
  await ensureHealthConsent(userId);
  if ((await prisma.morningSymptom.count({ where: { userId } })) >= MAX_SYMPTOMS) throw new ApiError(409, `Máximo ${MAX_SYMPTOMS} síntomas`);
  return prisma.morningSymptom.create({ data: { userId, data: sealJson({ ...i, archived: false } satisfies StoredSymptom) }, select: { id: true } });
}

export async function updateSymptom(userId: string, id: string, patch: unknown) {
  const p = symptomPatchSchema.parse(patch);
  const row = await prisma.morningSymptom.findFirst({ where: { id, userId } });
  if (!row) throw symptomNotFound();
  const next: StoredSymptom = { ...openJson<StoredSymptom>(row.data), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) };
  await prisma.morningSymptom.updateMany({ where: { id, userId }, data: { data: sealJson(next) } });
  return { ok: true };
}

export async function deleteSymptom(userId: string, id: string) {
  const { count } = await prisma.morningSymptom.deleteMany({ where: { id, userId } });
  if (!count) throw symptomNotFound();
}

export type MorningDay = { date: string; zones: Record<string, number>; symptoms: Record<string, boolean>; hrv: number[]; hrvMean: number | null; note: string; savedAt: number };

const openCheck = (r: { date: Date; data: string }): MorningDay => {
  const s = openJson<StoredCheck>(r.data);
  return { date: toIsoDay(r.date), zones: s.zones ?? {}, symptoms: s.symptoms ?? {}, hrv: s.hrv ?? [], hrvMean: hrvMean(s.hrv ?? []), note: s.note ?? "", savedAt: s.savedAt ?? 0 };
};

/** Controles de la mañana entre dos días (incluidos), descifrados. */
export async function listMorning(userId: string, from: string, to: string): Promise<MorningDay[]> {
  const rows = await prisma.morningCheck.findMany({ where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) } }, orderBy: { date: "asc" } });
  return rows.map(openCheck);
}

/** Controles antiguos (Puerta 0.3): columnas de `RecoveryMetrics`, solo lectura, como zonas importadas. */
export async function legacyChecks(userId: string, from: string, to: string): Promise<LegacyRow[]> {
  const rows = await prisma.recoveryMetrics.findMany({
    where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) }, OR: [{ squeezePain: { not: null } }, { heelPain: { not: null } }, { elbowSymptoms: { not: null } }] },
    orderBy: { date: "desc" },
    select: { date: true, squeezePain: true, heelPain: true, elbowSymptoms: true },
  });
  return rows.map((r) => ({ ...r, date: toIsoDay(r.date) }));
}

/** Todo lo de la pantalla: zonas, síntomas, días de la VFC, el control del día y lo importado. */
export async function morningView(userId: string, day: string) {
  const [zones, symptoms, checks, profile, legacy] = await Promise.all([
    listZones(userId),
    listSymptoms(userId),
    listMorning(userId, day, day),
    prisma.athleteProfile.findUnique({ where: { userId }, select: { prefs: true } }),
    legacyChecks(userId, toIsoDay(addDays(dateOnly(day), -30)), day),
  ]);
  return { date: day, zones, symptoms, hrvDays: readPrefs(profile?.prefs).morningHrvDays, check: checks[0] ?? null, legacy };
}

/**
 * Guarda el control de un día (sustituye al anterior de ese día). Idempotente para la bandeja sin red: la misma
 * `clientKey` no se aplica dos veces y un envío con `savedAt` anterior al guardado no lo pisa.
 * Zona o síntoma que no es de la usuaria → 404. La media de la VFC va a `RecoveryMetrics.hrvRmssdMs` (rMSSD; nunca a
 * `hrvSdnnMs`), y sin lecturas se quita solo si el valor guardado es el que puso este control.
 */
export async function saveMorning(userId: string, raw: unknown) {
  const i = morningInputSchema.parse(raw);
  const date = dateOnly(i.date);
  if (Number.isNaN(date.getTime())) throw new ApiError(400, "Fecha inválida");
  if (i.date > toIsoDay(today())) throw new ApiError(400, "No se anota en el futuro");
  const [zoneIds, symptomIds] = await Promise.all([
    prisma.bodyZone.findMany({ where: { userId }, select: { id: true } }),
    prisma.morningSymptom.findMany({ where: { userId }, select: { id: true } }),
  ]);
  const zs = new Set(zoneIds.map((z) => z.id));
  const ss = new Set(symptomIds.map((s) => s.id));
  if (Object.keys(i.zones).some((k) => !zs.has(k))) throw zoneNotFound();
  if (Object.keys(i.symptoms).some((k) => !ss.has(k))) throw symptomNotFound();
  await ensureHealthConsent(userId);
  const savedAt = i.savedAt ?? Date.now();
  const mean = hrvMean(i.hrv);

  const applied = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`morning:${userId}:${i.date}`}, 0))`;
    const prev = await tx.morningCheck.findUnique({ where: { userId_date: { userId, date } } });
    const prevData = prev ? openJson<StoredCheck>(prev.data) : null;
    if (!shouldApply(prev && prevData ? { clientKey: prev.clientKey, savedAt: prevData.savedAt ?? 0 } : null, { clientKey: i.clientKey, savedAt })) return false;
    const metrics = await tx.recoveryMetrics.findUnique({ where: { userId_date: { userId, date } }, select: { hrvRmssdMs: true } });
    let hrvWritten: number | null = prevData?.hrvWritten ?? null;
    if (mean != null) {
      await tx.recoveryMetrics.upsert({ where: { userId_date: { userId, date } }, create: { userId, date, hrvRmssdMs: mean }, update: { hrvRmssdMs: mean } });
      hrvWritten = mean;
    } else if (hrvWritten != null && metrics?.hrvRmssdMs === hrvWritten) {
      await tx.recoveryMetrics.update({ where: { userId_date: { userId, date } }, data: { hrvRmssdMs: null } });
      hrvWritten = null;
    }
    const data = sealJson({ zones: i.zones, symptoms: i.symptoms, hrv: i.hrv, note: i.note, savedAt, hrvWritten } satisfies StoredCheck);
    await tx.morningCheck.upsert({ where: { userId_date: { userId, date } }, create: { userId, date, data, clientKey: i.clientKey ?? null }, update: { data, clientKey: i.clientKey ?? null } });
    return true;
  });
  if (applied && (mean != null || (await prisma.recoveryMetrics.count({ where: { userId, date } })))) {
    await ensureLoadsUpToDate(userId);
    await refreshReadiness(userId, date);
  }
  return { ok: true, applied, hrvMean: mean };
}

export async function deleteMorning(userId: string, day: string) {
  const { count } = await prisma.morningCheck.deleteMany({ where: { userId, date: dateOnly(day) } });
  if (!count) throw new ApiError(404, "Control no encontrado");
}

/**
 * Para las reglas de aviso (AT1): controles de varias personas con nombres de zona y síntoma (descifrados en el
 * servidor). Lo usa solo `lib/rules/alerts-service.ts`; `lib/ai/**` no lo alcanza.
 */
export async function morningForRules(userIds: string[], from: string, to: string) {
  const [checks, zones, symptoms] = await Promise.all([
    prisma.morningCheck.findMany({ where: { userId: { in: userIds }, date: { gte: dateOnly(from), lte: dateOnly(to) } }, select: { userId: true, date: true, data: true } }),
    prisma.bodyZone.findMany({ where: { userId: { in: userIds } }, select: { id: true, userId: true, data: true } }),
    prisma.morningSymptom.findMany({ where: { userId: { in: userIds } }, select: { id: true, userId: true, data: true } }),
  ]);
  return new Map(
    userIds.map((u) => [
      u,
      {
        checks: checks.filter((c) => c.userId === u).map(openCheck),
        zoneNames: Object.fromEntries(zones.filter((z) => z.userId === u).map((z) => { const o = openZone(z); return [o.id, zoneLabel(o)]; })),
        symptomNames: Object.fromEntries(symptoms.filter((s) => s.userId === u).map((s) => { const o = openSymptom(s); return [o.id, o.name]; })),
      },
    ]),
  );
}

/** Para la exportación (solo con `sensitive=1`): zonas, síntomas y controles con los nombres, descifrados. */
export async function exportMorning(userId: string) {
  const [zones, symptoms, checks] = await Promise.all([listZones(userId), listSymptoms(userId), listMorning(userId, "1900-01-01", "2999-12-31")]);
  const zn = new Map(zones.map((z) => [z.id, z.name]));
  const sn = new Map(symptoms.map((s) => [s.id, s.name]));
  return {
    zones: zones.map(({ name, side, days, archived }) => ({ name, side, days, archived })),
    symptoms: symptoms.map(({ name, days, archived }) => ({ name, days, archived })),
    checks: checks.map((c) => ({
      date: c.date,
      zones: Object.entries(c.zones).map(([id, pain]) => ({ zone: zn.get(id) ?? "(borrada)", pain })),
      symptoms: Object.entries(c.symptoms).map(([id, yes]) => ({ symptom: sn.get(id) ?? "(borrado)", yes })),
      hrvReadings: c.hrv,
      hrvMean: c.hrvMean,
      note: c.note,
    })),
  };
}
