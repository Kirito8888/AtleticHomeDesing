import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { MinDaysForm } from "@/components/recovery/min-days-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { formatNum } from "@/lib/format";
import { ASSOC_METRICS, WINDOW_DAYS } from "@/lib/recovery/habit-association";
import { habitAssociations } from "@/lib/recovery/habit-association-service";
import { getPrefs } from "@/lib/rules/prefs-service";

export const metadata = { title: "Hábitos y recuperación · Atlenza" };

export default async function HabitAssociationPage() {
  const user = await pageUser();
  const prefs = await getPrefs(user.id);
  const min = prefs.habitAssocMinDays;
  const habits = await habitAssociations(user.id, min);

  return (
    <>
      <PageHeader title="Hábitos y recuperación" description="Cómo amaneces después de un día con el hábito y sin él." />
      <p className="mb-4 text-sm text-muted-foreground">
        Es una asociación en tus propios registros de los últimos {WINDOW_DAYS} días: no indica que el hábito produzca la diferencia. Un día sin marcar cuenta como no hecho. Se calcula en tu servidor, sin IA.
      </p>
      {habits.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {habits.map((h) => (
            <Card key={h.id} className="gap-3 py-4" data-testid="habit-assoc">
              <CardHeader className="px-4">
                <CardTitle className="text-sm">{h.name}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 px-4 text-sm">
                <ul className="grid gap-2">
                  {h.metrics.map((m) => {
                    const info = ASSOC_METRICS.find((x) => x.key === m.key)!;
                    const value = (v: number) => `${formatNum(v)} ${info.unit}`;
                    return (
                      <li key={m.key}>
                        <p className="font-medium">{info.label}</p>
                        {m.verdict === "insufficient" ? (
                          <p className="text-muted-foreground">
                            Sin datos suficientes: {m.withN} de {min} días con el hábito y {m.withoutN} de {min} sin él.
                          </p>
                        ) : (
                          <p>
                            {m.verdict === "none" ? "Sin diferencia clara" : `Se asocia con un valor más ${m.verdict === "higher" ? "alto" : "bajo"}`}:{" "}
                            <span className="tabular-nums">
                              {value(m.withMean!)} con ({m.withN} d) y {value(m.withoutMean!)} sin ({m.withoutN} d)
                            </span>
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <p className="text-sm">
          No tienes hábitos activos.{" "}
          <Link href="/#habitos" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Crear uno en «Hoy»
          </Link>
        </p>
      )}
      <details className="mt-4 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">Mínimo de días para comparar</summary>
        <MinDaysForm initial={min} />
      </details>
    </>
  );
}
