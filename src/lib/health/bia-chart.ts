/**
 * NC10a · Serie de la báscula (bioimpedancia) para la gráfica de % de grasa. Puro.
 * Fuente propia: `source: "bia"`. Nunca se mezcla ni se une con los puntos del ISAK (`source: "isak"`); NC5 reutiliza estos tipos.
 */
export const BIA_LABEL = "bioimpedancia (báscula)";
export const BIA_BAND_PTS = 2;

export type BiaDay = { date: string; fatPct: number };
export type BiaRow = { date: string; source: "bia"; meanPct: number; lo: number; hi: number; n: number };
export type IsakFatPoint = { date: string; source: "isak"; fatPct: number };

const r1 = (n: number) => Math.round(n * 10) / 10;
const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Media móvil de 7 días (con los registros de esos 7 días, el propio incluido) y banda de ±2 puntos de %. */
export function biaSeries(days: BiaDay[]): BiaRow[] {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((d) => {
    const win = sorted.filter((x) => dayMs(x.date) <= dayMs(d.date) && dayMs(x.date) > dayMs(d.date) - 7 * 86_400_000);
    const mean = win.reduce((a, x) => a + x.fatPct, 0) / win.length;
    return { date: d.date, source: "bia", meanPct: r1(mean), lo: r1(mean - BIA_BAND_PTS), hi: r1(mean + BIA_BAND_PTS), n: win.length };
  });
}

export type FatRow = { date: string; isakPct: number | null; biaPct: number | null; band: [number, number] | null };

/** Une las dos series por fecha solo para dibujarlas y tabularlas: cada una en su propia columna. */
export function fatRows(isak: IsakFatPoint[], bia: BiaRow[]): FatRow[] {
  const by = new Map<string, FatRow>();
  const row = (date: string) => by.get(date) ?? (by.set(date, { date, isakPct: null, biaPct: null, band: null }), by.get(date)!);
  for (const p of isak) row(p.date).isakPct = p.fatPct;
  for (const b of bia) Object.assign(row(b.date), { biaPct: b.meanPct, band: [b.lo, b.hi] as [number, number] });
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}
