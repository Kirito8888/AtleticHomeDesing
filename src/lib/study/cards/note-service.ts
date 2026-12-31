import "server-only";

import type { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { assertDeckOwner, deckAccess } from "@/lib/ai/flashcards";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

import { clozeCards, clozeNumbers } from "./cloze";
import { dropUnusedImages, storeCardImage } from "./image-service";
import { maskCards, type Mask } from "./masks";
import type { clozeNoteSchema, imageNoteSchema, notePatchSchema } from "./note-schema";

type Tx = Prisma.TransactionClient;

async function ownDeck(tx: Tx, userId: string, name: string) {
  const d = await tx.flashcardDeck.upsert({ where: { userId_name: { userId, name } }, create: { userId, name }, update: { updatedAt: new Date() }, select: { id: true } });
  return d.id;
}

const cardsOf = (n: { kind: "CLOZE" | "IMAGE"; text: string; extra: string | null; masks: Mask[] }) => (n.kind === "CLOZE" ? clozeCards(n.text, n.extra) : maskCards(n.text, n.masks, n.extra));

/** Frase con huecos: una tarjeta por hueco. */
export async function createClozeNote(userId: string, p: z.infer<typeof clozeNoteSchema>) {
  return prisma.$transaction(async (tx) => {
    const deckId = await ownDeck(tx, userId, p.deck);
    const note = await tx.flashcardNote.create({ data: { deckId, kind: "CLOZE", text: p.text, extra: p.extra || null }, select: { id: true } });
    const cards = clozeCards(p.text, p.extra);
    await tx.flashcard.createMany({ data: cards.map((c) => ({ ...c, deckId, noteId: note.id })) });
    return { id: note.id, deckId, added: cards.length };
  });
}

/** Imagen con zonas tapadas: una tarjeta por zona. */
export async function createImageNote(userId: string, bytes: Uint8Array, p: z.infer<typeof imageNoteSchema>) {
  const imageId = await storeCardImage(userId, bytes);
  try {
    return await prisma.$transaction(async (tx) => {
      const deckId = await ownDeck(tx, userId, p.deck);
      const note = await tx.flashcardNote.create({ data: { deckId, kind: "IMAGE", text: p.title, extra: p.extra || null, imageId, masks: p.masks as unknown as Prisma.InputJsonValue, hideAll: p.hideAll }, select: { id: true } });
      const cards = maskCards(p.title, p.masks, p.extra);
      await tx.flashcard.createMany({ data: cards.map((c) => ({ ...c, deckId, noteId: note.id })) });
      return { id: note.id, deckId, added: cards.length };
    });
  } catch (err) {
    await dropUnusedImages([imageId]);
    throw err;
  }
}

async function ownNote(userId: string, id: string) {
  const note = await prisma.flashcardNote.findUnique({ where: { id } });
  if (!note) throw new ApiError(404, "Tarjeta no encontrada");
  const access = await deckAccess(userId, note.deckId);
  if (!access) throw new ApiError(404, "Tarjeta no encontrada");
  await assertDeckOwner(userId, note.deckId);
  return note;
}

/** Cambia la nota y rehace sus tarjetas: las que siguen conservan su progreso; las que ya no están se van con él. */
export async function updateNote(userId: string, id: string, p: Partial<z.infer<typeof notePatchSchema>>) {
  const note = await ownNote(userId, id);
  const text = p.text ?? note.text;
  if (note.kind === "CLOZE" && !clozeNumbers(text).length) throw new ApiError(400, "Tapa al menos una palabra");
  const next = { kind: note.kind, text, extra: p.extra === undefined ? note.extra : p.extra || null, masks: p.masks ?? ((note.masks ?? []) as unknown as Mask[]) };
  const cards = cardsOf(next);
  if (!cards.length || cards.length > 40) throw new ApiError(400, "Entre 1 y 40 huecos o zonas");
  await prisma.$transaction(async (tx) => {
    await tx.flashcardNote.update({
      where: { id },
      data: { text: next.text, extra: next.extra, ...(note.kind === "IMAGE" ? { masks: next.masks as unknown as Prisma.InputJsonValue, hideAll: p.hideAll ?? note.hideAll } : {}) },
    });
    await tx.flashcard.deleteMany({ where: { noteId: id, ord: { notIn: cards.map((c) => c.ord) } } });
    const first = await tx.flashcard.findFirst({ where: { noteId: id }, select: { frontImageId: true, backImageId: true } });
    for (const c of cards) {
      await tx.flashcard.upsert({
        where: { noteId_ord: { noteId: id, ord: c.ord } },
        create: { ...c, deckId: note.deckId, noteId: id, frontImageId: first?.frontImageId, backImageId: first?.backImageId },
        update: { front: c.front, back: c.back },
      });
    }
  });
  return { id, cards: cards.length };
}

export async function deleteNote(userId: string, id: string) {
  const note = await ownNote(userId, id);
  const cards = await prisma.flashcard.findMany({ where: { noteId: id }, select: { frontImageId: true, backImageId: true } });
  await prisma.flashcardNote.delete({ where: { id } });
  await dropUnusedImages([note.imageId, ...cards.flatMap((c) => [c.frontImageId, c.backImageId])]);
  return { ok: true };
}

export const DECK_PAGE = 60;

/** Contenido de un mazo para su pantalla: las tarjetas sueltas y las notas (una entrada por nota, no por hueco). */
export async function deckDetail(userId: string, deckId: string, q: string) {
  const access = await deckAccess(userId, deckId);
  if (!access) return null;
  const has = (field: "front" | "back" | "text" | "extra") => ({ [field]: { contains: q, mode: "insensitive" as const } });
  const cardWhere = { deckId, noteId: null, ...(q ? { OR: [has("front"), has("back")] } : {}) };
  const noteWhere = { deckId, ...(q ? { OR: [has("text"), has("extra")] } : {}) };
  const [deck, total, matches, cards, notes, noteMatches] = await Promise.all([
    prisma.flashcardDeck.findUniqueOrThrow({ where: { id: deckId }, select: { id: true, name: true } }),
    prisma.flashcard.count({ where: { deckId } }),
    prisma.flashcard.count({ where: cardWhere }),
    prisma.flashcard.findMany({ where: cardWhere, orderBy: { createdAt: "desc" }, take: DECK_PAGE, select: { id: true, front: true, back: true, frontImageId: true, backImageId: true } }),
    prisma.flashcardNote.findMany({ where: noteWhere, orderBy: { createdAt: "desc" }, take: DECK_PAGE, select: { id: true, kind: true, text: true, extra: true, masks: true, hideAll: true, image: { select: { id: true, width: true, height: true } }, _count: { select: { cards: true } } } }),
    prisma.flashcardNote.count({ where: noteWhere }),
  ]);
  return {
    ...deck, total, owner: access === "owner", hidden: matches + noteMatches - cards.length - notes.length, cards,
    notes: notes.map(({ _count, masks, ...n }) => ({ ...n, masks: (masks ?? []) as unknown as Mask[], cards: _count.cards })),
  };
}
