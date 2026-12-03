import Link from "next/link";

import { MenuCard } from "@/components/nutrition/menu-inbox";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { toIsoDay, today } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { menuDetail, menuInbox } from "@/lib/nutrition/menu-service";

export const metadata = { title: "Menús recibidos · Atlenza" };

const STATUS: Record<string, string> = { ACCEPTED: "aceptado entero", REJECTED: "rechazado", WITHDRAWN: "retirado por quien lo envió" };

/** v3.6 NC13 · Menús que te envía tu profesional: llegan como borrador y los aceptas enteros o por días hacia tu plan de comidas. */
export default async function MenusPage() {
  const user = await pageUser();
  const inbox = await menuInbox(user);
  const open = inbox.filter((m) => m.status === "SENT" || m.status === "PARTIAL");
  const details = await Promise.all(open.map((m) => menuDetail(user, m.id)));
  const start = toIsoDay(today());
  const past = inbox.filter((m) => !open.some((o) => o.id === m.id));
  return (
    <>
      <PageHeader title="Menús recibidos" description="Tu profesional puede enviarte un menú (días × comidas). Llega como borrador: nada entra en tu plan hasta que lo aceptes, entero o por días." />
      <div className="grid max-w-2xl gap-4">
        {details.length ? (
          details.map((d) => <MenuCard key={d.id} menu={{ id: d.id, name: d.name, note: d.note, from: d.from, status: d.status, openDays: d.openDays, days: d.days }} defaultStart={start} />)
        ) : (
          <p className="text-sm text-muted-foreground" data-testid="menus-empty">No tienes menús pendientes.</p>
        )}
        {past.length ? (
          <section aria-label="Historial de menús" className="text-sm">
            <h2 className="mb-1 font-medium">Historial</h2>
            <ul className="grid gap-1 text-muted-foreground">
              {past.map((m) => (
                <li key={m.id}>
                  {m.name} · {STATUS[m.status] ?? m.status}
                  {m.sentAt ? ` · enviado el ${formatDate(m.sentAt.toISOString().slice(0, 10), { day: "numeric", month: "short" })}` : ""}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="text-xs">
          <Link href="/nutrition/plan" className="inline-flex min-h-11 items-center underline underline-offset-2">
            Ir al plan de comidas
          </Link>
        </p>
      </div>
    </>
  );
}
