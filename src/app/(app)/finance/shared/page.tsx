import Link from "next/link";

import { SplitGroupCard, SplitGroupForm } from "@/components/finance/split";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { today, toIsoDay } from "@/lib/dates";
import { listSplitGroups } from "@/lib/finance/split-service";

export const metadata = { title: "Gastos compartidos · Finanzas · Atlenza" };

/** v3.23 · Gastos compartidos: quién debe a quién. Solo apuntes de la dueña. */
export default async function SharedExpensesPage() {
  const user = await pageUser();
  const day = toIsoDay(today());
  const groups = await listSplitGroups(user.id);
  return (
    <>
      <PageHeader
        title="Gastos compartidos"
        description="Solo apuntes tuyos: no se cobra a nadie ni cambian tus cuentas."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/finance">Volver</Link>
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map((g) => (
          <Card key={g.id} className="h-fit py-4">
            <CardContent className="px-4">
              <SplitGroupCard group={g} today={day} />
            </CardContent>
          </Card>
        ))}
        <Card className="h-fit gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Nuevo grupo</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <SplitGroupForm />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
