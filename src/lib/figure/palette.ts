// v3.29 · Pintar la figura: cada estructura tiene una celda en una paleta que muestrea toda la malla. Puro (sin three).
// Regla de colores y parches: docs/INTEGRATION.md y docs/integration/lighter-model-and-patches.md del proyecto original.
import { RIG } from "./rig.generated";
import type { FigureBody, FigureModel, Rgb } from "./rig-types";

export const PALETTE_WIDTH = RIG.palette.cells * RIG.palette.cellPixels;
export const PALETTE_HEIGHT = RIG.palette.rows;

/** Color por id de estructura. El orden cuenta: en un parche manda la primera estructura pintada de la lista. */
export type FigurePaint = ReadonlyArray<readonly [id: string, color: Rgb]>;

export const STRUCTURE_IDS: ReadonlySet<string> = new Set(RIG.structures.map((s) => s[0]));
const CELL = new Map(RIG.structures.map((s) => [s[0], s[1]]));

/** Color de cada celda: el de su capa, el pedido o, en un parche, el primero que toque entre la que tapa y las de debajo. */
export function cellColors(paint: FigurePaint, body: FigureBody, model: FigureModel): Map<number, Rgb> {
  const wanted = new Map<string, Rgb>();
  const rank = new Map<string, number>();
  paint.forEach(([id, color], i) => {
    for (const x of [id, ...(RIG.surface[id] ?? [])])
      if (!wanted.has(x)) {
        wanted.set(x, color);
        rank.set(x, i);
      }
  });
  const out = new Map<number, Rgb>();
  const own = new Map<string, Rgb>();
  for (const [id, cell, layer] of RIG.structures) {
    const c = wanted.get(id) ?? (RIG.layers[layer].color as Rgb);
    own.set(id, c);
    out.set(cell, c);
  }
  for (const [cell, covering, deep, models] of RIG.patches[body]) {
    if (!models.includes(model)) continue;
    const first = [covering, ...deep].filter((id) => rank.has(id)).sort((a, b) => rank.get(a)! - rank.get(b)!)[0];
    out.set(cell, first ? wanted.get(first)! : own.get(covering)!);
  }
  return out;
}

/** Escribe la paleta RGBA (fila 0 = la más oscura). Devuelve el mismo búfer. */
export function paintPalette(colors: Map<number, Rgb>, data: Uint8Array = new Uint8Array(PALETTE_WIDTH * PALETTE_HEIGHT * 4)): Uint8Array {
  const { cellPixels, rows, shadeMin } = RIG.palette;
  for (const [cell, [r, g, b]] of colors)
    for (let row = 0; row < rows; row++) {
      const f = shadeMin + (1 - shadeMin) * (row / (rows - 1));
      for (let p = 0; p < cellPixels; p++) {
        const i = (row * PALETTE_WIDTH + cell * cellPixels + p) * 4;
        data[i] = Math.round(r * f);
        data[i + 1] = Math.round(g * f);
        data[i + 2] = Math.round(b * f);
        data[i + 3] = 255;
      }
    }
  return data;
}

/** Estructura a la que pertenece una celda (un parche cuenta como la que lo tapa). */
export function structureAt(cell: number, body: FigureBody): string | null {
  for (const [id, c] of RIG.structures) if (c === cell) return id;
  return RIG.patches[body].find((p) => p[0] === cell)?.[1] ?? null;
}

export const cellOf = (id: string): number | null => CELL.get(id) ?? null;

/** Al tocar: más claro si ya tenía color; azul si no. */
export function selectionColor(current: Rgb | undefined): Rgb {
  return current ? (current.map((c) => Math.round(c + (255 - c) * 0.45)) as Rgb) : [72, 138, 235];
}
