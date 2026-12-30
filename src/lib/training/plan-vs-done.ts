import type { PlannedBlock } from "./plan-to-form";
import type { SetKind } from "./set-types";

/** Planificado frente a hecho por ejercicio (series efectivas, sin calentamiento). Puro. */
/** `rir` = media de las series efectivas que lo traen (AT4); sin ninguna = null, nunca 0. */
export type Side = { sets: number; reps: number; avgKg: number | null; tonnage: number; rir: number | null };
export type PvdRow = { exercise: string; exerciseId: string | null; plan: Side | null; done: Side | null; tonnagePct: number | null; suggestedKg?: number | null; rirDelta?: number | null };

type SideSet = { reps: number | null; weightKg: number | null; isWarmup: boolean; rir?: number | null; setType?: SetKind | null };

/** RIR de una serie hecha: el anotado o, si no, 10 − RPE. Sin ninguno, null. */
export function doneRir(s: { rir?: number | null; rpe?: number | null }): number | null {
  if (s.rir != null) return Math.max(0, s.rir);
  if (s.rpe != null) return Math.max(0, 10 - s.rpe);
  return null;
}

function side(sets: SideSet[]): Side | null {
  const all = sets.filter((s) => !s.isWarmup && (s.reps ?? 0) > 0);
  // v3.21 · la descendente continúa la serie anterior: suma tonelaje, pero no es otra serie ni baja los kg o el RIR medios
  const work = all.filter((s) => s.setType !== "DROP");
  if (!work.length) return null;
  const reps = work.reduce((a, s) => a + s.reps!, 0);
  const tonnage = all.reduce((a, s) => a + s.reps! * (s.weightKg ?? 0), 0);
  const loaded = work.filter((s) => (s.weightKg ?? 0) > 0);
  const rirs = work.flatMap((s) => (s.rir != null ? [s.rir] : []));
  return {
    rir: rirs.length ? Math.round((rirs.reduce((a, b) => a + b, 0) / rirs.length) * 10) / 10 : null,
    sets: work.length,
    reps,
    avgKg: loaded.length ? Math.round((loaded.reduce((a, s) => a + (s.weightKg ?? 0), 0) / loaded.length) * 10) / 10 : null,
    tonnage: Math.round(tonnage),
  };
}

export function planVsDone(planned: PlannedBlock[], done: Array<{ exerciseId: string; exercise: string; reps: number; weightKg: number; isWarmup: boolean; suggestedKg?: number | null; rir?: number | null; rpe?: number | null; setType?: SetKind | null }>): PvdRow[] {
  const rows: PvdRow[] = [];
  const doneBy = new Map<string, typeof done>();
  for (const d of done) doneBy.set(d.exerciseId, [...(doneBy.get(d.exerciseId) ?? []), d]);
  const seen = new Set<string>();
  for (const p of planned) {
    const ds = p.exerciseId ? doneBy.get(p.exerciseId) : undefined;
    if (p.exerciseId) seen.add(p.exerciseId);
    const plan = side(p.sets.map((x) => ({ ...x, rir: x.planRir ?? null })));
    const d = ds ? side(ds.map((x) => ({ ...x, rir: doneRir(x) }))) : null;
    // v1.6 · kg del día aceptados con «Usar» (sugerencia), para ver plan / sugerido / hecho
    const sug = (ds ?? []).flatMap((x) => (x.suggestedKg ? [x.suggestedKg] : []));
    rows.push({
      exercise: p.exercise,
      exerciseId: p.exerciseId,
      plan,
      done: d,
      rirDelta: plan?.rir != null && d?.rir != null ? Math.round((d.rir - plan.rir) * 10) / 10 : null,
      tonnagePct: plan?.tonnage && d ? Math.round(((d.tonnage - plan.tonnage) / plan.tonnage) * 100) : null,
      suggestedKg: sug.length ? Math.round((sug.reduce((a, b) => a + b, 0) / sug.length) * 10) / 10 : null,
    });
  }
  // Lo hecho que no estaba en el plan
  for (const [id, ds] of doneBy) {
    if (seen.has(id)) continue;
    rows.push({ exercise: ds[0].exercise, exerciseId: id, plan: null, done: side(ds.map((x) => ({ ...x, rir: doneRir(x) }))), tonnagePct: null, rirDelta: null });
  }
  return rows;
}
