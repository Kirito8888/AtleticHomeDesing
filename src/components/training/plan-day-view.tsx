import { BarbellLoad, BarbellLoads, ExampleNote } from "@/components/training/plates-panel";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlanBlock, PlanRow } from "@/lib/planning/plan-import/types";
import type { PlateSet } from "@/lib/training/plates";
import { citationsFor, doiUrl } from "@/lib/training/prescription";
import { cn } from "@/lib/utils";

const empty = (s: string) => !s || s === "-";

function Exercise({ row, set }: { row: PlanRow; set?: PlateSet | null }) {
  // `undefined`: esta pantalla no dibuja barras (otra persona mira el plan)
  const bar = set === undefined ? [] : (row.bar ?? []);
  if (row.ramp) {
    // Series de aproximación: discretas, no cuentan.
    return (
      <li className="rounded-md border border-dashed px-3 py-1.5 text-xs text-muted-foreground">
        ↳ Rampa · {row.sets}
        {empty(row.load) ? "" : ` · ${row.load}`}
        {row.kg ? ` (${row.kg})` : ""}
        {empty(row.rest) ? "" : ` · desc. ${row.rest}`}
        {bar.length ? (
          <div className="mt-2">
            <BarbellLoads items={bar.map((kg) => ({ kg }))} set={set!} />
          </div>
        ) : null}
      </li>
    );
  }
  const facts: Array<[string, string]> = [
    ["Series", row.sets],
    ["Carga", row.kg ? `${row.load} · ${row.kg}` : row.load],
    ["RIR", row.rir],
    ["Desc.", row.rest],
  ];
  return (
    <li className="rounded-md border p-3">
      <div className="font-medium">{row.exercise.replace(/\s*·\s*SERIE DE TEST/, "")}</div>
      {/SERIE DE TEST/.test(row.exercise) ? (
        <Badge variant="secondary" className="mt-1">
          Serie de test
        </Badge>
      ) : null}
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-4">
        {facts
          .filter(([, v]) => !empty(v))
          .map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-2xs text-muted-foreground">{k}</dt>
              <dd className={cn("font-semibold tabular-nums", k === "Series" && "text-base")}>{v}</dd>
            </div>
          ))}
      </dl>
      {bar.length ? <div className="mt-3">{bar.length === 1 ? <BarbellLoad weightKg={bar[0]} set={set!} /> : <BarbellLoads items={bar.map((kg) => ({ kg }))} set={set!} />}</div> : null}
      {row.basis ? <Basis basis={row.basis} /> : null}
      {row.how ? (
        <details className="mt-2 text-sm">
          <summary className="min-h-11 cursor-pointer py-3 text-xs text-muted-foreground">Cómo lo hago</summary>
          <p className="mt-1 text-muted-foreground">{row.how}</p>
        </details>
      ) : null}
    </li>
  );
}

/** Justificación científica de la dosis, plegada: texto y citas con enlace público al DOI. */
function Basis({ basis }: { basis: NonNullable<PlanRow["basis"]> }) {
  const cites = citationsFor(basis.refs);
  return (
    <details className="mt-2 text-sm">
      <summary className="min-h-11 cursor-pointer py-3 text-xs text-muted-foreground">
        Por qué estas series{cites.length ? ` · ${cites.length} ${cites.length === 1 ? "referencia" : "referencias"}` : ""}
      </summary>
      <p className="mt-1 break-words text-muted-foreground">{basis.why}</p>
      {cites.length ? (
        <ul className="mt-2 grid gap-2" aria-label="Referencias">
          {cites.map((c) => (
            <li key={c.id} className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {c.authors} ({c.year}). {c.title}. <em>{c.journal}</em>.{" "}
              <a href={doiUrl(c)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-foreground underline">
                doi:{c.doi}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </details>
  );
}

/**
 * El día del plan importado, legible en el móvil: apartados de texto, una
 * tarjeta por ejercicio (series, carga y RIR a la vista) y «Por qué» plegado.
 */
export function PlanDayView({ blocks, heading, plates }: { /** Mis discos (`null`: de ejemplo). Sin pasarlo no hay barras. */ plates?: PlateSet | null; blocks: PlanBlock[]; heading?: React.ReactNode }) {
  return (
    <Card className="mb-4 gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-base">Plan del día</CardTitle>
        {heading ? <div className="text-xs text-muted-foreground">{heading}</div> : null}
      </CardHeader>
      <CardContent className="grid gap-3 px-4">
        {plates === null && blocks.some((b) => b.kind === "table" && b.rows.some((r) => r.bar)) ? <ExampleNote /> : null}
        {blocks.map((b, i) =>
          b.kind === "table" ? (
            <ul key={i} className="grid gap-2 lg:grid-cols-2" aria-label="Ejercicios">
              {b.rows.map((r, j) => (
                <Exercise key={j} row={r} set={plates} />
              ))}
            </ul>
          ) : b.kind === "why" ? (
            <details key={i} className="rounded-md bg-muted/50 p-3 text-sm">
              <summary className="min-h-11 cursor-pointer py-3 font-medium">Por qué</summary>
              <p className="mt-1 text-muted-foreground">{b.text}</p>
            </details>
          ) : (
            <div key={i} className="text-sm">
              {b.title ? <h3 className="font-medium">{b.title}</h3> : null}
              {b.text ? <p className="text-muted-foreground">{b.text}</p> : null}
            </div>
          ),
        )}
      </CardContent>
    </Card>
  );
}
