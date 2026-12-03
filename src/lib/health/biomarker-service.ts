import "server-only";

import { ApiError } from "@/lib/api";
import { addDays, dateOnly, toIsoDay, today } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { ensureHealthConsent } from "@/lib/privacy/service";
import { openJson, sealJson } from "@/lib/security/data-key";

import {
  type BiomarkerDefInput,
  biomarkerDefSchema,
  type BiomarkerKind,
  biomarkerPatchSchema,
  type BiomarkerValue,
  MAX_BIOMARKERS,
  parseBiomarkerValue,
} from "./biomarkers";

/**
 * NC9 · Biometría propia, cifrada como el ISAK (`sealJson`): nombre, unidad, tipo y valor van en `data`; en claro solo la fecha.
 * Solo para su dueña: todo va por `userId`, sin `athleteId`; ni la IA, ni la entrenadora, ni el informe, ni el .ics lo leen.
 */
type StoredDef = { name: string; unit: string; kind: BiomarkerKind; archived?: boolean };
export type Biomarker = { id: string; name: string; unit: string; kind: BiomarkerKind; archived: boolean; points: { date: string; value: BiomarkerValue }[] };

const notFound = () => new ApiError(404, "Marcador no encontrado");

async function ownDef(userId: string, id: string) {
  const row = await prisma.biomarkerDef.findFirst({ where: { id, userId } });
  if (!row) throw notFound();
  return { row, def: openJson<StoredDef>(row.data) };
}

/** Marcadores con sus valores entre `from` y `to` (incluidos). Un valor que no cuadra con su tipo se omite. */
export async function listBiomarkers(userId: string, from?: string, to?: string): Promise<Biomarker[]> {
  const end = to ?? toIsoDay(today());
  const start = from ?? toIsoDay(addDays(dateOnly(end), -29));
  const [defs, entries] = await Promise.all([
    prisma.biomarkerDef.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.biomarkerEntry.findMany({ where: { userId, date: { gte: dateOnly(start), lte: dateOnly(end) } }, orderBy: { date: "asc" } }),
  ]);
  return defs.map((d) => {
    const s = openJson<StoredDef>(d.data);
    const points = entries
      .filter((e) => e.defId === d.id)
      .flatMap((e) => {
        const value = parseBiomarkerValue(s.kind, openJson<{ value: unknown }>(e.data).value);
        return value === null ? [] : [{ date: toIsoDay(e.date), value }];
      });
    return { id: d.id, name: s.name, unit: s.unit, kind: s.kind, archived: !!s.archived, points };
  });
}

export async function createBiomarker(userId: string, input: unknown) {
  const i: BiomarkerDefInput = biomarkerDefSchema.parse(input);
  await ensureHealthConsent(userId);
  if ((await prisma.biomarkerDef.count({ where: { userId } })) >= MAX_BIOMARKERS) throw new ApiError(409, `Máximo ${MAX_BIOMARKERS} marcadores`);
  return prisma.biomarkerDef.create({ data: { userId, data: sealJson({ ...i, archived: false } satisfies StoredDef) }, select: { id: true } });
}

/** Nombre, unidad y archivado. El tipo no se cambia (los valores dejarían de cuadrar). */
export async function updateBiomarker(userId: string, id: string, patch: unknown) {
  const p = biomarkerPatchSchema.parse(patch);
  const { def } = await ownDef(userId, id);
  const next: StoredDef = { ...def, ...(p.name !== undefined ? { name: p.name } : {}), ...(p.archived !== undefined ? { archived: p.archived } : {}), ...(p.unit !== undefined && def.kind === "number" ? { unit: p.unit } : {}) };
  await prisma.biomarkerDef.updateMany({ where: { id, userId }, data: { data: sealJson(next) } });
  return { ok: true };
}

export async function deleteBiomarker(userId: string, id: string) {
  const { count } = await prisma.biomarkerDef.deleteMany({ where: { id, userId } });
  if (!count) throw notFound();
}

/** Un valor por marcador y día (de Madrid): volver a anotar el mismo día lo sustituye. */
export async function setBiomarkerEntry(userId: string, defId: string, dateRaw: string, valueRaw: unknown) {
  const { def } = await ownDef(userId, defId);
  const date = dateOnly(dateRaw);
  if (Number.isNaN(date.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) throw new ApiError(400, "Fecha inválida");
  if (dateRaw > toIsoDay(today())) throw new ApiError(400, "No se anota en el futuro");
  const value = parseBiomarkerValue(def.kind, valueRaw);
  if (value === null) throw new ApiError(400, def.kind === "scale" ? "La escala es un entero de 0 a 10" : def.kind === "bool" ? "Sí o no" : "Número no válido");
  await ensureHealthConsent(userId);
  const data = sealJson({ value });
  await prisma.biomarkerEntry.upsert({ where: { defId_date: { defId, date } }, create: { userId, defId, date, data }, update: { data } });
  return { ok: true };
}

export async function deleteBiomarkerEntry(userId: string, defId: string, dateRaw: string) {
  const { count } = await prisma.biomarkerEntry.deleteMany({ where: { defId, userId, date: dateOnly(dateRaw) } });
  if (!count) throw new ApiError(404, "Registro no encontrado");
}

/** Para la exportación (solo con `sensitive=1`): todo, descifrado. */
export async function exportBiomarkers(userId: string) {
  return (await listBiomarkers(userId, "1900-01-01", "2999-12-31")).map(({ name, unit, kind, archived, points }) => ({ name, unit, kind, archived, entries: points }));
}
