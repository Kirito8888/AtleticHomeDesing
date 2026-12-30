// v3.21 · Series de calentamiento por % de la carga de trabajo. Puro.
import { platesFor, type PlateSet, sideLoads } from "./plates";
import { type RoundMode, roundTo } from "./rm";

export type WarmupStep = { pct: number; reps: number };
export type WarmupRow = { pct: number; reps: number; kg: number };

/**
 * Del peso de trabajo a las series de calentamiento. Con discos y barra propios, cada peso se puede cargar de verdad (el más
 * cercano por debajo, y como mínimo la barra); sin ellos, redondea al escalón de kg. Se saltan las que repiten peso o no
 * bajan del de trabajo.
 */
export function warmupRows(workKg: number, steps: WarmupStep[], opts: { step: number; round?: RoundMode; plates?: PlateSet | null }): WarmupRow[] {
  if (!(workKg > 0)) return [];
  const loads = opts.plates ? sideLoads(opts.plates.plates) : null;
  const out: WarmupRow[] = [];
  for (const s of [...steps].sort((a, b) => a.pct - b.pct)) {
    const raw = (workKg * s.pct) / 100;
    const a = opts.plates ? platesFor(raw, opts.plates, loads!) : null;
    const kg = a ? ((a.exact ?? a.below)?.kg ?? opts.plates!.barKg) : roundTo(raw, opts.step, opts.round);
    if (kg <= 0 || kg >= workKg || out.some((x) => x.kg === kg)) continue;
    out.push({ pct: s.pct, reps: s.reps, kg });
  }
  return out;
}
