import { Moon } from "lucide-react";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import { formatNum } from "@/lib/format";
import { formatGlucose, type GlucoseUnit, glucoseSummaryText, glucoseUnitLabel, glucoseValue, madridClock, madridMinutes, summarizeGlucose } from "@/lib/health/glucose";

type Sample = { at: string; mgdl: number };
export type GlucoseDayData = { day: string; samples: Sample[]; avg: number | null; min: number | null; max: number | null; count: number };
type Target = { lowMgdl: number; highMgdl: number } | null;

const W = 320;
const H = 120;
const PAD = { l: 30, r: 6, t: 8, b: 18 };

/** Sueño de la noche y gráfica de glucosa del día. Sin datos de ninguno de los dos no pinta nada. Solo para la dueña. */
export function SleepAndGlucose({ sleepHours, glucose, unit, target }: { sleepHours: number | null; glucose: GlucoseDayData | null; unit: GlucoseUnit; target: Target }) {
  if (sleepHours == null && !glucose) return null;
  return (
    <section className="mb-4 grid gap-3 rounded-lg border p-3" data-testid="sleep-glucose" aria-label="Sueño y glucosa del día">
      {sleepHours != null ? (
        <p className="flex items-center gap-2 text-sm" data-testid="day-sleep">
          <Moon className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>
            Sueño de esa noche: <strong className="tabular-nums">{formatNum(sleepHours)} h</strong>
          </span>
        </p>
      ) : null}
      {glucose ? <GlucoseChart glucose={glucose} unit={unit} target={target} /> : null}
    </section>
  );
}

function GlucoseChart({ glucose, unit, target }: { glucose: GlucoseDayData; unit: GlucoseUnit; target: Target }) {
  const pts = glucose.samples.map((s) => ({ x: madridMinutes(s.at), y: s.mgdl }));
  const own = summarizeGlucose(pts.map((p) => p.y), target);
  // Sin muestras (solo el agregado del Atajo) no se puede decir «dentro de rango»
  const summary = pts.length ? own : { avg: glucose.avg, min: glucose.min, max: glucose.max, count: glucose.count, inRangePct: null };
  const lo = Math.min(...pts.map((p) => p.y), target?.lowMgdl ?? Infinity, 70);
  const hi = Math.max(...pts.map((p) => p.y), target?.highMgdl ?? -Infinity, 140);
  const X = (m: number) => PAD.l + (m / 1440) * (W - PAD.l - PAD.r);
  const Y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${Math.round(X(p.x) * 10) / 10},${Math.round(Y(p.y) * 10) / 10}`).join(" ");
  const ticks = [lo, (lo + hi) / 2, hi];
  return (
    <figure className="grid gap-2" data-testid="glucose-chart">
      <figcaption className="text-sm font-medium">Glucosa del día ({glucoseUnitLabel(unit)})</figcaption>
      <p className="text-xs text-muted-foreground" data-testid="glucose-summary">
        {glucoseSummaryText(summary, unit)}
      </p>
      {pts.length ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full" aria-hidden="true" focusable="false">
          {target ? (
            <rect x={PAD.l} y={Y(target.highMgdl)} width={W - PAD.l - PAD.r} height={Math.max(0, Y(target.lowMgdl) - Y(target.highMgdl))} style={{ fill: "var(--series-1)", opacity: 0.12 }} />
          ) : null}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} style={{ stroke: "var(--chart-grid)" }} strokeWidth={1} />
              <text x={PAD.l - 4} y={Y(t) + 3} textAnchor="end" fontSize={9} style={{ fill: "var(--muted-foreground)" }}>
                {glucoseValue(t, unit)}
              </text>
            </g>
          ))}
          {[0, 6, 12, 18, 24].map((h) => (
            <text key={h} x={X(h * 60)} y={H - 4} textAnchor="middle" fontSize={9} style={{ fill: "var(--muted-foreground)" }}>
              {h}h
            </text>
          ))}
          <path d={path} fill="none" strokeWidth={1.75} strokeLinejoin="round" style={{ stroke: "var(--series-1)" }} />
          {pts.length <= 60 ? pts.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={2} style={{ fill: "var(--series-1)" }} />) : null}
        </svg>
      ) : null}
      {target && pts.length ? (
        <p className="text-xs text-muted-foreground">
          Banda sombreada = tu rango ({formatGlucose(target.lowMgdl, unit)} a {formatGlucose(target.highMgdl, unit)}).
        </p>
      ) : null}
      {pts.length ? (
        <ChartDataTable
          summary="Ver como tabla"
          caption={`Muestras de glucosa del ${glucose.day} en ${glucoseUnitLabel(unit)}`}
          columns={["Hora", glucoseUnitLabel(unit)]}
          rows={glucose.samples.map((s) => [madridClock(s.at), String(glucoseValue(s.mgdl, unit))])}
        />
      ) : null}
    </figure>
  );
}
