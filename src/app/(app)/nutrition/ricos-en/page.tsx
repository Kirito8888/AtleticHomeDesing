import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { formatNutrient, NUTRIENT_GROUPS, NUTRIENT_KEYS, nutrientDef } from "@/lib/nutrition/nutrients";
import { attribution, isLabSource, LAB_BADGE } from "@/lib/nutrition/reference/sources";
import { isNutrientKey, type RichPer, richIn } from "@/lib/nutrition/rich-in";

export const metadata = { title: "Alimentos ricos en… · Atlenza" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** v3.4 NC6 · «Alimentos ricos en X»: catálogo local y alimentos propios, por 100 g o por ración. Solo de la dueña. */
export default async function RichInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await pageUser();
  const sp = await searchParams;
  const n = one(sp.n);
  const key = isNutrientKey(n) ? n : "iron";
  const per: RichPer = one(sp.por) === "racion" ? "racion" : "100g";
  const def = nutrientDef(key);
  const foods = await richIn(user.id, key, per);
  const attributions = [...new Set(foods.filter((f) => isLabSource(f.source)).map((f) => f.source))].map((s) => attribution(s)).filter(Boolean);
  return (
    <>
      <PageHeader title="Alimentos ricos en…" description="Los alimentos del catálogo y los tuyos con más cantidad de un nutriente. Un alimento sin ese dato no aparece (no se da por 0). No se estima la absorción: los datos no traen oxalato ni fitato." />
      <div className="grid gap-4">
        <Card className="gap-3 py-4">
          <CardContent className="px-4 text-sm">
            <form method="get" action="/nutrition/ricos-en" className="grid gap-3" data-testid="rich-form">
              <label className="grid gap-1" htmlFor="rich-n">
                Nutriente
                <select id="rich-n" name="n" defaultValue={key} className="min-h-11 rounded-md border bg-background px-2">
                  {NUTRIENT_GROUPS.map((g) => (
                    <optgroup key={g.id} label={g.label}>
                      {NUTRIENT_KEYS.filter((k) => nutrientDef(k).group === g.id).map((k) => (
                        <option key={k} value={k}>{nutrientDef(k).label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="grid gap-1" htmlFor="rich-por">
                Cantidad
                <select id="rich-por" name="por" defaultValue={per} className="min-h-11 rounded-md border bg-background px-2">
                  <option value="100g">Por 100 g</option>
                  <option value="racion">Por ración (solo alimentos con ración)</option>
                </select>
              </label>
              <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
                Buscar
              </button>
            </form>
          </CardContent>
        </Card>

        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base" data-testid="rich-title">
              Ricos en {def.label} · {per === "racion" ? "por ración" : "por 100 g"}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-sm">
            {foods.length === 0 ? (
              <p className="text-muted-foreground" data-testid="rich-empty">Ningún alimento guardado trae este dato{per === "racion" ? " con tamaño de ración" : ""}.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left" data-testid="rich-table">
                  <caption className="pb-2 text-left text-xs text-muted-foreground">De más a menos {def.label} ({def.unit}); hasta 25 alimentos.</caption>
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th scope="col" className="py-1 pr-2 font-medium">Alimento</th>
                      <th scope="col" className="py-1 text-right font-medium">{per === "racion" ? "Por ración" : "Por 100 g"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {foods.map((f) => (
                      <tr key={f.id} className="border-b last:border-b-0" data-testid="rich-row">
                        <th scope="row" className="py-1.5 pr-2 font-normal">
                          {f.name}
                          <span className="block text-xs text-muted-foreground">
                            {f.own ? "Tuyo" : isLabSource(f.source) ? LAB_BADGE : (f.brand ?? "Catálogo")}
                            {per === "racion" && f.servingSizeG ? ` · ración de ${Math.round(f.servingSizeG)} g` : ""}
                            {per === "100g" && f.servingSizeG ? ` · ración ${Math.round(f.servingSizeG)} g: ${formatNutrient(f.perServing ?? 0, def.unit)}` : ""}
                          </span>
                        </th>
                        <td className="py-1.5 text-right font-semibold tabular-nums">{formatNutrient(per === "racion" ? (f.perServing ?? 0) : f.per100, def.unit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {attributions.length ? <p className="mt-3 text-xs text-muted-foreground">{attributions.join(" · ")}</p> : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
