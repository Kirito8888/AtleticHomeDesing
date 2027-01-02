"use client";

import { useMemo, useState } from "react";
import { ArrowDown, Copy, Dumbbell, Link2, Plus, Trash2, Unlink } from "lucide-react";

import { SessionMuscles } from "@/components/figure/session-muscles";
import { Stepper } from "@/components/form/stepper";
import { PlatesEditor, PlatesLine } from "@/components/training/plates-panel";
import { WarmupPanel } from "@/components/training/warmup-panel";
import { WeeklySets } from "@/components/training/weekly-sets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, formatNum } from "@/lib/format";
import type { FigureBody } from "@/lib/figure/rig-types";
import { suggestKg } from "@/lib/training/autoreg";
import type { LoadKind } from "@/lib/training/load-types";
import { type PlateSet, sideLoads } from "@/lib/training/plates";
import { type PreviousByExercise, prefillSets, summarizePrevious } from "@/lib/training/previous-sets";
import { type RoundMode, roundTo } from "@/lib/training/rm";
import { saveGymPrefs } from "@/lib/training/save-gym-prefs";
import { afterSet, countsAsSet, estimatesRm, groupLabel, groupsOf, removeBlock, SET_KIND_LABEL, SET_KINDS, type SetKind } from "@/lib/training/set-types";
import { estimateOneRm, repsInReserve, tonnageKg } from "@/lib/training/strength";
import { warmupRows, type WarmupStep } from "@/lib/training/warmup-sets";
import { addTallies, mondayOf, type Muscle, type SetTally, tallySets, type WeeklySetsGoal } from "@/lib/training/weekly-sets";
import { cn } from "@/lib/utils";

export interface ExerciseOption {
  id: string;
  name: string;
  bodyweightFactor: number;
  /** v3.21 · con qué se carga (discos solo con barra) y grupos musculares (series semanales). */
  loadType?: LoadKind;
  primaryMuscle?: Muscle | null;
  secondaryMuscles?: Muscle[];
  /** v3.29 · músculos del catálogo, con más detalle que los grupos: solo para la figura. */
  primaryDetail?: string[];
  secondaryDetail?: string[];
}

/** v3.21 · Discos, calentamiento, pauta y semanas ya contadas: viaja con la página para que todo funcione sin red. */
export type GymContext = { plates: PlateSet | null; warmupSets: WarmupStep[]; weeklySets: WeeklySetsGoal | null; step: number; round: RoundMode; weeks: Record<string, SetTally>; figure: FigureBody };

export interface SetRow {
  reps: number | null;
  weightKg: number | null;
  rpe: number | null;
  isWarmup: boolean;
  /** VBT: velocidad media (m/s), opcional. */
  velocityMs?: number | null;
  /** v1.6 · lo que pide el plan (solo lectura) y los kg del día aceptados con «Usar». */
  planKg?: number | null;
  planReps?: number | null;
  planRir?: number | null;
  suggestedKg?: number | null;
  /** v3.21 · tipo de serie (sin él, normal) y, en un cluster, repeticiones por bloque y pausa. */
  setType?: SetKind | null;
  clusterReps?: number | null;
  clusterRestSec?: number | null;
  /** v2.10 · precargada desde la sesión anterior: referencia que NO se guarda hasta marcarla «Hecha». */
  pending?: boolean;
  /** v2.10 · marcada «Hecha» (arranca el descanso). */
  done?: boolean;
  /** v2.10 · lo que se hizo la última vez (solo lectura). */
  prev?: { kg: number; reps: number };
  /**
   * v1.9 · Datos de la serie que el formulario no muestra (al editar una sesión ya guardada):
   * se devuelven tal cual para no perderlos. El RIR solo se conserva si no cambia el RPE.
   */
  keep?: { rpe: number | null; rir: number | null; tempo: string | null; restSec: number | null; isFailure: boolean; notes: string | null };
}

/** Campos conservados de una serie editada (sin nulos, para no pisar valores por defecto). */
function keptFields(s: SetRow) {
  const k = s.keep;
  if (!k) return {};
  return {
    ...(k.rir != null && k.rpe === s.rpe ? { rir: k.rir } : {}),
    ...(k.tempo ? { tempo: k.tempo } : {}),
    ...(k.restSec != null ? { restSec: k.restSec } : {}),
    ...(k.isFailure ? { isFailure: true } : {}),
    ...(k.notes ? { notes: k.notes } : {}),
  };
}

/** Tipo de serie que se envía (nada en una serie normal o de calentamiento). */
function typeFields(s: SetRow): { setType?: SetKind; clusterReps?: number; clusterRestSec?: number } {
  if (s.isWarmup || !s.setType) return {};
  const cluster = s.setType === "CLUSTER";
  return { setType: s.setType, ...(cluster && s.clusterReps ? { clusterReps: s.clusterReps } : {}), ...(cluster && s.clusterRestSec != null ? { clusterRestSec: s.clusterRestSec } : {}) };
}

/** Copia para una serie nueva: mismo peso, repeticiones y tipo, sin marcar. */
const copySet = (s: SetRow): SetRow => ({ ...s, isWarmup: false, pending: false, done: false, prev: undefined });
/** La serie que se repite: la última efectiva que no sea descendente (o, si no hay, la última). */
const lastMain = (sets: SetRow[]) => sets.findLast((s) => !s.isWarmup && s.setType !== "DROP") ?? sets.at(-1);

export type AutoregContext = { maxPct: number; step: number; mvt: number; profiles: Record<string, { slope: number; intercept: number }> };

export interface ExerciseBlock {
  key: string;
  exerciseId: string;
  sets: SetRow[];
  /** v3.21 · unido al ejercicio anterior en una superserie o circuito. */
  linked?: boolean;
}

const RPE_OPTIONS = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10];

let keySeq = 0;
const newKey = () => `b${++keySeq}`;

export function newBlock(exerciseId: string, previous?: PreviousByExercise): ExerciseBlock {
  const pre = prefillSets(previous?.[exerciseId]);
  return { key: newKey(), exerciseId, sets: pre ?? [{ reps: 5, weightKg: 20, rpe: null, isWarmup: true }] };
}

/** Convierte los bloques en las series que espera la API (excluye filas incompletas). */
export function blocksToSets(blocks: ExerciseBlock[]) {
  const groups = groupsOf(blocks);
  return blocks.flatMap((b, i) =>
    b.sets
      .filter((s) => !s.pending && s.reps != null && s.reps > 0)
      .map((s) => ({ exerciseId: b.exerciseId, reps: s.reps!, weightKg: s.weightKg ?? 0, rpe: s.rpe, isWarmup: s.isWarmup, ...(s.velocityMs && s.setType !== "DROP" ? { velocityMs: s.velocityMs } : {}), ...(s.suggestedKg ? { suggestedKg: s.suggestedKg } : {}), ...keptFields(s), ...typeFields(s), ...(groups[i] ? { groupKey: groups[i].group } : {}) })),
  );
}

function ExercisePicker({ exercises, onPick }: { exercises: ExerciseOption[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const matches = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return [];
    return exercises.filter((e) => e.name.toLowerCase().includes(n)).slice(0, 8);
  }, [q, exercises]);
  return (
    <div className="grid gap-2">
      <Input placeholder="Buscar ejercicio (p.ej. sentadilla, pullover…)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar ejercicio" />
      {matches.length ? (
        <ul className="grid gap-1 rounded-md border p-1">
          {matches.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 rounded px-2 py-2 text-left text-sm hover:bg-accent"
                onClick={() => {
                  onPick(e.id);
                  setQ("");
                }}
              >
                <Plus className="size-4 text-muted-foreground" /> {e.name}
              </button>
            </li>
          ))}
        </ul>
      ) : q.trim() ? (
        <p className="text-xs text-muted-foreground">Sin coincidencias. Puedes crear ejercicios propios en Ajustes.</p>
      ) : null}
    </div>
  );
}

export function StrengthLogger({
  exercises,
  blocks,
  onChange,
  bodyWeightKg,
  onSetCompleted,
  autoreg,
  previous,
  nextKg,
  testWeek,
  gym,
  date,
  planned,
}: {
  exercises: ExerciseOption[];
  blocks: ExerciseBlock[];
  onChange: (b: ExerciseBlock[]) => void;
  bodyWeightKg: number | null;
  /** v1.6 · kg del día: tope, paso de discos y perfiles carga-velocidad. Sin él no se sugiere nada. */
  autoreg?: AutoregContext;
  /** v2.10 · última sesión completada por ejercicio (precarga como referencia). */
  previous?: PreviousByExercise;
  /** v3.7 AT4 · borrador de kg para esta sesión por la desviación de RIR de las anteriores (regla `rir-deviation`). Solo se aplica con «Usar». */
  nextKg?: Record<string, { kg: number; planKg: number; why: string }>;
  /** v3.7 AT4 · día/semana de test de RM: sin propuesta por RIR; la RM solo cambia al aceptar el test. */
  testWeek?: boolean;
  /** v3.21 · sin él no salen ni la calculadora de discos ni las series de la semana. */
  gym?: GymContext;
  /** v3.21 · fecha del formulario (semana que se cuenta) y si se guarda como planificada (entonces no suma). */
  date?: string;
  planned?: boolean;
  /** Se llama al marcar «Hecha» o pulsar "Repetir serie" (= serie terminada): arranca el descanso (restSec prescrito, si lo hay). */
  onSetCompleted?: (restSec?: number | null) => void;
}) {
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);

  // v3.21 · se guardan en la cuenta, pero lo de aquí manda en cuanto se cambia (también sin red)
  const [plates, setPlates] = useState(gym?.plates ?? null);
  const [warmup, setWarmup] = useState(gym?.warmupSets ?? []);
  const [editPlates, setEditPlates] = useState(false);
  const loads = useMemo(() => (plates ? sideLoads(plates.plates) : null), [plates]);
  const [nextUp, setNextUp] = useState<{ from: string; key: string; set: number } | null>(null);
  const groups = groupsOf(blocks);

  /** Serie terminada: descanso, o qué toca ahora si va encadenada (superserie o descendente). */
  function finished(state: ExerciseBlock[], bi: number, i: number) {
    const a = afterSet(state, bi, i);
    setNextUp(a.next ? { from: state[bi].key, key: state[a.next.block].key, set: a.next.set } : null);
    if (a.rest) onSetCompleted?.(state[bi].sets[i]?.keep?.restSec);
  }
  /** Una ronda más: repite la última serie efectiva de cada ejercicio de la superserie. */
  function addRound(start: number, size: number) {
    onChange(blocks.map((b, i) => (i < start || i >= start + size || !b.sets.length ? b : { ...b, sets: [...b.sets, copySet(lastMain(b.sets)!)] })));
  }

  const update = (key: string, fn: (b: ExerciseBlock) => ExerciseBlock) => onChange(blocks.map((b) => (b.key === key ? fn(b) : b)));
  const setField = (key: string, i: number, patch: Partial<SetRow>) =>
    update(key, (b) => ({ ...b, sets: b.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  const sets = blocksToSets(blocks).map((s) => ({ ...s, bodyweightFactor: byId.get(s.exerciseId)?.bodyweightFactor ?? 0 }));
  const tonnage = tonnageKg(sets, bodyWeightKg);

  return (
    <div className="grid gap-4">
      {testWeek ? (
        <p role="status" className="rounded-md border border-dashed p-2 text-sm text-muted-foreground">
          Semana de test: sin ajustes por RIR. La RM solo cambia si aceptas el test en Mis RM.
        </p>
      ) : null}
      {blocks.map((block, bi) => {
        const ex = byId.get(block.exerciseId);
        const best = Math.max(
          0,
          ...block.sets
            .filter((s) => estimatesRm(s) && s.reps)
            .map(
              (s) =>
                estimateOneRm((s.weightKg ?? 0) + (ex?.bodyweightFactor ?? 0) * (bodyWeightKg ?? 0), s.reps!, repsInReserve({ rpe: s.rpe })) ?? 0,
            ),
        );
        // Kg del día: con la 1.ª serie efectiva (con RPE/RIR o velocidad) de un ejercicio que viene del plan
        const firstIdx = block.sets.findIndex((x) => estimatesRm(x) && x.reps && x.weightKg && (x.rpe != null || x.velocityMs));
        const firstSet = firstIdx >= 0 ? block.sets[firstIdx] : null;
        const planSet = firstSet?.planKg && firstSet.planReps && firstSet.planRir != null ? firstSet : null;
        const later = firstIdx >= 0 ? block.sets.slice(firstIdx + 1).filter((x) => !x.isWarmup && x.setType !== "DROP" && x.planKg) : [];
        const suggestion =
          autoreg && planSet && later.length
            ? suggestKg(
                { kg: planSet.planKg!, reps: planSet.planReps!, rir: planSet.planRir! },
                { kg: firstSet!.weightKg!, reps: firstSet!.reps!, rir: firstSet!.rpe != null ? repsInReserve({ rpe: firstSet!.rpe }) : null, velocityMs: firstSet!.velocityMs ?? null },
                { maxPct: autoreg.maxPct, step: autoreg.step, mvt: autoreg.mvt, profile: autoreg.profiles[block.exerciseId] ?? null },
              )
            : null;
        const applied = suggestion != null && later.every((x) => x.weightKg === suggestion.kg && x.suggestedKg === suggestion.kg);
        const g = groups[bi];
        const workKg = Math.max(0, ...block.sets.filter((x) => !x.isWarmup && x.setType !== "DROP").map((x) => x.weightKg ?? 0));
        const barbell = ex?.loadType === "BARBELL";
        const warmRows = gym ? warmupRows(workKg, warmup, { step: gym.step, round: gym.round, plates: barbell ? plates : null }) : [];
        const last = block.sets.at(-1);
        const canDrop = !!last && !last.isWarmup && !!last.reps && !!last.weightKg;
        return (
          <section key={block.key} className={cn("grid gap-2 rounded-lg border p-3", g && "border-l-4 border-l-primary", g && g.pos > 0 && "-mt-3 rounded-t-none")} aria-label={ex?.name}>
            {g ? (
              <p className="text-xs font-medium text-muted-foreground" data-testid="superset-label">
                {groupLabel(g)} · ejercicio {g.pos + 1} de {g.size}
              </p>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex min-w-0 items-center gap-2 font-semibold">
                <Dumbbell className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{ex?.name ?? "Ejercicio"}</span>
              </h3>
              <div className="flex shrink-0 items-center gap-2">
                {best > 0 ? <span className="text-xs text-muted-foreground tabular-nums">e1RM {formatNum(best)} kg</span> : null}
                <Button type="button" variant="ghost" size="icon" aria-label="Quitar ejercicio" onClick={() => onChange(removeBlock(blocks, bi))}>
                  <Trash2 />
                </Button>
              </div>
            </div>

            {previous?.[block.exerciseId] ? (
              <p className="text-xs text-muted-foreground" data-testid="prev-summary">
                Anterior ({formatDate(previous[block.exerciseId].date, { day: "numeric", month: "short" })}): {summarizePrevious(previous[block.exerciseId], (n) => formatNum(n, 2))} kg×reps
              </p>
            ) : null}

            {block.sets.map((s, i) => (
              <div key={i} className={cn("grid gap-2 rounded-md p-2", s.isWarmup ? "bg-muted/60" : "bg-transparent", s.pending && "border border-dashed", s.done && "border border-primary/40", !s.isWarmup && s.setType === "DROP" && "ml-4 border-l-2 border-l-primary/50", nextUp?.key === block.key && nextUp.set === i && !s.done && "ring-2 ring-primary")}>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-medium">
                    Serie {i + 1}
                    {s.isWarmup ? " · calentamiento" : s.setType ? ` · ${SET_KIND_LABEL[s.setType].replace("Des", "des").replace("Clu", "clu")}` : ""}
                    {s.pending ? " · de la sesión anterior (sin marcar no se guarda)" : ""}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className={cn("rounded border px-2 py-1 text-foreground max-md:min-h-11", s.done && "border-primary bg-primary text-primary-foreground")}
                      aria-pressed={!!s.done}
                      aria-label={`Hecha serie ${i + 1}`}
                      onClick={() => {
                        const state = blocks.map((b) => (b.key === block.key ? { ...b, sets: b.sets.map((x, j) => (j === i ? { ...x, done: !s.done, pending: false } : x)) } : b));
                        onChange(state);
                        if (!s.done) finished(state, bi, i);
                        else setNextUp(null);
                      }}
                    >
                      {s.done ? "Hecha ✓" : "Hecha"}
                    </button>
                    <button
                      type="button"
                      className={cn("rounded border px-2 py-1 max-md:min-h-11", s.isWarmup && "border-primary text-foreground")}
                      aria-pressed={s.isWarmup}
                      onClick={() => setField(block.key, i, { isWarmup: !s.isWarmup })}
                    >
                      Calent.
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 max-md:size-11"
                      aria-label={`Borrar serie ${i + 1}`}
                      onClick={() => {
                        setNextUp(null);
                        update(block.key, (b) => ({ ...b, sets: b.sets.filter((_, j) => j !== i) }));
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Stepper label={`Peso serie ${i + 1}`} value={s.weightKg} onChange={(v) => setField(block.key, i, { weightKg: v })} step={2.5} decimals={2} max={1000} suffix="kg" />
                  <Stepper label={`Repeticiones serie ${i + 1}`} value={s.reps} onChange={(v) => setField(block.key, i, { reps: v })} max={200} suffix="reps" />
                </div>
                {barbell && plates && loads && s.weightKg && (i === 0 || block.sets[i - 1].weightKg !== s.weightKg) ? (
                  <PlatesLine weightKg={s.weightKg} set={plates} loads={loads} label={`la serie ${i + 1}`} onUse={(v) => setField(block.key, i, { weightKg: v })} />
                ) : null}
                {!s.isWarmup ? (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Tipo
                    <select
                      aria-label={`Tipo de serie ${i + 1}`}
                      className="h-8 rounded-md border bg-background px-2 text-sm text-foreground max-md:h-11"
                      value={s.setType ?? ""}
                      onChange={(e) => setField(block.key, i, { setType: (e.target.value || null) as SetKind | null })}
                    >
                      <option value="">Normal</option>
                      {SET_KINDS.filter((k) => k !== "DROP" || s.setType === "DROP" || (i > 0 && !block.sets[i - 1].isWarmup)).map((k) => (
                        <option key={k} value={k}>
                          {k === "AMRAP" ? "AMRAP (todas las que salgan)" : SET_KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {!s.isWarmup && s.setType === "CLUSTER" ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    Bloques de
                    <NumberBox label={`Repeticiones por bloque, serie ${i + 1}`} value={s.clusterReps ?? null} min={1} max={100} onChange={(v) => setField(block.key, i, { clusterReps: v })} />
                    reps, con
                    <NumberBox label={`Pausa entre bloques, serie ${i + 1}`} value={s.clusterRestSec ?? null} min={0} max={300} onChange={(v) => setField(block.key, i, { clusterRestSec: v })} />
                    s de pausa
                    {s.clusterReps && s.reps && s.clusterReps >= s.reps ? <span className="basis-full">El bloque tiene que ser menor que las {s.reps} repeticiones totales.</span> : null}
                  </div>
                ) : null}
                {!s.isWarmup && s.setType !== "DROP" ? (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    VBT
                    <input
                      aria-label={`Velocidad serie ${i + 1}`}
                      inputMode="decimal"
                      className="h-8 w-20 rounded-md border max-md:h-11 bg-transparent px-2 text-sm tabular-nums"
                      placeholder="m/s"
                      defaultValue={s.velocityMs != null ? String(s.velocityMs).replace(".", ",") : ""}
                      onChange={(e) => {
                        const v = Number(e.target.value.replace(",", "."));
                        setField(block.key, i, { velocityMs: e.target.value.trim() && Number.isFinite(v) && v > 0 && v < 10 ? v : null });
                      }}
                    />
                    <span>m/s (opcional)</span>
                  </label>
                ) : null}
                {!s.isWarmup && s.setType !== "DROP" ? (
                  <div role="radiogroup" aria-label={`RPE serie ${i + 1}`} className="flex gap-1 overflow-x-auto pb-0.5">
                    <span className="self-center pr-1 text-xs text-muted-foreground">RPE</span>
                    {RPE_OPTIONS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        role="radio"
                        aria-checked={s.rpe === r}
                        onClick={() => setField(block.key, i, { rpe: s.rpe === r ? null : r })}
                        className={cn(
                          "h-8 min-w-9 shrink-0 max-md:h-11 max-md:min-w-11 rounded-full border px-2 text-xs font-medium tabular-nums",
                          s.rpe === r ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
                        )}
                      >
                        {String(r).replace(".", ",")}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}

            {(() => {
              const nk = nextKg?.[block.exerciseId];
              if (!nk) return null;
              const targets = block.sets.filter((x) => !x.isWarmup && x.setType !== "DROP" && x.planKg);
              const done = targets.length > 0 && targets.every((x) => x.weightKg === nk.kg && x.suggestedKg === nk.kg);
              return (
                <div role="status" aria-label={`Propuesta de kg de ${ex?.name ?? "ejercicio"}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-primary/60 bg-primary/5 p-2 text-sm">
                  <span>
                    Borrador · Plan <span className="tabular-nums">{formatNum(nk.planKg, 2)} kg</span> · Propuesta{" "}
                    <span className="font-semibold tabular-nums">{formatNum(nk.kg, 2)} kg</span>
                    <span className="block text-xs text-muted-foreground">{nk.why}</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant={done ? "ghost" : "default"}
                    disabled={done}
                    onClick={() => update(block.key, (b) => ({ ...b, sets: b.sets.map((x) => (!x.isWarmup && x.setType !== "DROP" && x.planKg ? { ...x, weightKg: nk.kg, suggestedKg: nk.kg } : x)) }))}
                  >
                    {done ? "Aplicado" : "Usar en este ejercicio"}
                  </Button>
                </div>
              );
            })()}

            {suggestion ? (
              <div role="status" aria-label={`Kg del día de ${ex?.name ?? "ejercicio"}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/5 p-2 text-sm">
                <span>
                  Plan <span className="tabular-nums">{formatNum(planSet!.planKg!, 2)} kg</span> · Hoy{" "}
                  <span className="font-semibold tabular-nums">{formatNum(suggestion.kg, 2)} kg</span>
                  <span className="block text-xs text-muted-foreground">{suggestion.text} El plan no cambia.</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant={applied ? "ghost" : "default"}
                  disabled={applied}
                  onClick={() =>
                    update(block.key, (b) => ({
                      ...b,
                      sets: b.sets.map((x, j) => (j > firstIdx && !x.isWarmup && x.setType !== "DROP" && x.planKg ? { ...x, weightKg: suggestion.kg, suggestedKg: suggestion.kg } : x)),
                    }))
                  }
                >
                  {applied ? "Aplicado" : "Usar en las series que quedan"}
                </Button>
              </div>
            ) : null}

            {nextUp?.from === block.key && blocks.some((b) => b.key === nextUp.key) ? (
              <p role="status" data-testid="next-up" className="rounded-md bg-primary/10 p-2 text-sm">
                Sin descanso: {nextUp.key === block.key ? "baja el peso" : byId.get(blocks.find((b) => b.key === nextUp.key)!.exerciseId)?.name}, serie {nextUp.set + 1}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1 max-md:h-11"
                onClick={() => {
                  const main = lastMain(block.sets);
                  update(block.key, (b) => ({ ...b, sets: [...b.sets, main ? copySet(main) : { reps: 5, weightKg: 20, rpe: null, isWarmup: false }] }));
                  if (block.sets.length) finished(blocks, bi, block.sets.length - 1);
                  else onSetCompleted?.();
                }}
              >
                <Copy /> Repetir serie
              </Button>
              {canDrop ? (
                <Button
                  type="button"
                  variant="outline"
                  className="max-md:h-11"
                  onClick={() =>
                    update(block.key, (b) => ({
                      ...b,
                      sets: [...b.sets, { reps: last.reps, weightKg: roundTo(last.weightKg! * 0.8, gym?.step ?? 2.5, "down"), rpe: null, isWarmup: false, setType: "DROP" }],
                    }))
                  }
                >
                  <ArrowDown /> Descendente
                </Button>
              ) : null}
            </div>
            {g && g.pos === g.size - 1 ? (
              <Button type="button" variant="outline" className="max-md:h-11" onClick={() => addRound(g.start, g.size)}>
                <Plus /> Añadir ronda ({groupLabel(g).toLowerCase()})
              </Button>
            ) : null}

            {bi > 0 || gym ? (
              <details data-testid="block-tools">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Calentamiento, superserie{barbell && gym ? " y discos" : ""}</summary>
                <div className="grid gap-4 pt-1">
                  {gym ? (
                    <WarmupPanel
                      workKg={workKg}
                      rows={warmRows}
                      steps={warmup}
                      onAdd={() => {
                        setNextUp(null); // los números de serie cambian
                        update(block.key, (b) => ({ ...b, sets: [...b.sets.filter((x) => x.isWarmup && x.done), ...warmRows.map((r): SetRow => ({ reps: r.reps, weightKg: r.kg, rpe: null, isWarmup: true })), ...b.sets.filter((x) => !x.isWarmup)] }));
                      }}
                      onSteps={async (s) => {
                        if (await saveGymPrefs({ warmupSets: s }, "Calentamiento")) setWarmup(s);
                      }}
                    />
                  ) : null}
                  {bi > 0 ? (
                    <Button type="button" variant="outline" className="max-md:h-11" onClick={() => update(block.key, (b) => ({ ...b, linked: !b.linked }))}>
                      {block.linked ? <Unlink /> : <Link2 />} {block.linked ? "Separar del ejercicio anterior" : "Unir al ejercicio anterior (superserie)"}
                    </Button>
                  ) : null}
                  {barbell && gym ? (
                    plates && !editPlates ? (
                      <button type="button" className="min-h-9 justify-self-start text-xs underline underline-offset-4 max-md:min-h-11" onClick={() => setEditPlates(true)}>
                        Cambiar mi barra y mis discos
                      </button>
                    ) : (
                      <div className="grid gap-2">
                        <p className="text-sm font-medium">Mi barra y mis discos</p>
                        {!plates ? <p className="text-xs text-muted-foreground">Ponlos una vez y verás qué cargar en cada lado.</p> : null}
                        <PlatesEditor
                          value={plates}
                          onSave={async (v) => {
                            if (!(await saveGymPrefs({ plates: v }, "Mis discos"))) return;
                            setPlates(v);
                            setEditPlates(false);
                          }}
                        />
                      </div>
                    )
                  ) : null}
                </div>
              </details>
            ) : null}
          </section>
        );
      })}

      <ExercisePicker exercises={exercises} onPick={(id) => onChange([...blocks, newBlock(id, previous)])} />

      {sets.length ? (
        <p className="text-sm text-muted-foreground">
          Tonelaje (sin calentamiento): <span className="font-semibold text-foreground tabular-nums">{formatNum(tonnage, 1)} kg</span>
        </p>
      ) : null}

      {gym && blocks.length ? (
        <SessionMuscles body={gym.figure} exercises={[...new Set(blocks.map((b) => b.exerciseId))].flatMap((id) => byId.get(id) ?? [])} pick />
      ) : null}

      {gym && blocks.length ? (
        <details data-testid="week-sets" className="rounded-lg border">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Series de la semana por grupo muscular</summary>
          <div className="px-3 pb-3">
            <WeeklySets tally={weekTally(gym, date, planned ? [] : sets, byId)} goal={gym.weeklySets} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

/** Lo ya guardado esa semana más lo que hay en el formulario; null si esa semana no vino con la página. */
function weekTally(gym: GymContext, date: string | undefined, sets: ReturnType<typeof blocksToSets>, byId: Map<string, ExerciseOption>): SetTally | null {
  const week = date ? mondayOf(date) : null;
  // Las semanas futuras no traen nada hecho: valen 0. De una pasada que no vino no se inventa.
  const known = week ? (gym.weeks[week] ?? (Object.keys(gym.weeks).every((w) => w < week) ? { muscles: {}, noMuscle: {} } : null)) : null;
  if (!known) return null;
  const here = tallySets(sets.filter(countsAsSet).map((s) => {
    const e = byId.get(s.exerciseId);
    return { ...s, exercise: { name: e?.name ?? "Ejercicio", primaryMuscle: e?.primaryMuscle ?? null, secondaryMuscles: e?.secondaryMuscles ?? [] } };
  }));
  return addTallies(known, here);
}

/** Número entero corto (reps por bloque, pausa): vacío = sin dato. */
function NumberBox({ label, value, min, max, onChange }: { label: string; value: number | null; min: number; max: number; onChange: (v: number | null) => void }) {
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      className="h-8 w-14 rounded-md border bg-transparent px-2 text-center text-sm text-foreground tabular-nums max-md:h-11"
      value={value ?? ""}
      onChange={(e) => {
        const v = Number(e.target.value);
        if (!e.target.value.trim()) onChange(null);
        else if (Number.isInteger(v)) onChange(Math.min(max, Math.max(min, v)));
      }}
    />
  );
}
