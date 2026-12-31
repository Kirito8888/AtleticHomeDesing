"use client";

import { useState } from "react";
import { toast } from "sonner";

import { eurosToCents } from "@/components/finance/euros";
import { useCall } from "@/components/finance/use-call";
import { Field, MultiChips } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/client-api";
import type { SplitGroupView } from "@/lib/finance/split-service";
import { formatDate, formatEur } from "@/lib/format";

/** «Yo debo» / «Ana debe»: la dueña va en primera persona. */
const debtText = (d: { from: string; to: string; fromMe: boolean; toMe: boolean }) => (d.fromMe ? `Debes a ${d.to}` : d.toMe ? `${d.from} te debe` : `${d.from} debe a ${d.to}`);

/** Grupo nuevo: nombre y personas separadas por comas. */
export function SplitGroupForm() {
  const { busy, call } = useCall();
  const [f, setF] = useState({ name: "", people: "" });
  return (
    <form
      className="grid gap-3 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        const people = f.people.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
        if (!people.length) return void toast.error("Pon al menos otra persona");
        if (await call(() => api("/api/finance/shared", { body: { name: f.name, people } }), "Grupo creado")) setF({ name: "", people: "" });
      }}
    >
      <Field label="Grupo" htmlFor="sg-name">
        <Input id="sg-name" required maxLength={80} placeholder="Piso, viaje a León…" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <Field label="Con quién" htmlFor="sg-people" hint="Separa con comas y usa un nombre corto o un mote. Tú ya entras. Solo lo ves tú.">
        <Input id="sg-people" required placeholder="Ana, Luis" value={f.people} onChange={(e) => setF({ ...f, people: e.target.value })} />
      </Field>
      <Button type="submit" disabled={busy}>
        Crear grupo
      </Button>
    </form>
  );
}

export function SplitGroupCard({ group: g, today }: { group: SplitGroupView; today: string }) {
  const { busy, call } = useCall();
  const me = g.members.find((m) => m.isMe)!;
  const all = g.members.map((m) => m.id);
  const [f, setF] = useState({ description: "", amount: "", paidById: me.id, date: today });
  // Se guarda a quién se deja fuera: una persona nueva entra en el reparto por defecto
  const [out, setOut] = useState<string[]>([]);
  const inIds = all.filter((id) => !out.includes(id));
  const [custom, setCustom] = useState<Record<string, string> | null>(null);
  const [person, setPerson] = useState("");
  const url = `/api/finance/shared/${g.id}`;
  const name = (m: { name: string; isMe: boolean }) => (m.isMe ? "Yo" : m.name);

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = eurosToCents(f.amount);
    if (!amountCents) return void toast.error("Pon el importe");
    let split: Record<string, unknown>;
    if (custom) {
      const shares: Array<{ memberId: string; amountCents: number }> = [];
      for (const id of all) {
        const raw = (custom[id] ?? "").trim();
        if (!raw || /^0([.,]0{1,2})?$/.test(raw)) continue;
        const c = eurosToCents(raw);
        if (!c) return void toast.error(`Importe no válido: ${raw}`);
        shares.push({ memberId: id, amountCents: c });
      }
      const sum = shares.reduce((a, s) => a + s.amountCents, 0);
      if (sum !== amountCents) return void toast.error(`El reparto suma ${formatEur(sum)} y el gasto es de ${formatEur(amountCents)}`);
      split = { shares };
    } else {
      if (!inIds.length) return void toast.error("Elige quién participa");
      split = { memberIds: inIds };
    }
    if (await call(() => api(`${url}/movements`, { body: { kind: "EXPENSE", date: f.date, description: f.description, amountCents, paidById: f.paidById, ...split } }), "Gasto apuntado")) {
      setF({ ...f, description: "", amount: "" });
      setCustom(null);
      setOut([]);
    }
  }

  return (
    <section aria-label={`Grupo ${g.name}`} className="grid gap-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="min-w-0 font-medium break-words">{g.name}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">Gastado {formatEur(g.totalCents)}</span>
      </div>
      {g.debts.length ? (
        <ul className="grid gap-1" aria-label={`Quién debe a quién en ${g.name}`}>
          {g.debts.map((d) => {
            const text = debtText({ ...d, fromMe: d.fromId === me.id, toMe: d.toId === me.id });
            return (
              <li key={`${d.fromId}-${d.toId}`} className="flex items-center justify-between gap-2 rounded-md border px-3 py-1">
                <span className="min-w-0 break-words">
                  {text} <span className="font-semibold tabular-nums">{formatEur(d.amountCents)}</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  aria-label={`Ya está pagado: ${text} ${formatEur(d.amountCents)}`}
                  onClick={async () =>
                    (await confirmDialog({ title: "¿Apuntar como pagado?", description: `${text} ${formatEur(d.amountCents)}. Solo es un apunte: Atlenza no mueve dinero ni cambia tus cuentas.`, confirmLabel: "Apuntar" })) &&
                    call(() => api(`${url}/movements`, { body: { kind: "SETTLEMENT", date: today, amountCents: d.amountCents, paidById: d.fromId, toId: d.toId } }), "Pago apuntado")
                  }
                >
                  Pagado
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">{g.movements.length ? "Estáis en paz." : "Apunta el primer gasto y verás quién debe a quién."}</p>
      )}

      <details className="rounded-md border">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium">Apuntar un gasto</summary>
        <form className="grid gap-3 px-3 pb-3" onSubmit={addExpense}>
          <Field label="Qué" htmlFor={`se-d-${g.id}`}>
            <Input id={`se-d-${g.id}`} required maxLength={120} placeholder="Cena" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Importe (€)" htmlFor={`se-a-${g.id}`}>
              <Input id={`se-a-${g.id}`} required inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
            </Field>
            <Field label="Pagó" htmlFor={`se-p-${g.id}`}>
              <Select id={`se-p-${g.id}`} value={f.paidById} onChange={(e) => setF({ ...f, paidById: e.target.value })}>
                {g.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {name(m)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {custom ? (
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="mb-1 font-medium">Cuánto le toca a cada persona (€)</legend>
              {g.members.map((m) => (
                <Field key={m.id} label={name(m)} htmlFor={`se-s-${m.id}`}>
                  <Input id={`se-s-${m.id}`} inputMode="decimal" value={custom[m.id] ?? ""} onChange={(e) => setCustom({ ...custom, [m.id]: e.target.value })} />
                </Field>
              ))}
            </fieldset>
          ) : (
            <div className="grid gap-1.5">
              <span className="font-medium">A partes iguales entre</span>
              <MultiChips label="Quién participa" options={g.members.map((m) => ({ value: m.id, label: name(m) }))} value={inIds} onChange={(v) => setOut(all.filter((id) => !v.includes(id)))} />
            </div>
          )}
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground">Otra fecha o reparto a medida</summary>
            <div className="grid gap-2">
              <Field label="Fecha" htmlFor={`se-f-${g.id}`}>
                <Input id={`se-f-${g.id}`} type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
              </Field>
              <Button type="button" variant="outline" onClick={() => setCustom(custom ? null : {})}>
                {custom ? "Repartir a partes iguales" : "Repartir a medida"}
              </Button>
            </div>
          </details>
          <Button type="submit" disabled={busy}>
            Apuntar gasto
          </Button>
        </form>
      </details>

      <details className="rounded-md border">
        <summary className="flex min-h-11 cursor-pointer items-center px-3">Apuntes y personas</summary>
        <div className="grid gap-3 px-3 pb-3">
          {g.movements.length ? (
            <ul className="grid" aria-label={`Apuntes de ${g.name}`}>
              {g.movements.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 border-b py-1 last:border-b-0">
                  <span className="min-w-0">
                    <span className="block break-words">{m.kind === "SETTLEMENT" ? `Pago de ${m.paidBy} a ${m.shares[0]?.name}` : m.description}</span>
                    <span className="block text-xs break-words text-muted-foreground">
                      {formatDate(m.date)}
                      {m.kind === "EXPENSE" ? ` · pagó ${m.paidBy} · ${m.shares.map((s) => `${s.name} ${formatEur(s.amountCents)}`).join(", ")}` : ""}
                    </span>
                  </span>
                  <span className="ml-auto shrink-0 tabular-nums">{formatEur(m.amountCents)}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    aria-label={`Borrar ${m.description} de ${formatEur(m.amountCents)}`}
                    onClick={async () => (await confirmDialog({ title: "¿Borrar este apunte?", description: "Los saldos del grupo se recalculan.", confirmLabel: "Borrar", destructive: true })) && call(() => api(`${url}/movements/${m.id}`, { method: "DELETE" }), "Apunte borrado")}
                  >
                    Borrar
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <ul className="grid" aria-label={`Personas de ${g.name}`}>
            {g.members.map((m) => (
              <li key={m.id} className="flex min-h-11 items-center justify-between gap-2">
                <span className="min-w-0 break-words">{name(m)}</span>
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">{m.balanceCents > 0 ? `le deben ${formatEur(m.balanceCents)}` : m.balanceCents < 0 ? `debe ${formatEur(-m.balanceCents)}` : "en paz"}</span>
                {m.removable ? (
                  <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={`Quitar a ${m.name}`} onClick={() => call(() => api(url, { method: "PATCH", body: { removePerson: m.id } }), "Persona quitada")}>
                    Quitar
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          <form
            className="flex items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await call(() => api(url, { method: "PATCH", body: { addPerson: person } }), "Persona añadida")) setPerson("");
            }}
          >
            <div className="min-w-0 flex-1">
              <Field label="Añadir persona" htmlFor={`sp-${g.id}`}>
                <Input id={`sp-${g.id}`} required maxLength={40} value={person} onChange={(e) => setPerson(e.target.value)} />
              </Field>
            </div>
            <Button type="submit" variant="outline" disabled={busy}>
              Añadir
            </Button>
          </form>
          <Button
            type="button"
            variant="outline"
            className="text-destructive"
            disabled={busy}
            onClick={async () => (await confirmDialog({ title: `¿Borrar el grupo «${g.name}»?`, description: "Se borran sus apuntes. Tus cuentas y movimientos no cambian.", confirmLabel: "Borrar", destructive: true })) && call(() => api(url, { method: "DELETE" }), "Grupo borrado")}
          >
            Borrar grupo
          </Button>
        </div>
      </details>
    </section>
  );
}
