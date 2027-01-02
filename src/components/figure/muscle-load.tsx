"use client";

import { useMemo, useState } from "react";

import { MuscleSilhouette } from "@/components/form/body-map";
import { Button } from "@/components/ui/button";
import { muscleIds, muscleOf, rgbCss } from "@/lib/figure/muscles";
import { structureLabel } from "@/lib/figure/names";
import type { FigurePaint } from "@/lib/figure/palette";
import type { FigureBody, Rgb } from "@/lib/figure/rig-types";
import { formatNum } from "@/lib/format";
import { LOAD_DAYS, type LoadDays, loadMap, type LoadRow, type LoadTallies } from "@/lib/training/muscle-load";
import { unitsOf } from "@/lib/training/muscle-units";
import { MUSCLE_LABEL, type WeeklySetsGoal } from "@/lib/training/weekly-sets";

import { BodyFigure } from "./body-figure";

/** De menos a más series. */
const SCALE: Record<1 | 2 | 3 | 4, Rgb> = { 1: [240, 205, 96], 2: [236, 168, 62], 3: [226, 120, 44], 4: [196, 46, 40] };
const LEGEND = {
  guide: [[1, "Por debajo"], [3, "Dentro"], [4, "Por encima"]],
  relative: [[1, "Menos"], [2, ""], [3, ""], [4, "Más series"]],
} as const;

const detail = (r: LoadRow) => {
  if (!r.range) return "";
  const range = `${r.range.min}–${r.range.max}`;
  return r.status === "below" ? `por debajo de ${range}` : r.status === "above" ? `por encima de ${range}` : `dentro de ${range}`;
};

/** v3.29 · Series de fuerza por músculo sobre la figura, en 7 o 28 días, frente a la pauta propia o relativas. */
export function MuscleLoad({ body, load, goal }: { body: FigureBody; load: LoadTallies; goal: WeeklySetsGoal | null }) {
  const [days, setDays] = useState<LoadDays>(7);
  const map = useMemo(() => loadMap(load[days], days, goal), [load, days, goal]);
  const painted = useMemo(() => map.rows.filter((r): r is LoadRow & { level: 1 | 2 | 3 | 4 } => r.level > 0), [map]);
  const paint: FigurePaint = useMemo(() => painted.flatMap((r) => muscleIds(r.muscle).map((id) => [id, SCALE[r.level]] as const)), [painted]);
  const unit = days === 7 ? "series en 7 días" : "series por semana (media de 28 días)";
  const label = `Mapa de carga, ${unit}. ${map.rows.length ? map.rows.map((r) => `${MUSCLE_LABEL[r.muscle]}: ${formatNum(r.sets, 1)}`).join(", ") : "Sin series"}.`;
  const describe = (id: string) => {
    const m = muscleOf(id);
    const row = map.rows.find((r) => r.muscle === m);
    return m ? `${structureLabel(id)} · ${MUSCLE_LABEL[m]}: ${formatNum(row?.sets ?? 0, 1)} ${unit}` : structureLabel(id);
  };
  const noMuscle = Object.entries(load[days].noMuscle);

  return (
    <div className="grid gap-3" data-testid="muscle-load">
      <div role="group" aria-label="Periodo del mapa" className="flex gap-1.5">
        {LOAD_DAYS.map((d) => (
          <Button key={d} type="button" size="sm" variant={d === days ? "secondary" : "outline"} aria-pressed={d === days} className="max-md:h-11" onClick={() => setDays(d)}>
            {d} días
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {map.mode === "guide"
          ? `Color: ${unit} frente a tu pauta semanal.`
          : `Sin pauta elegida: escala relativa al músculo con más series${map.top ? ` (${MUSCLE_LABEL[map.top].toLowerCase()})` : ""}. No dice si es mucho o poco.`}
      </p>
      {painted.length ? (
        <>
          <ul aria-label="Escala de color" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {LEGEND[map.mode].map(([level, text]) => (
              <li key={level} className="flex items-center gap-1.5">
                <span aria-hidden className="size-3 rounded-full ring-1 ring-border" style={{ background: rgbCss(SCALE[level]) }} />
                {text || <span className="sr-only">Intermedio</span>}
              </li>
            ))}
          </ul>
          <BodyFigure body={body} paint={paint} label={label} describe={describe} fallback={<MuscleSilhouette label={label} colors={Object.fromEntries(painted.flatMap((r) => unitsOf(r.muscle).map((u) => [u, rgbCss(SCALE[r.level])])))} />} />
        </>
      ) : null}
      {map.rows.length ? (
        <ul aria-label={`Series por músculo, ${unit}`} className="grid gap-1 text-sm">
          {[...map.rows].sort((a, b) => b.sets - a.sets).map((r) => (
            <li key={r.muscle} className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="flex items-center gap-2">
                <span aria-hidden className="size-3 rounded-full bg-muted ring-1 ring-border" style={r.level ? { background: rgbCss(SCALE[r.level]) } : undefined} />
                {MUSCLE_LABEL[r.muscle]} <span className="font-medium tabular-nums">{formatNum(r.sets, 1)}</span>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">{detail(r)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">Sin series de fuerza en estos {days} días.</p>
      )}
      <p className="text-xs text-muted-foreground">
        Solo fuerza: la carrera y los lanzamientos no cuentan, porque no hay un reparto fiable por músculo. Es número de series, no fatiga ni riesgo de lesión.
        {map.fullBody ? ` Los ejercicios de cuerpo entero (${formatNum(map.fullBody, 1)}) no se reparten ni se pintan.` : ""}
        {noMuscle.length ? ` Sin grupo muscular, no se pintan: ${noMuscle.map(([n, c]) => `${n} (${c})`).join(", ")}.` : ""}
      </p>
    </div>
  );
}
