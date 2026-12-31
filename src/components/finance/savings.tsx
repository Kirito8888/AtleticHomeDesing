"use client";

import { useState } from "react";
import { toast } from "sonner";

import { centsToEuros, eurosToCents } from "@/components/finance/euros";
import { useCall } from "@/components/finance/use-call";
import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/client-api";
import type { SavingsGoalView } from "@/lib/finance/savings-service";
import { formatDate, formatEur } from "@/lib/format";

const longDate = (d: string) => formatDate(d, { day: "numeric", month: "long", year: "numeric" });

/** Nueva meta: nombre, importe, fecha y lo que ya hay. */
export function SavingsGoalForm() {
  const { busy, call } = useCall();
  const empty = { name: "", target: "", dueOn: "", saved: "" };
  const [f, setF] = useState(empty);
  return (
    <form
      className="grid gap-3 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        const targetCents = eurosToCents(f.target);
        if (!targetCents) return void toast.error("Pon cuánto quieres ahorrar");
        const savedCents = f.saved.trim() ? eurosToCents(f.saved) : 0;
        if (savedCents == null && !/^0([.,]0{1,2})?$/.test(f.saved.trim())) return void toast.error("Lo ya ahorrado no es un importe válido");
        if (await call(() => api("/api/finance/savings", { body: { name: f.name, targetCents, dueOn: f.dueOn, savedCents: savedCents ?? 0 } }), "Meta creada")) setF(empty);
      }}
    >
      <Field label="Para qué ahorras" htmlFor="sv-name">
        <Input id="sv-name" required maxLength={80} placeholder="Jabalina nueva" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Cuánto (€)" htmlFor="sv-target">
          <Input id="sv-target" required inputMode="decimal" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} />
        </Field>
        <Field label="Para cuándo" htmlFor="sv-due">
          <Input id="sv-due" required type="date" value={f.dueOn} onChange={(e) => setF({ ...f, dueOn: e.target.value })} />
        </Field>
      </div>
      <Field label="Ya tengo ahorrado (€, opcional)" htmlFor="sv-saved">
        <Input id="sv-saved" inputMode="decimal" value={f.saved} onChange={(e) => setF({ ...f, saved: e.target.value })} />
      </Field>
      <Button type="submit" disabled={busy}>
        Crear meta
      </Button>
    </form>
  );
}

/** Una meta: progreso, cuota del mes y apuntar. Retirar, cambiar y borrar, plegado. */
export function SavingsGoalCard({ goal: g, today }: { goal: SavingsGoalView; today: string }) {
  const { busy, call } = useCall();
  const [amount, setAmount] = useState(g.pendingThisMonthCents ? centsToEuros(g.pendingThisMonthCents) : "");
  const [edit, setEdit] = useState({ target: centsToEuros(g.targetCents), dueOn: g.dueOn });
  const url = `/api/finance/savings/${g.id}`;
  const entry = async (sign: 1 | -1) => {
    const cents = eurosToCents(amount);
    if (!cents) return void toast.error("Pon un importe");
    if (await call(() => api(`${url}/entries`, { body: { amountCents: sign * cents, date: today } }), sign > 0 ? "Aportación apuntada" : "Retirada apuntada")) setAmount("");
  };
  return (
    <section aria-label={`Meta ${g.name}`} className="grid gap-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="min-w-0 font-medium break-words">{g.name}</h2>
        <span className="text-xs text-muted-foreground">{longDate(g.dueOn)}</span>
      </div>
      <p className="tabular-nums">
        <span className="text-2xl font-semibold">{formatEur(g.savedCents)}</span> <span className="text-muted-foreground">de {formatEur(g.targetCents)}</span>
      </p>
      <Progress value={g.pct} aria-label={`${g.name}: ${g.pct} %`} />
      <p data-testid="savings-quota">
        {g.status === "DONE"
          ? "Meta conseguida."
          : g.status === "OVERDUE"
            ? `La fecha ya pasó y faltan ${formatEur(g.remainingCents)}. Pon otra fecha y se recalcula la cuota.`
            : g.pendingThisMonthCents
              ? `Aparta ${formatEur(g.quotaCents!)} al mes (${g.monthsLeft} ${g.monthsLeft === 1 ? "mes" : "meses"}, contando este).${g.thisMonthCents > 0 ? ` Este mes te faltan ${formatEur(g.pendingThisMonthCents)}.` : ""}`
              : `Cuota de este mes, hecha (${formatEur(g.quotaCents!)}). Faltan ${formatEur(g.remainingCents)}.`}
      </p>
      {g.status !== "DONE" ? (
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Field label="Importe (€)" htmlFor={`sv-a-${g.id}`}>
              <Input id={`sv-a-${g.id}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
          </div>
          <Button type="button" disabled={busy} onClick={() => entry(1)}>
            Apuntar
          </Button>
        </div>
      ) : null}
      <details className="rounded-md border">
        <summary className="flex min-h-11 cursor-pointer items-center px-3">Apuntes y cambios</summary>
        <div className="grid gap-3 px-3 pb-3">
          {g.entries.length ? (
            <ul className="grid" aria-label={`Apuntes de ${g.name}`}>
              {g.entries.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 border-b last:border-b-0">
                  <span className="text-muted-foreground">{formatDate(e.date, { day: "numeric", month: "short", year: "numeric" })}</span>
                  <span className="ml-auto tabular-nums">{formatEur(e.amountCents)}</span>
                  <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={`Borrar el apunte de ${formatEur(e.amountCents)}`} onClick={() => call(() => api(`${url}/entries/${e.id}`, { method: "DELETE" }), "Apunte borrado")}>
                    Borrar
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Sin apuntes todavía.</p>
          )}
          {g.status === "DONE" ? (
            <Field label="Importe que retiras (€)" htmlFor={`sv-a-${g.id}`}>
              <Input id={`sv-a-${g.id}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
          ) : null}
          {g.savedCents > 0 ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => entry(-1)}>
              Retirar ese importe
            </Button>
          ) : null}
          <form
            className="grid grid-cols-2 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const targetCents = eurosToCents(edit.target);
              if (!targetCents) return void toast.error("Pon cuánto quieres ahorrar");
              // La fecha solo viaja si cambia: una meta vencida se puede ajustar de importe sin mover la fecha
              void call(() => api(url, { method: "PATCH", body: { targetCents, ...(edit.dueOn !== g.dueOn ? { dueOn: edit.dueOn } : {}) } }), "Meta cambiada");
            }}
          >
            <Field label="Cuánto (€)" htmlFor={`sv-t-${g.id}`}>
              <Input id={`sv-t-${g.id}`} inputMode="decimal" value={edit.target} onChange={(e) => setEdit({ ...edit, target: e.target.value })} />
            </Field>
            <Field label="Para cuándo" htmlFor={`sv-d-${g.id}`}>
              <Input id={`sv-d-${g.id}`} type="date" required value={edit.dueOn} onChange={(e) => setEdit({ ...edit, dueOn: e.target.value })} />
            </Field>
            <Button type="submit" variant="outline" disabled={busy}>
              Guardar cambios
            </Button>
            <Button
              type="button"
              variant="outline"
              className="text-destructive"
              disabled={busy}
              onClick={async () => (await confirmDialog({ title: `¿Borrar la meta «${g.name}»?`, description: "Se borran también sus apuntes. Tus cuentas no cambian.", confirmLabel: "Borrar", destructive: true })) && call(() => api(url, { method: "DELETE" }), "Meta borrada")}
            >
              Borrar meta
            </Button>
          </form>
        </div>
      </details>
    </section>
  );
}
