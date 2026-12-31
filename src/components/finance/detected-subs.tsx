"use client";

import { useState } from "react";
import { toast } from "sonner";

import { centsToEuros, eurosToCents } from "@/components/finance/euros";
import { useCall } from "@/components/finance/use-call";
import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/client-api";
import type { DetectedSubscription } from "@/lib/finance/detect-subs";
import { formatDate, formatEur } from "@/lib/format";

const EVERY = { WEEKLY: "cada semana", MONTHLY: "cada mes", QUARTERLY: "cada trimestre", YEARLY: "cada año" } as const;

function Proposal({ d, accounts }: { d: DetectedSubscription; accounts: Array<{ id: string; name: string }> }) {
  const { busy, call } = useCall();
  const [f, setF] = useState({ name: d.name, amount: centsToEuros(d.amountCents), interval: d.interval, next: d.nextDate, accountId: d.accountId ?? accounts[0]?.id ?? "" });
  const id = `det-${d.key.replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <li className="rounded-md border">
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 py-2">
          <span className="min-w-0">
            <span className="block font-medium break-words">{d.name}</span>
            <span className="block text-xs text-muted-foreground">
              {d.count} cobros, {EVERY[d.interval]} · último {formatDate(d.lastDate)}
            </span>
          </span>
          <span className="shrink-0 tabular-nums">{formatEur(d.amountCents)}</span>
        </summary>
        <form
          className="grid gap-3 px-3 pb-3"
          onSubmit={(e) => {
            e.preventDefault();
            const amountCents = eurosToCents(f.amount);
            if (!amountCents) return void toast.error("Pon el importe");
            // Sin apunte automático: el cobro ya llega con el extracto y se duplicaría
            void call(() => api("/api/finance/subscriptions", { body: { name: f.name, amountCents, interval: f.interval, nextChargeDate: f.next, accountId: f.accountId, categoryId: d.categoryId, autoPost: false, detectedKey: d.key } }), "Suscripción añadida");
          }}
        >
          <Field label="Nombre" htmlFor={`${id}-n`}>
            <Input id={`${id}-n`} required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Importe (€)" htmlFor={`${id}-a`}>
              <Input id={`${id}-a`} required inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
            </Field>
            <Field label="Cada" htmlFor={`${id}-i`}>
              <Select id={`${id}-i`} value={f.interval} onChange={(e) => setF({ ...f, interval: e.target.value as DetectedSubscription["interval"] })}>
                <option value="WEEKLY">Semana</option>
                <option value="MONTHLY">Mes</option>
                <option value="QUARTERLY">Trimestre</option>
                <option value="YEARLY">Año</option>
              </Select>
            </Field>
            <Field label="Próximo cobro" htmlFor={`${id}-d`}>
              <Input id={`${id}-d`} required type="date" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
            </Field>
            <Field label="Cuenta" htmlFor={`${id}-c`}>
              <Select id={`${id}-c`} value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="submit" disabled={busy || !f.accountId}>
              Añadir
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => call(() => api("/api/finance/subscriptions/detected", { body: { key: d.key } }), "No se volverá a proponer")}>
              No es una
            </Button>
          </div>
        </form>
      </details>
    </li>
  );
}

/** v3.23 · Pagos que se repiten en los movimientos: se revisan y se aceptan una a una. */
export function DetectedSubscriptions({ detected, accounts }: { detected: DetectedSubscription[]; accounts: Array<{ id: string; name: string }> }) {
  if (!detected.length) return null;
  return (
    <section aria-label="Posibles suscripciones" className="mb-4 grid gap-2 text-sm">
      <h3 className="font-medium">Parecen suscripciones</h3>
      <p className="text-xs text-muted-foreground">Pagos que se repiten en tus movimientos. No se añade ninguna hasta que la aceptes.</p>
      <ul className="grid gap-2">
        {detected.map((d) => (
          <Proposal key={d.key} d={d} accounts={accounts} />
        ))}
      </ul>
    </section>
  );
}
