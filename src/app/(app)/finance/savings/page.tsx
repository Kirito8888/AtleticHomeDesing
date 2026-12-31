import Link from "next/link";

import { SavingsGoalCard, SavingsGoalForm } from "@/components/finance/savings";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { today, toIsoDay } from "@/lib/dates";
import { listSavings } from "@/lib/finance/savings-service";
import { formatEur } from "@/lib/format";

export const metadata = { title: "Metas de ahorro · Finanzas · Atlenza" };

/** v3.23 · Metas de ahorro: cuánto falta y cuánto apartar cada mes. */
export default async function SavingsPage() {
  const user = await pageUser();
  const day = toIsoDay(today());
  const goals = await listSavings(user.id, day);
  const pending = goals.reduce((a, g) => a + g.pendingThisMonthCents, 0);
  return (
    <>
      <PageHeader
        title="Metas de ahorro"
        description="Son apuntes: no mueven dinero entre tus cuentas."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/finance">Volver</Link>
          </Button>
        }
      />
      {pending && goals.length > 1 ? (
        <p role="status" className="mb-4 rounded-md border border-dashed p-3 text-sm">
          Este mes te falta apartar <span className="font-semibold">{formatEur(pending)}</span> entre todas.
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {goals.map((g) => (
          <Card key={g.id} className="h-fit py-4">
            <CardContent className="px-4">
              <SavingsGoalCard key={`${g.pendingThisMonthCents}-${g.targetCents}-${g.dueOn}`} goal={g} today={day} />
            </CardContent>
          </Card>
        ))}
        <Card className="h-fit gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Nueva meta</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <SavingsGoalForm />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
