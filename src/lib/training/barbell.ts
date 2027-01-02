// v3.29 F6 · Dibujo de la barra con discos: medidas, colores y qué cambia entre dos cargas. Puro.
export type PlateLook = { h: number; w: number; fill: string; ink: string };

/** Colores de competición. Entre tamaños, el del disco estándar igual o menor. */
const COLORS: Array<[number, string, string]> = [
  [25, "#c62f28", "#ffffff"],
  [20, "#2a5fc4", "#ffffff"],
  [15, "#e6b31e", "#171717"],
  [10, "#1f7a42", "#ffffff"],
  [5, "#f1f1ee", "#171717"],
  [2.5, "#3f4147", "#ffffff"],
  [0, "#aab0ba", "#171717"],
];
/** Diámetro según los kilos (interpolado para tamaños raros). */
const HEIGHTS: Array<[number, number]> = [[0, 28], [1.25, 36], [2.5, 46], [5, 58], [10, 72], [15, 84], [20, 94]];

export function plateLook(kg: number): PlateLook {
  const [, fill, ink] = COLORS.find(([min]) => kg >= min)!;
  const i = HEIGHTS.findLastIndex(([k]) => kg >= k);
  const [k0, h0] = HEIGHTS[i];
  const [k1, h1] = HEIGHTS[i + 1] ?? [Infinity, h0];
  const h = Math.round(h0 + (k1 === Infinity ? 0 : ((kg - k0) / (k1 - k0)) * (h1 - h0)));
  // Nunca más finos que el número que llevan escrito en vertical
  return { h, w: kg >= 25 ? 21 : kg >= 20 ? 19 : kg >= 15 ? 17 : kg >= 10 ? 16 : 14, fill, ink };
}

export const STOP_W = 5;
export const GAP = 1.5;
export const COLLAR_W = 9;
/** Un disco colocado: `key` es su tamaño y cuántos iguales lleva delante, para que solo se muevan los que cambian. */
export type PlacedPlate = PlateLook & { key: string; kg: number; x: number };
export type SideLayout = { plates: PlacedPlate[]; collarX: number; end: number };

/** Discos de un lado desde el tope hacia fuera, el cierre y el final de la manga. */
export function layoutSide(side: readonly number[]): SideLayout {
  const seen = new Map<number, number>();
  let x = STOP_W + GAP;
  const plates = side.map((kg) => {
    const n = seen.get(kg) ?? 0;
    seen.set(kg, n + 1);
    const look = plateLook(kg);
    const p = { ...look, key: `${kg}-${n}`, kg, x };
    x += look.w + GAP;
    return p;
  });
  return { plates, collarX: x, end: Math.max(x + COLLAR_W + 12, 92) };
}

export type PlateDiff = { added: string[]; removed: PlacedPlate[] };
export function diffSides(before: readonly number[], after: readonly number[]): PlateDiff {
  const a = layoutSide(before).plates;
  const b = layoutSide(after).plates;
  const old = new Set(a.map((p) => p.key));
  const now = new Set(b.map((p) => p.key));
  return { added: b.filter((p) => !old.has(p.key)).map((p) => p.key), removed: a.filter((p) => !now.has(p.key)) };
}
