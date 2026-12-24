"use client";

import { useState } from "react";
import { toast } from "sonner";

import { AllergenNote } from "@/components/nutrition/allergen-note";
import { MEAL_LABEL } from "@/components/nutrition/meals";
import { Button } from "@/components/ui/button";
import { useZoneRefresh } from "@/components/zone-refresh";
import { sendOrQueue } from "@/lib/offline/outbox";
import type { RecurringDraft } from "@/lib/nutrition/recurring-service";

/**
 * v3.5 NC7 · Borradores de los elementos recurrentes del día. NO cuentan en los totales hasta pulsar «Anotar»
 * (nada se escribe sin confirmar). «Hoy no» lo descarta para ese día.
 */
export function RecurringDrafts({ date, drafts }: { date: string; drafts: RecurringDraft[] }) {
  const refresh = useZoneRefresh();
  const [busy, setBusy] = useState<string | null>(null);
  if (!drafts.length) return null;
  const act = async (d: RecurringDraft, action: "log" | "skip") => {
    setBusy(d.id);
    try {
      const r = await sendOrQueue(`/api/nutrition/recurring/${d.id}/resolve`, { date, action }, `${action === "log" ? "Anotar" : "Omitir"}: ${d.name}`);
      toast.success(r === "queued" ? "Guardado sin conexión; se enviará al volver la red" : action === "log" ? "Anotado" : "Omitido por hoy");
      if (action === "log" && d.warning) toast.warning(`${d.name}: ${d.warning}`);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-label="Borradores recurrentes" className="mb-4 grid gap-2" data-testid="recurring-drafts">
      <h2 className="text-sm font-semibold">Borradores · no cuentan hasta que los anotes</h2>
      <ul className="grid gap-2">
        {drafts.map((d) => (
          <li key={d.id} data-testid="recurring-draft" className="grid gap-2 rounded-lg border border-dashed p-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-medium">{d.name}</div>
                <div className="text-xs text-muted-foreground">
                  {MEAL_LABEL[d.mealType]}
                  {d.time ? ` · ${d.time}` : ""} · {d.description}
                </div>
                <AllergenNote text={d.warning} />
              </div>
              <span className="shrink-0 tabular-nums text-muted-foreground">{d.kcal != null ? `≈ ${d.kcal} kcal` : "sin datos"}</span>
            </div>
            <div className="flex gap-2">
              <Button size="sm" className="min-h-11 flex-1" disabled={busy === d.id} onClick={() => act(d, "log")}>
                Anotar
              </Button>
              <Button size="sm" variant="outline" className="min-h-11 flex-1" disabled={busy === d.id} onClick={() => act(d, "skip")}>
                Hoy no
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
