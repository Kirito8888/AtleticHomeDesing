// Mazos de verdad, exportados con Anki 26.11 en sus dos formatos, y los nuestros de vuelta. Los que salen de aquí se
// comprobaron además importándolos en ese Anki (texto, huecos, zonas, imágenes, fechas y memoria FSRS).
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { htmlToText, imageNames, textToHtml } from "./html";
import { readProto } from "./proto";
import { deckName, parseApkg, parseOcclusion } from "./read";
import { buildDb } from "./sqlite";
import { renderTemplate } from "./template";
import { buildApkg } from "./write";

const NOW = new Date("2026-12-31T10:00:00Z");
const fixture = (f: string) => new Uint8Array(readFileSync(join(__dirname, "fixtures", f)));

describe("leer un mazo de Anki", () => {
  it.each(["anki-nuevo.apkg", "anki-antiguo.apkg"])("%s: textos, huecos, zonas, imágenes y progreso", async (f) => {
    const r = await parseApkg(fixture(f), NOW);
    expect(r.decks.map((d) => d.name)).toEqual(["Biología · Huesos"]);
    expect(r.skipped).toEqual({ empty: 0, noAnswer: 0, badMask: 0 });
    const [basic, front, reverse, cloze, image, occ] = r.decks[0].items;
    expect(basic).toMatchObject({ kind: "BASIC", front: "¿Hueso del muslo?", back: "Fémur & más\nlargo", progress: { intervalDays: 30, easeFactor: 2.3, repetitions: 5, stability: null } });
    expect(basic.kind === "BASIC" && basic.progress!.dueAt.toISOString()).toBe("2027-01-11T04:00:00.000Z");
    expect([front, reverse]).toMatchObject([{ front: "femur", back: "fémur", progress: null }, { front: "fémur", back: "femur" }]);
    expect(cloze).toMatchObject({ kind: "CLOZE", text: "La {{c1::tibia::hueso}} y el {{c2::peroné}}", extra: "pierna", cards: [{ ord: 1, progress: { intervalDays: 10, stability: 11.5, difficulty: 6.2 } }, { ord: 2, progress: null }] });
    expect(image).toMatchObject({ kind: "BASIC", front: "", frontImage: "mapa ñ.png", back: "Un mapa" });
    expect(occ).toMatchObject({ kind: "IMAGE", title: "Esquema", hideAll: true, masks: [{ ord: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, { ord: 2, x: 0.5, y: 0.5, w: 0.2, h: 0.2 }] });
    expect([...r.image("mapa ñ.png")!.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    expect(r.image("otra.png")).toBeNull();
  });

  it("lo que no es un mazo da un aviso claro, no un error interno", async () => {
    const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
    for (const b of [new Uint8Array(), strToU8("hola"), zip({ "a.txt": "x" }), zip({ "collection.anki2": "no es sqlite", media: "{}" }), fixture("anki-nuevo.apkg").subarray(0, 4000)]) {
      await expect(parseApkg(b, NOW)).rejects.toThrow(/dañado|Anki/);
    }
  });

  it("una vista disfrazada de tabla no se ejecuta", async () => {
    const db = await buildDb((d) => d.exec("CREATE TABLE col (crt, models, decks); CREATE TABLE cards (id); CREATE VIEW notes AS WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r) SELECT x AS id FROM r"));
    await expect(parseApkg(zipSync({ "collection.anki2": new Uint8Array(db), media: strToU8("{}") }), NOW)).rejects.toThrow(/dañado/);
  });
});

describe("escribir y volver a leer", () => {
  it("vuelve igual, con y sin progreso, y la huella es estable", async () => {
    const progress = { intervalDays: 20, easeFactor: 2.4, repetitions: 4, dueAt: new Date("2027-01-05T00:00:00Z"), stability: 21.5, difficulty: 5.5 };
    const png = new Uint8Array([1, 2, 3]);
    const items = [
      { kind: "BASIC" as const, id: "a", front: "¿2 < 3 & 4?\nsí", back: '"ok" <script>', frontImage: null, backImage: "x.webp", progress },
      { kind: "CLOZE" as const, id: "b", text: "La {{c1::tibia::hueso}} y {{c2::peroné}}", extra: "ex", image: null, cards: [{ ord: 1, progress: null }, { ord: 2, progress }] },
      { kind: "IMAGE" as const, id: "c", title: "Mapa", extra: "", image: "x.webp", hideAll: false, masks: [{ ord: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.4 }], cards: [{ ord: 1, progress: null }] },
    ];
    const z = await buildApkg({ id: "m1", name: "Ósea" }, items, new Map([["x.webp", png]]), NOW);
    const r = await parseApkg(z, NOW);
    expect(r.decks).toMatchObject([
      {
        name: "Ósea",
        items: [
          { front: items[0].front, back: items[0].back, backImage: "x.webp", progress },
          { text: items[1].text, extra: "ex", cards: [{ ord: 1, progress: null }, { ord: 2, progress }] },
          { title: "Mapa", hideAll: false, masks: items[2].masks },
        ],
      },
    ]);
    expect(r.image("x.webp")).toEqual(png);
    expect(Object.keys(unzipSync(z)).sort()).toEqual(["0", "collection.anki2", "media"]);
  });
});

describe("piezas", () => {
  it("HTML a texto: sin etiquetas, scripts ni sonidos", () => {
    expect(htmlToText("<style>.a{}</style>a<div>b</div><script>alert(1)</script>&lt;i&gt; [sound:x.mp3]&#241;")).toBe("a\nb\n<i> ñ");
    expect(htmlToText("2 < 3 y 4 > 1")).toBe("2 < 3 y 4 > 1");
    expect(htmlToText(textToHtml('a<b>&"\nc'))).toBe('a<b>&"\nc');
    expect(imageNames(`<img src="a%20b.png"><img alt=x src='c.jpg'><img src=d.png><img src="https://e.com/f.png">`)).toEqual(["a b.png", "c.jpg", "d.png"]);
  });
  it("no se atasca con HTML hostil", () => {
    const t0 = performance.now();
    for (const x of ["<", "<img ", "<!--", "<style", "&#", "[sound:"]) {
      htmlToText(x.repeat(20_000));
      imageNames(x.repeat(20_000));
    }
    expect(performance.now() - t0).toBeLessThan(2000);
  });
  it("plantillas con condiciones y filtros", () => {
    const f = new Map([["A", "x"], ["B", ""]]);
    expect(renderTemplate("{{#A}}1{{A}}{{/A}}{{#B}}2{{/B}}{{^B}}3{{/B}}{{type:A}}{{text:A}}{{tts es_ES:A}}", f, "front")).toBe("1x3x");
    expect(renderTemplate("{{FrontSide}}{{type:A}}", f, "back")).toBe("x");
  });
  it("zonas: polígono a rectángulo; fuera de la imagen o sin tamaño no entran", () => {
    expect(parseOcclusion("{{c2::image-occlusion:polygon:left=.1:top=.1:points=.1,.1 .3,.2 .2,.5}}{{c1::image-occlusion:rect:left=2:top=0:width=.1:height=.1}}{{c3::image-occlusion:text:left=.1:top=.1:text=x}}")).toMatchObject({ hideAll: false, masks: [{ ord: 2, x: 0.1, y: 0.1, w: 0.2, h: 0.4 }] });
  });
  it("nombre del mazo: submazos y tope de 60", () => {
    expect(deckName("A\x1fB")).toBe("A · B");
    expect(deckName(`${"x".repeat(50)}::Tema final`)).toBe("Tema final");
    expect(deckName("")).toBe("Anki");
  });
  it("protobuf cortado o con longitudes falsas no lee fuera", () => {
    expect(() => readProto(new Uint8Array([0x0a, 0xff, 0x01, 1]))).toThrow();
    expect(() => readProto(new Uint8Array([0x80]))).toThrow();
  });
});
