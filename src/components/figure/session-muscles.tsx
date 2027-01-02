"use client";

import { useId, useMemo, useState } from "react";

import { mergeWorked } from "@/lib/figure/muscles";
import type { FigureBody } from "@/lib/figure/rig-types";
import type { Muscle } from "@/lib/training/weekly-sets";

import { MuscleFigure, WorkedList } from "./muscle-figure";

type Item = { id: string; name: string; primaryMuscle?: Muscle | null; secondaryMuscles?: Muscle[] };

/**
 * Músculos de una sesión: la lista a la vista y la figura plegada (no se baja hasta abrirla). Con `pick` se puede ver
 * cada ejercicio por separado.
 */
export function SessionMuscles({ body, exercises, pick = false }: { body: FigureBody; exercises: Item[]; pick?: boolean }) {
  const [open, setOpen] = useState(false);
  const [only, setOnly] = useState("");
  const selectId = useId();
  const shown = pick && exercises.some((e) => e.id === only) ? only : "";
  // La lista cambia de identidad en cada tecla del registro: se recalcula solo si cambian los músculos
  const key = JSON.stringify(exercises.filter((e) => !shown || e.id === shown).map((e) => [e.primaryMuscle ?? null, e.secondaryMuscles ?? []]));
  const worked = useMemo(() => mergeWorked((JSON.parse(key) as Array<[Muscle | null, Muscle[]]>).map(([primaryMuscle, secondaryMuscles]) => ({ primaryMuscle, secondaryMuscles }))), [key]);
  const without = exercises.filter((e) => !e.primaryMuscle).map((e) => e.name);
  if (!exercises.length) return null;
  return (
    <section aria-label="Músculos trabajados" className="grid gap-2 rounded-lg border p-3" data-testid="session-muscles">
      <h3 className="text-sm font-semibold">Músculos trabajados</h3>
      {open ? null : <WorkedList worked={mergeWorked(exercises)} />}
      {without.length ? <p className="text-xs text-muted-foreground">Sin grupo muscular: {without.join(", ")}. Pónselo en la Biblioteca de ejercicios.</p> : null}
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Ver en la figura</summary>
        {open ? (
          <div className="grid gap-3 pt-1">
            {pick && exercises.length > 1 ? (
              <div className="grid gap-1">
                <label htmlFor={selectId} className="text-xs text-muted-foreground">
                  Qué se pinta
                </label>
                <select id={selectId} className="h-9 w-full rounded-md border bg-background px-2 text-sm max-md:h-11" value={shown} onChange={(e) => setOnly(e.target.value)}>
                  <option value="">Toda la sesión</option>
                  {exercises.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <MuscleFigure body={body} worked={worked} />
          </div>
        ) : null}
      </details>
    </section>
  );
}
