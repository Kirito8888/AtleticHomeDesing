import Link from "next/link";

import { AvailabilityThresholds } from "@/components/nutrition/availability-thresholds";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { formatDate, formatInt, formatNum } from "@/lib/format";
import { FFM_APPROX_LABEL } from "@/lib/health/ffm";
import { availabilityFor } from "@/lib/nutrition/availability-service";

export const metadata = { title: "Disponibilidad energética · Atlenza" };

const STATUS = { optimal: "En el objetivo", reduced: "Reducida", low: "Baja" } as const;
const day = (iso: string) => formatDate(iso, { weekday: "short", day: "numeric", month: "short" });

/** NE3 · Disponibilidad energética (comido − kcal netas de las sesiones) ÷ masa libre de grasa. Solo de la dueña, sin IA. */
export default async function AvailabilityPage() {
  const user = await pageUser();
  const a = await availabilityFor(user.id);
  const r = a.result;
  return (
    <>
      <PageHeader
        title="Disponibilidad energética"
        description="Lo que te queda de energía para vivir tras entrenar, por kg de masa libre de grasa. Orientativo: no es un diagnóstico. Solo para ti: ni la entrenadora ni la IA lo ven."
      />
      <div className="grid gap-4">
        <Card className="gap-3 py-4" data-testid="ea-summary">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Últimos 7 días</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 px-4 text-sm">
            {r.ok ? (
              <>
                <p className="text-2xl font-semibold tabular-nums" data-testid="ea-mean">
                  {formatNum(r.mean, 1)} <span className="text-sm font-normal text-muted-foreground">kcal/kg MLG (media de los días con comida)</span>
                </p>
                <p data-testid="ea-status" role="status">
                  Estado: <strong>{STATUS[r.status]}</strong> · objetivo ≥ {r.target}, baja &lt; {r.low}.
                </p>
                <p className="text-muted-foreground" data-testid="ea-ffm">
                  Masa libre de grasa: {formatNum(r.ffmKg, 1)} kg · {r.ffmSource === "isak" ? "ISAK de los últimos 90 días" : FFM_APPROX_LABEL}
                  {r.approximate ? ". Con la báscula el margen es mayor: una medición ISAK lo afina." : "."}
                </p>
                {r.status === "low" ? (
                  <p className="text-muted-foreground">Si se mantiene así semanas, afecta a la energía, los huesos y el ciclo. Come más en los días de entreno y coméntalo con una nutricionista deportiva o tu médica.</p>
                ) : null}
              </>
            ) : (
              <p data-testid="ea-reason" role="status">
                {r.reason}
              </p>
            )}
            {a.warnings.map((w) => (
              <p key={w} className="text-xs text-muted-foreground">
                {w}
              </p>
            ))}
          </CardContent>
        </Card>

        <Card className="gap-3 py-4">
          <CardContent className="px-4">
            <table className="w-full text-sm tabular-nums" data-testid="ea-table">
              <caption className="pb-2 text-left text-muted-foreground">Por día: comido, ejercicio (kcal netas) y disponibilidad</caption>
              <thead>
                <tr className="text-left">
                  <th scope="col">Día</th>
                  <th scope="col" className="text-right">Comido</th>
                  <th scope="col" className="text-right">Ejercicio</th>
                  <th scope="col" className="text-right">kcal/kg</th>
                </tr>
              </thead>
              <tbody>
                {r.days.map((d) => (
                  <tr key={d.date} className="border-t">
                    <th scope="row" className="py-2 text-left font-normal">{day(d.date)}</th>
                    <td className="text-right">{d.intakeKcal != null && d.intakeKcal > 0 ? formatInt(d.intakeKcal) : "—"}</td>
                    <td className="text-right">{formatInt(d.exerciseKcal)}</td>
                    <td className="text-right" data-testid="ea-day">{d.ea != null ? formatNum(d.ea, 1) : "sin registro"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.missingDays.length ? (
              <p className="pt-2 text-xs text-muted-foreground" data-testid="ea-missing">
                Sin comida registrada (no cuentan en la media): {r.missingDays.map(day).join(", ")}.
              </p>
            ) : null}
            <p className="pt-2 text-xs text-muted-foreground">
              Fórmula: (kcal comidas − kcal netas de las sesiones hechas) ÷ masa libre de grasa. Las kcal del reloj se toman como activas; sin reloj se estiman con la FC o el MET. Es una estimación: por eso se da la media de varios días.
            </p>
          </CardContent>
        </Card>

        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Tus umbrales</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <AvailabilityThresholds initial={a.thresholds} />
            <p className="pt-2 text-xs text-muted-foreground">
              Por defecto 40 en hombres que entrenan y 45 en mujeres; sin sexo en tu perfil se usa el de mujeres. <Link href="/settings" className="underline underline-offset-2">Perfil</Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
