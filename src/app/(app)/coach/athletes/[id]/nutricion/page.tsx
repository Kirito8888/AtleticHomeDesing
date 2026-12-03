import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { MEAL_LABEL } from "@/components/nutrition/meals";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { pageUser } from "@/lib/auth/page";
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { formatDate, formatInt } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/nutrition/nutrient-goals";
import { CORE_NUTRIENTS, formatNutrient } from "@/lib/nutrition/nutrients";
import { AllergyBanner } from "@/components/nutrition/allergy-banner";
import { ProNotes } from "@/components/nutrition/pro-notes";
import { proAllergies } from "@/lib/nutrition/allergy-pro";
import { listProNotes } from "@/lib/nutrition/pro-notes-service";
import { isoDayOr, proClientName, proNutritionDay, proNutritionReport } from "@/lib/nutrition/pro-view";

export const metadata = { title: "Nutrición de la clienta · Atlenza" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * v3.6 NC12 · Nutrición de una clienta para su profesional (solo lectura): diario, objetivos e informe.
 * Sin vínculo (u otro club) → 404; con vínculo sin el ámbito NUTRITION o sin su consentimiento → aviso. Nunca salud cifrada.
 */
export default async function ProNutritionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await pageUser();
  if (user.role !== "COACH" && user.role !== "ADMIN") redirect("/");
  const { id } = await params;
  const sp = await searchParams;
  const day = isoDayOr(one(sp.fecha));
  let data;
  try {
    const name = await proClientName(user, id);
    const [d, r] = await Promise.all([proNutritionDay(user, id, day), proNutritionReport(user, id, one(sp.from), one(sp.to))]);
    const [allergies, notes] = await Promise.all([proAllergies(user, id), listProNotes(user, id)]);
    data = { name, d, r, allergies, notes: notes.map((n) => ({ id: n.id, text: n.text, updatedAt: n.updatedAt.toISOString() })) };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    if (e instanceof ApiError && e.status === 403) {
      return (
        <>
          <BackLink />
          <h1 className="text-2xl font-bold tracking-tight">Nutrición</h1>
          <p className="mt-2 text-sm text-muted-foreground" data-testid="pro-no-access">
            Esta persona no te ha dado acceso a su nutrición. Solo ella puede activarlo, en Ajustes del vínculo o del club.
          </p>
        </>
      );
    }
    throw e;
  }
  const { name, d, r, allergies, notes } = data;
  const prev = toIsoDay(addDays(dateOnly(day), -1));
  const next = toIsoDay(addDays(dateOnly(day), 1));
  const meals = Object.keys(MEAL_LABEL) as Array<keyof typeof MEAL_LABEL>;
  const shown = r.rows.filter((x) => x.avg != null || CORE_NUTRIENTS.includes(x.key));
  return (
    <>
      <BackLink />
      <header className="mb-4">
        <h1 className="text-2xl font-bold tracking-tight">Nutrición de {name}</h1>
        <p className="text-sm text-muted-foreground">Solo lectura. Nunca se muestran peso, composición corporal, ciclo, ayuno ni datos de salud, salvo las alergias que la clienta decida compartir contigo.</p>
      </header>
      <AllergyBanner allergies={allergies} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-3 py-4" data-testid="pro-diary">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Diario · {formatDate(day, { weekday: "long", day: "numeric", month: "long" })}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            <nav aria-label="Cambiar de día" className="flex flex-wrap gap-2">
              <Link href={`?fecha=${prev}`} className="inline-flex min-h-11 items-center rounded-md border px-3">← Día anterior</Link>
              <Link href={`?fecha=${next}`} className="inline-flex min-h-11 items-center rounded-md border px-3">Día siguiente →</Link>
            </nav>
            <p data-testid="pro-totals" className="tabular-nums">
              Total: <strong>{formatInt(d.totals.kcal ?? 0)} kcal</strong> · P {d.totals.proteinG} g · H {d.totals.carbsG} g · G {d.totals.fatG} g
            </p>
            {d.goal ? (
              <p data-testid="pro-goal" className="tabular-nums">
                Objetivo ({d.goalLabel || "general"}): {formatInt(d.goal.kcal)} kcal · P {d.goal.proteinG} g · H {d.goal.carbsG} g · G {d.goal.fatG} g
              </p>
            ) : (
              <p data-testid="pro-goal" className="text-muted-foreground">
                {d.goalHidden ? "Su objetivo de este día se calcula con datos que solo ve ella (peso o composición corporal)." : "Sin objetivo para este día."}
              </p>
            )}
            {d.entries.length ? (
              meals
                .filter((m) => d.entries.some((e) => e.meal === m))
                .map((m) => (
                  <section key={m} aria-label={MEAL_LABEL[m]} className="grid gap-1">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{MEAL_LABEL[m]}</h2>
                    <ul className="grid gap-1">
                      {d.entries
                        .filter((e) => e.meal === m)
                        .map((e) => (
                          <li key={e.id} className="flex justify-between gap-2 rounded-md border px-2 py-1.5" data-testid="pro-entry">
                            <span className="min-w-0 truncate">
                              {e.time ? `${e.time} · ` : ""}
                              {e.name} <span className="text-xs text-muted-foreground">{e.grams} g</span>
                            </span>
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {e.kcal} kcal · P {e.proteinG} · H {e.carbsG} · G {e.fatG}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </section>
                ))
            ) : (
              <p className="text-muted-foreground">Nada anotado este día.</p>
            )}
          </CardContent>
        </Card>
        <Card className="gap-3 py-4" data-testid="pro-report">
          <CardHeader className="px-4">
            <CardTitle className="text-base">
              Informe · {formatDate(r.from, { day: "numeric", month: "short" })} – {formatDate(r.to, { day: "numeric", month: "short", year: "numeric" })}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            <form method="get" className="grid grid-cols-2 gap-3" aria-label="Periodo del informe">
              <input type="hidden" name="fecha" value={day} />
              <label className="grid gap-1" htmlFor="pro-from">
                Desde
                <Input id="pro-from" type="date" name="from" defaultValue={r.from} />
              </label>
              <label className="grid gap-1" htmlFor="pro-to">
                Hasta
                <Input id="pro-to" type="date" name="to" defaultValue={r.to} />
              </label>
              <button type="submit" className="col-span-2 inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
                Ver periodo
              </button>
            </form>
            <p data-testid="pro-report-days">
              Días con registro: <strong>{r.logged.length} de {r.days}</strong>
              {r.missing.length ? <span className="text-muted-foreground"> · sin registro (no cuentan): {r.missing.length <= 14 ? r.missingRanges.join(" · ") : `${r.missing.length} días`}</span> : null}
            </p>
            {r.avg ? (
              <>
                <p>
                  Media diaria: <strong>{formatInt(r.avg.kcal)} kcal</strong> · proteínas {formatNutrient(r.avg.proteinG, "g")} · hidratos {formatNutrient(r.avg.carbsG, "g")} · grasas {formatNutrient(r.avg.fatG, "g")}
                </p>
                <ul className="grid gap-1" aria-label="Nutrientes frente a sus objetivos">
                  {shown.map((x) => (
                    <li key={x.key} className="flex justify-between gap-2" data-testid={`pro-rep-${x.key}`}>
                      <span>
                        {x.label}
                        {x.min != null || x.max != null ? (
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            ({[x.min != null ? `mín. ${formatNutrient(x.min, x.unit)}` : null, x.max != null ? `máx. ${formatNutrient(x.max, x.unit)}` : null].filter(Boolean).join(" · ")})
                          </span>
                        ) : null}
                      </span>
                      <span className="tabular-nums">
                        {x.avg == null ? <span className="text-muted-foreground">sin datos</span> : formatNutrient(x.avg, x.unit)}
                        {x.status !== "none" && x.avg != null ? <strong> · {STATUS_LABEL[x.status]}</strong> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-muted-foreground">No hay nada anotado en este periodo.</p>
            )}
          </CardContent>
        </Card>
      </div>
      <ProNotes clientId={id} initial={notes} />
    </>
  );
}

function BackLink() {
  return (
    <p className="mb-2 text-sm">
      <Link href="/coach" className="inline-flex min-h-11 items-center underline underline-offset-2">
        ← Mis atletas
      </Link>
    </p>
  );
}
