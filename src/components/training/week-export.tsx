"use client";

import { Download } from "lucide-react";
import { useId, useState } from "react";

/**
 * v3.9 AT10 · Descargar una semana (lunes-domingo) en markdown o JSON. El JSON se puede volver a subir en
 * «Importar plan» (solo toca esa semana). Dolor, zonas y medidas solo si se marca la casilla (`sensitive=1`).
 */
export function WeekExport({ monday }: { monday: string }) {
  const [week, setWeek] = useState(monday);
  const [sensitive, setSensitive] = useState(false);
  const id = useId();
  const href = (format: "md" | "json") => `/api/training/week/export?${new URLSearchParams({ week: week || monday, format, ...(sensitive ? { sensitive: "1" } : {}) })}`;
  const link = "inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted";
  return (
    <details className="mb-4 rounded-lg border px-4 py-2 text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">Exportar la semana</summary>
      <div className="grid gap-3 pb-2">
        <p className="text-muted-foreground">Plan, lo hecho, lanzamientos por tipo, RIR, sRPE y avisos. El JSON se vuelve a importar como plan (solo cambia esa semana).</p>
        <label htmlFor={`${id}-w`} className="grid gap-1">
          <span>Cualquier día de la semana</span>
          <input id={`${id}-w`} type="date" value={week} onChange={(e) => setWeek(e.target.value)} className="min-h-11 rounded-md border bg-background px-3" />
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} className="size-5" />
          <span>Incluir dolor, zonas y medidas (datos de salud)</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <a href={href("md")} download className={link} data-testid="week-export-md">
            <Download className="size-4" aria-hidden /> Markdown
          </a>
          <a href={href("json")} download className={link} data-testid="week-export-json">
            <Download className="size-4" aria-hidden /> JSON
          </a>
        </div>
      </div>
    </details>
  );
}
