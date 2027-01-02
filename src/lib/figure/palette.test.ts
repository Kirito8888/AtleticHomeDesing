import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { cellColors, cellOf, paintPalette, PALETTE_WIDTH, selectionColor, structureAt } from "./palette";
import { RIG } from "./rig.generated";
import type { Rgb } from "./rig-types";

const RED: Rgb = [214, 48, 38];
const ORANGE: Rgb = [230, 140, 40];

describe("paleta de la figura", () => {
  it("sin pintar, cada estructura lleva el color de su capa y el parche el de quien lo tapa", () => {
    const c = cellColors([], "male", "lite");
    expect(c.get(cellOf("soleus_l")!)).toEqual(RIG.layers[0].color);
    expect(c.get(cellOf("patella_r")!)).toEqual(RIG.layers[1].color);
    expect(c.get(336)).toEqual(RIG.layers[0].color);
  });

  it("un músculo profundo se ve en su parche, y pintar el que lo tapa también pinta el parche", () => {
    expect(cellColors([["iliacus_r", RED]], "male", "lite").get(336)).toEqual(RED);
    expect(cellColors([["sartorius_r", RED]], "male", "lite").get(336)).toEqual(RED);
    expect(cellColors([["iliacus_l", RED]], "male", "lite").get(336)).toEqual(RIG.layers[0].color);
  });

  it("si coinciden dos colores en un parche, gana el primero de la lista", () => {
    expect(cellColors([["iliacus_r", RED], ["sartorius_r", ORANGE]], "male", "lite").get(336)).toEqual(RED);
    expect(cellColors([["sartorius_r", ORANGE], ["iliacus_r", RED]], "male", "lite").get(336)).toEqual(ORANGE);
  });

  it("los erectores están bajo la fascia: se pinta también la fascia", () => {
    const c = cellColors([["erector_spinae_l", RED]], "male", "lite");
    expect(c.get(cellOf("thoracolumbar_fascia_l")!)).toEqual(RED);
    expect(c.get(cellOf("thoracolumbar_fascia_r")!)).not.toEqual(RED);
  });

  it("la fila 0 es la más oscura y la última lleva el color tal cual", () => {
    const d = paintPalette(new Map([[3, RED]]));
    const at = (row: number) => [...d.slice((row * PALETTE_WIDTH + 12) * 4, (row * PALETTE_WIDTH + 12) * 4 + 4)];
    expect(at(7)).toEqual([...RED, 255]);
    expect(at(0)).toEqual([...RED.map((v) => Math.round(v * RIG.palette.shadeMin)), 255]);
  });

  it("de la celda a la estructura, también en un parche", () => {
    expect(structureAt(cellOf("soleus_l")!, "male")).toBe("soleus_l");
    expect(structureAt(336, "male")).toBe("sartorius_r");
    expect(structureAt(511, "male")).toBeNull();
  });

  it("la selección se distingue de lo que ya está pintado", () => {
    expect(selectionColor(undefined)).not.toEqual(selectionColor(RED));
    expect(selectionColor(RED)).not.toEqual(RED);
  });

  it("los ficheros versionados son los del manifiesto y su nombre lleva su huella", () => {
    const named = [...Object.values(RIG.files), ...Object.values(RIG.motions).flatMap((m) => Object.values(m.files))].map((u) => u.replace("/figure/", "")).sort();
    expect(readdirSync("public/figure").filter((f) => f.endsWith(".glb")).sort()).toEqual(named);
    for (const f of named) expect(createHash("sha256").update(readFileSync(`public/figure/${f}`)).digest("hex").slice(0, 8)).toBe(f.split(".")[1]);
  });
});
