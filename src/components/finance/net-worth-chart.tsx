"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import type { NetWorthRow } from "@/lib/finance/net-worth";
import { formatEur, formatInt, formatMonth } from "@/lib/format";
import { useCssTokens } from "@/lib/use-css-tokens";

const TOKENS = ["--series-1", "--chart-grid", "--muted-foreground"] as const;

/** Patrimonio al cierre de cada mes: una línea y su tabla con bienes y deudas. */
export function NetWorthChart({ data }: { data: NetWorthRow[] }) {
  const t = useCssTokens(TOKENS);
  if (!t) return <div className="h-56 animate-pulse rounded-lg bg-muted" />;
  const [line, grid, muted] = TOKENS.map((k) => t[k]);
  const axis = { stroke: muted, fontSize: 11, tickLine: false, axisLine: false } as const;
  return (
    <figure className="grid gap-2">
      <div className="h-56 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart accessibilityLayer={false} data={data.map((d) => ({ ...d, net: d.netCents / 100 }))} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={(m: string) => formatMonth(m)} {...axis} />
            <YAxis width={64} domain={["auto", "auto"]} tickFormatter={(v: number) => `${formatInt(v)} €`} {...axis} />
            <Tooltip
              content={(props: unknown) => {
                const { active, payload } = props as { active?: boolean; payload?: Array<{ payload: NetWorthRow }> };
                if (!active || !payload?.length) return null;
                const r = payload[0].payload;
                return (
                  <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                    <div className="mb-1 font-medium">{formatMonth(r.month, "long")}</div>
                    <div className="tabular-nums">{formatEur(r.netCents)}</div>
                  </div>
                );
              }}
            />
            <Line type="linear" dataKey="net" stroke={line} strokeWidth={2} dot={{ r: 3, fill: line }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        summary="Ver como tabla"
        caption="Patrimonio al cierre de cada mes"
        columns={["Mes", "Tienes", "Debes", "Patrimonio"]}
        rows={data.map((d) => [formatMonth(d.month, "long"), formatEur(d.assetsCents), formatEur(d.debtsCents), formatEur(d.netCents)])}
      />
    </figure>
  );
}
