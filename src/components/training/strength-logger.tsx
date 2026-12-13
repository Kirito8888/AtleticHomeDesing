"use client";

import { useMemo, useState } from "react";
import { Copy, Dumbbell, Plus, Trash2 } from "lucide-react";

import { Stepper } from "@/components/form/stepper";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, formatNum } from "@/lib/format";
import { suggestKg } from "@/lib/training/autoreg";
import { type PreviousByExercise, prefillSets, summarizePrevious } from "@/lib/training/previous-sets";
import { estimateOneRm, repsInReserve, tonnageKg } from "@/lib/training/strength";
import { cn } from "@/lib/utils";

export interface ExerciseOption {
  id: string;
  name: string;
  bodyweightFactor: number;
}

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

export type AutoregContext = { maxPct: number; step: number; mvt: number; profiles: Record<string, { slope: number; intercept: number }> };

export interface ExerciseBlock {
  key: string;
  exerciseId: string;
  sets: SetRow[];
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
  return blocks.flatMap((b) =>
    b.sets
      .filter((s) => !s.pending && s.reps != null && s.reps > 0)
      .map((s) => ({ exerciseId: b.exerciseId, reps: s.reps!, weightKg: s.weightKg ?? 0, rpe: s.rpe, isWarmup: s.isWarmup, ...(s.velocityMs ? { velocityMs: s.velocityMs } : {}), ...(s.suggestedKg ? { suggestedKg: s.suggestedKg } : {}), ...keptFields(s) })),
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
  /** Se llama al marcar «Hecha» o pulsar "Repetir serie" (= serie terminada): arranca el descanso (restSec prescrito, si lo hay). */
  onSetCompleted?: (restSec?: number | null) => void;
}) {
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);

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
      {blocks.map((block) => {
        const ex = byId.get(block.exerciseId);
        const best = Math.max(
          0,
          ...block.sets
            .filter((s) => !s.isWarmup && s.reps)
            .map(
              (s) =>
                estimateOneRm((s.weightKg ?? 0) + (ex?.bodyweightFactor ?? 0) * (bodyWeightKg ?? 0), s.reps!, repsInReserve({ rpe: s.rpe })) ?? 0,
            ),
        );
        // Kg del día: con la 1.ª serie efectiva (con RPE/RIR o velocidad) de un ejercicio que viene del plan
        const firstIdx = block.sets.findIndex((x) => !x.isWarmup && x.reps && x.weightKg && (x.rpe != null || x.velocityMs));
        const firstSet = firstIdx >= 0 ? block.sets[firstIdx] : null;
        const planSet = firstSet?.planKg && firstSet.planReps && firstSet.planRir != null ? firstSet : null;
        const later = firstIdx >= 0 ? block.sets.slice(firstIdx + 1).filter((x) => !x.isWarmup && x.planKg) : [];
        const suggestion =
          autoreg && planSet && later.length
            ? suggestKg(
                { kg: planSet.planKg!, reps: planSet.planReps!, rir: planSet.planRir! },
                { kg: firstSet!.weightKg!, reps: firstSet!.reps!, rir: firstSet!.rpe != null ? repsInReserve({ rpe: firstSet!.rpe }) : null, velocityMs: firstSet!.velocityMs ?? null },
                { maxPct: autoreg.maxPct, step: autoreg.step, mvt: autoreg.mvt, profile: autoreg.profiles[block.exerciseId] ?? null },
              )
            : null;
        const applied = suggestion != null && later.every((x) => x.weightKg === suggestion.kg && x.suggestedKg === suggestion.kg);
        return (
          <section key={block.key} className="grid gap-2 rounded-lg border p-3" aria-label={ex?.name}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex min-w-0 items-center gap-2 font-semibold">
                <Dumbbell className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{ex?.name ?? "Ejercicio"}</span>
              </h3>
              <div className="flex shrink-0 items-center gap-2">
                {best > 0 ? <span className="text-xs text-muted-foreground tabular-nums">e1RM {formatNum(best)} kg</span> : null}
                <Button type="button" variant="ghost" size="icon" aria-label="Quitar ejercicio" onClick={() => onChange(blocks.filter((b) => b.key !== block.key))}>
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
              <div key={i} className={cn("grid gap-2 rounded-md p-2", s.isWarmup ? "bg-muted/60" : "bg-transparent", s.pending && "border border-dashed", s.done && "border border-primary/40")}>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-medium">
                    Serie {i + 1}
                    {s.isWarmup ? " · calentamiento" : ""}
                    {s.pending ? " · de la sesión anterior (sin marcar no se guarda)" : ""}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className={cn("rounded border px-2 py-1 text-foreground max-md:min-h-11", s.done && "border-primary bg-primary text-primary-foreground")}
                      aria-pressed={!!s.done}
                      aria-label={`Hecha serie ${i + 1}`}
                      onClick={() => {
                        setField(block.key, i, { done: !s.done, pending: false });
                        if (!s.done) onSetCompleted?.(s.keep?.restSec);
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
                      onClick={() => update(block.key, (b) => ({ ...b, sets: b.sets.filter((_, j) => j !== i) }))}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Stepper label={`Peso serie ${i + 1}`} value={s.weightKg} onChange={(v) => setField(block.key, i, { weightKg: v })} step={2.5} decimals={2} max={1000} suffix="kg" />
                  <Stepper label={`Repeticiones serie ${i + 1}`} value={s.reps} onChange={(v) => setField(block.key, i, { reps: v })} max={200} suffix="reps" />
                </div>
                {!s.isWarmup ? (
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
                {!s.isWarmup ? (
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
              const targets = block.sets.filter((x) => !x.isWarmup && x.planKg);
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
                    onClick={() => update(block.key, (b) => ({ ...b, sets: b.sets.map((x) => (!x.isWarmup && x.planKg ? { ...x, weightKg: nk.kg, suggestedKg: nk.kg } : x)) }))}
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
                      sets: b.sets.map((x, j) => (j > firstIdx && !x.isWarmup && x.planKg ? { ...x, weightKg: suggestion.kg, suggestedKg: suggestion.kg } : x)),
                    }))
                  }
                >
                  {applied ? "Aplicado" : "Usar en las series que quedan"}
                </Button>
              </div>
            ) : null}

            <Button
              type="button"
              variant="outline"
              onClick={() => {
                update(block.key, (b) => {
                  const last = b.sets.at(-1);
                  return { ...b, sets: [...b.sets, last ? { ...last, isWarmup: false, pending: false, done: false, prev: undefined } : { reps: 5, weightKg: 20, rpe: null, isWarmup: false }] };
                });
                onSetCompleted?.(block.sets.at(-1)?.keep?.restSec);
              }}
            >
              <Copy /> Repetir serie
            </Button>
          </section>
        );
      })}

      <ExercisePicker exercises={exercises} onPick={(id) => onChange([...blocks, newBlock(id, previous)])} />

      {sets.length ? (
        <p className="text-sm text-muted-foreground">
          Tonelaje (sin calentamiento): <span className="font-semibold text-foreground tabular-nums">{formatNum(tonnage, 1)} kg</span>
        </p>
      ) : null}
    </div>
  );
}
