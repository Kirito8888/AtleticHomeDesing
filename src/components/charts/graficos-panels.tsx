"use client";

import dynamic from "next/dynamic";

import type { Panel } from "@/lib/charts/build";

const Chart = dynamic(() => import("@/components/charts/custom-panel").then((m) => m.CustomPanel), {
  ssr: false,
  loading: () => <div className="h-48 w-full animate-pulse rounded-md bg-muted/40" aria-hidden="true" />,
});

/** Los paneles (recharts) se cargan después del resto de la página, como `charts/lazy.tsx`. */
export function GraficosPanels({ panels }: { panels: Panel[] }) {
  return (
    <div className="grid gap-6" data-testid="graficos-paneles">
      {panels.map((p) => (
        <Chart key={p.id} panel={p} />
      ))}
    </div>
  );
}
