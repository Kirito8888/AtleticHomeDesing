import "server-only";

import { prisma } from "@/lib/prisma";
import type { VideoCommentView, VideoShareView } from "@/lib/training/throw-video";

/** v3.28 · Lecturas de «compartido con» y de los comentarios. **No comprueban permisos**: quien llama ya lo ha hecho. */
const COACH = "Tu entrenador/a";

function group<T extends { videoId: string }, V>(rows: T[], view: (r: T) => V) {
  const out = new Map<string, V[]>();
  for (const r of rows) out.set(r.videoId, [...(out.get(r.videoId) ?? []), view(r)]);
  return out;
}

export async function sharesOf(videoIds: string[]): Promise<Map<string, VideoShareView[]>> {
  const rows = await prisma.throwVideoShare.findMany({ where: { videoId: { in: videoIds } }, orderBy: { createdAt: "asc" }, select: { videoId: true, coachId: true, createdAt: true, coach: { select: { name: true } } } });
  return group(rows, (r) => ({ coachId: r.coachId, name: r.coach.name ?? COACH, since: r.createdAt.toISOString() }));
}

export async function commentsOf(videoIds: string[], viewerId: string, authorId?: string): Promise<Map<string, VideoCommentView[]>> {
  const rows = await prisma.throwVideoComment.findMany({ where: { videoId: { in: videoIds }, authorId }, orderBy: { createdAt: "asc" }, select: { id: true, videoId: true, body: true, atMs: true, createdAt: true, authorId: true, author: { select: { name: true } } } });
  return group(rows, (c) => ({ id: c.id, body: c.body, atMs: c.atMs, createdAt: c.createdAt.toISOString(), author: c.author.name ?? COACH, mine: c.authorId === viewerId }));
}
