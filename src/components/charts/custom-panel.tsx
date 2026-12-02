"use client";

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import { type Panel, panelTable } from "@/lib/charts/build";
import { formatDate, formatNum } from "@/lib/format";
import { useCssTokens } from "@/lib/use-css-tokens";

const TOKENS = ["--series-1", "--series-2", "--series-3", "--chart-grid", "--muted-foreground"] as const;
const SYNC = "graficos";

type TipProps = { active?: boolean; label?: unknown; payload?: ReadonlyArray<{ dataKey?: unknown; name?: unknown; value?: unknown; color?: string }> };

function tip(unit: string) {
  return function TooltipContent(props: unknown) {
    const { active, label, payload } = props as TipProps;
    const rows = (payload ?? []).filter((p) => p.value != null);
    if (!active || !rows.length) return null;
    return (
      <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
        <div className="mb-1 font-medium">{formatDate(String(label), { weekday: "short", day: "numeric", month: "short" })}</div>
        {rows.map((p) => (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full" style={{ background: p.color }} />
              {String(p.name)}
            </span>
            <span className="font-medium tabular-nums">
              {Array.isArray(p.value) ? `${formatNum(Number(p.value[0]))}–${formatNum(Number(p.value[1]))}` : formatNum(Number(p.value))}
              {unit ? ` ${unit}` : ""}
            </span>
          </div>
        ))}
      </div>
    );
  };
}

/** Un panel de «Gráficos»: una unidad, ≤ 3 series con color fijo por rol, leyenda con ≥ 2 series, resumen en texto y tabla equivalente. */
export function CustomPanel({ panel }: { panel: Panel }) {
  const t = useCssTokens(TOKENS);
  const table = panelTable(panel);
  const color = (slot: 1 | 2 | 3) => t?.[`--series-${slot}`] ?? "currentColor";
  const used = panel.series.filter((s) => panel.rows.some((r) => typeof r[s.key] === "number"));
  const hasBand = !!panel.band && panel.rows.some((r) => Array.isArray(r.band));
  const dots = Math.max(0, ...used.map((s) => panel.rows.filter((r) => typeof r[s.key] === "number").length)) <= 31;
  const zero = panel.id === "macros" || panel.id === "kcal" || panel.id.startsWith("n:");

  return (
    <figure className="grid gap-2" data-testid={`panel-${panel.id}`}>
      <figcaption className="text-sm font-medium">{panel.title}</figcaption>
      <p className="text-xs text-muted-foreground" data-testid="panel-summary">{panel.summary}</p>
      {panel.note ? <p className="text-xs text-muted-foreground">{panel.note}</p> : null}
      {panel.empty ? null : (
        <>
          {used.length + (hasBand ? 1 : 0) >= 2 ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" data-testid="panel-legend">
              {used.map((s) => (
                <li key={s.key} className="flex items-center gap-1.5">
                  {s.mark === "points" ? (
                    <span className={`inline-block size-2.5 ${s.shape === "square" ? "" : "rounded-full"}`} style={{ background: color(s.slot) }} />
                  ) : (
                    <span className="inline-block w-4 border-t-2" style={{ borderColor: color(s.slot), borderStyle: s.mark === "dashed" ? "dashed" : "solid" }} />
                  )}
                  {s.label}
                </li>
              ))}
              {hasBand && panel.band ? (
                <li className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-4 opacity-30" style={{ background: color(1) }} />
                  {panel.band.label}
                </li>
              ) : null}
            </ul>
          ) : null}
          <div className="h-48 w-full" aria-hidden="true">
            {t ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart accessibilityLayer={false} data={panel.rows} syncId={SYNC} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke={t["--chart-grid"]} vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(d: string) => formatDate(d)} tick={{ fill: t["--muted-foreground"], fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={28} />
                  <YAxis domain={zero ? [0, "auto"] : ["auto", "auto"]} tick={{ fill: t["--muted-foreground"], fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v: number) => formatNum(v)} />
                  <Tooltip cursor={{ stroke: t["--muted-foreground"], strokeDasharray: "3 3" }} content={tip(panel.unit)} />
                  {hasBand && panel.band ? <Area name={panel.band.label} dataKey={panel.band.key} type="monotone" stroke="none" fill={color(1)} fillOpacity={0.15} isAnimationActive={false} connectNulls /> : null}
                  {used.map((s) =>
                    s.mark === "points" ? (
                      <Scatter key={s.key} name={s.label} dataKey={s.key} fill={color(s.slot)} shape={s.shape ?? "circle"} isAnimationActive={false} />
                    ) : (
                      <Line
                        key={s.key}
                        name={s.label}
                        dataKey={s.key}
                        type="monotone"
                        stroke={color(s.slot)}
                        strokeWidth={2}
                        strokeDasharray={s.mark === "dashed" ? "5 3" : undefined}
                        dot={dots ? { r: 2.5, strokeWidth: 0, fill: color(s.slot) } : false}
                        activeDot={{ r: 4 }}
                        connectNulls={!!s.connect}
                        isAnimationActive={false}
                      />
                    ),
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            ) : null}
          </div>
          <ChartDataTable summary="Ver como tabla" caption={`${panel.title}: valores por fecha, más recientes primero`} columns={table.columns} rows={table.rows} />
        </>
      )}
    </figure>
  );
}
