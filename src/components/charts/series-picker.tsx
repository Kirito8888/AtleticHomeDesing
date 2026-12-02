"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

export type PickerItem = { id: string; label: string };
export type PickerGroup = { id: string; label: string; items: PickerItem[]; fold?: boolean };

/**
 * NC5 · Elige series y rango. Cada cambio se guarda en `prefs` (`chartSeries`, `chartRange`) y la página se vuelve a pedir.
 * Un rango propio (desde/hasta) va por URL y no toca la preferencia.
 */
export function SeriesPicker({ groups, selected, range, from, to, end }: { groups: PickerGroup[]; selected: string[]; range: number | null; from: string; to: string; end: string }) {
  const router = useRouter();
  const [sel, setSel] = useState<string[]>(selected);
  const [status, setStatus] = useState("");

  async function save(body: Record<string, unknown>, after: () => void) {
    setStatus("Guardando…");
    try {
      await api("/api/settings/prefs", { method: "PATCH", body });
      setStatus("Guardado");
      after();
    } catch (e) {
      setStatus((e as Error).message || "No se pudo guardar");
    }
  }
  const toggle = (id: string) => {
    const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
    setSel(next);
    void save({ chartSeries: next }, () => router.refresh());
  };
  const check = (it: PickerItem) => (
    <label key={it.id} className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" className="size-5" checked={sel.includes(it.id)} onChange={() => toggle(it.id)} data-testid={`serie-${it.id}`} />
      {it.label}
    </label>
  );

  return (
    <div className="grid gap-4" data-testid="series-picker">
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Periodo</legend>
        <div className="flex flex-wrap gap-2">
          {[7, 30, 90, 180, 365].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={range === n}
              data-testid={`rango-${n}`}
              onClick={() => void save({ chartRange: String(n) }, () => router.push("/nutrition/graficos"))}
              className="inline-flex min-h-11 items-center rounded-md border px-3 text-sm aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {n === 365 ? "1 año" : `${n} días`}
            </button>
          ))}
        </div>
        <form method="get" action="/nutrition/graficos" className="grid gap-2" data-testid="rango-form">
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm" htmlFor="gr-from">
              Desde
              <Input id="gr-from" type="date" name="desde" defaultValue={from} max={end} />
            </label>
            <label className="grid gap-1 text-sm" htmlFor="gr-to">
              Hasta
              <Input id="gr-to" type="date" name="hasta" defaultValue={to} max={end} />
            </label>
          </div>
          <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-md border px-4 text-sm font-medium">
            Ver periodo propio
          </button>
        </form>
      </fieldset>

      {groups.map((g) => {
        const on = g.items.filter((i) => sel.includes(i.id)).length;
        const body = <div className="grid">{g.items.map(check)}</div>;
        return g.fold ? (
          <details key={g.id} className="rounded-lg border px-3 text-sm" data-testid={`grupo-${g.id}`}>
            <summary className="min-h-11 cursor-pointer py-3 font-medium">
              {g.label} ({g.items.length}
              {on ? `, ${on} elegidos` : ""})
            </summary>
            {g.items.length ? body : <p className="pb-3 text-muted-foreground">Sin datos en este periodo.</p>}
          </details>
        ) : (
          <fieldset key={g.id} className="grid" data-testid={`grupo-${g.id}`}>
            <legend className="mb-1 text-sm font-medium">{g.label}</legend>
            {body}
          </fieldset>
        );
      })}
      <p role="status" aria-live="polite" className="min-h-5 text-xs text-muted-foreground" data-testid="graficos-estado">
        {status}
      </p>
    </div>
  );
}
