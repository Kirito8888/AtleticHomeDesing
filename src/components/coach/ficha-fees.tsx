"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatDate, formatMoney } from "@/lib/format";

export interface FeeRow {
  id: string;
  fichaId: string;
  concept: string;
  amountCents: number;
  dueDate: string;
  status: "PENDING" | "PAID";
  paidAt: string | null;
  inFinance: boolean;
  /** Descripción propuesta para el ingreso (sin el alias). */
  draft: string;
  /** Solo en la lista de todas las fichas. */
  alias?: string;
}
type Opt = { id: string; name: string; type?: string; kind?: string; isArchived?: boolean };

const field = "h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const day = (iso: string) => formatDate(iso, { day: "numeric", month: "short", year: "2-digit" });

/** Borrador del ingreso: se revisa y solo «Aceptar» lo escribe en Finanzas. */
function IncomeDraft({ fee, onDone, onCancel }: { fee: FeeRow; onDone: () => void; onCancel: () => void }) {
  const [opts, setOpts] = useState<{ accounts: Opt[]; categories: Opt[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState({ accountId: "", categoryId: "", date: fee.paidAt!, description: fee.draft });
  // Cuentas y categorías solo se piden al abrir el borrador
  const load = async () => {
    setLoading(true);
    try {
      const [a, c] = await Promise.all([api<Opt[]>("/api/finance/accounts"), api<Opt[]>("/api/finance/categories")]);
      const accounts = a.filter((x) => (x.type === "ASSET" || x.type === "LIABILITY") && !x.isArchived);
      setOpts({ accounts, categories: c.filter((x) => x.kind === "INCOME") });
      setV((x) => ({ ...x, accountId: accounts[0]?.id ?? "" }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  if (!opts)
    return (
      <Button type="button" variant="outline" className="h-11" disabled={loading} aria-label={`Pasar a Finanzas: ${fee.concept}`} onClick={() => void load()}>
        Pasar a Finanzas
      </Button>
    );
  if (!opts.accounts.length)
    return (
      <p>
        Para apuntar el ingreso necesitas una cuenta en <Link href="/finance" className="inline-flex min-h-11 items-center underline underline-offset-2">Finanzas</Link>.
      </p>
    );
  return (
    <form
      data-testid="fee-draft"
      aria-label={`Borrador del ingreso: ${fee.concept}`}
      className="grid gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void api(`/api/coach/athletes/${fee.fichaId}/fees/${fee.id}/income`, { body: { ...v, categoryId: v.categoryId || null } })
          .then(() => (toast.success("Ingreso apuntado en Finanzas"), onDone()))
          .catch((err: Error) => toast.error(err.message))
          .finally(() => setBusy(false));
      }}
    >
      <p>
        <strong>Borrador</strong>: ingreso de {formatMoney(fee.amountCents)}. No se guarda hasta que lo aceptes.
      </p>
      <label className="grid min-w-0 gap-1">
        Descripción (sin el alias)
        <Input required maxLength={120} className="h-11" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1">
          Cuenta
          <select className={field} value={v.accountId} onChange={(e) => setV({ ...v, accountId: e.target.value })}>
            {opts.accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1">
          Categoría
          <select className={field} value={v.categoryId} onChange={(e) => setV({ ...v, categoryId: e.target.value })}>
            <option value="">Sin categoría</option>
            {opts.categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="col-span-2 grid min-w-0 gap-1">
          Fecha del ingreso
          <Input type="date" required className="h-11" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="submit" variant="outline" className="h-11" disabled={busy}>Aceptar ingreso</Button>
        <Button type="button" variant="ghost" className="h-11" onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  );
}

/** Lista de cuotas: marcar pagada o pendiente, pasar a Finanzas y borrar. */
export function FeeList({ fees, today, label }: { fees: FeeRow[]; today: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0); // rehace el borrador al cancelar o aceptar
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setRound((n) => n + 1);
    router.refresh();
  };
  return (
    <ul className="divide-y rounded-lg border px-3 text-sm" aria-label={label}>
      {fees.map((f) => {
        const url = `/api/coach/athletes/${f.fichaId}/fees/${f.id}`;
        const late = f.status === "PENDING" && f.dueDate < today;
        const what = `${f.concept}${f.alias ? ` de ${f.alias}` : ""}`;
        return (
          <li key={f.id} className="grid gap-2 py-2" data-testid="fee-row">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0">
                {f.alias ? <Link href={`/coach/athletes/${f.fichaId}`} prefetch={false} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2">{f.alias}</Link> : null}
                <span className={f.alias ? "block" : "block font-medium"}>{f.concept}</span>
                <span className="block text-xs text-muted-foreground">
                  {f.status === "PAID" ? `Pagada el ${day(f.paidAt!)}${f.inFinance ? " · en Finanzas" : ""}` : `${late ? "⚠ Venció" : "Vence"} el ${day(f.dueDate)}`}
                </span>
              </span>
              <span className="shrink-0 font-medium tabular-nums">{formatMoney(f.amountCents)}</span>
            </div>
            {f.status === "PAID" && !f.inFinance ? <IncomeDraft key={round} fee={f} onDone={reset} onCancel={reset} /> : null}
            <div className="grid grid-cols-2 gap-2">
              {f.status === "PENDING" ? (
                <Button type="button" variant="outline" className="h-11" disabled={busy} aria-label={`Pagada hoy: ${what}`} onClick={() => void run(() => api(url, { method: "PATCH", body: { status: "PAID" } }), "Marcada como pagada hoy")}>
                  Pagada hoy
                </Button>
              ) : (
                <Button type="button" variant="ghost" className="h-11" disabled={busy || f.inFinance} aria-label={`A pendiente: ${what}`} onClick={() => void run(() => api(url, { method: "PATCH", body: { status: "PENDING" } }), "Vuelve a estar pendiente")}>
                  A pendiente
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className="h-11"
                disabled={busy}
                aria-label={`Borrar cuota: ${what}`}
                onClick={() =>
                  void (async () => {
                    if (!(await confirmDialog({ title: `¿Borrar «${f.concept}»?`, description: f.inFinance ? "El ingreso que ya está en Finanzas se queda." : "El apunte desaparece del resumen.", confirmLabel: "Borrar", destructive: true }))) return;
                    await run(() => api(url, { method: "DELETE" }), "Cuota borrada");
                  })()
                }
              >
                Borrar
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Alta de una cuota en la ficha. */
export function FeeForm({ fichaId, today }: { fichaId: string; today: string }) {
  const router = useRouter();
  const [v, setV] = useState({ concept: "", amount: "", dueDate: today });
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3 text-sm"
      aria-label="Apuntar cuota"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void api(`/api/coach/athletes/${fichaId}/fees`, { body: v })
          .then(() => {
            toast.success("Cuota apuntada");
            setV((x) => ({ ...x, concept: "", amount: "" }));
            router.refresh();
          })
          .catch((err: Error) => toast.error(err.message))
          .finally(() => setBusy(false));
      }}
    >
      <label className="grid min-w-0 gap-1">
        Concepto
        <Input required maxLength={80} placeholder="Mensualidad de enero" className="h-11" value={v.concept} onChange={(e) => setV({ ...v, concept: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1">
          Importe (€)
          <Input required inputMode="decimal" maxLength={12} placeholder="25,50" className="h-11" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} />
        </label>
        <label className="grid min-w-0 gap-1">
          Vence el
          <Input type="date" required className="h-11" value={v.dueDate} onChange={(e) => setV({ ...v, dueDate: e.target.value })} />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">Es un apunte tuyo: la app no cobra ni avisa a la atleta.</p>
      <Button type="submit" variant="outline" className="h-11" disabled={busy}>Apuntar cuota</Button>
    </form>
  );
}
