import "server-only";
import { z } from "zod";

import { generateJson } from "@/lib/ai/llm";
import { assertAiAllowed } from "@/lib/ai/guard";
import { ApiError } from "@/lib/api";
import { localDay } from "@/lib/dates";
import { getPrefs } from "@/lib/rules/prefs-service";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { CARD_VIEW_SELECT, cardView } from "@/lib/study/cards/card-view";
import { fromSm2, intervalText, type Memory, type Rating, ratingOf, schedule, type Step } from "@/lib/study/cards/fsrs";
import { dropUnusedImages } from "@/lib/study/cards/image-service";

/** Límite de texto enviado al modelo por generación (~10k tokens). */
export const MAX_SOURCE_CHARS = 40_000;

const cardsSchema = z.object({
  cards: z
    .array(
      z.object({
        front: z.string().min(3).max(500),
        back: z.string().min(1).max(1500),
      }),
    )
    .min(1)
    .max(60),
});

const SYSTEM = `Eres un experto en técnicas de estudio (recuperación activa, principio de información mínima).
Creas flashcards en español a partir de apuntes:
- Una idea por tarjeta; pregunta concreta en "front", respuesta breve y exacta en "back".
- Prioriza definiciones, relaciones causa-efecto, fórmulas y datos que se suelen preguntar en examen.
- Usa SOLO información presente en el texto. No inventes.
- Evita preguntas de sí/no y tarjetas duplicadas.`;

/**
 * Elige elementos repartidos por todo el conjunto hasta el límite de caracteres (el orden se conserva).
 * `len` da el tamaño de cada uno: sirve tanto con el contenido en memoria como con solo las longitudes de la BD.
 */
export function sampleBy<T>(items: T[], len: (item: T) => number, max = MAX_SOURCE_CHARS): T[] {
  const total = items.reduce((a, c) => a + len(c), 0);
  if (total <= max) return items;
  const keep = Math.max(1, Math.floor((items.length * max) / total));
  const step = items.length / keep;
  return Array.from({ length: keep }, (_, i) => items[Math.floor(i * step)]);
}

/** Muestra fragmentos repartidos por todo el documento hasta el límite de caracteres. */
export function sampleChunks<T extends { content: string }>(chunks: T[]): T[] {
  return sampleBy(chunks, (c) => c.content.length);
}

/**
 * v2.11 B4-A · O20 · Lo mismo que `sampleChunks` sobre los fragmentos de varios documentos, pero muestreando en la BD:
 * primero solo las longitudes (id + `length`), se elige y solo entonces se leen los textos elegidos. Evita traer
 * todo el contenido de la asignatura (decenas de MB) para quedarse con ≤ `MAX_SOURCE_CHARS`.
 * Orden: documentos por fecha de alta y fragmentos por `chunkIndex`. Solo fragmentos de `userId`.
 */
export async function loadSampledChunks(userId: string, documentIds: string[]): Promise<Array<{ content: string }>> {
  if (!documentIds.length) return [];
  const sizes = await prisma.$queryRaw<Array<{ id: string; len: number }>>`
    SELECT c.id, length(c.content)::int AS len
    FROM "DocumentChunk" c
    JOIN "StudyDocument" d ON d.id = c."documentId"
    WHERE c."userId" = ${userId} AND c."documentId" IN (${Prisma.join(documentIds)})
    ORDER BY d."createdAt", c."documentId", c."chunkIndex"`;
  const chosen = sampleBy(sizes, (x) => x.len);
  if (!chosen.length) return [];
  const rows = await prisma.documentChunk.findMany({ where: { userId, id: { in: chosen.map((x) => x.id) } }, select: { id: true, content: true } });
  const byId = new Map(rows.map((r) => [r.id, r.content]));
  return chosen.flatMap((x) => (byId.has(x.id) ? [{ content: byId.get(x.id)! }] : []));
}

export async function generateFlashcards(userId: string, params: { documentId: string; count: number; deckName?: string }) {
  await assertAiAllowed(userId);
  const doc = await prisma.studyDocument.findFirst({
    where: { id: params.documentId, userId },
    include: { _count: { select: { chunks: true } } },
  });
  if (!doc) throw new ApiError(404, "Documento no encontrado");
  if (doc.status !== "EMBEDDED" || !doc._count.chunks) throw new ApiError(409, "El documento aún no está procesado");

  const source = (await loadSampledChunks(userId, [doc.id]))
    .map((c) => c.content)
    .join("\n\n");
  const { data } = await generateJson(cardsSchema, {
    userId,
    system: SYSTEM,
    prompt: `Genera exactamente ${params.count} flashcards del documento "${doc.title}".\n\nTEXTO:\n${source}`,
    temperature: 0.5,
  });

  const deckName = params.deckName?.trim() || doc.subject || doc.title;
  const deck = await prisma.flashcardDeck.upsert({
    where: { userId_name: { userId, name: deckName } },
    create: { userId, name: deckName, subject: doc.subject },
    update: {},
  });
  await prisma.flashcard.createMany({
    data: data.cards.slice(0, params.count).map((c) => ({ ...c, deckId: deck.id, sourceDocumentId: doc.id })),
  });
  return prisma.flashcardDeck.findUnique({
    where: { id: deck.id },
    include: { _count: { select: { cards: true } } },
  });
}

// ---------------------------------------------------------------------------
// v2.0 C · Mazos compartidos en solo lectura. El contenido es de la dueña; el progreso es de cada persona.
// ---------------------------------------------------------------------------

export type DeckAccess = "owner" | "reader";

/** Rol de la persona en el mazo; null si no lo ve (no se distingue «no existe» de «no es tuyo»). */
export async function deckAccess(userId: string, deckId: string): Promise<DeckAccess | null> {
  const deck = await prisma.flashcardDeck.findUnique({
    where: { id: deckId },
    select: { userId: true, shares: { where: { userId }, select: { id: true } } },
  });
  if (!deck) return null;
  if (deck.userId === userId) return "owner";
  return deck.shares.length ? "reader" : null;
}

/** Solo la dueña edita o borra: la lectora recibe 403, quien no ve el mazo recibe 404. */
export async function assertDeckOwner(userId: string, deckId: string) {
  const access = await deckAccess(userId, deckId);
  if (!access) throw new ApiError(404, "Mazo no encontrado");
  if (access === "reader") throw new ApiError(403, "Mazo compartido en solo lectura");
}

/** Mazos visibles por la persona (propios y compartidos) en un `where` de tarjetas. */
export const visibleCards = (userId: string) => ({ deck: { OR: [{ userId }, { shares: { some: { userId } } }] } });

const isDue = (r: { dueAt: Date } | undefined, now: Date) => !r || r.dueAt <= now;

type ReviewState = { stability: number | null; difficulty: number | null; easeFactor: number; intervalDays: number; lastReviewedAt: Date | null };

/** v3.24 · Memoria FSRS de un repaso guardado; si aún está en SM-2 se convierte aquí (la fecha que tenía no se toca). */
function memoryOf(r: ReviewState | null | undefined): Memory | null {
  if (!r?.lastReviewedAt) return null;
  if (r.stability != null && r.difficulty != null) return { stability: r.stability, difficulty: r.difficulty };
  return r.intervalDays > 0 ? fromSm2(r) : null;
}

/** Los cuatro resultados de repasar ahora. Los días se cuentan de fecha a fecha en Madrid. */
function stepsFor(r: ReviewState | null | undefined, retention: number, now: Date): Record<Rating, Step> {
  const days = r?.lastReviewedAt ? Math.round((Date.parse(localDay(now)) - Date.parse(localDay(r.lastReviewedAt))) / 86_400_000) : 0;
  return schedule(memoryOf(r), Math.max(0, days), retention);
}

export async function reviewFlashcard(userId: string, cardId: string, grade: number, now = new Date()) {
  const card = await prisma.flashcard.findFirst({ where: { id: cardId, ...visibleCards(userId) }, select: { id: true } });
  if (!card) throw new ApiError(404, "Tarjeta no encontrada");
  const [prev, prefs] = await Promise.all([prisma.flashcardReview.findUnique({ where: { userId_cardId: { userId, cardId } } }), getPrefs(userId)]);
  const rating = ratingOf(grade);
  const { stability, difficulty, intervalDays } = stepsFor(prev, prefs.flashcardRetention, now)[rating];
  const data = {
    stability, difficulty, intervalDays,
    repetitions: rating === 1 ? 0 : (prev?.repetitions ?? 0) + 1,
    dueAt: new Date(now.getTime() + intervalDays * 86_400_000),
    lastReviewedAt: now,
    lastGrade: grade,
  };
  const [saved] = await prisma.$transaction([
    prisma.flashcardReview.upsert({ where: { userId_cardId: { userId, cardId } }, create: { userId, cardId, ...data }, update: data }),
    prisma.flashcardReviewLog.create({ data: { userId, cardId, grade, intervalDays, stability, difficulty, reviewedAt: now } }),
  ]);
  return saved;
}

/** Tarjetas que tocan hoy a esta persona (las que aún no ha visto cuentan como nuevas), las más atrasadas primero. */
export async function dueCards(userId: string, opts: { deckId?: string; limit: number }) {
  const now = new Date();
  const mine = { where: { userId }, select: { dueAt: true, stability: true, difficulty: true, easeFactor: true, intervalDays: true, lastReviewedAt: true } } as const;
  const all = await prisma.flashcard.findMany({
    where: { ...visibleCards(userId), deckId: opts.deckId },
    select: { id: true, createdAt: true, reviews: { where: { userId }, select: { dueAt: true } } },
  });
  const ids = all
    .filter((c) => isDue(c.reviews[0], now))
    .sort((a, b) => (a.reviews[0]?.dueAt ?? a.createdAt).getTime() - (b.reviews[0]?.dueAt ?? b.createdAt).getTime())
    .slice(0, opts.limit)
    .map((c) => c.id);
  const [rows, prefs] = await Promise.all([prisma.flashcard.findMany({ where: { id: { in: ids } }, select: { ...CARD_VIEW_SELECT, reviews: mine } }), getPrefs(userId)]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const c = byId.get(id);
    if (!c) return [];
    const s = stepsFor(c.reviews[0], prefs.flashcardRetention, now);
    // Cuándo volvería con cada botón (por nota de la app: 1, 3, 4 y 5)
    return [{ ...cardView(c), next: { 1: intervalText(s[1].intervalDays), 3: intervalText(s[2].intervalDays), 4: intervalText(s[3].intervalDays), 5: intervalText(s[4].intervalDays) } }];
  });
}

/** v3.2 K (V3-N03) · lo que queda del tope diario; `null` = sin tope (cap 0). */
export function remainingToday(cap: number, reviewed: number): number | null {
  return cap > 0 ? Math.max(0, cap - reviewed) : null;
}

/** Tarjetas distintas repasadas hoy (día de Madrid) por esta persona. */
export async function reviewedToday(userId: string, now = new Date()): Promise<number> {
  const rows = await prisma.flashcardReview.findMany({
    where: { userId, lastReviewedAt: { gte: new Date(now.getTime() - 26 * 3600_000) } },
    select: { lastReviewedAt: true },
  });
  const day = localDay(now);
  return rows.filter((r) => r.lastReviewedAt && localDay(r.lastReviewedAt) === day).length;
}

/** Tope del día: cuántas lleva, el tope y cuántas le quedan (`remaining` null = sin tope). */
export async function dailyCap(userId: string) {
  const [prefs, reviewed] = await Promise.all([getPrefs(userId), reviewedToday(userId)]);
  const cap = prefs.flashcardDailyCap;
  return { cap, reviewed, remaining: remainingToday(cap, reviewed) };
}

/** Cuántas tarjetas tocan hoy por mazo (propios y compartidos). */
export async function dueCounts(userId: string): Promise<Map<string, number>> {
  const now = new Date();
  // Sin repaso o con repaso vencido (mismo criterio que `isDue`), contado en SQL por mazo.
  const rows = await prisma.flashcard.groupBy({
    by: ["deckId"],
    where: { ...visibleCards(userId), OR: [{ reviews: { none: { userId } } }, { reviews: { some: { userId, dueAt: { lte: now } } } }] },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.deckId, r._count._all]));
}

export interface DeckSummary {
  id: string;
  name: string;
  subject: string | null;
  total: number;
  due: number;
  /** Tarjetas con ≥ 3 repeticiones seguidas, solo del progreso de esta persona. */
  mastered: number;
  reviewed: number;
  shared: boolean;
  ownerName: string | null;
  sharedWith: number;
}

export async function listDecks(userId: string): Promise<DeckSummary[]> {
  const decks = await prisma.flashcardDeck.findMany({
    where: { OR: [{ userId }, { shares: { some: { userId } } }] },
    orderBy: { updatedAt: "desc" },
    include: {
      user: { select: { name: true, email: true } },
      _count: { select: { cards: true, shares: true } },
      cards: { select: { reviews: { where: { userId }, select: { repetitions: true, lastReviewedAt: true } } } },
    },
  });
  const due = await dueCounts(userId);
  return decks.map((d) => {
    const mine = d.cards.flatMap((c) => c.reviews);
    const owner = d.userId === userId;
    return {
      id: d.id,
      name: d.name,
      subject: d.subject,
      total: d._count.cards,
      due: due.get(d.id) ?? 0,
      mastered: mine.filter((r) => r.repetitions >= 3).length,
      reviewed: mine.filter((r) => r.lastReviewedAt).length,
      shared: !owner,
      ownerName: owner ? null : (d.user.name ?? d.user.email),
      sharedWith: owner ? d._count.shares : 0,
    };
  });
}

/** Comparte por email. Mismo 404 genérico exista o no la persona (no se puede sondear qué emails existen). */
export async function shareDeck(ownerId: string, deckId: string, email: string) {
  await assertDeckOwner(ownerId, deckId);
  const target = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true } });
  if (!target || target.id === ownerId) throw new ApiError(404, "No se pudo compartir el mazo");
  await prisma.flashcardDeckShare.upsert({
    where: { deckId_userId: { deckId, userId: target.id } },
    create: { deckId, userId: target.id },
    update: {},
  });
  return { ok: true };
}

export async function listShares(ownerId: string, deckId: string) {
  await assertDeckOwner(ownerId, deckId);
  const rows = await prisma.flashcardDeckShare.findMany({
    where: { deckId },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true, user: { select: { id: true, name: true, email: true } } },
  });
  return rows.map((r) => ({ userId: r.user.id, name: r.user.name, email: r.user.email, since: r.createdAt }));
}

/** La dueña quita a alguien, o la propia lectora deja el mazo (borra también su progreso en él). */
export async function unshareDeck(actorId: string, deckId: string, targetUserId: string) {
  if (actorId !== targetUserId) await assertDeckOwner(actorId, deckId);
  else if ((await deckAccess(actorId, deckId)) !== "reader") throw new ApiError(404, "Mazo no encontrado");
  await prisma.$transaction([
    prisma.flashcardDeckShare.deleteMany({ where: { deckId, userId: targetUserId } }),
    prisma.flashcardReview.deleteMany({ where: { userId: targetUserId, card: { deckId } } }),
    prisma.flashcardReviewLog.deleteMany({ where: { userId: targetUserId, card: { deckId } } }),
  ]);
  return { ok: true };
}

export async function updateCard(userId: string, cardId: string, data: { front?: string; back?: string }) {
  const card = await prisma.flashcard.findUnique({ where: { id: cardId }, select: { deckId: true, noteId: true, frontImageId: true, backImageId: true } });
  if (!card) throw new ApiError(404, "Tarjeta no encontrada");
  await assertDeckOwner(userId, card.deckId);
  if (card.noteId) throw new ApiError(409, "Esta tarjeta sale de una frase con huecos o de una imagen: cámbiala allí");
  if ((data.front === "" && !card.frontImageId) || (data.back === "" && !card.backImageId)) throw new ApiError(400, "Falta la pregunta o la respuesta");
  return prisma.flashcard.update({ where: { id: cardId }, data, select: { id: true, front: true, back: true } });
}

export async function deleteCard(userId: string, cardId: string) {
  const card = await prisma.flashcard.findUnique({ where: { id: cardId }, select: { deckId: true, frontImageId: true, backImageId: true, noteId: true, note: { select: { imageId: true, _count: { select: { cards: true } } } } } });
  if (!card) throw new ApiError(404, "Tarjeta no encontrada");
  await assertDeckOwner(userId, card.deckId);
  // La última tarjeta de una nota se lleva la nota
  if (card.noteId && card.note?._count.cards === 1) await prisma.flashcardNote.delete({ where: { id: card.noteId } });
  else await prisma.flashcard.delete({ where: { id: cardId } });
  await dropUnusedImages([card.frontImageId, card.backImageId, card.note?.imageId]);
  return { ok: true };
}

export async function deleteDeck(userId: string, deckId: string) {
  await assertDeckOwner(userId, deckId);
  const images = await prisma.flashcardImage.findMany({ where: { userId, OR: [{ notes: { some: { deckId } } }, { fronts: { some: { deckId } } }, { backs: { some: { deckId } } }] }, select: { id: true } });
  await prisma.flashcardDeck.delete({ where: { id: deckId } });
  await dropUnusedImages(images.map((i) => i.id));
  return { ok: true };
}
