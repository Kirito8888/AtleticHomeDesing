"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";

import { BarbellLoads } from "@/components/training/plates-panel";
import { Button } from "@/components/ui/button";
import { formatNum } from "@/lib/format";
import type { PlateSet } from "@/lib/training/plates";
import type { WarmupRow, WarmupStep } from "@/lib/training/warmup-sets";

const small = "h-9 w-16 rounded-md border bg-transparent px-2 text-center text-sm tabular-nums max-md:h-11";

/** Calentamiento por % de la carga: propuesta a la vista, se añade con un toque y los porcentajes se cambian aquí. */
export function WarmupPanel({ workKg, rows, steps, bar, onAdd, onSteps }: { /** Ejercicio con barra: dibuja qué poner en cada serie. */ bar?: { set: PlateSet | null }; workKg: number; rows: WarmupRow[]; steps: WarmupStep[]; onAdd: () => void; onSteps: (s: WarmupStep[]) => void }) {
  const [draft, setDraft] = useState<Array<{ pct: string; reps: string }> | null>(null);
  const parsed = draft?.map((d) => ({ pct: Number(d.pct), reps: Number(d.reps) })) ?? [];
  const valid = parsed.length > 0 && parsed.every((d) => Number.isInteger(d.pct) && d.pct >= 5 && d.pct <= 95 && Number.isInteger(d.reps) && d.reps >= 1 && d.reps <= 20);
  const edit = (i: number, patch: Partial<{ pct: string; reps: string }>) => setDraft((d) => d!.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="grid gap-2" data-testid="warmup-panel">
      <p className="text-sm font-medium">Calentamiento</p>
      {!workKg ? (
        <p className="text-xs text-muted-foreground">Pon antes el peso de la primera serie efectiva.</p>
      ) : rows.length ? (
        <>
          <p className="text-sm tabular-nums">
            {rows.map((r) => `${formatNum(r.kg, 2)} kg × ${r.reps}`).join(" · ")}
            <span className="block text-xs text-muted-foreground">Sobre {formatNum(workKg, 2)} kg. Sustituye el calentamiento que no hayas marcado «Hecha».</span>
          </p>
          {bar ? <BarbellLoads set={bar.set} items={rows.map((r) => ({ kg: r.kg, note: `${r.pct} % × ${r.reps}` }))} /> : null}
          <Button type="button" variant="outline" className="max-md:h-11" onClick={onAdd}>
            <Plus /> Añadir calentamiento
          </Button>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Con ese peso no sale ninguna serie más ligera que se pueda cargar.</p>
      )}
      {draft ? (
        <div className="grid gap-2 rounded-md border p-2">
          {draft.map((d, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <input aria-label={`Porcentaje ${i + 1}`} inputMode="numeric" className={small} value={d.pct} onChange={(e) => edit(i, { pct: e.target.value })} />% ×
              <input aria-label={`Repeticiones al porcentaje ${i + 1}`} inputMode="numeric" className={small} value={d.reps} onChange={(e) => edit(i, { reps: e.target.value })} />
              reps
              <Button type="button" variant="ghost" size="icon" className="ml-auto max-md:size-11" aria-label={`Quitar porcentaje ${i + 1}`} disabled={draft.length === 1} onClick={() => setDraft(draft.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="max-md:h-11" disabled={draft.length >= 6} onClick={() => setDraft([...draft, { pct: "", reps: "" }])}>
              Otra serie
            </Button>
            <Button
              type="button"
              className="max-md:h-11"
              disabled={!valid}
              onClick={() => {
                onSteps([...parsed].sort((a, b) => a.pct - b.pct));
                setDraft(null);
              }}
            >
              Guardar porcentajes
            </Button>
          </div>
          {!valid ? <p className="text-xs text-muted-foreground">Entre 5 y 95 %, y de 1 a 20 repeticiones.</p> : null}
        </div>
      ) : (
        <button type="button" className="min-h-9 justify-self-start text-xs underline underline-offset-4 max-md:min-h-11" onClick={() => setDraft(steps.map((s) => ({ pct: String(s.pct), reps: String(s.reps) })))}>
          Cambiar porcentajes ({steps.map((s) => `${s.pct} %`).join(", ")})
        </button>
      )}
    </div>
  );
}
