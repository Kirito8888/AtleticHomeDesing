import "server-only";

import { createHash } from "node:crypto";

import { strToU8, zipSync } from "fflate";

import type { Mask } from "@/lib/study/cards/masks";

import { textToHtml } from "./html";
import { buildDb } from "./sqlite";
import type { CardProgress } from "./types";

type Progress = Pick<CardProgress, "intervalDays" | "easeFactor" | "repetitions" | "dueAt" | "stability" | "difficulty">;
/** `id` = el de Atlenza: con él se hace la huella, y así volver a importar en Anki actualiza en vez de duplicar. */
export type ExportItem =
  | { kind: "BASIC"; id: string; front: string; back: string; frontImage: string | null; backImage: string | null; progress: Progress | null }
  | { kind: "CLOZE"; id: string; text: string; extra: string; image: string | null; cards: Array<{ ord: number; progress: Progress | null }> }
  | { kind: "IMAGE"; id: string; title: string; extra: string; image: string; masks: Mask[]; hideAll: boolean; cards: Array<{ ord: number; progress: Progress | null }> };

const DAY = 86_400;
const CSS = ".card { font-family: arial; font-size: 20px; line-height: 1.5; text-align: center; color: black; background-color: white; }\nimg { max-width: 100%; }\n.cloze { font-weight: bold; color: blue; }";
const CSS_IMAGE = `${CSS}\n#image-occlusion-canvas { --inactive-shape-color: #ffeba2; --active-shape-color: #ff8e8e; --inactive-shape-border: 1px #212121; --active-shape-border: 1px #212121; --highlight-shape-color: #ff8e8e00; --highlight-shape-border: 1px #ff8e8e; }`;
// Ids fijos: todos los mazos de Atlenza comparten los mismos tres tipos de nota en Anki
const MODELS = { BASIC: 1798700000001, CLOZE: 1798700000002, IMAGE: 1798700000003 } as const;

const IMAGE_FRONT = `{{#Título}}<div>{{Título}}</div>{{/Título}}
<div style="display: none">{{cloze:Zonas}}</div>
<div id="err"></div>
<div id="image-occlusion-container">{{Imagen}}<canvas id="image-occlusion-canvas"></canvas></div>
<script>try { anki.imageOcclusion.setup(); } catch (e) { document.getElementById("err").textContent = "Hace falta Anki 23.10 o posterior para ver esta tarjeta."; }</script>`;

function model(id: number, name: string, mod: number, fields: string[], q: string, a: string, extra: Record<string, unknown> = {}) {
  return {
    id, name, mod, type: 0, usn: -1, sortf: 0, did: null, tags: [], vers: [], css: CSS, latexPre: "", latexPost: "",
    req: [[0, "any", [0]]],
    flds: fields.map((n, ord) => ({ name: n, ord, sticky: false, rtl: false, font: "Arial", size: 20, media: [] })),
    tmpls: [{ name: "Tarjeta 1", ord: 0, qfmt: q, afmt: a, bqfmt: "", bafmt: "", did: null }],
    ...extra,
  };
}

const n4 = (n: number) => String(Math.round(n * 10_000) / 10_000).replace(/^0\./, ".");
const img = (name: string | null) => (name ? `<img src="${name}">` : "");
const join = (...parts: string[]) => parts.filter(Boolean).join("<br>");

/** `.apkg` en el formato clásico: lo abren Anki de escritorio, AnkiDroid y AnkiMobile. `media`: nombre → bytes. */
export async function buildApkg(deck: { id: string; name: string }, items: ExportItem[], media: Map<string, Uint8Array>, now = new Date()): Promise<Uint8Array> {
  const secs = Math.floor(now.getTime() / 1000);
  const base = now.getTime();
  const crt = Math.floor(secs / DAY) * DAY;
  // Id estable por mazo, dentro de lo que JavaScript y SQLite representan sin perder cifras
  const deckId = 1_600_000_000_000 + (parseInt(createHash("sha256").update(deck.id).digest("hex").slice(0, 9), 16) % 100_000_000_000);
  const deckRow = (id: number, name: string) => ({ id, name, mod: secs, usn: -1, desc: "", dyn: 0, conf: 1, collapsed: false, browserCollapsed: false, extendNew: 0, extendRev: 0, newToday: [0, 0], revToday: [0, 0], lrnToday: [0, 0], timeToday: [0, 0] });
  const models = [
    model(MODELS.BASIC, "Atlenza · Básica", secs, ["Pregunta", "Respuesta"], "{{Pregunta}}", '{{FrontSide}}<hr id="answer">{{Respuesta}}'),
    model(MODELS.CLOZE, "Atlenza · Huecos", secs, ["Texto", "Extra"], "{{cloze:Texto}}", "{{cloze:Texto}}<br>{{Extra}}", { type: 1, req: undefined }),
    model(MODELS.IMAGE, "Atlenza · Imagen tapada", secs, ["Zonas", "Imagen", "Título", "Extra"], IMAGE_FRONT, `${IMAGE_FRONT}{{#Extra}}<div>{{Extra}}</div>{{/Extra}}`, { type: 1, req: undefined, css: CSS_IMAGE, originalStockKind: 6 }),
  ];

  const collection = await buildDb((db) => {
    db.exec(`
      CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
      CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
      CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
      CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
      CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
      CREATE INDEX ix_notes_usn on notes (usn); CREATE INDEX ix_cards_usn on cards (usn); CREATE INDEX ix_revlog_usn on revlog (usn);
      CREATE INDEX ix_cards_nid on cards (nid); CREATE INDEX ix_cards_sched on cards (did, queue, due); CREATE INDEX ix_revlog_cid on revlog (cid); CREATE INDEX ix_notes_csum on notes (csum);`);
    const conf = { nextPos: items.length + 1, estTimes: true, activeDecks: [1], sortType: "noteFld", timeLim: 0, sortBackwards: false, addToCur: true, curDeck: 1, newBury: true, newSpread: 0, dueCounts: true, curModel: String(MODELS.BASIC), collapseTime: 1200 };
    const dconf = { 1: { id: 1, mod: 0, name: "Default", usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true, dyn: false, new: { bury: true, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 7], order: 1, perDay: 20, separate: true }, rev: { bury: true, ease4: 1.3, fuzz: 0.05, ivlFct: 1, maxIvl: 36500, minSpace: 1, perDay: 200 }, lapse: { delays: [10], leechAction: 0, leechFails: 8, minInt: 1, mult: 0 } } };
    db.prepare("INSERT INTO col VALUES (1,?,?,?,11,0,0,0,?,?,?,?,'{}')").run(crt, base, base, JSON.stringify(conf), JSON.stringify(Object.fromEntries(models.map((m) => [m.id, m]))), JSON.stringify({ 1: deckRow(1, "Default"), [deckId]: deckRow(deckId, deck.name) }), JSON.stringify(dconf));
    const note = db.prepare("INSERT INTO notes VALUES (?,?,?,?,-1,'',?,?,?,0,'')");
    const card = db.prepare("INSERT INTO cards VALUES (?,?,?,?,?,-1,?,?,?,?,?,?,0,0,0,0,0,?)");
    let cardId = base;
    items.forEach((it, i) => {
      const fields =
        it.kind === "BASIC"
          ? [join(textToHtml(it.front), img(it.frontImage)), join(textToHtml(it.back), img(it.backImage))]
          : it.kind === "CLOZE"
            ? [join(textToHtml(it.text), img(it.image)), textToHtml(it.extra)]
            : [
                it.masks.map((m) => `{{c${m.ord}::image-occlusion:rect:left=${n4(m.x)}:top=${n4(m.y)}:width=${n4(m.w)}:height=${n4(m.h)}${it.hideAll ? ":oi=1" : ""}}}`).join("<br>"),
                img(it.image),
                textToHtml(it.title),
                textToHtml([...it.masks.filter((m) => m.label?.trim()).map((m) => `Zona ${m.ord}: ${m.label!.trim()}`), it.extra].filter(Boolean).join("\n")),
              ];
      const nid = base + i;
      const csum = parseInt(createHash("sha1").update(fields[0].replace(/<[^>]*>/g, "")).digest("hex").slice(0, 8), 16);
      note.run(nid, `atlenza-${it.id}`, MODELS[it.kind], secs, fields.join("\x1f"), fields[0], csum);
      for (const c of it.kind === "BASIC" ? [{ ord: 1, progress: it.progress }] : it.cards) {
        const p = c.progress;
        const memory = p?.stability != null && p.difficulty != null ? JSON.stringify({ s: Math.round(p.stability * 1e4) / 1e4, d: Math.round(p.difficulty * 1e3) / 1e3 }) : "{}";
        if (p) card.run(cardId++, nid, deckId, c.ord - 1, secs, 2, 2, Math.floor((p.dueAt.getTime() / 1000 - crt) / DAY), Math.max(1, p.intervalDays), Math.round(p.easeFactor * 1000), Math.max(1, p.repetitions), memory);
        else card.run(cardId++, nid, deckId, c.ord - 1, secs, 0, 0, i + 1, 0, 0, 0, "{}");
      }
    });
  });

  const names = [...media.keys()];
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = { "collection.anki2": new Uint8Array(collection), media: strToU8(JSON.stringify(Object.fromEntries(names.map((n, i) => [i, n])))) };
  names.forEach((n, i) => (files[String(i)] = [media.get(n)!, { level: 0 }]));
  return zipSync(files);
}
