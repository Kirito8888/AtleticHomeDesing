"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import { PLAN_MEALS, type PlanMeal } from "@/lib/nutrition/planning";

type Day = { index: number; accepted: boolean; macros: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null; allergenWarning?: string | null; items: Array<{ meal: PlanMeal; name: string; detail: string; kcal: number; warning?: string | null }> };
export type InboxMenu = { id: string; name: string; note: string | null; from: string; status: string; openDays: number[]; days: Day[] };

const addDaysIso = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** v3.6 NC13 · Un menú recibido como borrador: se acepta entero o por días hacia el plan de comidas, o se rechaza. */
export function MenuCard({ menu, defaultStart }: { menu: InboxMenu; defaultStart: string }) {
  const router = useRouter();
  const [start, setStart] = useState(defaultStart);
  const [busy, setBusy] = useState(false);
  const open = new Set(menu.openDays);
  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message, { duration: 10_000 });
    } finally {
      setBusy(false);
    }
  }
  async function accept(days?: number[]) {
    const n = days?.length ?? menu.openDays.length;
    const ok = await confirmDialog({
      title: days ? "¿Aceptar este día?" : `¿Aceptar ${n === 1 ? "el día que queda" : `los ${n} días`}?`,
      description: `Se añadirá a tu plan de comidas desde el ${formatDate(start, { day: "numeric", month: "long" })}, y se copiarán a tu cuenta sus recetas y alimentos. Podrás quitarlo del plan cuando quieras.`,
      confirmLabel: "Aceptar",
    });
    if (!ok) return;
    await run(() => api(`/api/nutrition/menus/${menu.id}/accept`, { body: { startDate: start, ...(days ? { days } : {}) } }), "Añadido a tu plan");
  }
  return (
    <article className="grid gap-3 rounded-md border p-3 text-sm" data-testid="menu-card" aria-label={`Menú ${menu.name}`}>
      <header>
        <h2 className="font-semibold">{menu.name}</h2>
        <p className="text-xs text-muted-foreground">De {menu.from} · borrador: nada entra en tu plan hasta que lo aceptes</p>
        {menu.note ? <p className="mt-1">{menu.note}</p> : null}
      </header>
      {menu.openDays.length ? (
        <Field label="El día 1 cae el" htmlFor={`start-${menu.id}`}>
          <Input id={`start-${menu.id}`} type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
      ) : null}
      <ol className="grid gap-2">
        {menu.days.map((d) => (
          <li key={d.index} className="rounded-md border p-2" data-testid="menu-day">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">
                Día {d.index + 1}
                {open.has(d.index) ? <span className="text-xs text-muted-foreground"> · {formatDate(addDaysIso(start, d.index), { weekday: "short", day: "numeric", month: "short" })}</span> : null}
              </span>
              {d.macros ? <span className="text-xs tabular-nums text-muted-foreground">{d.macros.kcal} kcal · P {d.macros.proteinG} · HC {d.macros.carbsG} · G {d.macros.fatG}</span> : null}
            </div>
            {d.allergenWarning ? (
              <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-300" data-testid="allergen-day-warning">
                ⚠ Este día: {d.allergenWarning}. Revisa siempre la etiqueta.
              </p>
            ) : null}
            <ul className="mt-1 grid gap-0.5">
              {d.items.map((it, i) => (
                <li key={i}>
                  {PLAN_MEALS[it.meal]}: {it.name} <span className="text-xs text-muted-foreground">· {it.detail}</span>
                  {it.warning ? (
                    <span className="mt-0.5 block text-xs font-medium text-amber-800 dark:text-amber-300" data-testid="allergen-warning">
                      ⚠ {it.warning}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            {d.accepted ? (
              <p className="mt-1 text-xs text-muted-foreground" data-testid="menu-day-accepted">Ya está en tu plan.</p>
            ) : open.has(d.index) ? (
              <Button type="button" size="sm" variant="outline" className="mt-2 min-h-11" disabled={busy} onClick={() => accept([d.index])}>
                Aceptar este día
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
      {menu.openDays.length ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="min-h-11" disabled={busy} onClick={() => accept()}>
            Aceptar todo{menu.openDays.length < menu.days.length ? ` (${menu.openDays.length} días)` : ""}
          </Button>
          {menu.status === "SENT" ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={busy}
              onClick={async () => {
                if (await confirmDialog({ title: "¿Rechazar este menú?", description: "No se añadirá nada a tu plan.", confirmLabel: "Rechazar", destructive: true })) await run(() => api(`/api/nutrition/menus/${menu.id}/reject`, { method: "POST", body: {} }), "Menú rechazado");
              }}
            >
              Rechazar
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
