"use client";

import { useState } from "react";

import { MuscleLoad } from "@/components/figure/muscle-load";
import { WeeklySets } from "@/components/training/weekly-sets";
import type { FigureBody } from "@/lib/figure/rig-types";
import { formatDate } from "@/lib/format";
import type { LoadTallies } from "@/lib/training/muscle-load";
import type { SetTally, WeeklySetsGoal } from "@/lib/training/weekly-sets";

/** Semana a elegir y mapa de carga (Rendimiento): cambiar la pauta cambia los dos. */
export function WeeklySetsCard({ weeks, goal: saved, load, body }: { weeks: Record<string, SetTally>; goal: WeeklySetsGoal | null; load: LoadTallies; body: FigureBody }) {
  const [goal, setGoal] = useState(saved);
  const keys = Object.keys(weeks).sort().reverse();
  const [week, setWeek] = useState(keys[0]);
  return (
    <div className="grid gap-3">
      <label className="flex items-center gap-2 text-sm">
        Semana del
        <select className="h-9 rounded-md border bg-background px-2 text-sm max-md:h-11" value={week} onChange={(e) => setWeek(e.target.value)}>
          {keys.map((k) => (
            <option key={k} value={k}>
              {formatDate(k, { day: "numeric", month: "long" })}
            </option>
          ))}
        </select>
      </label>
      <WeeklySets tally={weeks[week]} goal={goal} onGoal={setGoal} />
      <h3 className="mt-2 text-base font-semibold">Mapa de carga por músculo</h3>
      <MuscleLoad body={body} load={load} goal={goal} />
    </div>
  );
}
