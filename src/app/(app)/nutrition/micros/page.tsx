import Link from "next/link";

import { DeleteOwnFood, NutrientGoalsForm, OwnFoodWithLabel } from "@/components/nutrition/micros-forms";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { pageUser } from "@/lib/auth/page";
import { MICRO_SOURCE } from "@/lib/nutrition/micros";
import { defaultGoals, STATUS_LABEL } from "@/lib/nutrition/nutrient-goals";
import { CORE_NUTRIENTS, formatNutrient, NUTRIENT_GROUPS } from "@/lib/nutrition/nutrients";
import { microsOverview } from "@/lib/nutrition/micros-service";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Micronutrientes · Atlenza" };

/** v1.10 · Micronutrientes de la última semana, objetivos y alimentos propios. */
export default async function MicrosPage() {
  const user = await pageUser();
  const [o, own] = await Promise.all([microsOverview(user.id), prisma.foodProduct.findMany({ where: { ownerId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true, brand: true, kcalPer100g: true } })]);
  const defaults = defaultGoals(o.sex);
  const missing = o.rows.filter((r) => r.avg == null && !CORE_NUTRIENTS.includes(r.key));
  return (
    <>
      <PageHeader title="Micronutrientes" description="Media diaria de los últimos 7 días con algo anotado, frente a tus objetivos. Cada alimento trae solo los nutrientes de su fuente; lo que falta sale como «sin datos», nunca como 0. Orientativo: no sustituye a un análisis ni a tu nutricionista." />
      <div className="grid gap-4">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Última semana</CardTitle>
            <Link href="/nutrition/informe" className="flex min-h-11 items-center text-sm underline underline-offset-2">
              Informe completo e historial
            </Link>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            {o.entries === 0 ? <p className="text-muted-foreground">Aún no has anotado comidas esta semana.</p> : null}
            {NUTRIENT_GROUPS.map((g) => {
              const rows = o.rows.filter((r) => r.group === g.id && (r.avg != null || CORE_NUTRIENTS.includes(r.key)));
              if (!rows.length) return null;
              return (
                <section key={g.id} className="grid gap-3" aria-label={g.label}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</h3>
                  {rows.map((r) => (
                    <div key={r.key} className="grid gap-1" data-testid={`nutrient-${r.key}`}>
                      <div className="flex justify-between gap-2">
                        <span>{r.label}</span>
                        {r.avg == null ? (
                          <span className="text-muted-foreground">sin datos</span>
                        ) : (
                          <span className="tabular-nums">
                            <span className="font-semibold">{formatNutrient(r.avg, r.unit)}</span>
                            {r.min != null || r.max != null ? (
                              <span className="text-muted-foreground">
                                {" "}
                                · {[r.min != null ? `mín. ${formatNutrient(r.min, r.unit)}` : null, r.max != null ? `máx. ${formatNutrient(r.max, r.unit)}` : null].filter(Boolean).join(" · ")}
                                {r.status !== "none" ? ` · ${STATUS_LABEL[r.status]}` : ""}
                              </span>
                            ) : null}
                          </span>
                        )}
                      </div>
                      {r.avg != null && r.target ? <Progress value={Math.min(100, r.pct ?? 0)} aria-label={r.label} /> : null}
                      {r.avg != null && r.coverage < 60 ? <p className="text-xs text-muted-foreground">Solo el {r.coverage} % de lo anotado trae este dato: la media se queda corta.</p> : null}
                    </div>
                  ))}
                </section>
              );
            })}
            {missing.length ? (
              <details data-testid="nutrients-missing" className="rounded-md border px-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm">Sin datos esta semana ({missing.length})</summary>
                <p className="pb-3 text-xs text-muted-foreground">{missing.map((r) => r.label).join(" · ")}. Lo que no trae ningún alimento anotado no se cuenta como 0.</p>
              </details>
            ) : null}
          </CardContent>
        </Card>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Mis objetivos</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 px-4 text-sm">
            <p className="text-xs text-muted-foreground">Mínimo = conviene llegar; máximo = conviene no pasarse. Vacío = referencia general para adultos ({MICRO_SOURCE}){o.sex ? "" : "; sin sexo en el perfil se usa la de mujer adulta"}. Si tienes indicaciones de tu médica o nutricionista, ponlas aquí.</p>
            <NutrientGoalsForm goals={o.custom} defaults={defaults} />
          </CardContent>
        </Card>
        <Card id="propios" className="scroll-mt-20 gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Mis alimentos</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 px-4 text-sm">
            {own.length ? (
              <ul className="grid gap-1" aria-label="Mis alimentos">
                {own.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
                    <span className="min-w-0 truncate">
                      {f.name}
                      {f.brand ? <span className="text-muted-foreground"> · {f.brand}</span> : null}
                      <span className="text-muted-foreground"> · {f.kcalPer100g ?? "—"} kcal/100 g</span>
                    </span>
                    <DeleteOwnFood id={f.id} name={f.name} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">Lo que no esté en el catálogo, añádelo aquí con los valores de la etiqueta.</p>
            )}
            <OwnFoodWithLabel />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
