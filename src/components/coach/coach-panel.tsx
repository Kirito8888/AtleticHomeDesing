import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { COMPETITION_DAYS, type PanelItem } from "@/lib/coach/panel";
import type { coachPanel } from "@/lib/coach/panel-service";
import { formatDate } from "@/lib/format";

/** Con más filas, el grupo sale plegado: el panel no puede empujar la lista de atletas fuera de la pantalla. */
const OPEN_MAX = 4;

function Group({ title, items, testId }: { title: string; items: PanelItem[]; testId: string }) {
  if (!items.length) return null;
  return (
    <details open={items.length <= OPEN_MAX} data-testid={testId} className="rounded-lg border px-3 text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">{title} ({items.length})</summary>
      <ul className="divide-y">
        {items.map((i) => (
          <li key={i.id}>
            <Link href={i.href} prefetch={false} className="flex min-h-11 items-center justify-between gap-2 py-1 hover:bg-accent/50">
              <span className="min-w-0">
                <span className="font-medium">{i.name}</span> <span className="text-muted-foreground">{i.text}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** v3.12 E8 · Lo que necesita atención en la cartera y el calendario conjunto de competiciones. */
export function CoachPanel({ panel }: { panel: Awaited<ReturnType<typeof coachPanel>> }) {
  const quiet = !panel.ending.length && !panel.noPlan.length && !panel.silent.length;
  return (
    <section aria-labelledby="coach-panel" data-testid="coach-panel" className="mb-4 grid gap-2">
      <h2 id="coach-panel" className="text-base font-semibold">Para revisar</h2>
      {quiet ? <p className="text-sm text-muted-foreground">Nada pendiente: todas tienen plan para más de 7 días.</p> : null}
      <Group title="El plan se acaba" items={panel.ending} testId="panel-ending" />
      <Group title="Sin plan activo" items={panel.noPlan} testId="panel-noplan" />
      <Group title="Sin registro reciente" items={panel.silent} testId="panel-silent" />
      {panel.competitions.length ? (
        <details open={panel.competitions.length <= OPEN_MAX} data-testid="panel-competitions" className="rounded-lg border px-3 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Competiciones en {COMPETITION_DAYS} días ({panel.competitions.length})</summary>
          <ul className="divide-y">
            {panel.competitions.map((c) => (
              <li key={`${c.date}-${c.title}`} className="flex min-h-11 flex-col justify-center py-1">
                <span>
                  <span className="tabular-nums">{formatDate(c.date, { weekday: "short", day: "numeric", month: "short" })}</span> · <span className="font-medium">{c.title}</span>
                </span>
                <span className="text-xs text-muted-foreground">{c.athletes.map((a) => a.name).join(", ")}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
