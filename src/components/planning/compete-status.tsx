import Link from "next/link";

import { COMPETE_STATE_LABEL, type CompeteState } from "@/lib/planning/competition";
import type { CompetitionStatus } from "@/lib/planning/compete-service";

const TONE: Record<CompeteState, string> = {
  ok: "border-emerald-600/50 bg-emerald-600/5",
  "not-yet": "border-amber-500/60 bg-amber-500/5",
  missing: "border-border bg-muted/40",
};
const MARK: Record<CompeteState, string> = { ok: "✓", "not-yet": "✗", missing: "?" };

/**
 * v3.9 AT11 · Estado para competir («puedes / no todavía / falta dato») con el motivo de cada condición.
 * Nunca bloquea: solo avisa. Salud (art. 9): solo la dueña.
 */
export function CompeteStatusCard({ data, showTitle = true }: { data: CompetitionStatus; showTitle?: boolean }) {
  const { verdict } = data;
  return (
    <section
      role="status"
      aria-label="Condiciones para competir"
      data-testid="compete-status"
      data-state={verdict.state}
      className={`mb-4 grid gap-1.5 rounded-md border p-3 text-sm ${TONE[verdict.state]}`}
    >
      <p className="flex flex-wrap items-baseline gap-x-2">
        {showTitle ? (
          data.href ? (
            <Link href={data.href} className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline">
              {data.title}
            </Link>
          ) : (
            <span className="font-medium">{data.title}</span>
          )
        ) : null}
        {showTitle ? <span className="text-muted-foreground tabular-nums">{data.countdown}</span> : null}
        <strong className="ml-auto" data-testid="compete-state">
          {COMPETE_STATE_LABEL[verdict.state]}
        </strong>
      </p>
      <ul className="grid gap-1">
        {verdict.checks.map((c) => (
          <li key={c.key} data-testid="compete-check" data-state={c.state}>
            <span aria-hidden="true">{MARK[c.state]} </span>
            <span className="sr-only">{COMPETE_STATE_LABEL[c.state]}: </span>
            {c.title}: <span className="text-muted-foreground">{c.reason}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Solo es un aviso: no bloquea nada. Las condiciones se cambian en{" "}
        <Link href="/settings/reglas" className="underline underline-offset-2">
          Mis reglas
        </Link>
        .
      </p>
    </section>
  );
}
