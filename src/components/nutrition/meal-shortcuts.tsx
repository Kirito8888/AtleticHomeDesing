"use client";

import { useState } from "react";
import { ListPlus, Repeat, Star, X } from "lucide-react";
import { toast } from "sonner";

import { AllergenNote } from "@/components/nutrition/allergen-note";
import { useZoneRefresh } from "@/components/zone-refresh";
import { MEAL_LABEL } from "@/components/nutrition/meals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { api } from "@/lib/client-api";
import { sendOrQueue } from "@/lib/offline/outbox";
import { confirmDialog } from "@/components/ui/confirm-dialog";

type Meal = keyof typeof MEAL_LABEL;

/** Plantilla de comida habitual tal como la da `listMealTemplates`. */
export type MealTemplateSummary = { id: string; name: string; mealType: Meal | null; items: number; kcal: number; foods: string[]; warning?: string | null };

function useRun() {
  const refresh = useZoneRefresh();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    run: async (fn: () => Promise<unknown>, ok: string) => {
      setBusy(true);
      try {
        await fn();
        toast.success(ok);
        refresh();
        return true;
      } catch (e) {
        toast.error((e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
}

const MEAL_ORDER = Object.keys(MEAL_LABEL) as Meal[];

/** Agrupa las plantillas por toma (en el orden del día); las que no tienen toma van al final, en «Otras». */
export function groupByMeal(templates: MealTemplateSummary[]) {
  const groups: Array<{ key: string; label: string; items: MealTemplateSummary[] }> = [];
  for (const m of MEAL_ORDER) {
    const items = templates.filter((t) => t.mealType === m);
    if (items.length) groups.push({ key: m, label: MEAL_LABEL[m], items });
  }
  const loose = templates.filter((t) => !t.mealType);
  if (loose.length) groups.push({ key: "none", label: "Otras", items: loose });
  return groups;
}

/** Ordena los menús para una toma: primero los guardados en esa toma, luego el resto (orden estable). */
export function sortForMeal(templates: MealTemplateSummary[], mealType: string) {
  return [...templates.filter((t) => t.mealType === mealType), ...templates.filter((t) => t.mealType !== mealType)];
}

/** «Repetir de ayer»: una toma entera de ayer en un toque (atajo visible; `outline`, ≥ 44 px en móvil). */
export function RepeatYesterday({ date, yesterday }: { date: string; yesterday: { fromDay: string; meals: Array<{ mealType: Meal; items: number; kcal: number; warning?: string | null }> } }) {
  const { busy, run } = useRun();
  if (!yesterday.meals.length) return null;
  return (
    <section aria-label="Repetir de ayer" className="mb-4 grid gap-1.5">
      <h2 className="text-xs font-medium text-muted-foreground">Repetir de ayer</h2>
      <div className="flex flex-wrap gap-1.5">
        {yesterday.meals.map((m) => (
          <Button
            key={m.mealType}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              // v3.4 NC2 · por la bandeja y con clave: sin red se copia al volver, y un doble toque no duplica
              run(async () => {
                const r = await sendOrQueue("/api/nutrition/meals/copy", { fromDate: yesterday.fromDay, toDate: date, mealType: m.mealType }, `Repetir ${MEAL_LABEL[m.mealType].toLowerCase()} de ayer`, "POST", { idempotent: true });
                if (m.warning) toast.warning(`${MEAL_LABEL[m.mealType]} de ayer: ${m.warning}`);
                if (r === "queued") throw new Error("Sin conexión: se copiará al volver la cobertura");
              }, `${MEAL_LABEL[m.mealType]} de ayer añadido`)
            }
          >
            <Repeat /> {MEAL_LABEL[m.mealType]} · {m.kcal} kcal
          </Button>
        ))}
      </div>
      {yesterday.meals.map((m) => (m.warning ? <AllergenNote key={m.mealType} text={`${MEAL_LABEL[m.mealType]}: ${m.warning}`} /> : null))}
    </section>
  );
}

/** Gestión de menús (cargar o borrar), dentro de «Cocina y herramientas». Para cargar a una toma, lo habitual es «+ Alimento › Menús». */
export function MenuManager({ date, favorites }: { date: string; favorites: MealTemplateSummary[] }) {
  const { busy, run } = useRun();
  if (!favorites.length) return null;
  return (
    <section aria-label="Menús de comidas" className="grid gap-1.5">
      <h2 className="text-xs font-medium text-muted-foreground">Menús · un toque los añade a su toma</h2>
      {groupByMeal(favorites).map((g) => (
        <div key={g.key} role="group" aria-label={`Menús de ${g.label.toLowerCase()}`} className="flex flex-wrap items-center gap-1.5">
          <span className="w-full text-xs text-muted-foreground">{g.label}</span>
          {g.items.map((f) => (
            <span key={f.id} className="inline-flex items-center rounded-md border text-sm">
              <button
                type="button"
                disabled={busy}
                title={f.foods.join(", ")}
                className="flex min-h-11 items-center gap-1.5 py-1.5 pr-1 pl-3 text-left"
                onClick={() =>
                  run(async () => {
                    await api(`/api/nutrition/meal-templates/${f.id}/apply`, { body: { date } });
                    if (f.warning) toast.warning(`${f.name}: ${f.warning}`);
                  }, `«${f.name}» cargado`)
                }
              >
                <Star className="size-3.5 shrink-0 fill-current text-amber-500" />
                <span>
                  {f.name} · {f.kcal} kcal
                  <AllergenNote text={f.warning} />
                </span>
              </button>
              <button
                type="button"
                aria-label={`Borrar menú ${f.name}`}
                className="grid size-11 place-items-center text-muted-foreground hover:text-foreground"
                onClick={async () => {
                  if (await confirmDialog({ title: `¿Borrar el menú «${f.name}»?`, description: "Lo ya registrado no cambia.", confirmLabel: "Borrar", destructive: true })) {
                    void run(() => api(`/api/nutrition/meal-templates/${f.id}`, { method: "DELETE" }), "Menú borrado");
                  }
                }}
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      ))}
    </section>
  );
}

/** Botón ★ de cada toma del día: guarda sus alimentos y cantidades como menú con nombre propio. */
export function SaveMealFavorite({ date, mealType, existing = [] }: { date: string; mealType: Meal; existing?: string[] }) {
  const { busy, run } = useRun();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(`Menú ${MEAL_LABEL[mealType].toLowerCase()}`);
  const clean = name.trim();
  const replaces = existing.includes(clean);
  const label = MEAL_LABEL[mealType].toLowerCase();
  return (
    <Sheet open={open} onOpenChange={(o) => { setOpen(o); if (o) setName(`Menú ${MEAL_LABEL[mealType].toLowerCase()}`); }}>
      <SheetTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-7 max-md:size-11" aria-label={`Guardar ${label} como menú`}>
          <Star className="size-4" />
        </Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Guardar {label} como menú</SheetTitle>
          <SheetDescription>Se guardan los alimentos y cantidades de esta toma. Otro día lo cargas en un toque, aquí o desde «Alimento».</SheetDescription>
        </SheetHeader>
        <form
          className="grid gap-3 px-4 pb-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!clean) return;
            const ok = await run(() => api("/api/nutrition/meal-templates", { body: { name: clean, date, mealType } }), `«${clean}» guardado en menús`);
            if (ok) setOpen(false);
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor={`tpl-name-${mealType}`}>Nombre del menú</Label>
            <Input id={`tpl-name-${mealType}`} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" />
            {replaces ? <p className="text-xs text-amber-600 dark:text-amber-400">Ya tienes un menú con ese nombre: se sustituirá.</p> : null}
          </div>
          <Button type="submit" disabled={busy || !clean}>
            {replaces ? "Sustituir" : "Guardar menú"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** «Cargar menú» en una toma: vuelca cualquier menú en esta toma (primero los suyos). */
export function LoadTemplate({ date, mealType, templates }: { date: string; mealType: Meal; templates: MealTemplateSummary[] }) {
  const { busy, run } = useRun();
  const [open, setOpen] = useState(false);
  if (!templates.length) return null;
  const label = MEAL_LABEL[mealType].toLowerCase();
  const sorted = sortForMeal(templates, mealType);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-7 max-md:size-11" aria-label={`Cargar menú en ${label}`}>
          <ListPlus className="size-4" />
        </Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Cargar menú en {label}</SheetTitle>
          <SheetDescription>Sus alimentos se añaden a esta toma con las mismas cantidades.</SheetDescription>
        </SheetHeader>
        <ul className="grid gap-2 overflow-y-auto px-4 pb-4">
          {sorted.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                disabled={busy}
                className="grid w-full gap-0.5 rounded-md border p-3 text-left text-sm hover:bg-accent disabled:opacity-50"
                onClick={async () => {
                  const ok = await run(async () => {
                    await api(`/api/nutrition/meal-templates/${t.id}/apply`, { body: { date, mealType } });
                    if (t.warning) toast.warning(`${t.name}: ${t.warning}`);
                  }, `«${t.name}» cargado en ${label}`);
                  if (ok) setOpen(false);
                }}
              >
                <span className="font-medium">
                  {t.name} · {t.kcal} kcal
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {t.mealType ? `${MEAL_LABEL[t.mealType]} · ` : ""}
                  {t.foods.join(", ")}
                </span>
                <AllergenNote text={t.warning} />
              </button>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
