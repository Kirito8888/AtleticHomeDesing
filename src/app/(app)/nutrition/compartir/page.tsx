import { PageHeader } from "@/components/page-header";
import { ClaimShareHint } from "@/components/nutrition/share-hint";
import { ShareActions, ShareForm } from "@/components/nutrition/share-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageUser } from "@/lib/auth/page";
import { formatDate } from "@/lib/format";
import { shareInbox } from "@/lib/nutrition/share-service";

export const metadata = { title: "Compartir alimentos y recetas · Atlenza" };

const STATUS = { PENDING: "pendiente", ACCEPTED: "copiado", REJECTED: "rechazado", REVOKED: "anulado", EXPIRED: "caducado" } as const;

/** v3.6 NC12 · Compartir por copia alimentos propios y recetas (vínculo o enlace de un solo uso) y bandeja de recibidos. */
export default async function SharePage() {
  const user = await pageUser();
  const inbox = await shareInbox(user);
  return (
    <>
      <PageHeader title="Compartir alimentos y recetas" description="Siempre por copia: con tu entrenadora, nutricionista o club, o con un enlace de un solo uso que caduca. Nada entra en tu cuenta sin aceptarlo." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Recibido</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 px-4 text-sm" data-testid="share-received">
            {inbox.received.length ? (
              inbox.received.map((r) => (
                <div key={r.id} className="grid gap-2 rounded-md border p-3" data-testid="share-received-item">
                  <p>
                    <strong>{r.name}</strong> <span className="text-xs text-muted-foreground">· {r.kind === "FOOD" ? "alimento" : "receta"} de {r.from}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{r.summary}</p>
                  <ShareActions id={r.id} mode="received" />
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No tienes nada pendiente.</p>
            )}
            <ClaimShareHint />
          </CardContent>
        </Card>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Compartir</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <ShareForm foods={inbox.foods} recipes={inbox.recipes} recipients={inbox.recipients} />
          </CardContent>
        </Card>
        {inbox.sent.length ? (
          <Card className="gap-3 py-4 lg:col-span-2">
            <CardHeader className="px-4">
              <CardTitle className="text-base">Enviado</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 px-4 text-sm" data-testid="share-sent">
              {inbox.sent.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 border-b py-1 last:border-b-0" data-testid="share-sent-item">
                  <span className="min-w-0 truncate">
                    {s.name} <span className="text-xs text-muted-foreground">· {s.link ? "enlace" : `a ${s.to}`} · {STATUS[s.status]}{s.status === "PENDING" ? ` hasta el ${formatDate(s.expiresAt, { day: "numeric", month: "short" })}` : ""}</span>
                  </span>
                  {s.status === "PENDING" ? <ShareActions id={s.id} mode="sent" /> : null}
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
