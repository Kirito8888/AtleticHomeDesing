import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { BodyForm } from "@/components/recovery/body-form";
import { ProgressPhotos } from "@/components/recovery/progress-photos";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { today, toIsoDay } from "@/lib/dates";
import { formatDate, formatNum } from "@/lib/format";
import { GIRTHS, measureChanges, skinfoldSum, sundayOf, trendGirths, weeklyTrend } from "@/lib/recovery/body-measures";
import { listMeasures, listProgressPhotos, progressPhotoLimitsFor } from "@/lib/recovery/body-measures-service";
import { dataKeyConfigured } from "@/lib/security/data-key";

export const metadata = { title: "Domingo · Atlenza" };

const WEEKS = 12;
const cell = (v: number | null, unit: string) => (v == null ? <span aria-label="sin dato">—</span> : `${formatNum(v, 1)} ${unit}`);

/**
 * v3.8 AT7a · Vista del domingo: perímetros, suma de pliegues, fotos de progreso y tendencia semanal. Todo cifrado y
 * solo de la dueña. Sin dato = «—» (null), nunca 0. El ISAK va aparte (Composición corporal) y aquí no se mezcla.
 */
export default async function DomingoPage() {
  const user = await pageUser();
  const day = toIsoDay(today());
  const sunday = sundayOf(day);
  if (!dataKeyConfigured()) {
    return (
      <>
        <PageHeader title="Domingo" description="Medidas y fotos de progreso." />
        <p className="text-sm text-muted-foreground">Falta la clave de cifrado del servidor: sin ella no se guardan medidas ni fotos.</p>
      </>
    );
  }
  const [rows, photos, limits] = await Promise.all([listMeasures(user.id), listProgressPhotos(user.id), progressPhotoLimitsFor(user.id)]);
  const trend = weeklyTrend(rows, day, WEEKS);
  const girths = trendGirths(trend);
  const hasSum = trend.some((w) => w.skinfoldSum != null);
  const shown = trend.filter((w) => w.skinfoldSum != null || girths.some((k) => w.girths[k] != null)).length;
  const c = measureChanges(rows);
  return (
    <>
      <PageHeader title="Domingo" description="Perímetros, pliegues y fotos de progreso, cifrados: solo los ves tú (tu entrenadora no tiene acceso). El ISAK sigue en Composición corporal." />
      <p className="mb-3 text-sm text-muted-foreground">
        ¿Quieres que un cambio de cintura, pliegues o peso proponga un ajuste de kcal? Es opcional: lo defines tú en <Link href="/settings/reglas" className="underline">Mis reglas</Link> y se aplica en <Link href="/nutrition/gasto" className="underline">Gasto energético</Link> solo si aceptas.
      </p>
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <div className="grid h-fit gap-4">
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">Nueva toma</CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <BodyForm today={day} />
            </CardContent>
          </Card>
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">Fotos de progreso</CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <ProgressPhotos day={day} sunday={sunday} photos={photos} limits={{ maxMb: limits.maxMb, perSunday: limits.perSunday }} />
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Tendencia</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 px-4 text-sm">
            <p data-testid="trend-summary">
              {shown
                ? `Últimas ${WEEKS} semanas: ${shown} con medidas. Las semanas sin toma salen con «—» (sin dato), nunca como 0.`
                : "Aún no hay medidas. Tómalas siempre en las mismas condiciones (mañana, mismo lado, misma persona)."}
              {c.skinfoldSum ? ` Suma de 6 pliegues: ${formatNum(c.skinfoldSum.to.v, 1)} mm (${c.skinfoldSum.diff > 0 ? "+" : ""}${formatNum(c.skinfoldSum.diff, 1)} desde el ${formatDate(c.skinfoldSum.from.date)}).` : ""}
              {c.girths.map((x) => ` ${x.label}: ${formatNum(x.to.v, 1)} cm (${x.diff > 0 ? "+" : ""}${formatNum(x.diff, 1)}).`).join("")}
            </p>
            {shown ? (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla de tendencia por semanas">
                <table className="w-full text-xs tabular-nums" data-testid="trend-table">
                  <caption className="sr-only">Medidas por semana (domingo); «—» = sin dato</caption>
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th scope="col" className="py-1 pr-2 font-medium">Domingo</th>
                      {hasSum ? (
                        <th scope="col" className="py-1 pr-2 font-medium">
                          Suma pliegues
                        </th>
                      ) : null}
                      {girths.map((k) => (
                        <th key={k} scope="col" className="py-1 pr-2 font-medium">
                          {GIRTHS[k]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...trend].reverse().map((w) => (
                      <tr key={w.sunday} className="border-t">
                        <th scope="row" className="py-1 pr-2 text-left font-normal whitespace-nowrap">
                          {formatDate(w.sunday, { day: "numeric", month: "short" })}
                        </th>
                        {hasSum ? <td className="py-1 pr-2 whitespace-nowrap">{cell(w.skinfoldSum, "mm")}</td> : null}
                        {girths.map((k) => (
                          <td key={k} className="py-1 pr-2 whitespace-nowrap">
                            {cell(w.girths[k], "cm")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {rows.length ? (
              <ul className="grid gap-0.5 border-t pt-2 text-xs text-muted-foreground" aria-label="Últimas tomas">
                {rows.slice(0, 10).map((r) => (
                  <li key={r.id}>
                    {formatDate(r.date, { day: "numeric", month: "short", year: "numeric" })}: {Object.keys(r.girths).length} perímetros, {Object.keys(r.skinfolds).length} pliegues
                    {skinfoldSum(r.skinfolds) != null ? ` · suma ${formatNum(skinfoldSum(r.skinfolds)!, 1)} mm` : ""}
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
