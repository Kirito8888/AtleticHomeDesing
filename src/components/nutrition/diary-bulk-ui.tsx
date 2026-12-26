"use client";

import { useState } from "react";
import { Copy, MoveRight, MoreHorizontal, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { AllergenNote } from "@/components/nutrition/allergen-note";
import { MEAL_LABEL } from "@/components/nutrition/meals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useZoneRefresh } from "@/components/zone-refresh";
import { api } from "@/lib/client-api";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { type AllergenCheck, combineChecks, warningText } from "@/lib/nutrition/allergens";
import { isNetworkError, sendOrQueue } from "@/lib/offline/outbox";
import { trashedToast } from "@/lib/trash-client";

const BULK = "/api/nutrition/entries/bulk";
type Meal = keyof typeof MEAL_LABEL;

/** Cruce de alérgenos por toma (`nutritionDayView().allergens`); vacío si la usuaria no tiene lista. */
type Allergens = Record<string, AllergenCheck>;
const copyWarning = (allergens: Allergens, ids: string[]) => warningText(combineChecks(ids.flatMap((id) => (allergens[id] ? [allergens[id]] : []))));

/** v3.4 NC2 · Copiar o mover tomas. Copiar y mover funcionan sin red (bandeja con clave); sin red, se avisa. */
export function useBulk() {
  const refresh = useZoneRefresh();
  const [busy, setBusy] = useState(false);
  async function transfer(action: "copy" | "move", ids: string[], toDate: string | undefined, toMealType: Meal | undefined, done: string, warning: string | null = null) {
    setBusy(true);
    try {
      const r = await sendOrQueue(BULK, { action, ids, ...(toDate ? { toDate } : {}), ...(toMealType ? { toMealType } : {}) }, `${action === "copy" ? "Copiar" : "Mover"} ${ids.length} ${ids.length === 1 ? "toma" : "tomas"}`, "POST", { idempotent: true });
      if (warning) toast.warning(`Copiado: ${warning}`);
      if (r === "queued") toast.success("Sin conexión: se hará al volver la cobertura");
      else {
        toast.success(done);
        refresh();
      }
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  /** Borrar necesita red: el «Deshacer» usa la papelera del servidor. */
  async function remove(ids: string[]) {
    setBusy(true);
    try {
      const r = await api<{ deleted: number; trashId?: string }>(BULK, { body: { action: "delete", ids } });
      trashedToast(r.trashId, `${r.deleted} ${r.deleted === 1 ? "toma quitada" : "tomas quitadas"}`, () => refresh());
      refresh();
      return true;
    } catch (e) {
      toast.error(isNetworkError(e) ? "Sin conexión: bórralas cuando vuelva la red (así se pueden deshacer)" : (e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, transfer, remove };
}

const label = (iso: string) => formatDate(iso, { weekday: "short", day: "numeric", month: "short" });

function Transfer({ ids, allergens, date, defaultMode, onDone }: { ids: string[]; allergens: Allergens; date: string; defaultMode: "copy" | "move"; onDone: () => void }) {
  const t = toIsoDay(today());
  const { busy, transfer } = useBulk();
  const [mode, setMode] = useState<"copy" | "move">(defaultMode);
  // Mover no añade nada que no estuviera ya anotado: solo avisa copiar
  const warning = mode === "copy" ? copyWarning(allergens, ids) : null;
  const [to, setTo] = useState(date === t ? toIsoDay(addDays(dateOnly(t), 1)) : t);
  const [meal, setMeal] = useState<"" | Meal>("");
  const shortcuts = [
    ["Ayer", toIsoDay(addDays(dateOnly(t), -1))],
    ["Hoy", t],
    ["Mañana", toIsoDay(addDays(dateOnly(t), 1))],
  ] as const;
  return (
    <div className="grid gap-3">
      <div role="group" aria-label="Qué hacer" className="grid grid-cols-2 gap-2">
        {(["copy", "move"] as const).map((m) => (
          <Button key={m} type="button" variant={mode === m ? "default" : "outline"} aria-pressed={mode === m} className="min-h-11" onClick={() => setMode(m)}>
            {m === "copy" ? "Copiar" : "Mover"}
          </Button>
        ))}
      </div>
      <div role="group" aria-label="Día de destino" className="flex flex-wrap gap-2">
        {shortcuts.map(([l, d]) => (
          <Button key={l} type="button" size="sm" variant={to === d ? "default" : "outline"} aria-pressed={to === d} className="min-h-11" onClick={() => setTo(d)}>
            {l}
          </Button>
        ))}
      </div>
      <Field label="Día" htmlFor="bulk-to">
        <Input id="bulk-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </Field>
      <Field label="Comida" htmlFor="bulk-meal">
        <Select id="bulk-meal" value={meal} onChange={(e) => setMeal(e.target.value as "" | Meal)}>
          <option value="">La misma</option>
          {Object.entries(MEAL_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <AllergenNote text={warning} />
      <Button
        className="min-h-11"
        disabled={busy || !to || (to === date && !meal && mode === "move")}
        onClick={async () => {
          const ok = await transfer(mode, ids, to === date && mode === "move" ? undefined : to, meal || undefined, `${mode === "copy" ? "Copiado" : "Movido"} a ${label(to)}`, warning);
          if (ok) onDone();
        }}
      >
        {mode === "copy" ? "Copiar" : "Mover"} {ids.length} {ids.length === 1 ? "toma" : "tomas"}
      </Button>
    </div>
  );
}

/** «⋯» de una comida o del día: copiar a hoy en un toque, copiar o mover a otro día, empezar a seleccionar. */
export function EntriesMenu({ title, ids, allergens, date, onSelect, testId }: { title: string; ids: string[]; allergens: Allergens; date: string; onSelect: () => void; testId: string }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "transfer">("menu");
  const { busy, transfer } = useBulk();
  const t = toIsoDay(today());
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setView("menu");
      }}
    >
      <Button variant="ghost" size="icon" className="size-9 max-md:size-11" aria-label={`Más acciones de ${title}`} data-testid={testId} onClick={() => setOpen(true)}>
        <MoreHorizontal className="size-4" />
      </Button>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {ids.length} {ids.length === 1 ? "toma" : "tomas"}
          </SheetDescription>
        </SheetHeader>
        {view === "menu" ? (
          <div className="grid gap-2">
            {date !== t ? (
              <Button
                className="min-h-11 justify-start"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  if (await transfer("copy", ids, t, undefined, "Copiado a hoy", copyWarning(allergens, ids))) setOpen(false);
                }}
              >
                <Copy /> Copiar a hoy
              </Button>
            ) : null}
            {date !== t ? <AllergenNote text={copyWarning(allergens, ids)} /> : null}
            <Button className="min-h-11 justify-start" variant="outline" onClick={() => setView("transfer")}>
              <MoveRight /> Copiar o mover a otro día…
            </Button>
            <Button
              className="min-h-11 justify-start"
              variant="outline"
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
            >
              Seleccionar…
            </Button>
          </div>
        ) : (
          <Transfer ids={ids} allergens={allergens} date={date} defaultMode="copy" onDone={() => setOpen(false)} />
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Barra de la selección: sobre la barra móvil (que mide ~4 rem), con el recuento anunciado. */
export function BulkBar({ ids, allergens, date, onClear }: { ids: string[]; allergens: Allergens; date: string; onClear: () => void }) {
  const [transferMode, setTransferMode] = useState<"copy" | "move" | null>(null);
  const { busy, remove } = useBulk();
  return (
    <>
      <div role="region" aria-label="Tomas seleccionadas" data-testid="bulk-bar" className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 border-t bg-background p-2 shadow-lg md:bottom-0 md:left-auto md:max-w-xl md:rounded-tl-lg md:border-l">
        <p aria-live="polite" className="px-1 pb-1 text-xs text-muted-foreground">
          {ids.length} {ids.length === 1 ? "seleccionada" : "seleccionadas"}
        </p>
        <div className="grid grid-cols-4 gap-1">
          <Button size="sm" variant="outline" className="min-h-11" disabled={!ids.length || busy} onClick={() => setTransferMode("copy")}>
            <Copy /> Copiar
          </Button>
          <Button size="sm" variant="outline" className="min-h-11" disabled={!ids.length || busy} onClick={() => setTransferMode("move")}>
            <MoveRight /> Mover
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="min-h-11"
            disabled={!ids.length || busy}
            onClick={async () => {
              if (await remove(ids)) onClear();
            }}
          >
            <Trash2 /> Borrar
          </Button>
          <Button size="sm" variant="ghost" className="min-h-11" onClick={onClear}>
            <X /> Cancelar
          </Button>
        </div>
      </div>
      <Sheet open={transferMode !== null} onOpenChange={(o) => !o && setTransferMode(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Copiar o mover</SheetTitle>
            <SheetDescription>
              {ids.length} {ids.length === 1 ? "toma" : "tomas"}
            </SheetDescription>
          </SheetHeader>
          <Transfer
            ids={ids}
            allergens={allergens}
            date={date}
            defaultMode={transferMode ?? "copy"}
            onDone={() => {
              setTransferMode(null);
              onClear();
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Hora de una toma (Madrid, «HH:mm»); se guarda al salir del campo y también sin red. «Quitar» la borra. */
export function EntryTime({ id, name, initial }: { id: string; name: string; initial: string | null }) {
  const refresh = useZoneRefresh();
  const [v, setV] = useState(initial ?? "");
  async function save(next: string) {
    if (next === (initial ?? "")) return;
    try {
      const r = await sendOrQueue(`/api/nutrition/entries/${id}`, { time: next || null }, `Hora de ${name}`, "PATCH");
      if (r === "sent") refresh();
      else toast.success("Sin conexión: la hora se guardará al volver la cobertura");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="flex items-center gap-2 pb-2 text-xs">
      <label htmlFor={`t-${id}`} className="text-muted-foreground">
        Hora
      </label>
      <Input id={`t-${id}`} type="time" className="h-11 w-32" value={v} aria-label={`Hora de ${name}`} onChange={(e) => setV(e.target.value)} onBlur={() => save(v)} />
      {v ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-11"
          onClick={() => {
            setV("");
            void save("");
          }}
        >
          Quitar hora
        </Button>
      ) : null}
    </div>
  );
}
