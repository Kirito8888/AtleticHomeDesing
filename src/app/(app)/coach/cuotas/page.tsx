import Link from "next/link";
import { redirect } from "next/navigation";

import { FeeList } from "@/components/coach/ficha-fees";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { toIsoDay, today } from "@/lib/dates";
import { capitalizeFirst, formatMoney, formatMonth } from "@/lib/format";
import { monthOf, monthSchema, shiftMonth } from "@/lib/managed/fees";
import { feesMonth } from "@/lib/managed/fees-service";

export const metadata = { title: "Cuotas · Atlenza" };

/** v3.12 E9 · Resumen mensual de las cuotas de las fichas sin cuenta. Solo la entrenadora que las lleva. */
export default async function FeesPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const user = await pageUser();
  if (user.role !== "COACH" && user.role !== "ADMIN") redirect("/");
  const todayIso = toIsoDay(today());
  const parsed = monthSchema.safeParse((await searchParams).mes);
  const month = parsed.success ? parsed.data : monthOf(todayIso);
  const s = await feesMonth(user, month);
  const nav = "inline-flex min-h-11 items-center rounded-md border px-3 text-sm hover:bg-accent";
  const groups = [
    { title: "Atrasado de meses anteriores", fees: s.late, id: "late" },
    { title: "Pendiente este mes", fees: s.pending, id: "pending" },
    { title: "Cobrado este mes", fees: s.paid, id: "paid" },
  ];
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/coach/athletes" className="inline-flex min-h-11 items-center underline underline-offset-2">
          ← Mis atletas
        </Link>
      </p>
      <PageHeader title="Cuotas" description="De tus atletas sin cuenta. Son apuntes tuyos: la app no cobra." />
      <nav aria-label="Mes" className="mb-4 flex items-center justify-between gap-2">
        <Link className={nav} href={`/coach/cuotas?mes=${shiftMonth(month, -1)}`} aria-label={`Mes anterior: ${formatMonth(shiftMonth(month, -1), "long")}`}>←</Link>
        <h2 className="text-base font-semibold" data-testid="fees-month">{capitalizeFirst(formatMonth(month, "long"))}</h2>
        <Link className={nav} href={`/coach/cuotas?mes=${shiftMonth(month, 1)}`} aria-label={`Mes siguiente: ${formatMonth(shiftMonth(month, 1), "long")}`}>→</Link>
      </nav>
      <dl className="mb-4 divide-y rounded-lg border px-3 text-sm" data-testid="fees-summary">
        {([["Cobrado", s.paidCents], ["Pendiente", s.pendingCents], ["Atrasado", s.lateCents]] as const).map(([label, cents]) => (
          <div key={label} className="flex min-h-11 items-center justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-base font-semibold tabular-nums">{formatMoney(cents)}</dd>
          </div>
        ))}
      </dl>
      {groups.some((g) => g.fees.length) ? (
        groups.map((g) =>
          g.fees.length ? (
            <section key={g.id} aria-labelledby={`fees-${g.id}`} data-testid={`fees-${g.id}`} className="mb-4 grid gap-2">
              <h2 id={`fees-${g.id}`} className="text-sm font-semibold">{g.title}</h2>
              <FeeList fees={g.fees} today={todayIso} label={g.title} />
            </section>
          ) : null,
        )
      ) : (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">Nada en este mes. Las cuotas se apuntan en la ficha de cada atleta.</p>
      )}
      {s.restricted ? <p className="text-xs text-muted-foreground">No se incluyen las cuotas de {s.restricted} {s.restricted === 1 ? "ficha" : "fichas"} con el tratamiento limitado (art. 18).</p> : null}
    </>
  );
}
