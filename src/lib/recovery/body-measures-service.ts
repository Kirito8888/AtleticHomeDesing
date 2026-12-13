import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { dateOnly, toIsoDay } from "@/lib/dates";
import { EXT, readSealed, removeSealed, sniffFile, writeSealed } from "@/lib/files/sealed-files";
import { log } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import { ensureHealthConsent } from "@/lib/privacy/service";
import { readPrefs } from "@/lib/rules/prefs";
import { dataKeyConfigured, openJson, sealJson } from "@/lib/security/data-key";

import { bodyMeasureSchema, type MeasureRow, progressPhotoLimits, sundayOf } from "./body-measures";

/**
 * v3.8 AT7a · Domingo: perímetros, pliegues y fotos de progreso. Salud (art. 9): las medidas van cifradas en
 * `BodyMeasure.sealed` (`sealJson`) y las fotos, cifradas en disco (`writeSealed`); en claro solo la fecha (y el domingo,
 * tipo y ruta de cada foto). **Solo la dueña** (todo por `userId`; lo ajeno = 404): nunca la entrenadora, el club,
 * la IA, el informe ni el `.ics`. El ISAK (composición corporal) sigue aparte: este módulo no lo lee ni lo escribe.
 */

type Stored = { girths: MeasureRow["girths"]; skinfolds: MeasureRow["skinfolds"] };
/** Sin clave de cifrado no se guarda nada (nunca en claro). */
function requireKey() {
  if (!dataKeyConfigured()) throw new ApiError(503, "Falta la clave de cifrado del servidor");
}
const notFound = () => new ApiError(404, "Medida no encontrada");
const photoNotFound = () => new ApiError(404, "Foto no encontrada");

function openRow(r: { id: string; date: Date; data: unknown; sealed: string | null }): MeasureRow {
  const d: Partial<Stored> = r.sealed ? openJson<Stored>(r.sealed) : ((r.data ?? {}) as Partial<Stored>);
  return { id: r.id, date: toIsoDay(r.date), girths: d.girths ?? {}, skinfolds: d.skinfolds ?? {} };
}

/**
 * Cifra las tomas antiguas en claro (`data`) y deja `data` en null, en la misma escritura y fila a fila.
 * Idempotente: solo toca filas con `data` no nulo; una fila que ya tiene `sealed` solo se limpia (no se pisa).
 * Se ejecuta en cada pasada del planificador y al leer las medidas de una usuaria.
 */
export async function sealLegacyBodyMeasures(userId?: string): Promise<number> {
  let n = 0;
  for (;;) {
    const rows = await prisma.bodyMeasure.findMany({ where: { ...(userId ? { userId } : {}), data: { not: Prisma.DbNull } }, select: { id: true, data: true, sealed: true }, take: 200, orderBy: { id: "asc" } });
    if (!rows.length) return n;
    for (const r of rows) {
      const d = (r.data ?? {}) as Partial<Stored>;
      const sealed = r.sealed ?? sealJson({ girths: d.girths ?? {}, skinfolds: d.skinfolds ?? {} } satisfies Stored);
      await prisma.bodyMeasure.updateMany({ where: { id: r.id }, data: { sealed, data: Prisma.DbNull } });
      n++;
    }
  }
}

/** Tomas de la dueña, de la más reciente a la más antigua. Antes cifra lo que aún estuviera en claro. */
export async function listMeasures(userId: string, take?: number): Promise<MeasureRow[]> {
  if (dataKeyConfigured()) await sealLegacyBodyMeasures(userId);
  const rows = await prisma.bodyMeasure.findMany({ where: { userId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take, select: { id: true, date: true, data: true, sealed: true } });
  return rows.map(openRow);
}

/** Nueva toma: siempre cifrada; `data` (en claro) ya no se escribe. */
export async function createMeasure(userId: string, input: unknown) {
  const m = bodyMeasureSchema.parse(input);
  requireKey();
  await ensureHealthConsent(userId);
  return prisma.bodyMeasure.create({ data: { userId, date: dateOnly(m.date), sealed: sealJson({ girths: m.girths, skinfolds: m.skinfolds } satisfies Stored) }, select: { id: true } });
}

export async function deleteMeasure(userId: string, id: string) {
  const { count } = await prisma.bodyMeasure.deleteMany({ where: { id, userId } });
  if (!count) throw notFound();
}

/** Para la exportación (solo con `sensitive=1`) y la restauración. */
export async function exportMeasures(userId: string) {
  return (await listMeasures(userId)).reverse().map(({ date, girths, skinfolds }) => ({ date, girths, skinfolds }));
}

/** Restauración: cada toma se vuelve a cifrar (nunca se escribe en claro). Devuelve cuántas entraron. */
export async function restoreMeasures(userId: string, rows: unknown[]): Promise<number> {
  let n = 0;
  for (const raw of rows) {
    const r = raw as { date?: unknown; girths?: unknown; skinfolds?: unknown; data?: { girths?: unknown; skinfolds?: unknown } };
    const date = typeof r.date === "string" ? r.date.slice(0, 10) : null;
    const parsed = bodyMeasureSchema.safeParse({ date, girths: r.girths ?? r.data?.girths ?? {}, skinfolds: r.skinfolds ?? r.data?.skinfolds ?? {} });
    if (!parsed.success) continue;
    await prisma.bodyMeasure.create({ data: { userId, date: dateOnly(parsed.data.date), sealed: sealJson({ girths: parsed.data.girths, skinfolds: parsed.data.skinfolds } satisfies Stored) } });
    n++;
  }
  return n;
}

// Fotos de progreso ------------------------------------------------------------------------------------------------

async function limitsFor(userId: string) {
  const p = await prisma.athleteProfile.findUnique({ where: { userId }, select: { prefs: true } });
  return progressPhotoLimits(readPrefs(p?.prefs).progressPhotos);
}

/** Topes efectivos de la dueña (Ajustes; sin configurar, los de partida). */
export const progressPhotoLimitsFor = limitsFor;

/**
 * Sube una foto (ya reescalada y sin EXIF en el navegador) al domingo de la semana de `day`. Comprueba la firma real,
 * el tamaño y el número por domingo de Ajustes; el contador va con candado por usuaria y domingo (dos subidas a la vez
 * no pasan el tope).
 */
export async function addProgressPhoto(userId: string, buf: Buffer, day: string) {
  requireKey();
  const lim = await limitsFor(userId);
  if (buf.length > lim.maxBytes) throw new ApiError(413, `La foto ocupa demasiado (máx. ${lim.maxMb} MB, en Ajustes)`);
  const mime = sniffFile(buf);
  if (!mime || !mime.startsWith("image/")) throw new ApiError(415, "Solo fotos JPEG, PNG o WebP");
  await ensureHealthConsent(userId);
  const sunday = sundayOf(day);
  const photo = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${`progress-photo:${userId}:${sunday}`}))`;
    const n = await tx.progressPhoto.count({ where: { userId, sunday: dateOnly(sunday) } });
    if (n >= lim.perSunday) throw new ApiError(409, `Ya tienes ${lim.perSunday} fotos este domingo (máximo en Ajustes)`);
    return tx.progressPhoto.create({ data: { userId, sunday: dateOnly(sunday), path: "", mime }, select: { id: true } });
  });
  const rel = `progress/${photo.id}${EXT[mime]}.enc`;
  try {
    await writeSealed(userId, rel, buf);
  } catch (err) {
    await prisma.progressPhoto.deleteMany({ where: { id: photo.id } });
    log.error("no se pudo guardar la foto de progreso", { job: "progress-photo", err });
    throw new ApiError(500, "No se pudo guardar la foto");
  }
  await prisma.progressPhoto.update({ where: { id: photo.id }, data: { path: rel } });
  return { id: photo.id, sunday };
}

export async function listProgressPhotos(userId: string) {
  const rows = await prisma.progressPhoto.findMany({ where: { userId, path: { not: "" } }, orderBy: [{ sunday: "desc" }, { createdAt: "asc" }], select: { id: true, sunday: true } });
  return rows.map((r) => ({ id: r.id, sunday: toIsoDay(r.sunday) }));
}

export async function readProgressPhoto(userId: string, id: string) {
  const p = await prisma.progressPhoto.findFirst({ where: { id, userId } });
  if (!p || !p.path) throw photoNotFound();
  return { mime: p.mime, bytes: await readSealed(userId, p.path) };
}

export async function deleteProgressPhoto(userId: string, id: string) {
  const p = await prisma.progressPhoto.findFirst({ where: { id, userId } });
  if (!p) throw photoNotFound();
  await prisma.progressPhoto.delete({ where: { id } });
  await removeSealed(userId, [p.path]);
}

/** Exportación (solo con `sensitive=1`): solo el domingo y el tipo; la imagen se descarga aparte, desde la app. */
export async function exportProgressPhotos(userId: string) {
  const rows = await prisma.progressPhoto.findMany({ where: { userId, path: { not: "" } }, orderBy: { sunday: "asc" }, select: { sunday: true, mime: true, createdAt: true } });
  return rows.map((r) => ({ sunday: toIsoDay(r.sunday), mime: r.mime, createdAt: r.createdAt }));
}
