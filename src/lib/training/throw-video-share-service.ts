import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { assertNotRestricted, CONSENT_TEXT } from "@/lib/privacy/service";
import { sendToUser } from "@/lib/push/service";
import { type AuditContext, recordEvent } from "@/lib/security/audit";
import { notFromStrava } from "@/lib/strava/policy";
import type { ShareOptions } from "@/lib/training/throw-video";
import { lock, openVideo } from "@/lib/training/throw-video-service";
import { commentsOf } from "@/lib/training/throw-video-share-read";

/**
 * v3.28 · Compartir UN vídeo con UNA entrenadora. Nunca por defecto: cada fila de `ThrowVideoShare` nace de un acto expreso con el
 * consentimiento `COACH_VIDEO`. **Solo vale el vínculo 1:1** (`CoachAthlete` ACTIVE): ni el club, ni el ADMIN, ni el ámbito «sesiones»
 * dan acceso, por eso aquí no se usa `resolveAthleteId`. Todo lo de la entrenadora pasa por `sharedWith`, que lo comprueba en cada
 * petición; lo que no se puede ver es siempre el mismo 404.
 */
export const COACH_VIDEO = "COACH_VIDEO" as const;
type Tx = Prisma.TransactionClient;
type Send = Parameters<typeof sendToUser>[2];
const GONE = "Este vídeo ya no está compartido contigo";
const notFound = (msg = "Vídeo no encontrado") => new ApiError(404, msg);
const STAFF = ["COACH", "ADMIN"] as const;
const live = { readyAt: { not: null }, trashItemId: null } satisfies Prisma.ThrowVideoWhereInput;

async function consented(tx: Tx, userId: string) {
  return Boolean((await tx.consent.findFirst({ where: { userId, purpose: COACH_VIDEO }, orderBy: { createdAt: "desc" }, select: { granted: true } }))?.granted);
}

/** Anota el consentimiento dentro de la misma transacción que comparte o deja de compartir. */
const writeConsent = (tx: Tx, userId: string, granted: boolean) => tx.consent.create({ data: { userId, purpose: COACH_VIDEO, version: CONSENT_TEXT[COACH_VIDEO].version, granted } });
const audit = (userId: string, granted: boolean, ctx: AuditContext, n = 1) => recordEvent(userId, "CONSENT_CHANGED", ctx, `${CONSENT_TEXT[COACH_VIDEO].label}: ${granted ? "compartido" : "dejado de compartir"} (${n})`);

// ---------- La dueña ----------

/** Con quién puede compartir: solo entrenadoras con vínculo 1:1 activo. */
export async function shareOptions(userId: string): Promise<ShareOptions> {
  const links = await prisma.coachAthlete.findMany({ where: { athleteId: userId, status: "ACTIVE", coach: { role: { in: [...STAFF] } } }, orderBy: { createdAt: "asc" }, select: { coach: { select: { id: true, name: true } } } });
  return { coaches: links.map(({ coach }) => ({ id: coach.id, name: coach.name ?? "Tu entrenador/a" })), text: CONSENT_TEXT[COACH_VIDEO].text, version: CONSENT_TEXT[COACH_VIDEO].version };
}

export async function shareVideo(userId: string, videoId: string, coachId: string, ctx: AuditContext = {}, send?: Send) {
  await assertNotRestricted(userId, "compartir vídeos");
  const fresh = await prisma.$transaction(async (tx) => {
    await lock(tx, userId);
    if (!(await tx.throwVideo.count({ where: { id: videoId, userId, ...live } }))) throw notFound();
    if (!(await tx.coachAthlete.count({ where: { coachId, athleteId: userId, status: "ACTIVE", coach: { role: { in: [...STAFF] } } } }))) throw notFound("Solo puedes compartirlo con tu entrenador/a vinculado");
    if (await tx.throwVideoShare.count({ where: { videoId, coachId } })) return null;
    const row = await tx.throwVideoShare.create({ data: { videoId, coachId }, select: { id: true } });
    await writeConsent(tx, userId, true);
    return row;
  });
  if (!fresh) return;
  await audit(userId, true, ctx);
  // Sin nombre: el aviso puede pasar por Telegram o verse con el móvil bloqueado
  await sendToUser(coachId, { title: "Vídeo compartido contigo", body: "Un atleta tuyo te ha compartido un vídeo para que lo comentes.", url: `/coach/videos/${fresh.id}`, tag: `video-${fresh.id}` }, send);
}

/** Borra las filas que cumplan `where`; si no queda ninguna, el consentimiento queda retirado. */
async function unshare(userId: string, where: Prisma.ThrowVideoShareWhereInput, ctx: AuditContext) {
  const n = await prisma.$transaction(async (tx) => {
    await lock(tx, userId);
    const { count } = await tx.throwVideoShare.deleteMany({ where: { AND: [where, { video: { userId } }] } });
    if (!(await tx.throwVideoShare.count({ where: { video: { userId } } })) && (await consented(tx, userId))) await writeConsent(tx, userId, false);
    return count;
  });
  if (n) await audit(userId, false, ctx, n);
  return n;
}

/** Deja de compartir un vídeo con una entrenadora. Vale siempre, también con el tratamiento limitado. */
export async function unshareVideo(userId: string, videoId: string, coachId: string, ctx: AuditContext = {}) {
  if (!(await prisma.throwVideo.count({ where: { id: videoId, userId } }))) throw notFound();
  await unshare(userId, { videoId, coachId }, ctx);
}

export const unshareAll = (userId: string, ctx: AuditContext = {}) => unshare(userId, {}, ctx);
/** Al romperse el vínculo: volver a vincularse no reabre los vídeos de antes. */
export const unshareWithCoach = (userId: string, coachId: string, ctx: AuditContext = {}) => unshare(userId, { coachId }, ctx);
/** Cuántos vídeos míos están compartidos (con una o con varias). */
export const countShares = (userId: string) => prisma.throwVideo.count({ where: { userId, ...live, shares: { some: {} } } });

/** La dueña quita un comentario de su vídeo. */
export async function deleteCommentAsOwner(userId: string, videoId: string, commentId: string) {
  const { count } = await prisma.throwVideoComment.deleteMany({ where: { id: commentId, videoId, video: { userId } } });
  if (!count) throw notFound("Comentario no encontrado");
}

/** Exportación de quien comenta: lo que ha escrito ella (sin el vídeo ni de quién es). */
export const exportWrittenVideoComments = (userId: string) => prisma.throwVideoComment.findMany({ where: { authorId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, body: true, atMs: true, createdAt: true } });

// ---------- La entrenadora ----------

/** Condiciones que debe cumplir una fila para verla AHORA (salvo el consentimiento, que va aparte). */
const visible = (coachId: string): Prisma.ThrowVideoShareWhereInput => ({
  coachId,
  video: { ...live, user: { processingRestrictedAt: null, coachedBy: { some: { coachId, status: "ACTIVE" } } } },
});
const isStaff = (u: CurrentUser) => u.role === "COACH" || u.role === "ADMIN";

/** Única puerta de la entrenadora a un vídeo. */
async function sharedWith(tx: Tx, coach: CurrentUser, shareId: string) {
  const s = isStaff(coach) ? await tx.throwVideoShare.findFirst({ where: { AND: [{ id: shareId }, visible(coach.id)] }, include: { video: true } }) : null;
  if (!s || !(await consented(tx, s.video.userId))) throw notFound(GONE);
  return s.video;
}

export async function readSharedVideo(coach: CurrentUser, shareId: string) {
  const v = await sharedWith(prisma, coach, shareId);
  const out = await openVideo(v.userId, v);
  await sharedWith(prisma, coach, shareId); // si se ha retirado mientras se descifraba, no sale
  return out;
}

/** Fecha y disciplina, y nada de lo importado de Strava. */
async function describe(videos: Array<{ sessionId: string }>) {
  const rows = await prisma.trainingSession.findMany({ where: { id: { in: [...new Set(videos.map((v) => v.sessionId))] }, ...notFromStrava }, select: { id: true, date: true, technical: { select: { event: true } } } });
  return new Map(rows.map((s) => [s.id, { date: s.date.toISOString().slice(0, 10), event: s.technical?.event ?? null }]));
}

export async function sharedVideos(coach: CurrentUser) {
  if (!isStaff(coach)) return [];
  const all = await prisma.throwVideoShare.findMany({ where: visible(coach.id), orderBy: { createdAt: "desc" }, include: { video: { select: { id: true, sessionId: true, userId: true, durationMs: true, user: { select: { name: true } }, _count: { select: { comments: { where: { authorId: coach.id } } } } } } } });
  const owners = [...new Set(all.map((r) => r.video.userId))];
  const ok = new Set((await prisma.consent.findMany({ where: { userId: { in: owners }, purpose: COACH_VIDEO }, orderBy: { createdAt: "desc" }, distinct: ["userId"], select: { userId: true, granted: true } })).filter((c) => c.granted).map((c) => c.userId));
  const rows = all.filter((r) => ok.has(r.video.userId));
  const about = await describe(rows.map((r) => r.video));
  return rows.map((r) => ({ id: r.id, athlete: r.video.user.name ?? "Atleta", sharedAt: r.createdAt, durationMs: r.video.durationMs, comments: r.video._count.comments, date: null, event: null, ...about.get(r.video.sessionId) }));
}

/** Los comentarios que ha escrito ella: no se le enseñan los de otra entrenadora. */
export async function sharedComments(coach: CurrentUser, shareId: string) {
  const v = await sharedWith(prisma, coach, shareId);
  return (await commentsOf([v.id], coach.id, coach.id)).get(v.id) ?? [];
}

export async function sharedVideo(coach: CurrentUser, shareId: string) {
  const v = await sharedWith(prisma, coach, shareId);
  const [athlete, about, comments] = await Promise.all([prisma.user.findUnique({ where: { id: v.userId }, select: { name: true } }), describe([v]), commentsOf([v.id], coach.id, coach.id)]);
  return { id: shareId, athlete: athlete?.name ?? "Atleta", comments: comments.get(v.id) ?? [], date: null, event: null, ...about.get(v.sessionId) };
}

export async function addVideoComment(coach: CurrentUser, shareId: string, input: { body: string; atMs: number | null }, send?: Send) {
  const { userId } = await sharedWith(prisma, coach, shareId);
  const v = await prisma.$transaction(async (tx) => {
    await lock(tx, userId); // no entra un comentario después de dejar de compartir
    const video = await sharedWith(tx, coach, shareId);
    if (input.atMs !== null && input.atMs > video.durationMs + 1000) throw new ApiError(400, "Ese momento queda fuera del vídeo");
    await tx.throwVideoComment.create({ data: { videoId: video.id, authorId: coach.id, ...input } });
    return video;
  });
  await sendToUser(v.userId, { title: "Comentario en tu vídeo", body: "Tu entrenador/a ha comentado un vídeo que le compartiste.", url: `/training/${v.sessionId}`, tag: `video-comment-${v.id}` }, send);
}

export async function deleteCommentAsAuthor(coach: CurrentUser, shareId: string, commentId: string) {
  const v = await sharedWith(prisma, coach, shareId);
  const { count } = await prisma.throwVideoComment.deleteMany({ where: { id: commentId, videoId: v.id, authorId: coach.id } });
  if (!count) throw notFound("Comentario no encontrado");
}
