"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { formatDate, formatNum } from "@/lib/format";
import { saveGymPrefs } from "@/lib/training/save-gym-prefs";
import { MUSCLE_LABEL, type Muscle, MUSCLES, type OwnRange, type SetTally, type WeeklyRow, weeklyRows, type WeeklySetsGoal } from "@/lib/training/weekly-sets";

const GOAL_LABEL: Record<WeeklySetsGoal["goal"], string> = { fuerza: "Ganar fuerza", hipertrofia: "Ganar músculo", resistencia_muscular: "Resistencia muscular" };
const LEVEL_LABEL: Record<WeeklySetsGoal["level"], string> = { principiante: "Principiante", intermedio: "Intermedio", avanzado: "Avanzado" };
const select = "h-9 w-full rounded-md border bg-background px-2 text-sm max-md:h-11";

const verdict = (r: WeeklyRow) => {
  if (!r.range) return "Sin pauta";
  const range = `${r.range.min}–${r.range.max}`;
  if (r.status === "below") return `Faltan ${formatNum(r.diff, 1)} para ${range}`;
  return r.status === "above" ? `${formatNum(r.diff, 1)} por encima de ${range}` : `Dentro de ${range}`;
};

/** Series efectivas de la semana por grupo muscular frente a la pauta elegida. Todo se calcula aquí: sirve sin red. */
export function WeeklySets({ tally, goal: saved }: { tally: SetTally | null; goal: WeeklySetsGoal | null }) {
  const [goal, setGoal] = useState(saved);
  const [draft, setDraft] = useState<{ goal: string; level: string; own: Partial<Record<Muscle, { min: string; max: string }>> } | null>(null);
  if (!tally) return <p className="text-sm text-muted-foreground">Sin datos de esa semana en el móvil: guarda la sesión y míralo en Rendimiento.</p>;
  const rows = weeklyRows(tally, goal);
  const noMuscle = Object.entries(tally.noMuscle);

  async function save() {
    if (!draft?.goal || !draft.level) return toast.error("Elige objetivo y nivel");
    const own: Partial<Record<Muscle, OwnRange>> = {};
    for (const m of MUSCLES) {
      const o = draft.own[m];
      if (!o || (!o.min.trim() && !o.max.trim())) continue;
      const min = Number(o.min);
      const max = Number(o.max);
      if (!o.min.trim() || !o.max.trim() || !Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max > 60 || min > max) return toast.error(`${MUSCLE_LABEL[m]}: pon mínimo y máximo, enteros de 0 a 60`);
      own[m] = { min, max };
    }
    const next = { goal: draft.goal, level: draft.level, own } as WeeklySetsGoal;
    if (!(await saveGymPrefs({ weeklySets: next }, "Pauta de series"))) return;
    setGoal(next);
    setDraft(null);
  }

  return (
    <div className="grid gap-3" data-testid="weekly-sets">
      {rows.length ? (
        <ul className="grid gap-2" aria-label="Series por grupo muscular">
          {rows.map((r) => {
            const top = Math.max(r.range?.max ?? 0, r.sets, 1);
            return (
              <li key={r.muscle} className="grid gap-1 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="font-medium">
                    {MUSCLE_LABEL[r.muscle]} <span className="tabular-nums">{formatNum(r.sets, 1)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">{goal ? verdict(r) : `${r.direct} directas${r.secondary ? ` + ${r.secondary} de apoyo` : ""}`}</span>
                </div>
                {r.range ? (
                  <div aria-hidden className="relative h-2 overflow-hidden rounded-full bg-muted">
                    <div className="absolute inset-y-0 bg-primary/25" style={{ left: `${(r.range.min / top) * 100}%`, width: `${((r.range.max - r.range.min) / top) * 100}%` }} />
                    <div className="absolute inset-y-0.5 left-0 rounded-full bg-primary" style={{ width: `${(r.sets / top) * 100}%` }} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Sin series efectivas esta semana.</p>
      )}
      {noMuscle.length ? (
        <p className="text-xs text-muted-foreground">Sin contar, porque no tienen grupo muscular: {noMuscle.map(([n, c]) => `${n} (${c})`).join(", ")}. Pónselo en la Biblioteca de ejercicios.</p>
      ) : null}
      {draft ? (
        <div className="grid gap-3 rounded-md border p-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs text-muted-foreground">
              Objetivo
              <select className={select} value={draft.goal} onChange={(e) => setDraft({ ...draft, goal: e.target.value })}>
                <option value="">Elige…</option>
                {Object.entries(GOAL_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Nivel
              <select className={select} value={draft.level} onChange={(e) => setDraft({ ...draft, level: e.target.value })}>
                <option value="">Elige…</option>
                {Object.entries(LEVEL_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm">Mis rangos por grupo (opcional)</summary>
            <div className="grid gap-2">
              {MUSCLES.map((m) => {
                const o = draft.own[m] ?? { min: "", max: "" };
                const put = (p: Partial<typeof o>) => setDraft({ ...draft, own: { ...draft.own, [m]: { ...o, ...p } } });
                return (
                  <div key={m} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1">{MUSCLE_LABEL[m]}</span>
                    <input aria-label={`Mínimo de ${MUSCLE_LABEL[m]}`} inputMode="numeric" placeholder="mín." className="h-9 w-16 rounded-md border bg-transparent px-2 text-center max-md:h-11" value={o.min} onChange={(e) => put({ min: e.target.value })} />
                    <input aria-label={`Máximo de ${MUSCLE_LABEL[m]}`} inputMode="numeric" placeholder="máx." className="h-9 w-16 rounded-md border bg-transparent px-2 text-center max-md:h-11" value={o.max} onChange={(e) => put({ max: e.target.value })} />
                  </div>
                );
              })}
            </div>
          </details>
          <div className="flex gap-2">
            <Button type="button" className="max-md:h-11" onClick={save}>
              Guardar pauta
            </Button>
            <Button type="button" variant="outline" className="max-md:h-11" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start max-md:h-11"
          onClick={() => setDraft({ goal: goal?.goal ?? "", level: goal?.level ?? "", own: Object.fromEntries(Object.entries(goal?.own ?? {}).map(([k, v]) => [k, { min: String(v.min), max: String(v.max) }])) })}
        >
          {goal ? `Pauta: ${GOAL_LABEL[goal.goal].toLowerCase()}, ${LEVEL_LABEL[goal.level].toLowerCase()}` : "Elegir pauta"}
        </Button>
      )}
      <details className="text-xs text-muted-foreground">
        <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-2">¿Cómo se cuenta?</summary>
        <p className="pb-2">
          Cada serie efectiva suma 1 al grupo principal del ejercicio y 0,5 a los de apoyo. No cuentan el calentamiento ni las descendentes, que continúan la serie anterior. El rango general es el mismo que usa «Crear mi rutina» (ACSM y metaanálisis de volumen semanal): es una referencia, no un límite.
        </p>
      </details>
    </div>
  );
}

/** Semana a elegir (Rendimiento). */
export function WeeklySetsCard({ weeks, goal }: { weeks: Record<string, SetTally>; goal: WeeklySetsGoal | null }) {
  const keys = Object.keys(weeks).sort().reverse();
  const [week, setWeek] = useState(keys[0]);
  return (
    <div className="grid gap-3">
      <label className="flex items-center gap-2 text-sm">
        Semana del
        <select className={`${select} w-auto`} value={week} onChange={(e) => setWeek(e.target.value)}>
          {keys.map((k) => (
            <option key={k} value={k}>
              {formatDate(k, { day: "numeric", month: "long" })}
            </option>
          ))}
        </select>
      </label>
      <WeeklySets tally={weeks[week]} goal={goal} />
    </div>
  );
}
