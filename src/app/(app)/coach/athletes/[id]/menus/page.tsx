import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ApiError } from "@/lib/api";
import { pageUser } from "@/lib/auth/page";
import { listMenusFor, menuClientName } from "@/lib/nutrition/menu-service";

export const metadata = { title: "Menús de la clienta · Atlenza" };

const STATUS: Record<string, string> = { DRAFT: "borrador", SENT: "enviado", PARTIAL: "aceptado en parte", ACCEPTED: "aceptado", REJECTED: "rechazado", WITHDRAWN: "retirado" };

/** v3.6 NC13 · Menús que has hecho para una clienta (con cuenta o ficha propia). Sin vínculo/otro club → 404; sin ámbito o consentimiento → aviso. */
export default async function ProMenusPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await pageUser();
  if (user.role !== "COACH" && user.role !== "ADMIN") redirect("/");
  const { id } = await params;
  let data;
  try {
    const name = await menuClientName(user, id);
    data = { name, ...(await listMenusFor(user, id)) };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    if (e instanceof ApiError && e.status === 403) {
      return (
        <>
          <Back />
          <h1 className="text-2xl font-bold tracking-tight">Menús</h1>
          <p className="mt-2 text-sm text-muted-foreground" data-testid="pro-no-access">
            Esta persona no te ha dado acceso a su nutrición. Solo ella puede activarlo, en Ajustes del vínculo o del club.
          </p>
        </>
      );
    }
    throw e;
  }
  return (
    <>
      <Back />
      <header className="mb-4">
        <h1 className="text-2xl font-bold tracking-tight">Menús de {data.name}</h1>
        <p className="text-sm text-muted-foreground">
          {data.managed ? "Ficha sin cuenta: aplicas el menú tú a su plan." : "Le llegan como borrador; los acepta ella, enteros o por días."}
        </p>
      </header>
      <div className="grid max-w-2xl gap-3">
        {data.archived ? null : (
          <Link href={`/coach/athletes/${id}/menus/nuevo`} className="inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-sm font-medium" data-testid="menu-new">
            Nuevo menú
          </Link>
        )}
        {data.menus.length ? (
          <ul className="grid gap-2" data-testid="menu-list">
            {data.menus.map((m) => (
              <li key={m.id}>
                <Link href={`/coach/athletes/${id}/menus/${m.id}`} className="flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
                  <span className="min-w-0 truncate">
                    {m.name} <span className="text-xs text-muted-foreground">· {m.days} {m.days === 1 ? "día" : "días"}</span>
                  </span>
                  <span className="text-xs text-muted-foreground" data-testid="menu-status">{STATUS[m.status] ?? m.status}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Aún no hay menús.</p>
        )}
      </div>
    </>
  );
}

function Back() {
  return (
    <p className="mb-2 text-sm">
      <Link href="/coach" className="inline-flex min-h-11 items-center underline underline-offset-2">
        ← Mis atletas
      </Link>
    </p>
  );
}
