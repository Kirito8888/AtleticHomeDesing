import "server-only";

import { dateOnly, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { assertNotRestricted } from "@/lib/privacy/service";
import type { HealthDay } from "@/lib/recovery/health-sync";

import { glucoseAggregate, type GlucosePoint, hasSeries, SERIES_KEYS, type SeriesFields } from "./series";

/**
 * NC10 · Guarda las series diarias y las muestras de glucosa que llegan por el Atajo o `export.xml`. Solo de la dueña.
 * Sin conflictos (no hay valor anotado a mano): por campo, lo recibido sustituye y lo ausente no borra. Idempotente.
 * Si un día tiene muestras, el agregado de glucosa se recalcula con TODAS las muestras guardadas de ese día.
 */
export type SeriesIngestResult = { series: number; glucoseSamples: number };

export async function ingestSeries(userId: string, days: HealthDay[]): Promise<SeriesIngestResult> {
  const withSeries = days.filter((d) => hasSeries(d.series));
  const samples = days.flatMap((d) => d.glucose ?? []);
  if (!withSeries.length && !samples.length) return { series: 0, glucoseSamples: 0 };
  await assertNotRestricted(userId, "guardar tus series de Apple Salud");

  const sampleDays = new Set(samples.map((g) => g.day));
  const added = samples.length ? await insertSamples(userId, samples) : 0;

  for (const d of withSeries) {
    const incoming = d.series!;
    const data: Partial<Record<keyof SeriesFields, number>> = {};
    for (const k of SERIES_KEYS) if (incoming[k] != null) data[k] = incoming[k]!;
    // Con muestras ese día, el agregado sale de las muestras (más abajo); el enviado solo vale si no las hay
    if (sampleDays.has(d.date)) for (const k of ["glucoseAvg", "glucoseMin", "glucoseMax", "glucoseCount"] as const) delete data[k];
    if (!Object.keys(data).length) continue;
    await prisma.healthDaily.upsert({ where: { userId_date: { userId, date: dateOnly(d.date) } }, create: { userId, date: dateOnly(d.date), ...data }, update: data });
  }

  await recomputeGlucose(userId, sampleDays);
  return { series: withSeries.length, glucoseSamples: added };
}

async function insertSamples(userId: string, samples: GlucosePoint[]): Promise<number> {
  const r = await prisma.glucoseSample.createMany({ data: samples.map((g) => ({ userId, at: g.at, date: dateOnly(g.day), mgdl: g.mgdl })), skipDuplicates: true });
  return r.count;
}

async function recomputeGlucose(userId: string, days: Iterable<string>) {
  for (const day of days) {
    const rows = await prisma.glucoseSample.findMany({ where: { userId, date: dateOnly(day) }, select: { mgdl: true } });
    const agg = glucoseAggregate(rows.map((r) => r.mgdl));
    await prisma.healthDaily.upsert({ where: { userId_date: { userId, date: dateOnly(day) } }, create: { userId, date: dateOnly(day), ...agg }, update: agg });
  }
}

/** Solo muestras (importación de `export.xml` en trozos). Idempotente: repetir un envío no duplica. */
export async function ingestGlucoseSamples(userId: string, samples: GlucosePoint[]): Promise<{ received: number; added: number }> {
  if (!samples.length) return { received: 0, added: 0 };
  await assertNotRestricted(userId, "guardar tus series de Apple Salud");
  const added = await insertSamples(userId, samples);
  await recomputeGlucose(userId, new Set(samples.map((g) => g.day)));
  return { received: samples.length, added };
}

export type DaySeries = SeriesFields & { date: string };

/** Series de un rango de días (solo la dueña). Sin fila = sin dato. */
export async function seriesRange(userId: string, from: string, to: string): Promise<Map<string, SeriesFields>> {
  const rows = await prisma.healthDaily.findMany({ where: { userId, date: { gte: dateOnly(from), lte: dateOnly(to) } } });
  return new Map(
    rows.map((r) => [
      toIsoDay(r.date),
      Object.fromEntries(SERIES_KEYS.map((k) => [k, (r as unknown as Record<string, number | null>)[k] ?? null])) as unknown as SeriesFields,
    ]),
  );
}

export type GlucoseDay = { day: string; samples: Array<{ at: string; mgdl: number }>; avg: number | null; min: number | null; max: number | null; count: number };

/** Muestras de glucosa de un día (orden cronológico) y su agregado. `null` si no hay datos ese día. */
export async function glucoseForDay(userId: string, day: string): Promise<GlucoseDay | null> {
  const rows = await prisma.glucoseSample.findMany({ where: { userId, date: dateOnly(day) }, orderBy: { at: "asc" }, select: { at: true, mgdl: true } });
  if (rows.length) {
    const a = glucoseAggregate(rows.map((r) => r.mgdl));
    return { day, samples: rows.map((r) => ({ at: r.at.toISOString(), mgdl: r.mgdl })), avg: a.glucoseAvg, min: a.glucoseMin, max: a.glucoseMax, count: rows.length };
  }
  const d = await prisma.healthDaily.findUnique({ where: { userId_date: { userId, date: dateOnly(day) } }, select: { glucoseAvg: true, glucoseMin: true, glucoseMax: true, glucoseCount: true } });
  if (!d || d.glucoseAvg == null) return null;
  return { day, samples: [], avg: d.glucoseAvg, min: d.glucoseMin, max: d.glucoseMax, count: d.glucoseCount ?? 0 };
}
