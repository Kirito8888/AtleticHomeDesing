import { describe, expect, it } from "vitest";

import { addCloze, clozeCards, clozeNumbers, clozePlain } from "./cloze";
import { maskBetween, maskCards, maskView, nudgeMask, type Mask } from "./masks";

describe("huecos", () => {
  it("una tarjeta por número, con pista y extra", () => {
    const t = "El {{c1::fémur}} es el hueso más {{c2::largo::tamaño}} del cuerpo";
    expect(clozeCards(t, "Atlas, pág. 3")).toEqual([
      { ord: 1, front: "El […] es el hueso más largo del cuerpo", back: "fémur\n\nEl fémur es el hueso más largo del cuerpo\n\nAtlas, pág. 3" },
      { ord: 2, front: "El fémur es el hueso más [tamaño] del cuerpo", back: "largo\n\nEl fémur es el hueso más largo del cuerpo\n\nAtlas, pág. 3" },
    ]);
  });
  it("el mismo número tapa los dos a la vez", () => {
    const [c, ...rest] = clozeCards("{{c1::Radio}} y {{c1::cúbito}}");
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ front: "[…] y […]", back: "Radio · cúbito\n\nRadio y cúbito" });
  });
  it("huecos anidados", () => {
    const cards = clozeCards("{{c1::a {{c2::b}} c}} d");
    expect(cards.map((c) => c.front)).toEqual(["[…] d", "a […] c d"]);
  });
  it("lo que no cierra es texto, y un hueco vacío o c0 no cuenta", () => {
    expect(clozeNumbers("{{c1::sin cerrar")).toEqual([]);
    expect(clozePlain("{{c1::sin cerrar")).toBe("{{c1::sin cerrar");
    expect(clozeNumbers("{{c1::}} {{c0::x}} {{Front}}")).toEqual([]);
    expect(clozeCards("sin huecos")).toEqual([]);
  });
  it("no se atasca con una entrada hostil", () => {
    const t0 = performance.now();
    clozeCards("{{c1::".repeat(660) + "}}");
    expect(performance.now() - t0).toBeLessThan(1000);
  });
  it("tapar la selección: recorta espacios, numera y no pisa otro hueco", () => {
    const t = "La tibia es un hueso";
    expect(addCloze(t, 2, 9)).toBe("La {{c1::tibia}} es un hueso");
    expect(addCloze("La {{c1::tibia}} es un hueso", 23, 28)).toBe("La {{c1::tibia}} es un {{c2::hueso}}");
    expect(addCloze("La {{c1::tibia}} es", 0, 12)).toBeNull();
    expect(addCloze(t, 2, 3)).toBeNull();
  });
});

describe("zonas tapadas", () => {
  const masks: Mask[] = [{ ord: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.1, label: "Fémur" }, { ord: 2, x: 0.5, y: 0.5, w: 0.2, h: 0.1 }];
  it("rectángulo entre dos puntos en cualquier sentido, sin salirse; un toque no cuenta", () => {
    expect(maskBetween({ x: 0.5, y: 0.6 }, { x: -1, y: 0.2 })).toEqual({ x: 0, y: 0.2, w: 0.5, h: 0.4 });
    expect(maskBetween({ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.5 })).toBeNull();
  });
  it("mover y ampliar no se salen de la imagen", () => {
    const m = nudgeMask(masks[0], { dx: 5, dy: -5, dw: 0.1 });
    expect(m).toMatchObject({ x: 0.7, y: 0, w: 0.3 });
    expect(nudgeMask(masks[0], { dw: -5, dh: 5 })).toMatchObject({ w: 0.03, h: 1, y: 0 });
  });
  it("qué se tapa: todas o solo la preguntada; al responder, solo queda marcada la suya", () => {
    expect(maskView(masks, 1, true, false).map((m) => [m.ord, m.active])).toEqual([[1, true], [2, false]]);
    expect(maskView(masks, 1, false, false).map((m) => m.ord)).toEqual([1]);
    expect(maskView(masks, 1, true, true).map((m) => m.ord)).toEqual([1]);
  });
  it("texto de las tarjetas", () => {
    expect(maskCards("Pierna", masks)).toEqual([{ ord: 1, front: "Pierna", back: "Fémur" }, { ord: 2, front: "Pierna", back: "Mira la zona marcada en la imagen." }]);
  });
});
