"use client";

import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";

import { formatDate, formatNum } from "@/lib/format";
import { BIA_LABEL, type FatRow } from "@/lib/health/bia-chart";
import { useCssTokens } from "@/lib/use-css-tokens";

const TOKENS = ["--series-1", "--series-2", "--chart-grid", "--muted-foreground"] as const;

/** % de grasa: ISAK como puntos (sin unir) y báscula como línea de media de 7 días con banda ±2 puntos. Series propias, nunca mezcladas. */
export function FatSourcesChart({ rows }: { rows: FatRow[] }) {
  const t = useCssTokens(TOKENS);
  return (
    <div className="h-56 w-full" aria-hidden="true" data-testid="grafica-grasa">
      {t ? (
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={t["--chart-grid"]} vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d: string) => formatDate(d)} tick={{ fill: t["--muted-foreground"], fontSize: 11 }} minTickGap={24} />
            <YAxis domain={["auto", "auto"]} tick={{ fill: t["--muted-foreground"], fontSize: 11 }} tickFormatter={(v: number) => formatNum(v)} />
            <Tooltip formatter={(v, n) => [Array.isArray(v) ? `${v[0]}–${v[1]} %` : `${formatNum(Number(v), 1)} %`, n]} labelFormatter={(d) => formatDate(String(d), { day: "numeric", month: "short", year: "numeric" })} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Area name="Banda ±2 puntos" dataKey="band" type="monotone" stroke="none" fill={t["--series-1"]} fillOpacity={0.15} isAnimationActive={false} connectNulls />
            <Line name={BIA_LABEL} dataKey="biaPct" type="monotone" stroke={t["--series-1"]} strokeWidth={2} strokeDasharray="5 3" dot={false} isAnimationActive={false} connectNulls />
            <Scatter name="ISAK (grasa %)" dataKey="isakPct" fill={t["--series-2"]} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      ) : null}
    </div>
  );
}
