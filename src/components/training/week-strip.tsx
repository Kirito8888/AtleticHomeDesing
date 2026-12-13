import Link from "next/link";

import { THROW_KIND_LABEL, THROW_KINDS, type ThrowKind } from "@/lib/training/throw-count";
import type { WeekDay } from "@/lib/training/week";
import { cn } from "@/lib/utils";

const STATE: Record<WeekDay["state"], { icon: string; text: string; cls: string }> = {
  done: { icon: "✓", text: "hecho", cls: "border-primary bg-primary text-primary-foreground" },
  pending: { icon: "•", text: "pendiente", cls: "border-primary/60" },
  missed: { icon: "!", text: "sin registrar", cls: "border-amber-500 text-amber-700 dark:text-amber-400" },
  skipped: { icon: "–", text: "saltado", cls: "text-muted-foreground" },
  rest: { icon: "", text: "descanso", cls: "text-muted-foreground" },
};

/** Semana L–D: estado de cada día y lanzamientos frente al tope. */
type ThrowWeek = { week: string; throws: number; byKind: Record<ThrowKind, number> };

/** «Completo 12 · Calentamiento 10 (no cuenta)»: solo los tipos con algo. */
function kindsLine(byKind: Record<ThrowKind, number>, counted: ThrowKind[] | null) {
  return THROW_KINDS.filter((k) => byKind[k] > 0)
    .map((k) => `${THROW_KIND_LABEL[k]} ${byKind[k]}${counted && !counted.includes(k) ? " (no cuenta)" : ""}`)
    .join(" · ");
}

export function WeekStrip({
  days,
  today,
  throws,
  cap,
  metric,
  weeks,
  counted = null,
}: {
  days: WeekDay[];
  today: string;
  throws: number;
  cap: number | null;
  /** v2.1 · línea propia de la disciplina (carreras, saltos); sustituye a la de lanzamientos. */
  metric?: string | null;
  /** v3.7 AT3 · semanas (lunes-domingo) con el desglose por tipo; la última es la actual. */
  weeks?: ThrowWeek[];
  /** Tipos que cuentan («qué cuenta» de la usuaria); null = sin configurar (todo cuenta, sin topes de AT3). */
  counted?: ThrowKind[] | null;
}) {
  const current = weeks?.at(-1);
  return (
    <section aria-label="Esta semana" className="mb-4 grid gap-2">
      <ol className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const st = STATE[d.state];
          return (
            <li key={d.date}>
              <Link
                href={`/planning?month=${d.date.slice(0, 7)}&day=${d.date}#dia`}
                aria-label={`${d.label} ${d.date.slice(8)}: ${st.text}`}
                className={cn("grid min-h-11 place-items-center rounded-md border py-1.5 text-xs", st.cls, d.date === today && "ring-2 ring-ring ring-offset-1")}
              >
                <span className="font-medium">{d.label}</span>
                <span className="h-4 tabular-nums">{st.icon}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      {metric !== undefined ? (
        metric ? <p className="text-xs text-muted-foreground tabular-nums">{metric}</p> : null
      ) : throws > 0 || cap != null ? (
        <p className={cn("text-xs text-muted-foreground tabular-nums", cap != null && throws > cap && "font-medium text-destructive")}>
          Lanzamientos esta semana: {throws}
          {cap != null ? ` de ${cap} (tope)` : " · sin tope"}
        </p>
      ) : null}
      {metric === undefined && current && weeks!.some((w) => Object.values(w.byKind).some((n) => n > 0)) ? (
        <details className="text-xs text-muted-foreground" data-testid="throw-weeks">
          <summary className="min-h-11 cursor-pointer py-3">
            Por tipo: {kindsLine(current.byKind, counted) || "nada esta semana"}
            {counted ? null : " · todo cuenta (configura qué cuenta en Mis reglas)"}
          </summary>
          <div className="overflow-x-auto">
          <table className="w-full tabular-nums">
            <caption className="sr-only">Lanzamientos por semana y tipo</caption>
            <thead>
              <tr>
                <th scope="col" className="text-left font-medium">
                  Semana
                </th>
                <th scope="col" className="text-right font-medium">
                  Cuentan
                </th>
                {THROW_KINDS.map((k) => (
                  <th key={k} scope="col" className="text-right font-medium">
                    {THROW_KIND_LABEL[k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks!.map((w) => (
                <tr key={w.week}>
                  <th scope="row" className="text-left font-normal">
                    {w.week.slice(8)}/{w.week.slice(5, 7)}
                  </th>
                  <td className="text-right">{w.throws}</td>
                  {THROW_KINDS.map((k) => (
                    <td key={k} className="text-right">
                      {w.byKind[k]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}
