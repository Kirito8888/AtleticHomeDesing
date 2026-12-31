import "server-only";

import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";

import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { formatNum } from "@/lib/format";
import { readSealedLarge, removeSealed, userFile, writeSealedStream } from "@/lib/files/sealed-files";
import { sniffVideo } from "@/lib/files/video";
import { prisma } from "@/lib/prisma";
import type { Measure } from "@/lib/training/throw-video-measure";
import { lastSecond, readMeasure } from "@/lib/training/throw-video-measure-schema";
import { commentsOf, sharesOf } from "@/lib/training/throw-video-share-read";
import { CLIP_MAX_BYTES, CLIP_TOO_BIG, mb, type ThrowVideoView, VIDEO_MISSING, VIDEO_QUOTA_BYTES, type VideoUsage } from "@/lib/training/throw-video";

/**
 * v3.16 V1 · Vídeos de lanzamientos. **Solo la dueña** (ajeno, entrenadora, club, ficha o enlace = 404); nunca a la IA, al
 * informe ni al `.ics` (`architecture.test.ts`). El candado `throw-video:<usuaria>` es el mismo que toma la edición de una
 * sesión en `training/service.ts`: subir, asignar y editar a la vez no dejan un vídeo en el intento equivocado.
 */
type Tx = Prisma.TransactionClient;
export const lock = (tx: Tx, userId: string) => tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${`throw-video:${userId}`}))`;
const notFound = () => new ApiError(404, "Vídeo no encontrado");
const HOUR = 3600e3;
const isMissing = (err: unknown) => (err as NodeJS.ErrnoException | null)?.code === "ENOENT";

async function usage(tx: Tx, userId: string): Promise<VideoUsage> {
  const [all, trash] = [await tx.throwVideo.aggregate({ where: { userId }, _sum: { bytes: true } }), await tx.throwVideo.aggregate({ where: { userId, trashItemId: { not: null } }, _sum: { bytes: true } })];
  return { usedBytes: all._sum.bytes ?? 0, trashBytes: trash._sum.bytes ?? 0, limitBytes: VIDEO_QUOTA_BYTES };
}

export const videoUsage = (userId: string) => usage(prisma, userId);

/** Vídeos de una sesión de la dueña (también los «sin intento»). */
export async function sessionVideos(userId: string, sessionId: string): Promise<ThrowVideoView[]> {
  const rows = await prisma.throwVideo.findMany({ where: { userId, sessionId, readyAt: { not: null }, trashItemId: null }, orderBy: { createdAt: "asc" } });
  const ids = rows.map((v) => v.id);
  const [shares, comments] = ids.length ? await Promise.all([sharesOf(ids), commentsOf(ids, userId)]) : [new Map(), new Map()];
  return Promise.all(rows.map(async (v) => ({ id: v.id, shares: shares.get(v.id) ?? [], comments: comments.get(v.id) ?? [], attemptId: v.attemptId, bytes: v.bytes, durationMs: v.durationMs, releaseS: v.releaseS, captureFps: v.captureFps, measure: v.measure === null ? null : readMeasure(v.measure), available: await stat(/* turbopackIgnore: true */ userFile(userId, v.path)).then(() => true, () => false) })));
}

/** La sesión de un intento propio. */
async function ownAttempt(tx: Tx, userId: string, attemptId: string) {
  const a = await tx.technicalAttempt.findFirst({ where: { id: attemptId, technicalSession: { session: { userId } } }, select: { technicalSession: { select: { session: { select: { id: true, status: true } } } } } });
  if (!a) throw new ApiError(404, "Intento no encontrado");
  return a.technicalSession.session;
}

export async function addThrowVideo(userId: string, attemptId: string, body: AsyncIterable<Uint8Array>, meta: { bytes: number; durationMs: number }) {
  if (meta.bytes > CLIP_MAX_BYTES) throw new ApiError(413, CLIP_TOO_BIG);
  // 1) Reserva: el espacio se aparta con candado antes de recibir nada, así dos subidas a la vez no pasan del tope
  const { row, stale } = await prisma.$transaction(async (tx) => {
    await lock(tx, userId);
    const session = await ownAttempt(tx, userId, attemptId);
    if (session.status !== "COMPLETED") throw new ApiError(409, "Marca la sesión como hecha antes de añadirle vídeos");
    const old = { userId, readyAt: null, createdAt: { lt: new Date(Date.now() - HOUR) } };
    const stale = (await tx.throwVideo.findMany({ where: old, select: { path: true } })).map((v) => v.path);
    await tx.throwVideo.deleteMany({ where: old });
    const u = await usage(tx, userId);
    const replaced = (await tx.throwVideo.findUnique({ where: { attemptId }, select: { bytes: true } }))?.bytes ?? 0;
    if (u.usedBytes - replaced + meta.bytes > u.limitBytes) {
      const trash = u.trashBytes ? ` (${formatNum(mb(u.trashBytes))} MB en la papelera, que se liberan a los 7 días)` : "";
      throw new ApiError(409, `No queda sitio: usas ${formatNum(mb(u.usedBytes))} MB de 1 GB${trash}. Borra algún vídeo.`, { code: "video_quota" });
    }
    const row = await tx.throwVideo.create({ data: { userId, sessionId: session.id, path: `throws/${randomUUID()}.mp4.enc`, mime: "video/mp4", bytes: meta.bytes, durationMs: meta.durationMs }, select: { id: true, path: true } });
    return { row, stale };
  });

  let oldPath: string | null = null;
  try {
    await removeSealed(userId, stale.flatMap((p) => [p, `${p}.part`]));
    // 2) Se cifra según llega; nunca más de lo reservado
    const bytes = await writeSealedStream(userId, row.path, body, {
      maxBytes: meta.bytes,
      tooBig: () => new ApiError(413, "El vídeo ocupa más de lo anunciado"),
      check: (head) => {
        if (sniffVideo(head) !== "video/mp4") throw new ApiError(415, "Solo se guardan trozos MP4 cortados en la app");
      },
    });
    if (bytes !== meta.bytes) throw new ApiError(400, "La subida se cortó: prueba otra vez");
    // 3) Se cuelga del intento. Si mientras subía se quitó el intento o la sesión fue a la papelera, no se guarda
    oldPath = await prisma.$transaction(async (tx) => {
      await lock(tx, userId);
      const session = await ownAttempt(tx, userId, attemptId);
      const prev = await tx.throwVideo.findUnique({ where: { attemptId }, select: { id: true, path: true } });
      if (prev) await tx.throwVideo.delete({ where: { id: prev.id } });
      await tx.throwVideo.update({ where: { id: row.id }, data: { attemptId, sessionId: session.id, readyAt: new Date() } });
      return prev?.path ?? null;
    });
  } catch (err) {
    await prisma.throwVideo.deleteMany({ where: { id: row.id } });
    await removeSealed(userId, [row.path]);
    throw err;
  }
  if (oldPath) await removeSealed(userId, [oldPath]);
  return { id: row.id, usage: await videoUsage(userId) };
}

async function own(tx: Tx, userId: string, id: string) {
  const v = await tx.throwVideo.findFirst({ where: { id, userId, readyAt: { not: null }, trashItemId: null } });
  if (!v) throw notFound();
  return v;
}

export async function readThrowVideo(userId: string, id: string) {
  return openVideo(userId, await own(prisma, userId, id));
}

/** Lee y descifra. Quien llama ya ha comprobado el permiso (la dueña, o `throw-video-share-service.ts`). */
export async function openVideo(userId: string, v: { mime: string; path: string }) {
  try {
    return { mime: v.mime, bytes: await readSealedLarge(userId, v.path) };
  } catch (err) {
    if (isMissing(err)) throw new ApiError(404, VIDEO_MISSING, { code: "video_missing" });
    throw err;
  }
}

/** Un vídeo «sin intento» pasa al intento que elige la dueña, de la misma sesión y sin otro vídeo. */
export async function assignThrowVideo(userId: string, id: string, attemptId: string) {
  await prisma.$transaction(async (tx) => {
    await lock(tx, userId);
    const v = await own(tx, userId, id);
    if ((await ownAttempt(tx, userId, attemptId)).id !== v.sessionId) throw new ApiError(404, "Intento no encontrado");
    if (await tx.throwVideo.count({ where: { attemptId, id: { not: id } } })) throw new ApiError(409, "Ese intento ya tiene un vídeo");
    await tx.throwVideo.update({ where: { id }, data: { attemptId } });
  });
}

export async function deleteThrowVideo(userId: string, id: string) {
  const v = await prisma.$transaction(async (tx) => {
    await lock(tx, userId);
    const row = await own(tx, userId, id);
    await tx.throwVideo.delete({ where: { id } });
    return row;
  });
  await removeSealed(userId, [v.path]);
}

/** v3.17 V2 · Lo que se puede elegir para comparar: los vídeos de la dueña con lo que se sabe de su intento. */
export async function comparableVideos(userId: string) {
  const rows = await prisma.throwVideo.findMany({ where: { userId, readyAt: { not: null }, trashItemId: null }, select: { id: true, sessionId: true, attemptId: true, releaseS: true, captureFps: true, createdAt: true } });
  const sessions = await prisma.trainingSession.findMany({
    where: { userId, id: { in: [...new Set(rows.map((v) => v.sessionId))] } },
    select: { id: true, date: true, technical: { select: { event: true, implementWeightG: true, attempts: { select: { id: true, order: true, markM: true, isFoul: true, kind: true, implementWeightG: true } } } } },
  });
  const byId = new Map(sessions.map((s) => [s.id, s]));
  return rows
    .flatMap((v) => {
      const s = byId.get(v.sessionId);
      if (!s?.technical) return [];
      const a = s.technical.attempts.find((x) => x.id === v.attemptId);
      return [{ id: v.id, date: s.date.toISOString().slice(0, 10), event: s.technical.event, order: a?.order ?? null, markM: a?.markM ?? null, isFoul: a?.isFoul ?? false, kind: a ? (a.kind ?? "FULL") : null, weightG: a?.implementWeightG ?? s.technical.implementWeightG, releaseS: v.releaseS, captureFps: v.captureFps, createdAt: v.createdAt.getTime() }];
    })
    .sort((x, y) => y.date.localeCompare(x.date) || (x.order ?? 999) - (y.order ?? 999) || y.createdAt - x.createdAt);
}

/** v3.17 V2 · Instante de la suelta y fps de grabación de un vídeo propio (ajeno = 404). */
export async function markThrowVideo(userId: string, id: string, mark: { releaseS: number; captureFps: number }) {
  await prisma.$transaction(async (tx) => {
    await lock(tx, userId);
    const v = await own(tx, userId, id);
    if (mark.releaseS > v.durationMs / 1000 + 1) throw new ApiError(400, "La suelta queda fuera del vídeo");
    await tx.throwVideo.update({ where: { id }, data: mark });
  });
}

/** v3.18 V3 · Líneas, ángulos y marcas de la salida (solo las marcas: los resultados se recalculan). Ajeno = 404. */
export async function measureThrowVideo(userId: string, id: string, measure: Measure | null) {
  await prisma.$transaction(async (tx) => {
    await lock(tx, userId);
    const v = await own(tx, userId, id);
    if (measure && lastSecond(measure) > v.durationMs / 1000 + 1) throw new ApiError(400, "Hay marcas fuera del vídeo");
    await tx.throwVideo.update({ where: { id }, data: { measure: measure ?? Prisma.DbNull } });
  });
}

/** Exportación: los datos de cada clip; el vídeo se descarga aparte, desde la app (botón «Descargar»). */
export async function exportThrowVideos(userId: string) {
  return prisma.throwVideo.findMany({ where: { userId, readyAt: { not: null } }, orderBy: { createdAt: "asc" }, select: { id: true, sessionId: true, attemptId: true, mime: true, bytes: true, durationMs: true, releaseS: true, captureFps: true, measure: true, createdAt: true, shares: { select: { coachId: true, createdAt: true } }, comments: { orderBy: { createdAt: "asc" }, select: { id: true, atMs: true, createdAt: true } } } });
}

// ---------- Papelera ----------

/** Al borrar la sesión sus vídeos van con ella: siguen en disco (y en el espacio usado) hasta vaciarse la papelera. */
export async function trashSessionVideos(tx: Tx, userId: string, sessionId: string, trashItemId: string) {
  await lock(tx, userId);
  const where = { userId, sessionId, readyAt: { not: null }, trashItemId: null };
  const files = (await tx.throwVideo.findMany({ where, select: { path: true } })).map((v) => v.path);
  if (!files.length) return;
  // v3.28 · en la papelera deja de estar compartido, y al deshacer no se vuelve a compartir solo
  await tx.throwVideoShare.deleteMany({ where: { video: where } });
  await tx.throwVideo.updateMany({ where, data: { trashItemId } });
  await tx.trashItem.update({ where: { id: trashItemId }, data: { files } });
}

/** «Deshacer»: vuelven a su intento, que se ha recreado con el mismo id; si no está, quedan «sin intento». */
export async function untrashVideos(userId: string, trashItemId: string) {
  await prisma.$transaction(async (tx) => {
    await lock(tx, userId);
    const rows = await tx.throwVideo.findMany({ where: { userId, trashItemId }, select: { attemptId: true } });
    if (!rows.length) return;
    const ids = rows.flatMap((r) => (r.attemptId ? [r.attemptId] : []));
    const alive = (await tx.technicalAttempt.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((a) => a.id);
    await tx.throwVideo.updateMany({ where: { userId, trashItemId, attemptId: { not: null, notIn: alive } }, data: { attemptId: null } });
    await tx.throwVideo.updateMany({ where: { userId, trashItemId }, data: { trashItemId: null } });
  });
}

/** Limpieza diaria: subidas a medias y vídeos cuya sesión ya no existe ni está en la papelera (margen de 8 días). */
export async function purgeOrphanThrowVideos(now = new Date()): Promise<number> {
  const ago = (h: number) => new Date(now.getTime() - h * HOUR);
  const old = await prisma.throwVideo.findMany({
    where: { trashItemId: null, OR: [{ readyAt: null, createdAt: { lt: ago(24) } }, { readyAt: { not: null }, createdAt: { lt: ago(8 * 24) } }] },
    select: { id: true, userId: true, sessionId: true, path: true, readyAt: true },
  });
  if (!old.length) return 0;
  const alive = new Set((await prisma.trainingSession.findMany({ where: { id: { in: [...new Set(old.map((v) => v.sessionId))] } }, select: { id: true } })).map((s) => s.id));
  const gone = old.filter((v) => !v.readyAt || !alive.has(v.sessionId));
  for (const v of gone) {
    await prisma.throwVideo.deleteMany({ where: { id: v.id } });
    await removeSealed(v.userId, [v.path, `${v.path}.part`]);
  }
  return gone.length;
}
