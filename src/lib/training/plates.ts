// v3.21 · Calculadora de discos: qué poner en cada lado con los discos y la barra propios. Puro.
/** `pairs` = parejas de ese disco (una para cada lado). */
export type Plate = { kg: number; pairs: number };
export type PlateSet = { barKg: number; plates: Plate[] };
/** `side` = discos de un lado, del más pesado al más ligero. */
export type BarLoad = { kg: number; side: number[] };
export type PlateAnswer = { exact: BarLoad | null; below: BarLoad | null; above: BarLoad | null; maxKg: number };

/** Los discos van en pasos de 0,25 kg: la cuenta se hace en enteros, sin errores de coma flotante. */
export const PLATE_STEP = 0.25;
/** Tamaños habituales para rellenar el formulario (solo sugieren el tamaño: las parejas las pone cada una). */
export const COMMON_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5] as const;
const units = (kg: number) => Math.round(kg / PLATE_STEP);

/** Todo lo que se puede poner en un lado: unidades → discos, siempre con el menor número de discos. */
export function sideLoads(plates: Plate[]): Map<number, number[]> {
  let best = new Map<number, number[]>([[0, []]]);
  for (const p of [...plates].sort((a, b) => b.kg - a.kg)) {
    const u = units(p.kg);
    if (u <= 0 || p.pairs <= 0) continue;
    const next = new Map(best);
    for (const [sum, side] of best)
      for (let n = 1; n <= p.pairs; n++) {
        const total = sum + n * u;
        const cur = next.get(total);
        if (!cur || cur.length > side.length + n) next.set(total, [...side, ...Array.from({ length: n }, () => p.kg)]);
      }
    best = next;
  }
  return best;
}

/** Discos por lado para un peso total. Si no sale exacto, el más cercano por debajo y por encima. */
export function platesFor(targetKg: number, set: PlateSet, loads = sideLoads(set.plates)): PlateAnswer {
  const want = (targetKg - set.barKg) / 2 / PLATE_STEP;
  let below = -1;
  let above = Infinity;
  let max = 0;
  for (const u of loads.keys()) {
    if (u > max) max = u;
    if (u <= want + 1e-6 && u > below) below = u;
    if (u >= want - 1e-6 && u < above) above = u;
  }
  const load = (u: number): BarLoad | null => (loads.has(u) ? { kg: set.barKg + u * PLATE_STEP * 2, side: loads.get(u)! } : null);
  const exact = below === above ? load(below) : null;
  return { exact, below: exact ? null : load(below), above: exact ? null : load(above), maxKg: set.barKg + max * PLATE_STEP * 2 };
}

/** [20, 20, 10] → «2×20 + 10»; vacío → «solo la barra». */
export function sideText(side: number[], fmt: (n: number) => string = String): string {
  if (!side.length) return "solo la barra";
  const out: string[] = [];
  for (let i = 0; i < side.length; ) {
    let j = i;
    while (side[j] === side[i]) j++;
    out.push(j - i > 1 ? `${j - i}×${fmt(side[i])}` : fmt(side[i]));
    i = j;
  }
  return out.join(" + ");
}
