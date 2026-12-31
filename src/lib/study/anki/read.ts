import "server-only";

import { zstdDecompressSync } from "node:zlib";

import { strFromU8, unzipSync } from "fflate";

import { clozeNumbers } from "@/lib/study/cards/cloze";
import { MASK_LIMITS, type Mask } from "@/lib/study/cards/masks";

import { htmlToText, imageNames } from "./html";
import { protoText, readProto } from "./proto";
import { readDb } from "./sqlite";
import { clozeFields, renderTemplate, type NoteFields } from "./template";
import { AnkiError, type AnkiItem, type CardProgress, type ParsedApkg } from "./types";

const MB = 1024 * 1024;
export const ANKI_LIMITS = { file: 50 * MB, collection: 80 * MB, cards: 5000, image: 8 * MB, images: 500, front: 4000, back: 8000 } as const;
const DAMAGED = "No se puede leer el mazo: el fichero está dañado o no es de Anki (.apkg).";

function unzipSome(zip: Uint8Array, want: (name: string) => number | null): Record<string, Uint8Array> {
  let total = 0;
  try {
    return unzipSync(zip, {
      filter: (f) => {
        const max = want(f.name);
        if (max === null) return false;
        if (f.originalSize > max || (total += f.originalSize) > ANKI_LIMITS.collection * 2) throw new AnkiError("El mazo ocupa demasiado al descomprimirlo: expórtalo por partes.");
        return true;
      },
    });
  } catch (err) {
    if (err instanceof AnkiError) throw err;
    throw new AnkiError(DAMAGED);
  }
}

const ZSTD = [0x28, 0xb5, 0x2f, 0xfd];
/** Los mazos nuevos van comprimidos con zstd dentro del zip; los antiguos, no. */
function unzstd(b: Uint8Array, max: number): Uint8Array {
  if (!ZSTD.every((x, i) => b[i] === x)) return b;
  return zstdDecompressSync(b, { maxOutputLength: max });
}

/** Nombre de cada imagen → su entrada en el zip. */
function mediaIndex(raw: Uint8Array | undefined): Map<string, string> {
  if (!raw) return new Map();
  const b = unzstd(raw, 10 * MB);
  if (b[0] === 0x7b) return new Map(Object.entries(JSON.parse(strFromU8(b)) as Record<string, unknown>).map(([entry, name]) => [String(name).normalize("NFC"), entry]));
  const entries = (readProto(b).get(1) ?? []).filter((e) => e instanceof Uint8Array);
  return new Map(entries.map((e, i) => [protoText(readProto(e), 1).normalize("NFC"), String(i)]));
}

interface NoteType {
  cloze: boolean;
  fields: string[];
  templates: Array<{ ord: number; q: string; a: string }>;
}

type Row = Record<string, string | number | Uint8Array | null>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function progressOf(c: Row, crt: number, now: Date): CardProgress | null {
  const ivl = num(c.ivl);
  if ((c.type !== 2 && c.type !== 3) || ivl <= 0 || ivl > 36_500) return null;
  const day = num(c.odid) ? num(c.odue) : num(c.due);
  const due = c.type === 3 ? now.getTime() : (crt + day * 86_400) * 1000;
  if (Math.abs(due - now.getTime()) > 36_500 * 86_400_000) return null;
  let memory: { s?: unknown; d?: unknown } | null = null;
  try {
    memory = JSON.parse(str(c.data) || "{}");
  } catch {
    // sin memoria FSRS: se convierte desde el intervalo
  }
  const s = num(memory?.s);
  const d = num(memory?.d);
  const fsrs = s > 0 && s <= 36_500 && d >= 1 && d <= 10;
  const factor = num(c.factor) / 1000;
  return {
    intervalDays: Math.round(ivl),
    easeFactor: factor >= 1.3 && factor <= 5 ? factor : 2.5,
    repetitions: Math.min(1000, Math.max(1, num(c.reps) - num(c.lapses))),
    dueAt: new Date(due),
    lastReviewedAt: new Date(Math.min(now.getTime(), due - ivl * 86_400_000)),
    stability: fsrs ? s : null,
    difficulty: fsrs ? d : null,
  };
}

/** `{{c1::image-occlusion:rect:left=.1:top=.2:width=.3:height=.4:oi=1}}` → zonas. Elipses y polígonos pasan a su rectángulo. */
export function parseOcclusion(field: string): { masks: Mask[]; hideAll: boolean } {
  const masks: Mask[] = [];
  let hideAll = false;
  for (const m of field.matchAll(/\{\{c(\d{1,3})::image-occlusion:([a-z]+):([^{}]{0,4000})\}\}/g)) {
    const p = new Map(m[3].split(":").map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]));
    const n = (k: string) => Number.parseFloat(p.get(k) ?? "");
    let box = [n("left"), n("top"), n("width"), n("height")];
    if (m[2] === "ellipse") box = [n("left"), n("top"), 2 * n("rx"), 2 * n("ry")];
    if (m[2] === "polygon") {
      const pts = (p.get("points") ?? "").trim().split(/\s+/).map((q) => q.split(",").map(Number.parseFloat));
      const [xs, ys] = [pts.map((q) => q[0]), pts.map((q) => q[1])];
      box = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    }
    const ord = Number(m[1]);
    if (ord < 1 || masks.length >= MASK_LIMITS.max || !box.every((v) => Number.isFinite(v))) continue;
    const [x, y] = [Math.min(1, Math.max(0, box[0])), Math.min(1, Math.max(0, box[1]))];
    const [w, h] = [Math.min(1 - x, box[2]), Math.min(1 - y, box[3])];
    if (w < MASK_LIMITS.minSide || h < MASK_LIMITS.minSide) continue;
    if (p.get("oi") === "1") hideAll = true;
    const r4 = (n: number) => Math.round(n * 10_000) / 10_000;
    masks.push({ ord, x: r4(x), y: r4(y), w: r4(w), h: r4(h) });
  }
  return { masks, hideAll };
}

const DECK_NAME = 60;
/** «Biología::Huesos» → «Biología · Huesos», dentro de los 60 caracteres de un mazo de Atlenza (se conserva el final, que es lo concreto). */
export function deckName(raw: string): string {
  const parts = raw.split(/\x1f|::/).map((p) => p.trim()).filter(Boolean);
  while (parts.length > 1 && parts.join(" · ").length > DECK_NAME) parts.shift();
  return (parts.join(" · ") || "Anki").slice(0, DECK_NAME).trim();
}

/** Lee un `.apkg` (el formato de siempre y el nuevo). No escribe nada. */
export async function parseApkg(zip: Uint8Array, now = new Date()): Promise<ParsedApkg> {
  if (!(zip[0] === 0x50 && zip[1] === 0x4b)) throw new AnkiError(DAMAGED);
  const head = unzipSome(zip, (n) => (n === "collection.anki21b" || n === "collection.anki21" || n === "collection.anki2" ? ANKI_LIMITS.collection : n === "media" ? 10 * MB : null));
  // En los nuevos, `collection.anki2` es solo un aviso de «actualiza Anki»: manda el más moderno que venga
  const packed = head["collection.anki21b"] ?? head["collection.anki21"] ?? head["collection.anki2"];
  if (!packed) throw new AnkiError(DAMAGED);

  let index: Map<string, string>;
  let rows: { notes: Row[]; cards: Row[]; types: Map<number, NoteType>; decks: Map<number, string>; crt: number };
  try {
    index = mediaIndex(head.media);
    rows = await readDb(unzstd(packed, ANKI_LIMITS.collection), (db, has) => {
      if (!["notes", "cards", "col"].every(has)) throw new AnkiError(DAMAGED);
      const all = (sql: string) => db.prepare(sql).all() as Row[];
      const cards = all(`SELECT nid, did, ord, type, due, ivl, factor, reps, lapses, odue, odid, data FROM cards LIMIT ${ANKI_LIMITS.cards + 1}`);
      if (cards.length > ANKI_LIMITS.cards) throw new AnkiError(`El mazo tiene más de ${ANKI_LIMITS.cards} tarjetas: expórtalo por partes desde Anki.`);
      const col = all("SELECT crt, models, decks FROM col LIMIT 1")[0];
      const types = new Map<number, NoteType>();
      const decks = new Map<number, string>();
      if (has("notetypes") && has("templates") && has("fields")) {
        for (const t of all("SELECT id, config FROM notetypes LIMIT 1000")) types.set(num(t.id), { cloze: readProto(t.config as Uint8Array).get(1)?.at(-1) === 1, fields: [], templates: [] });
        for (const f of all("SELECT ntid, ord, name FROM fields LIMIT 20000")) {
          const t = types.get(num(f.ntid));
          if (t && num(f.ord) < 500) t.fields[num(f.ord)] = str(f.name);
        }
        for (const x of all("SELECT ntid, ord, config FROM templates LIMIT 20000")) {
          const c = readProto(x.config as Uint8Array);
          types.get(num(x.ntid))?.templates.push({ ord: num(x.ord), q: protoText(c, 1), a: protoText(c, 2) });
        }
        if (has("decks")) for (const d of all("SELECT id, name FROM decks LIMIT 5000")) decks.set(num(d.id), str(d.name));
      } else {
        type Model = { type?: number; flds?: Array<{ name: string; ord: number }>; tmpls?: Array<{ ord: number; qfmt: string; afmt: string }> };
        for (const [id, m] of Object.entries(JSON.parse(str(col?.models)) as Record<string, Model>)) {
          types.set(Number(id), { cloze: m.type === 1, fields: [...(m.flds ?? [])].sort((a, b) => a.ord - b.ord).map((f) => str(f.name)), templates: (m.tmpls ?? []).map((t) => ({ ord: num(t.ord), q: str(t.qfmt), a: str(t.afmt) })) });
        }
        for (const [id, d] of Object.entries(JSON.parse(str(col?.decks)) as Record<string, { name?: string }>)) decks.set(Number(id), str(d.name));
      }
      return { notes: all(`SELECT id, mid, flds FROM notes LIMIT ${ANKI_LIMITS.cards + 1}`), cards, types, decks, crt: num(col?.crt) };
    });
  } catch (err) {
    if (err instanceof AnkiError) throw err;
    throw new AnkiError(DAMAGED, { cause: err });
  }

  const notes = new Map(rows.notes.map((n) => [num(n.id), n]));
  const byDeck = new Map<string, AnkiItem[]>();
  const grouped = new Map<string, Extract<AnkiItem, { cards: unknown }>>();
  const skipped: ParsedApkg["skipped"] = { empty: 0, noAnswer: 0, badMask: 0 };
  const cut = (s: string, max: number) => s.slice(0, max).trim();
  for (const c of [...rows.cards].sort((a, b) => num(a.nid) - num(b.nid) || num(a.ord) - num(b.ord))) {
    const note = notes.get(num(c.nid));
    const type = note && rows.types.get(num(note.mid));
    if (!note || !type) {
      skipped.empty++;
      continue;
    }
    const name = deckName(rows.decks.get(num(c.odid) || num(c.did)) ?? "Anki");
    const put = (item: AnkiItem) => {
      const list = byDeck.get(name);
      if (list) list.push(item);
      else byDeck.set(name, [item]);
    };
    const progress = progressOf(c, rows.crt, now);
    const values = str(note.flds).split("\x1f");
    const fields: NoteFields = new Map(type.fields.map((f, i) => [f, values[i] ?? ""]));

    if (type.cloze) {
      const ord = num(c.ord) + 1;
      const key = `${name}\u0000${num(c.nid)}`;
      let item = grouped.get(key);
      if (!item) {
        const occ = values.find((v) => v.includes("::image-occlusion:"));
        if (occ !== undefined) {
          const image = values.flatMap(imageNames)[0];
          const { masks, hideAll } = parseOcclusion(occ);
          if (image && masks.length) item = { kind: "IMAGE", title: cut(htmlToText(values[2] ?? ""), 200), extra: cut(values.slice(3).map(htmlToText).filter(Boolean).join("\n\n"), 2000), image, masks, hideAll, cards: [] };
        } else {
          const t = type.templates[0];
          const used = clozeFields(t?.q ?? "");
          const from = (used.length ? used : type.fields.slice(0, 1)).map((f) => fields.get(f) ?? "");
          const rest = new Map([...fields].map(([k, v]) => [k, used.includes(k) ? "" : v]));
          const back = renderTemplate(t?.a ?? "", rest, "back");
          item = { kind: "CLOZE", text: cut(from.map(htmlToText).join("\n"), ANKI_LIMITS.front), extra: cut(htmlToText(back), 2000), image: [...from, back].flatMap(imageNames)[0] ?? null, cards: [] };
        }
        if (item) {
          grouped.set(key, item);
          put(item);
        }
      }
      const valid = item && (item.kind === "IMAGE" ? item.masks.some((m) => m.ord === ord) : clozeNumbers(item.text).includes(ord));
      if (valid) item!.cards.push({ ord, progress });
      else skipped[!item || item.kind === "IMAGE" ? "badMask" : "empty"]++;
      continue;
    }

    const t = type.templates.find((x) => x.ord === num(c.ord));
    const q = renderTemplate(t?.q ?? "", fields, "front");
    const a = renderTemplate(t?.a ?? "", fields, "back");
    const front = cut(htmlToText(q), ANKI_LIMITS.front);
    const back = cut(htmlToText(a), ANKI_LIMITS.back);
    const frontImage = imageNames(q)[0] ?? null;
    const backImage = imageNames(a)[0] ?? null;
    if (!front && !frontImage) skipped.empty++;
    else if (!back && !backImage) skipped.noAnswer++;
    else put({ kind: "BASIC", front, back, frontImage, backImage, progress });
  }

  const image = (name: string) => {
    const entry = index.get(name.normalize("NFC"));
    if (!entry) return null;
    try {
      const raw = unzipSome(zip, (n) => (n === entry ? ANKI_LIMITS.image : null))[entry];
      return raw ? unzstd(raw, ANKI_LIMITS.image) : null;
    } catch {
      return null;
    }
  };
  return { decks: [...byDeck].map(([name, items]) => ({ name, items: items.filter((i) => i.kind === "BASIC" || i.cards.length) })).filter((d) => d.items.length), skipped, image };
}
