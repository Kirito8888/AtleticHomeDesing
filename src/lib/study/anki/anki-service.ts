import "server-only";

import { randomUUID } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { assertDeckOwner } from "@/lib/ai/flashcards";
import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { clozeCards } from "@/lib/study/cards/cloze";
import { CARD_IMAGE_BYTES, dropUnusedImages, imageSha, readCardImage, storeCardImage } from "@/lib/study/cards/image-service";
import { maskCards, type Mask } from "@/lib/study/cards/masks";
import { frontKey } from "@/lib/study/flashcard-extract";

import { ANKI_LIMITS, parseApkg } from "./read";
import { AnkiError, type AnkiItem, type CardProgress, type ImportSummary, type ParsedApkg } from "./types";
import { buildApkg, type ExportItem } from "./write";

const maskKey = (sha: string, masks: Mask[]) => `i|${sha}|${masks.map((m) => [m.ord, m.x, m.y, m.w, m.h].map((n) => Math.round(n * 1000)).join(",")).sort().join(";")}`;
const textKey = (front: string, sha: string | null) => `b|${frontKey(front)}|${sha ?? ""}`;
const clozeKey = (text: string) => `c|${frontKey(text)}`;
const imagesOf = (i: AnkiItem) => (i.kind === "BASIC" ? [i.frontImage, i.backImage] : [i.image]).filter((x): x is string => Boolean(x));
const progressOf = (i: AnkiItem) => (i.kind === "BASIC" ? [i.progress] : i.cards.map((c) => c.progress));
const cardCount = (i: AnkiItem) => (i.kind === "BASIC" ? 1 : i.cards.length);

/** Lo que ya hay en un mazo propio, para no repetirlo. */
async function existingKeys(userId: string, name: string): Promise<{ id: string; keys: Set<string> } | null> {
  const deck = await prisma.flashcardDeck.findUnique({
    where: { userId_name: { userId, name } },
    select: {
      id: true,
      cards: { where: { noteId: null }, select: { front: true, frontImage: { select: { sourceSha: true } } } },
      notes: { select: { kind: true, text: true, masks: true, image: { select: { sourceSha: true } } } },
    },
  });
  if (!deck) return null;
  return {
    id: deck.id,
    keys: new Set([
      ...deck.cards.map((c) => textKey(c.front, c.frontImage?.sourceSha ?? null)),
      ...deck.notes.map((n) => (n.kind === "CLOZE" ? clozeKey(n.text) : maskKey(n.image?.sourceSha ?? "", (n.masks ?? []) as unknown as Mask[]))),
    ]),
  };
}

/**
 * v3.24 · Trae un mazo de Anki. `dryRun` cuenta y no escribe nada; el guardado repite la misma cuenta. Lo que ya está en el mazo no
 * se duplica ni cambia, y su progreso tampoco. Todo o nada: si falla a mitad no queda ninguna tarjeta suelta.
 */
export async function importApkg(userId: string, bytes: Uint8Array, opts: { dryRun: boolean; progress: boolean }): Promise<ImportSummary> {
  let parsed: ParsedApkg;
  try {
    parsed = await parseApkg(bytes);
  } catch (err) {
    if (err instanceof AnkiError) throw new ApiError(422, err.message);
    throw err;
  }
  if (!parsed.decks.length) throw new ApiError(422, "El mazo no tiene tarjetas que se puedan traer.");

  // Huella de cada imagen usada (sin repetir). Las que faltan se cuentan y su tarjeta entra solo con el texto
  const names = [...new Set(parsed.decks.flatMap((d) => d.items.flatMap(imagesOf)))];
  if (names.length > ANKI_LIMITS.images) throw new ApiError(422, `El mazo tiene más de ${ANKI_LIMITS.images} imágenes: expórtalo por partes desde Anki.`);
  const shas = new Map<string, string>();
  for (const n of names) {
    const b = parsed.image(n);
    if (b && b.length <= CARD_IMAGE_BYTES) shas.set(n, imageSha(b));
  }
  const sha = (n: string | null) => (n ? (shas.get(n) ?? null) : null);

  const out: ImportSummary = { decks: [], create: 0, duplicates: 0, withProgress: 0, images: 0, imagesMissing: names.length - shas.size, skipped: { ...parsed.skipped } };
  const plan: Array<{ name: string; items: AnkiItem[] }> = [];
  const used = new Set<string>();
  for (const d of parsed.decks) {
    const known = await existingKeys(userId, d.name);
    const seen = known?.keys ?? new Set<string>();
    const items: AnkiItem[] = [];
    const row = { name: d.name, isNew: !known, create: 0, duplicates: 0 };
    for (const it of d.items) {
      // Sin su imagen, una tarjeta que solo era la imagen no se puede preguntar
      if (it.kind === "IMAGE" ? !sha(it.image) : it.kind === "BASIC" && ((!it.front && !sha(it.frontImage)) || (!it.back && !sha(it.backImage)))) {
        out.skipped.empty += cardCount(it);
        continue;
      }
      const key = it.kind === "BASIC" ? textKey(it.front, sha(it.frontImage)) : it.kind === "CLOZE" ? clozeKey(it.text) : maskKey(sha(it.image)!, it.masks);
      if (seen.has(key)) {
        row.duplicates += cardCount(it);
        continue;
      }
      seen.add(key);
      items.push(it);
      row.create += cardCount(it);
      if (opts.progress) out.withProgress += progressOf(it).filter(Boolean).length;
      for (const n of imagesOf(it)) if (sha(n)) used.add(n);
    }
    out.decks.push(row);
    out.create += row.create;
    out.duplicates += row.duplicates;
    if (items.length) plan.push({ name: d.name, items });
  }
  out.images = used.size;
  if (opts.dryRun || !out.create) return out;

  const ids = new Map<string, string>();
  try {
    for (const n of used) {
      try {
        ids.set(n, await storeCardImage(userId, parsed.image(n)!));
      } catch (err) {
        // Un formato que no se abre (SVG, dañada…) no tumba el mazo; quedarse sin espacio, sí
        if (!(err instanceof ApiError) || err.status === 413) throw err;
        out.imagesMissing++;
        out.images--;
      }
    }
    await prisma.$transaction(async (tx) => write(tx, userId, plan, ids, opts.progress, out), { timeout: 60_000 });
  } catch (err) {
    await dropUnusedImages([...ids.values()]);
    throw err;
  }
  return out;
}

async function write(tx: Prisma.TransactionClient, userId: string, plan: Array<{ name: string; items: AnkiItem[] }>, ids: Map<string, string>, withProgress: boolean, out: ImportSummary) {
  const t0 = Date.now();
  let i = 0;
  const img = (n: string | null) => (n ? (ids.get(n) ?? null) : null);
  for (const d of plan) {
    const cards: Prisma.FlashcardCreateManyInput[] = [];
    const notes: Prisma.FlashcardNoteCreateManyInput[] = [];
    const reviews: Prisma.FlashcardReviewCreateManyInput[] = [];
    const lost = (n: number, p: Array<CardProgress | null>) => {
      out.create -= n;
      out.skipped.empty += n;
      if (withProgress) out.withProgress -= p.filter(Boolean).length;
      const row = out.decks.find((x) => x.name === d.name);
      if (row) row.create -= n;
    };
    const deck = await tx.flashcardDeck.upsert({ where: { userId_name: { userId, name: d.name } }, create: { userId, name: d.name }, update: { updatedAt: new Date() }, select: { id: true } });
    const add = (c: Omit<Prisma.FlashcardCreateManyInput, "id" | "deckId" | "createdAt">, p: CardProgress | null) => {
      const id = randomUUID();
      // Un milisegundo entre tarjetas: las nuevas salen en el orden de Anki
      cards.push({ ...c, id, deckId: deck.id, createdAt: new Date(t0 + i++) });
      if (withProgress && p) reviews.push({ userId, cardId: id, ...p });
    };
    for (const it of d.items) {
      if (it.kind === "BASIC") {
        const [f, b] = [img(it.frontImage), img(it.backImage)];
        if ((!it.front && !f) || (!it.back && !b)) lost(1, [it.progress]);
        else add({ front: it.front, back: it.back, frontImageId: f, backImageId: b }, it.progress);
        continue;
      }
      const imageId = img(it.image);
      if (it.kind === "IMAGE" && !imageId) {
        lost(it.cards.length, it.cards.map((c) => c.progress));
        continue;
      }
      const noteId = randomUUID();
      notes.push({ id: noteId, deckId: deck.id, kind: it.kind, text: it.kind === "CLOZE" ? it.text : it.title, extra: it.extra || null, ...(it.kind === "IMAGE" ? { imageId, masks: it.masks as unknown as Prisma.InputJsonValue, hideAll: it.hideAll } : {}) });
      const made = it.kind === "CLOZE" ? clozeCards(it.text, it.extra) : maskCards(it.title, it.masks, it.extra);
      for (const c of it.cards) {
        const m = made.find((x) => x.ord === c.ord);
        if (m) add({ ...m, noteId, ...(it.kind === "CLOZE" ? { frontImageId: imageId, backImageId: imageId } : {}) }, c.progress);
      }
    }
    if (notes.length) await tx.flashcardNote.createMany({ data: notes });
    if (cards.length) await tx.flashcard.createMany({ data: cards });
    if (reviews.length) await tx.flashcardReview.createMany({ data: reviews });
  }
}

/** Un mazo propio como `.apkg`. Con `progress` van también tus fechas; nunca las de quien lo tenga compartido. */
export async function exportApkg(userId: string, deckId: string, progress: boolean): Promise<{ name: string; bytes: Uint8Array }> {
  await assertDeckOwner(userId, deckId);
  const deck = await prisma.flashcardDeck.findUniqueOrThrow({
    where: { id: deckId },
    select: { id: true, name: true, notes: true, cards: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { reviews: { where: { userId, lastReviewedAt: { not: null }, intervalDays: { gt: 0 } } } } } },
  });
  if (!deck.cards.length) throw new ApiError(409, "El mazo no tiene tarjetas.");
  const notes = new Map(deck.notes.map((n) => [n.id, n]));
  const wanted = new Set<string>();
  const img = (id: string | null) => (id ? (wanted.add(id), `atlenza-${id}.webp`) : null);
  const items: ExportItem[] = [];
  const open = new Map<string, Extract<ExportItem, { cards: unknown }>>();
  for (const c of deck.cards) {
    const p = progress ? (c.reviews[0] ?? null) : null;
    const n = c.noteId ? notes.get(c.noteId) : null;
    if (!n || !c.ord) {
      items.push({ kind: "BASIC", id: c.id, front: c.front, back: c.back, frontImage: img(c.frontImageId), backImage: img(c.backImageId), progress: p });
      continue;
    }
    let it = open.get(n.id);
    if (!it) {
      it =
        n.kind === "CLOZE"
          ? { kind: "CLOZE", id: n.id, text: n.text, extra: n.extra ?? "", image: img(c.frontImageId), cards: [] }
          : { kind: "IMAGE", id: n.id, title: n.text, extra: n.extra ?? "", image: img(n.imageId) ?? "", masks: (n.masks ?? []) as unknown as Mask[], hideAll: n.hideAll, cards: [] };
      open.set(n.id, it);
      items.push(it);
    }
    it.cards.push({ ord: c.ord, progress: p });
  }
  const media = new Map<string, Uint8Array>();
  for (const id of wanted) media.set(`atlenza-${id}.webp`, (await readCardImage(userId, id)).bytes);
  return { name: deck.name, bytes: await buildApkg(deck, items, media) };
}
