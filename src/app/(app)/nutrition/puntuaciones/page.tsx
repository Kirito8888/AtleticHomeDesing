import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { formatNutrient, NUTRIENT_SOURCE } from "@/lib/nutrition/nutrients";
import { nutritionScores, SCORE_DAYS } from "@/lib/nutrition/scores-service";

export const metadata = { title: "Puntuaciones de nutrición · Atlenza" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pct = (n: number | null) => (n == null ? "sin datos" : `${Math.round(n * 100)} %`);

/** v3.4 NC6 · Puntuaciones deterministas de la dieta con su fórmula y sugerencias para hoy. Solo de la dueña, sin IA. */
export default async function ScoresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await pageUser();
  const sp = await searchParams;
  const d = await nutritionScores(user.id, one(sp.dias));
  const periodLabel = (n: number) => (n === 1 ? "Hoy" : `${n} días`);
  return (
    <>
      <PageHeader title="Puntuaciones" description="Cuánto cubre tu dieta de lo que conviene, de 0 a 100. Cada una explica su fórmula. Solo cuenta lo que comes y el sexo de tu perfil; orientativo, no sustituye a tu médica o nutricionista." />
      <div className="grid gap-4">
        <Card className="gap-3 py-4">
          <CardContent className="grid gap-3 px-4 text-sm">
            <nav aria-label="Periodo" className="flex flex-wrap gap-2">
              {SCORE_DAYS.map((n) => (
                <Link key={n} href={`/nutrition/puntuaciones?dias=${n}`} aria-current={d.days === n ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-md border px-3 text-sm ${d.days === n ? "bg-primary text-primary-foreground" : ""}`}>
                  {periodLabel(n)}
                </Link>
              ))}
            </nav>
            <p data-testid="scores-days" className="text-muted-foreground">
              Días con registro: <strong>{d.report.logged.length} de {d.report.days}</strong>. Los días sin nada anotado no cuentan en la media.
              {d.sex ? "" : " Sin sexo en tu perfil se usan los objetivos y la puntuación de mujer adulta."} Referencia: {NUTRIENT_SOURCE}.{" "}
              <Link href="/nutrition/micros" className="underline underline-offset-2">Cambiar objetivos</Link>
            </p>
          </CardContent>
        </Card>

        {d.scores.map((s) => (
          <Card key={s.id} className="gap-3 py-4" data-testid={`score-${s.id}`}>
            <CardHeader className="px-4">
              <CardTitle className="flex items-baseline justify-between gap-2 text-base">
                <span>{s.title}</span>
                {s.value == null ? <span className="text-sm font-normal text-muted-foreground" data-testid={`score-${s.id}-value`}>Aún sin datos suficientes</span> : <span className="text-2xl font-semibold tabular-nums" data-testid={`score-${s.id}-value`}>{s.value}</span>}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 px-4 text-sm">
              <p className="text-xs text-muted-foreground" data-testid={`score-${s.id}-basis`}>
                Calculada con {s.known} de {s.total} nutrientes{s.value == null ? ` (hacen falta al menos 3 con datos)` : ""}.
                {s.missing.length ? ` Sin datos (no cuentan): ${s.missing.join(", ")}.` : ""}
              </p>
              <details className="rounded-md border px-3" data-testid={`score-${s.id}-formula`}>
                <summary className="flex min-h-11 cursor-pointer items-center text-sm">Cómo se calcula</summary>
                <div className="grid gap-2 pb-3">
                  <ul className="list-disc pl-5 text-xs text-muted-foreground">
                    {s.formula.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  <table className="w-full text-left text-xs">
                    <caption className="pb-1 text-left text-muted-foreground">Parte de cada nutriente (1 = cubierto)</caption>
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th scope="col" className="py-1 pr-2 font-medium">Nutriente</th>
                        <th scope="col" className="py-1 pr-2 text-right font-medium">Media</th>
                        <th scope="col" className="py-1 pr-2 text-right font-medium">Objetivo</th>
                        <th scope="col" className="py-1 text-right font-medium">Parte</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.parts.map((p) => (
                        <tr key={p.key} className="border-b last:border-b-0">
                          <th scope="row" className="py-1 pr-2 font-normal">{p.label}</th>
                          <td className="py-1 pr-2 text-right tabular-nums">{p.value == null ? "sin datos" : p.unit === "% kcal" ? `${String(p.value).replace(".", ",")} % kcal` : formatNutrient(p.value, p.unit as "g" | "mg" | "µg")}</td>
                          <td className="py-1 pr-2 text-right tabular-nums">{p.ref}</td>
                          <td className="py-1 text-right tabular-nums">{p.sub == null ? "—" : pct(p.sub)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </CardContent>
          </Card>
        ))}

        <Card className="gap-3 py-4" data-testid="suggestions">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Para cubrir lo que falta hoy</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            {d.eatenToday === 0 ? (
              <p className="text-muted-foreground">Hoy no hay nada anotado: no se puede saber qué te falta.</p>
            ) : d.suggestions.length === 0 ? (
              <p className="text-muted-foreground" data-testid="suggestions-none">Con lo anotado hoy no hay ningún nutriente con dato por debajo de su mínimo.</p>
            ) : (
              d.suggestions.map(({ gap, items }) => (
                <section key={gap.key} className="grid gap-1" data-testid={`sug-${gap.key}`} aria-label={gap.label}>
                  <h3 className="font-medium">
                    {gap.label}: te faltan {formatNutrient(gap.missing, gap.unit)} <span className="font-normal text-muted-foreground">(llevas {formatNutrient(gap.eaten, gap.unit)} de {formatNutrient(gap.min, gap.unit)})</span>
                  </h3>
                  {items.length ? (
                    <ul className="grid gap-1">
                      {items.map((i) => (
                        <li key={i.foodId} data-testid={`sug-${gap.key}-item`}>
                          {i.origin === "recent" ? "Reciente · " : "Catálogo · "}
                          <strong>{i.name}</strong>: {i.grams} g ({i.origin === "recent" ? "tu cantidad habitual" : "una ración"}) aportan {formatNutrient(i.amount, gap.unit)}, el {i.coversPct} % de lo que falta.
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">No hay ningún alimento con este dato.</p>
                  )}
                  <Link href={`/nutrition/ricos-en?n=${gap.key}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">
                    Ver alimentos ricos en {gap.label}
                  </Link>
                </section>
              ))
            )}
            {d.noDataToday.length && d.eatenToday ? <p className="text-xs text-muted-foreground">Sin datos hoy (no se sugiere nada): {d.noDataToday.join(", ")}.</p> : null}
            <p className="text-xs text-muted-foreground">Son ideas de solo lectura: no se añade nada a tu diario.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
