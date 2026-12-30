import { blocksToSets, type ExerciseBlock } from "@/components/training/strength-logger";
import { hasTechnicalData, technicalPayload } from "@/components/training/technical-logger";
import { trackPayload } from "@/components/training/track-logger";
import { disciplineForTrack } from "@/lib/training/disciplines";
import type { SessionFormInitial } from "@/lib/training/form-initial";
import type { ThrowKind } from "@/lib/training/throw-count";

/**
 * v3.8 AT6 · Cuerpo de la API para CERRAR una sesión planificada con lo mínimo: parte de lo precargado (el plan y lo
 * que ya tenía la sesión) y solo cambia lo que la usuaria toca. Puro (sin red): lo prueba `session-close-body.test.ts`.
 */
export type CloseEdits = {
  rpe: number | null;
  /** RIR real por ejercicio (clave = `exerciseId`); `null` = sin dato (no se envía). */
  rirByExercise: Record<string, number | null>;
  quickCounts?: Partial<Record<ThrowKind, number | null>>;
  videoTotal?: number | null;
  videoElbowOk?: number | null;
  videoHeadOk?: number | null;
};

/** RIR que pedía el plan para un ejercicio (la primera serie de trabajo que lo trae) o el ya anotado; `null` si no hay. */
export function plannedRir(block: ExerciseBlock): number | null {
  const work = block.sets.filter((s) => !s.isWarmup);
  const fromPlan = work.find((s) => s.planRir != null)?.planRir;
  if (fromPlan != null) return fromPlan;
  const kept = work.find((s) => s.keep?.rir != null)?.keep?.rir;
  return kept ?? null;
}

/** RIR prerrellenado por ejercicio: el del plan; sin plan, el que ya tuviera la sesión. */
export const prefilledRir = (blocks: ExerciseBlock[]): Record<string, number | null> => {
  const out: Record<string, number | null> = {};
  for (const b of blocks) out[b.exerciseId] ??= plannedRir(b);
  return out;
};

function strengthSets(blocks: ExerciseBlock[], rir: Record<string, number | null>) {
  return blocksToSets(blocks).map((s) => {
    const r = rir[s.exerciseId];
    return !s.isWarmup && s.setType !== "DROP" && r != null ? { ...s, rir: r } : s;
  });
}

export function closeBody(initial: SessionFormInitial, e: CloseEdits, opts: { bodyWeightKg?: number | null; kcal?: number | null } = {}): Record<string, unknown> | string {
  const blocks = initial.blocks ?? [];
  const technical = initial.technical
    ? { ...initial.technical, ...(e.quickCounts ? { quickCounts: e.quickCounts } : {}), ...(e.videoTotal !== undefined ? { videoTotal: e.videoTotal, videoElbowOk: e.videoElbowOk ?? null, videoHeadOk: e.videoHeadOk ?? null } : {}) }
    : undefined;
  const durationMin = Number((initial.minutes ?? "").replace(",", "."));
  const common = {
    date: initial.date,
    title: initial.title || null,
    status: "COMPLETED",
    durationSec: initial.minutes && !Number.isNaN(durationMin) ? Math.round(durationMin * 60) : null,
    sessionRpe: e.rpe,
    ...(opts.kcal != null ? { kcal: opts.kcal } : {}),
    notes: initial.notes || null,
    tags: (initial.tags ?? []).slice(0, 10),
    feelings: initial.feelings?.length ? initial.feelings : null,
    zoneFatigue: initial.zoneFatigue && Object.keys(initial.zoneFatigue).length ? initial.zoneFatigue : null,
  };
  const sets = strengthSets(blocks, e.rirByExercise);
  if (initial.mixed) {
    const t = initial.track ? trackPayload(initial.track) : null;
    const hasTrack = t != null && (t.distanceM != null || t.movingTimeSec != null || t.intervals.length > 0);
    return {
      ...common,
      type: "MIXED",
      strength: sets.length ? { bodyWeightKg: opts.bodyWeightKg ?? null, sets } : null,
      technical: technical && hasTechnicalData(technical) ? technicalPayload(technical) : null,
      track: hasTrack ? t : null,
    };
  }
  if (initial.type === "STRENGTH") return { ...common, type: "STRENGTH", discipline: "STRENGTH", strength: { bodyWeightKg: opts.bodyWeightKg ?? null, sets } };
  if (initial.type === "TECHNICAL" && technical) {
    return { ...common, type: "TECHNICAL", discipline: technical.event.includes("JUMP") || technical.event === "POLE_VAULT" ? "JUMPS" : "THROWS", technical: technicalPayload(technical) };
  }
  if (initial.type === "TRACK" && initial.track) return { ...common, type: "TRACK", discipline: disciplineForTrack(initial.track.modality, undefined), track: trackPayload(initial.track) };
  return "Esta sesión no se puede cerrar aquí: ábrela en el formulario completo.";
}
