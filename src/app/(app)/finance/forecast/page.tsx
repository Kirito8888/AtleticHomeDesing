import Link from "next/link";
import { Wallet } from "lucide-react";

import { NetWorthChart } from "@/components/charts/lazy";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { today, toIsoDay } from "@/lib/dates";
import type { ForecastKind } from "@/lib/finance/forecast";
import { financeForecast, netWorthHistory } from "@/lib/finance/forecast-service";
import { formatDate, formatEur, formatMonth } from "@/lib/format";

export const metadata = { title: "Saldo previsto y patrimonio · Finanzas · Atlenza" };

const KIND: Record<ForecastKind, string> = { SUBSCRIPTION: "suscripción", TRIP: "viaje", FEE: "cuota de club" };

/** v3.23 · Saldo previsto a 30, 60 y 90 días y evolución mensual del patrimonio. Solo lectura. */
export default async function ForecastPage() {
  const user = await pageUser();
  const day = toIsoDay(today());
  const [f, history] = await Promise.all([financeForecast(user.id, day), netWorthHistory(user.id, day)]);
  const last = history.at(-1);
  const prev = history.at(-2);
  const change = last && prev ? last.netCents - prev.netCents : null;
  return (
    <>
      <PageHeader
        title="Saldo previsto y patrimonio"
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/finance">Volver</Link>
          </Button>
        }
      />
      {!f.hasAccounts ? (
        <EmptyState icon={Wallet} title="Aún no hay cuentas" text="Crea una cuenta con su saldo de hoy y verás aquí la previsión." action={{ href: "/finance", label: "Ir a Finanzas" }} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="h-fit gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">Saldo previsto</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 px-4 text-sm">
              <p className="text-muted-foreground">
                Hoy tienes <span className="font-medium text-foreground tabular-nums">{formatEur(f.balanceCents)}</span>. Se resta lo que ya se sabe que sale; no se cuentan tus ingresos ni tus gastos del día a día.
              </p>
              <ul className="grid gap-2" aria-label="Saldo previsto a 30, 60 y 90 días">
                {f.points.map((p) => (
                  <li key={p.days} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                    <span>
                      <span className="block font-medium">En {p.days} días</span>
                      <span className="block text-xs text-muted-foreground">{formatDate(p.date, { day: "numeric", month: "long" })}</span>
                    </span>
                    <span className="text-right">
                      <span className={`block text-lg font-semibold tabular-nums ${p.balanceCents < 0 ? "text-destructive" : ""}`}>{formatEur(p.balanceCents)}</span>
                      {p.freeCents != null ? <span className="block text-xs text-muted-foreground tabular-nums">sin tocar tus metas: {formatEur(p.freeCents)}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
              {f.reimbursementCents ? <p className="text-xs text-muted-foreground">Aparte: te deben {formatEur(f.reimbursementCents)} en reembolsos de viajes, sin fecha. No están sumados.</p> : null}
              {f.items.length ? (
                <details className="rounded-md border">
                  <summary className="flex min-h-11 cursor-pointer items-center px-3">Qué sale en 90 días ({f.items.length})</summary>
                  <ul className="grid px-3 pb-3" aria-label="Pagos previstos">
                    {f.items.map((i, n) => (
                      <li key={n} className="flex items-center justify-between gap-2 border-b py-2 last:border-b-0">
                        <span className="min-w-0">
                          <span className="block break-words">{i.label}</span>
                          <span className="block text-xs text-muted-foreground">
                            {formatDate(i.date)} · {KIND[i.kind]}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums">−{formatEur(i.amountCents)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p className="text-muted-foreground">No hay suscripciones, viajes con presupuesto ni cuotas de club pendientes en 90 días.</p>
              )}
            </CardContent>
          </Card>

          <Card className="h-fit gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">Patrimonio mes a mes</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 px-4 text-sm">
              {last ? (
                <>
                  <p>
                    <span className="text-2xl font-semibold tabular-nums">{formatEur(last.netCents)}</span>{" "}
                    {change != null ? (
                      <span className="text-muted-foreground tabular-nums">
                        {change === 0 ? "igual que al cierre de" : `${change > 0 ? "+" : "−"}${formatEur(Math.abs(change))} desde el cierre de`} {formatMonth(prev!.month, "long")}
                      </span>
                    ) : null}
                  </p>
                  <NetWorthChart data={history} />
                  <p className="text-xs text-muted-foreground">Lo que tienes menos lo que debes, al cierre de cada mes (el actual, hasta hoy). El saldo inicial de una cuenta se suma desde su primer movimiento.</p>
                </>
              ) : (
                <p className="text-muted-foreground">Con el primer movimiento empieza la evolución.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
