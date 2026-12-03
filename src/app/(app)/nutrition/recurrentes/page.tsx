import Link from "next/link";

import { RecurringManager } from "@/components/nutrition/recurring-manager";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { today, toIsoDay } from "@/lib/dates";
import { recentFoods } from "@/lib/nutrition/recent-foods";
import { listRecurring } from "@/lib/nutrition/recurring-service";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Recurrentes · Atlenza" };

/** v3.5 NC7 · Elementos recurrentes: salen como borrador en el diario y no cuentan hasta anotarlos. */
export default async function RecurringPage() {
  const user = await pageUser();
  const [items, meals, recipes, recents] = await Promise.all([
    listRecurring(user.id),
    prisma.mealTemplate.findMany({ where: { userId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.recipe.findMany({ where: { userId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    recentFoods(user.id, { limit: 20 }),
  ]);
  const foods = recents.filter((r) => r.product).map((r) => ({ id: r.product!.id, name: r.name, usualG: Math.round(r.usualG) || 100 }));
  return (
    <>
      <PageHeader title="Recurrentes" description="Alimentos, comidas o recetas que repites. Cada día que toquen salen como borrador en el diario y no cuentan hasta que los anotes." />
      <RecurringManager items={items} meals={meals} recipes={recipes} foods={foods} todayIso={toIsoDay(today())} />
      <p className="mt-4 text-sm text-muted-foreground">
        <Link href="/nutrition" className="underline underline-offset-2">Volver al diario</Link>
      </p>
    </>
  );
}
