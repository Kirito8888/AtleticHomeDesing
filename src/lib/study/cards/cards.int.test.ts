// v3.24 con BD real: paso a FSRS sin mover fechas, notas con huecos e imagen, imágenes cifradas y mazos de Anki de ida y vuelta.
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);
const DAY = 86_400_000;

describe.skipIf(!HAS_DB)("tarjetas v3.24 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let fc: typeof import("@/lib/ai/flashcards");
  let notes: typeof import("./note-service");
  let images: typeof import("./image-service");
  let anki: typeof import("@/lib/study/anki/anki-service");
  let me: string, reader: string, stranger: string;
  let dir: string;
  let png: Buffer;
  const file = (p: string, uid = me) => path.join(dir, uid, p);
  const apkg = () => new Uint8Array(readFileSync("src/lib/study/anki/fixtures/anki-nuevo.apkg"));

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "cards-"));
    process.env.UPLOAD_DIR = dir;
    prisma = (await import("@/lib/prisma")).prisma;
    fc = await import("@/lib/ai/flashcards");
    notes = await import("./note-service");
    images = await import("./image-service");
    anki = await import("@/lib/study/anki/anki-service");
    const t = testStamp();
    const mk = async (k: string) => (await prisma.user.create({ data: { email: `c24-${k}-${t}@test.dev`, name: k } })).id;
    [me, reader, stranger] = [await mk("me"), await mk("reader"), await mk("stranger")];
    png = await sharp({ create: { width: 400, height: 200, channels: 4, background: { r: 200, g: 0, b: 0, alpha: 0.5 } } }).withExif({ IFD0: { Copyright: "SECRETO" } }).png().toBuffer();
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [me, reader, stranger] } } });
    await rm(dir, { recursive: true, force: true });
  });

  it("una tarjeta que venía de SM-2 conserva su fecha hasta que se repasa; después sigue con FSRS y deja historial", async () => {
    const { deckId } = await (await import("@/lib/study/coursework-service")).addManualCards(me, "SM2", null, [{ front: "Vieja", back: "a" }, { front: "Otra", back: "b" }]);
    const [a, b] = await prisma.flashcard.findMany({ where: { deckId }, orderBy: { front: "desc" } });
    const now = new Date();
    const last = new Date(now.getTime() - 15 * DAY);
    const future = new Date(now.getTime() + 9 * DAY);
    const old = { easeFactor: 2.5, intervalDays: 15, repetitions: 4, lastReviewedAt: last, lastGrade: 4 };
    await prisma.flashcardReview.createMany({ data: [{ userId: me, cardId: a.id, ...old, dueAt: new Date(now.getTime() - 1000) }, { userId: me, cardId: b.id, ...old, dueAt: future }] });

    const due = await fc.dueCards(me, { deckId, limit: 10 });
    expect(due.map((c) => c.id)).toEqual([a.id]);
    expect(due[0].next[1]).toBe("1 d");
    const r = await fc.reviewFlashcard(me, a.id, 4, now);
    expect(r.repetitions).toBe(5);
    expect(r.intervalDays).toBeGreaterThan(15);
    expect(r.stability).toBeGreaterThan(15);
    expect(r.dueAt.getTime()).toBe(now.getTime() + r.intervalDays * DAY);
    // La que no se ha repasado sigue exactamente igual
    expect(await prisma.flashcardReview.findUniqueOrThrow({ where: { userId_cardId: { userId: me, cardId: b.id } } })).toMatchObject({ ...old, dueAt: future, stability: null, difficulty: null });
    expect(await prisma.flashcardReviewLog.findMany({ where: { cardId: a.id } })).toMatchObject([{ userId: me, grade: 4, intervalDays: r.intervalDays }]);
  });

  it("más recuerdo pedido = intervalos más cortos", async () => {
    const { deckId } = await (await import("@/lib/study/coursework-service")).addManualCards(me, "Recuerdo", null, [{ front: "x1", back: "a" }, { front: "x2", back: "b" }]);
    const [a, b] = await prisma.flashcard.findMany({ where: { deckId } });
    const { updatePrefs } = await import("@/lib/rules/prefs-service");
    await updatePrefs(me, { flashcardRetention: 0.8 });
    const low = await fc.reviewFlashcard(me, a.id, 5);
    await updatePrefs(me, { flashcardRetention: 0.95 });
    const high = await fc.reviewFlashcard(me, b.id, 5);
    await updatePrefs(me, { flashcardRetention: 0.9 });
    expect(low.intervalDays).toBeGreaterThan(high.intervalDays);
  });

  it("huecos: editar conserva el progreso de los que siguen y quita los que ya no están", async () => {
    const n = await notes.createClozeNote(me, { deck: "Huecos", text: "La {{c1::tibia}} y el {{c2::peroné}}" });
    expect(n.added).toBe(2);
    const cards = await prisma.flashcard.findMany({ where: { noteId: n.id }, orderBy: { ord: "asc" } });
    expect(cards.map((c) => c.front)).toEqual(["La […] y el peroné", "La tibia y el […]"]);
    await fc.reviewFlashcard(me, cards[0].id, 4);
    await expect(fc.updateCard(me, cards[0].id, { front: "suelta" })).rejects.toMatchObject({ status: 409 });
    await notes.updateNote(me, n.id, { text: "La {{c1::tibia}} y el {{c3::astrágalo}}" });
    const after = await prisma.flashcard.findMany({ where: { noteId: n.id }, orderBy: { ord: "asc" }, include: { reviews: true } });
    expect(after.map((c) => c.ord)).toEqual([1, 3]);
    expect(after[0]).toMatchObject({ id: cards[0].id, front: "La […] y el astrágalo" });
    expect(after[0].reviews).toHaveLength(1);
    await expect(notes.updateNote(me, n.id, { text: "sin huecos" })).rejects.toMatchObject({ status: 400 });
    // Al borrar la última tarjeta se va también la nota
    for (const c of after) await fc.deleteCard(me, c.id);
    expect(await prisma.flashcardNote.count({ where: { id: n.id } })).toBe(0);
  });

  it("imagen: se guarda cifrada y sin metadatos, la ve quien comparte el mazo y desaparece con él", async () => {
    const masks = [{ ord: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2, label: "Fémur" }, { ord: 2, x: 0.5, y: 0.5, w: 0.2, h: 0.2 }];
    const n = await notes.createImageNote(me, png, { deck: "Láminas", title: "Pierna", masks, hideAll: true });
    expect(n.added).toBe(2);
    const img = await prisma.flashcardImage.findFirstOrThrow({ where: { userId: me } });
    const raw = readFileSync(file(img.path));
    expect(raw.includes("WEBP")).toBe(false);
    const own = await images.readCardImage(me, img.id);
    const meta = await sharp(own.bytes).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 400, height: 200, hasAlpha: false });
    expect(own.bytes.includes("SECRETO")).toBe(false);

    const [card] = await fc.dueCards(me, { deckId: n.deckId, limit: 1 });
    expect(card).toMatchObject({ front: "Pierna", back: "Fémur", occlusion: { imageId: img.id, ord: 1, hideAll: true, width: 400, height: 200 } });

    // Repetir la imagen no la guarda dos veces y cuenta en el espacio de Estudio
    await notes.createImageNote(me, png, { deck: "Láminas 2", title: "", masks: masks.slice(0, 1), hideAll: false });
    expect(await prisma.flashcardImage.count({ where: { userId: me } })).toBe(1);
    expect((await (await import("@/lib/ai/rag")).studyStorageUsage(me)).used).toBe(img.bytes);

    await expect(images.readCardImage(reader, img.id)).rejects.toMatchObject({ status: 404 });
    await prisma.flashcardDeckShare.create({ data: { deckId: n.deckId, userId: reader } });
    expect((await images.readCardImage(reader, img.id)).mime).toBe("image/webp");
    await expect(images.readCardImage(stranger, img.id)).rejects.toMatchObject({ status: 404 });
    // La lectora no edita, no borra y no exporta
    for (const f of [() => notes.updateNote(reader, n.id, { text: "x" }), () => notes.deleteNote(reader, n.id), () => anki.exportApkg(reader, n.deckId, true)]) await expect(f()).rejects.toMatchObject({ status: 403 });
    for (const f of [() => notes.updateNote(stranger, n.id, { text: "x" }), () => notes.deleteNote(stranger, n.id), () => anki.exportApkg(stranger, n.deckId, true)]) await expect(f()).rejects.toMatchObject({ status: 404 });
    expect(await notes.deckDetail(stranger, n.deckId, "")).toBeNull();
    expect((await notes.deckDetail(reader, n.deckId, "pier"))?.owner).toBe(false);

    await fc.deleteDeck(me, n.deckId);
    expect(existsSync(file(img.path))).toBe(true); // la usa el otro mazo
    const other = await prisma.flashcardDeck.findFirstOrThrow({ where: { userId: me, name: "Láminas 2" } });
    await fc.deleteDeck(me, other.id);
    expect(existsSync(file(img.path))).toBe(false);
    expect(await prisma.flashcardImage.count({ where: { userId: me } })).toBe(0);
  });

  it("una imagen que no lo es se rechaza y no deja nada", async () => {
    for (const [b, status] of [[Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), 415], [Buffer.concat([png.subarray(0, 60), Buffer.alloc(50)]), 422]] as const) {
      await expect(notes.createImageNote(me, b, { deck: "Mala", title: "", masks: [{ ord: 1, x: 0, y: 0, w: 0.5, h: 0.5 }], hideAll: true })).rejects.toMatchObject({ status });
    }
    expect(await prisma.flashcardDeck.count({ where: { userId: me, name: "Mala" } })).toBe(0);
  });

  it("limpieza: solo borra imágenes de más de un día que nadie usa", async () => {
    const id = await images.storeCardImage(me, png);
    const row = await prisma.flashcardImage.findUniqueOrThrow({ where: { id } });
    await images.purgeOrphanCardImages();
    expect(await prisma.flashcardImage.count({ where: { id } })).toBe(1);
    await prisma.flashcardImage.update({ where: { id }, data: { createdAt: new Date(Date.now() - 2 * DAY) } });
    await images.purgeOrphanCardImages();
    expect(await prisma.flashcardImage.count({ where: { id } })).toBe(0);
    expect(existsSync(file(row.path))).toBe(false);
  });

  it("Anki: el borrador no escribe, importar no duplica, y sale y vuelve a otra cuenta igual", async () => {
    const draft = await anki.importApkg(me, apkg(), { dryRun: true, progress: true });
    expect(draft).toMatchObject({ create: 8, duplicates: 0, withProgress: 2, images: 1, imagesMissing: 0, decks: [{ name: "Biología · Huesos", isNew: true, create: 8 }] });
    expect(await prisma.flashcardDeck.count({ where: { userId: me, name: "Biología · Huesos" } })).toBe(0);
    expect(await prisma.flashcardImage.count({ where: { userId: me } })).toBe(0);

    expect(await anki.importApkg(me, apkg(), { dryRun: false, progress: true })).toMatchObject({ create: 8, withProgress: 2 });
    const deck = await prisma.flashcardDeck.findFirstOrThrow({ where: { userId: me, name: "Biología · Huesos" }, include: { cards: { orderBy: { createdAt: "asc" }, include: { reviews: true } }, notes: true } });
    expect(deck.cards.map((c) => c.front)).toEqual(["¿Hueso del muslo?", "femur", "fémur", "La [hueso] y el peroné", "La tibia y el […]", "", "Esquema", "Esquema"]);
    expect(deck.cards[0].reviews).toMatchObject([{ userId: me, intervalDays: 30, repetitions: 5, stability: null }]);
    expect(deck.cards[3].reviews).toMatchObject([{ stability: 11.5, difficulty: 6.2 }]);
    expect(deck.notes.map((n) => n.kind).sort()).toEqual(["CLOZE", "IMAGE"]);

    // Otra vez: nada nuevo, y lo ya repasado aquí no se pisa
    const mine = await fc.reviewFlashcard(me, deck.cards[0].id, 1);
    expect(await anki.importApkg(me, apkg(), { dryRun: false, progress: true })).toMatchObject({ create: 0, duplicates: 8 });
    expect(await prisma.flashcard.count({ where: { deckId: deck.id } })).toBe(8);
    expect((await prisma.flashcardReview.findUniqueOrThrow({ where: { id: mine.id } })).dueAt).toEqual(mine.dueAt);

    const out = await anki.exportApkg(me, deck.id, true);
    const back = await anki.importApkg(stranger, out.bytes, { dryRun: false, progress: true });
    expect(back).toMatchObject({ create: 8, withProgress: 2, images: 1, skipped: { empty: 0, noAnswer: 0, badMask: 0 } });
    const copy = await prisma.flashcardDeck.findFirstOrThrow({ where: { userId: stranger }, include: { cards: { orderBy: { createdAt: "asc" } } } });
    expect(copy.name).toBe(deck.name);
    expect(copy.cards.map((c) => [c.front, c.back])).toEqual(deck.cards.map((c) => [c.front, c.back]));
    const clean = await anki.exportApkg(me, deck.id, false);
    expect(await anki.importApkg(reader, clean.bytes, { dryRun: true, progress: true })).toMatchObject({ create: 8, withProgress: 0 });
  });

  it("borrar la cuenta se lleva tarjetas, notas, imágenes e historial", async () => {
    const { purgeUser, exportAccount } = await import("@/lib/account/service");
    const data = (await exportAccount(stranger)) as { study: { flashcardImages: unknown[]; flashcardReviewLogs: unknown[]; flashcardDecks: Array<{ notes: unknown[] }> } };
    expect(data.study.flashcardImages).toHaveLength(1);
    expect(data.study.flashcardDecks[0].notes).toHaveLength(2);
    await purgeUser(stranger);
    expect(await prisma.flashcardImage.count({ where: { userId: stranger } })).toBe(0);
    expect(existsSync(path.join(dir, stranger))).toBe(false);
  });
});
