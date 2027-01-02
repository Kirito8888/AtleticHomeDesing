import { GraficosPanels } from "@/components/charts/graficos-panels";
import { type PickerGroup, SeriesPicker } from "@/components/charts/series-picker";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { buildPanels, nutrientsWithData } from "@/lib/charts/build";
import { chartsData } from "@/lib/charts/charts-service";
import { biomarkerPanelId, chartRange, FIXED_PANELS, nutrientPanelId, panelNutrient, sanitizeRange, sanitizeSelection } from "@/lib/charts/series";
import { toIsoDay, today } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { glucoseUnitLabel, glucoseValue } from "@/lib/health/glucose";
import { nutrientDef } from "@/lib/nutrition/nutrients";
import { getPrefs } from "@/lib/rules/prefs-service";

export const metadata = { title: "Gráficos · Atlenza" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * v3.4 NC5 · Gráficos a tu medida: eliges series y periodo (se guardan en tus preferencias) y cada una sale en su panel
 * con su tabla equivalente. Solo de la dueña: lo cifrado (ISAK) únicamente se dibuja para ti y nunca va a la IA.
 */
export default async function GraficosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await pageUser();
  const sp = await searchParams;
  const prefs = await getPrefs(user.id);
  const end = toIsoDay(today());
  const preset = sanitizeRange(prefs.chartRange);
  const { from, to, custom } = chartRange(one(sp.desde), one(sp.hasta), end, preset);
  const data = await chartsData(user.id, from, to);
  const selected = sanitizeSelection(prefs.chartSeries);
  const panels = buildPanels(selected, { ...data, glucose: { label: glucoseUnitLabel(prefs.glucoseUnit), read: (mgdl) => glucoseValue(mgdl, prefs.glucoseUnit) } });

  const withData = new Set(nutrientsWithData(data.meals).map(nutrientPanelId));
  const nutrientItems = [...new Set([...withData, ...selected.filter((id) => panelNutrient(id))])]
    .map((id) => panelNutrient(id)!)
    .map((k) => ({ id: nutrientPanelId(k), label: `${nutrientDef(k).label} (${nutrientDef(k).unit})` }));
  const groups: PickerGroup[] = [
    { id: "nutricion", label: "Nutrición", items: FIXED_PANELS.filter((p) => p.group === "nutrition").map((p) => ({ id: p.id, label: p.label })) },
    { id: "nutrientes", label: "Nutrientes con datos", items: nutrientItems, fold: true },
    { id: "cuerpo", label: "Cuerpo", items: FIXED_PANELS.filter((p) => p.group === "body").map((p) => ({ id: p.id, label: p.label })) },
    ...(data.biomarkers?.length ? [{ id: "biometria", label: "Biometría propia (cifrada)", items: data.biomarkers.map((b) => ({ id: biomarkerPanelId(b.id), label: b.name })) }] : []),
    { id: "recuperacion", label: "Recuperación", items: FIXED_PANELS.filter((p) => p.group === "recovery").map((p) => ({ id: p.id, label: p.label })) },
  ];
  const fmt = (d: string) => formatDate(d, { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <PageHeader title="Gráficos" description="Elige qué ver y de cuándo. Cada magnitud va en su propio gráfico, con su tabla equivalente. Sin dato no se dibuja un 0. Lo cifrado (ISAK) solo se dibuja para ti." />
      <div className="grid gap-4">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Qué ver</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <SeriesPicker groups={groups} selected={selected} range={custom ? null : preset} from={from} to={to} end={end} />
          </CardContent>
        </Card>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">
              {fmt(from)} – {fmt(to)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            {panels.length ? <GraficosPanels panels={panels} /> : <p className="text-sm text-muted-foreground">Elige al menos una serie para ver su gráfico.</p>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
