import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type AppleEnergyCompare, averageImplied } from "@/lib/health/apple-energy";
import { formatDate, formatNum } from "@/lib/format";

const f2 = (n: number | null) => (n == null ? "sin datos" : formatNum(n, 2));

/** NC10 · Contraste de la energía diaria de Apple Salud con el factor de actividad del modelo. Solo lectura: no cambia nada. */
export function AppleEnergyPanel({ days }: { days: AppleEnergyCompare[] }) {
  const withData = days.filter((d) => d.total != null);
  if (!withData.length) return null;
  const avg = averageImplied(days);
  const model = days.map((d) => d.modelFactor).filter((x): x is number => x != null);
  const modelAvg = model.length ? Math.round((model.reduce((a, b) => a + b, 0) / model.length) * 100) / 100 : null;
  return (
    <Card data-testid="apple-energy-panel">
      <CardHeader>
        <CardTitle className="text-base">Contraste con Apple Salud</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p className="text-muted-foreground">
          Energía activa + basal de cada día según tu reloj, <strong>sin las sesiones con kcal</strong> (ya van dentro de la activa: no se cuentan dos veces). Sirve para
          contrastar tu factor de actividad; <strong>no sustituye</strong> al gasto del modelo ni lo cambia.
        </p>
        <p data-testid="apple-energy-summary">
          {avg.factor != null ? (
            <>
              Factor implícito medio de Apple: <strong className="tabular-nums">{f2(avg.factor)}</strong> ({avg.days} días con activa y basal) frente a <strong className="tabular-nums">{f2(modelAvg)}</strong> en tu modelo.
            </>
          ) : (
            "Aún no hay días con energía activa y basal para calcular un factor."
          )}
        </p>
        <div role="region" aria-label="Energía de Apple Salud por día" tabIndex={0} className="overflow-auto">
          <table className="w-full text-xs tabular-nums">
            <caption className="sr-only">Energía de Apple Salud y factor de actividad por día</caption>
            <thead className="text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-1 text-left font-normal">Día</th>
                <th scope="col" className="px-2 py-1 text-right font-normal">Apple (kcal)</th>
                <th scope="col" className="px-2 py-1 text-right font-normal">Fuera de sesiones</th>
                <th scope="col" className="px-2 py-1 text-right font-normal">Factor Apple</th>
                <th scope="col" className="px-2 py-1 text-right font-normal">Factor modelo</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day} className="border-t">
                  <th scope="row" className="px-2 py-1 text-left font-normal">{formatDate(d.day, { weekday: "short", day: "numeric", month: "short" })}</th>
                  <td className="px-2 py-1 text-right">{d.total == null ? "sin datos" : Math.round(d.total)}</td>
                  <td className="px-2 py-1 text-right">{d.outsideSessions == null ? "sin datos" : d.outsideSessions}</td>
                  <td className="px-2 py-1 text-right">{f2(d.impliedFactor)}</td>
                  <td className="px-2 py-1 text-right">{f2(d.modelFactor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {days.some((d) => d.note) ? <p className="text-xs text-muted-foreground">{[...new Set(days.flatMap((d) => (d.note ? [d.note] : [])))].join(" ")}</p> : null}
      </CardContent>
    </Card>
  );
}
