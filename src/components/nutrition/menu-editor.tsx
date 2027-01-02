"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Chips, Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { localDay } from "@/lib/dates";
import { api } from "@/lib/client-api";
import type { DraftItem, MenuDraft } from "@/lib/nutrition/menu";
import { PLAN_MEALS, type PlanMeal } from "@/lib/nutrition/planning";

type Recipe = { id: string; name: string; servings: number };
type Product = { id: string; name: string; brand: string | null; kcalPer100g: number | null };
type Day = Record<PlanMeal, DraftItem[]>;
const emptyDay = (): Day => ({ BREAKFAST: [], LUNCH: [], SNACK: [], DINNER: [] });
const MEALS = Object.keys(PLAN_MEALS) as PlanMeal[];

function toDays(d?: MenuDraft): Day[] {
  if (!d) return [emptyDay()];
  return d.days.map((x) => ({ ...emptyDay(), ...Object.fromEntries(MEALS.map((m) => [m, x.meals[m] ?? []])) }));
}

/**
 * v3.6 NC13 · Editor de menú de la profesional: días × comidas con recetas suyas y alimentos (búsqueda de siempre).
 * Guardar deja un borrador; «Enviar» lo congela y le llega a la clienta como borrador. En una ficha sin cuenta, «Aplicar al plan».
 */
export function MenuEditor({
  clientId,
  menuId,
  initial,
  names,
  status,
  managed,
  recipes,
  warnings = {},
}: {
  clientId: string;
  menuId: string | null;
  initial?: MenuDraft;
  names?: Record<string, string>;
  status: string;
  managed: boolean;
  recipes: Recipe[];
  /** v3.6 NC14 · `día:comida:posición:id` → aviso de alérgenos (solo si la clienta comparte sus alergias). */
  warnings?: Record<string, string>;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [days, setDays] = useState<Day[]>(toDays(initial));
  const [labels, setLabels] = useState<Record<string, string>>(names ?? {});
  const [busy, setBusy] = useState(false);
  const [day, setDay] = useState(0);
  const [meal, setMeal] = useState<PlanMeal | null>("LUNCH");
  const [kind, setKind] = useState<"RECIPE" | "FOOD" | null>(recipes.length ? "RECIPE" : "FOOD");
  const [recipeId, setRecipeId] = useState(recipes[0]?.id ?? "");
  const [servings, setServings] = useState("1");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Product[]>([]);
  const [foodId, setFoodId] = useState("");
  const [grams, setGrams] = useState("100");
  const [start, setStart] = useState(() => localDay(new Date()));
  const editable = status === "DRAFT";
  const num = (v: string) => Number(v.replace(",", "."));

  const draft = (): MenuDraft => ({
    name: name.trim(),
    note: note.trim() || null,
    days: days.map((d) => ({ meals: Object.fromEntries(MEALS.filter((m) => d[m].length).map((m) => [m, d[m]])) as MenuDraft["days"][number]["meals"] })),
  });

  async function guard<T>(fn: () => Promise<T>, ok?: string): Promise<T | null> {
    setBusy(true);
    try {
      const r = await fn();
      if (ok) toast.success(ok);
      return r;
    } catch (e) {
      toast.error((e as Error).message, { duration: 10_000 });
      return null;
    } finally {
      setBusy(false);
    }
  }
  /** Guarda (crea o actualiza) y devuelve el id. */
  async function save(): Promise<string | null> {
    if (!name.trim()) {
      toast.error("Ponle un nombre al menú");
      return null;
    }
    if (menuId) {
      const r = await guard(() => api(`/api/coach/menus/${menuId}`, { method: "PUT", body: draft() }));
      return r ? menuId : null;
    }
    const r = await guard(() => api<{ id: string }>(`/api/coach/athletes/${clientId}/menus`, { body: draft() }));
    return r?.id ?? null;
  }
  async function search() {
    if (q.trim().length < 2) return;
    const r = await guard(() => api<{ products: Product[] }>(`/api/nutrition/search?q=${encodeURIComponent(q.trim())}`));
    if (r) {
      setFound(r.products.filter((p) => p.kcalPer100g != null).slice(0, 20));
      setFoodId(r.products.find((p) => p.kcalPer100g != null)?.id ?? "");
    }
  }
  function add() {
    if (!meal) return;
    let item: DraftItem;
    if (kind === "RECIPE") {
      if (!recipeId) return;
      item = { kind: "RECIPE", recipeId, servings: num(servings) || 1 };
      setLabels((l) => ({ ...l, [recipeId]: recipes.find((r) => r.id === recipeId)?.name ?? "Receta" }));
    } else {
      const p = found.find((f) => f.id === foodId);
      if (!p) return;
      item = { kind: "FOOD", foodId, grams: num(grams) || 100 };
      setLabels((l) => ({ ...l, [foodId]: p.name }));
    }
    setDays((ds) => ds.map((d, i) => (i === day ? { ...d, [meal]: [...d[meal], item] } : d)));
  }
  const label = (i: DraftItem) => labels[i.kind === "RECIPE" ? i.recipeId : i.foodId] ?? "…";
  const detail = (i: DraftItem) => (i.kind === "RECIPE" ? `${i.servings} ${i.servings === 1 ? "ración" : "raciones"}` : `${Math.round(i.grams)} g`);

  return (
    <div className="grid gap-4 text-sm" data-testid="menu-editor">
      {editable ? null : <p className="rounded-md border p-2" data-testid="menu-readonly">Este menú ya está enviado ({status.toLowerCase()}): solo se puede retirar.</p>}
      <div className="grid gap-3 rounded-md border p-3">
        <Field label="Nombre del menú" htmlFor="mn-name">
          <Input id="mn-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} disabled={!editable} />
        </Field>
        <Field label="Nota (opcional)" htmlFor="mn-note">
          <Textarea id="mn-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} disabled={!editable} />
        </Field>
      </div>

      {editable ? (
        <fieldset className="grid gap-3 rounded-md border p-3" disabled={busy}>
          <legend className="px-1 text-xs text-muted-foreground">Añadir al menú</legend>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Día" htmlFor="mn-day">
              <Select id="mn-day" value={String(day)} onChange={(e) => setDay(Number(e.target.value))}>
                {days.map((_, i) => (
                  <option key={i} value={i}>
                    Día {i + 1}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-end">
              <Button type="button" variant="outline" className="min-h-11 w-full" disabled={days.length >= 14} onClick={() => { setDays((d) => [...d, emptyDay()]); setDay(days.length); }}>
                + Día
              </Button>
            </div>
          </div>
          <Chips label="Comida" options={MEALS.map((m) => ({ value: m, label: PLAN_MEALS[m] }))} value={meal} onChange={setMeal} />
          <Chips label="Qué" options={[{ value: "RECIPE", label: "Receta" }, { value: "FOOD", label: "Alimento" }]} value={kind} onChange={setKind} />
          {kind === "RECIPE" ? (
            recipes.length ? (
              <div className="grid grid-cols-[1fr_6rem] gap-2">
                <Field label="Receta" htmlFor="mn-recipe">
                  <Select id="mn-recipe" value={recipeId} onChange={(e) => setRecipeId(e.target.value)}>
                    {recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Raciones" htmlFor="mn-serv">
                  <Input id="mn-serv" inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} />
                </Field>
              </div>
            ) : (
              <p className="text-muted-foreground">No tienes recetas propias: usa alimentos o crea recetas en Nutrición.</p>
            )
          ) : (
            <div className="grid gap-2">
              <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                <Field label="Buscar alimento" htmlFor="mn-q">
                  <Input id="mn-q" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} />
                </Field>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => void search()}>
                  Buscar
                </Button>
              </div>
              {found.length ? (
                <div className="grid grid-cols-[1fr_6rem] gap-2">
                  <Field label="Alimento" htmlFor="mn-food">
                    <Select id="mn-food" value={foodId} onChange={(e) => setFoodId(e.target.value)}>
                      {found.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.brand ? ` (${p.brand})` : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Gramos" htmlFor="mn-grams">
                    <Input id="mn-grams" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} />
                  </Field>
                </div>
              ) : null}
            </div>
          )}
          <Button type="button" className="min-h-11" onClick={add} disabled={!meal || (kind === "RECIPE" ? !recipeId : !foodId)}>
            Añadir al día {day + 1}
          </Button>
        </fieldset>
      ) : null}

      <ol className="grid gap-2" aria-label="Días del menú">
        {days.map((d, di) => (
          <li key={di} className="rounded-md border p-2" data-testid="editor-day">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">Día {di + 1}</span>
              {editable && days.length > 1 ? (
                <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`Quitar el día ${di + 1}`} onClick={() => { setDays((x) => x.filter((_, i) => i !== di)); setDay(0); }}>
                  Quitar día
                </Button>
              ) : null}
            </div>
            {MEALS.every((m) => !d[m].length) ? <p className="text-xs text-muted-foreground">Vacío.</p> : null}
            {MEALS.filter((m) => d[m].length).map((m) => (
              <div key={m} className="mt-1">
                <p className="text-xs font-medium text-muted-foreground">{PLAN_MEALS[m]}</p>
                <ul>
                  {d[m].map((it, ii) => (
                    <li key={ii} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate">
                        {label(it)} <span className="text-xs text-muted-foreground">· {detail(it)}</span>
                        {warnings[`${di}:${m}:${ii}:${it.kind === "RECIPE" ? it.recipeId : it.foodId}`] ? (
                          <span className="block whitespace-normal text-xs font-medium text-amber-800 dark:text-amber-300" data-testid="allergen-warning">
                            ⚠ {warnings[`${di}:${m}:${ii}:${it.kind === "RECIPE" ? it.recipeId : it.foodId}`]}
                          </span>
                        ) : null}
                      </span>
                      {editable ? (
                        <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`Quitar ${label(it)}`} onClick={() => setDays((x) => x.map((dd, i) => (i === di ? { ...dd, [m]: dd[m].filter((_, k) => k !== ii) } : dd)))}>
                          Quitar
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2">
        {editable ? (
          <>
            <Button
              type="button"
              className="min-h-11"
              disabled={busy}
              onClick={async () => {
                const id = await save();
                if (id) {
                  toast.success("Borrador guardado");
                  if (!menuId) router.replace(`/coach/athletes/${clientId}/menus/${id}`);
                  else router.refresh();
                }
              }}
            >
              Guardar borrador
            </Button>
            {managed ? (
              <div className="flex flex-wrap items-end gap-2" data-testid="menu-apply">
                <Field label="El día 1 cae el" htmlFor="mn-start">
                  <Input id="mn-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
                </Field>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy}
                  onClick={async () => {
                    if (!(await confirmDialog({ title: "¿Aplicar al plan de la ficha?", description: "Se añadirá el menú entero a su plan de comidas.", confirmLabel: "Aplicar" }))) return;
                    const id = await save();
                    if (!id) return;
                    const r = await guard(() => api(`/api/coach/menus/${id}/apply`, { body: { startDate: start } }), "Aplicado al plan de la ficha");
                    if (r) router.push(`/coach/athletes/${clientId}/menus`);
                  }}
                >
                  Aplicar al plan de la ficha
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={async () => {
                  if (!(await confirmDialog({ title: "¿Enviar el menú?", description: "Le llegará como borrador; no entra en su plan hasta que lo acepte. Ya no podrás editarlo.", confirmLabel: "Enviar" }))) return;
                  const id = await save();
                  if (!id) return;
                  const r = await guard(() => api(`/api/coach/menus/${id}/send`, { method: "POST", body: {} }), "Menú enviado");
                  if (r) router.push(`/coach/athletes/${clientId}/menus`);
                }}
              >
                Guardar y enviar
              </Button>
            )}
            {menuId ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                disabled={busy}
                onClick={async () => {
                  if (!(await confirmDialog({ title: "¿Borrar este borrador?", confirmLabel: "Borrar", destructive: true }))) return;
                  const r = await guard(() => api(`/api/coach/menus/${menuId}`, { method: "DELETE" }));
                  if (r !== null) router.push(`/coach/athletes/${clientId}/menus`);
                }}
              >
                Borrar
              </Button>
            ) : null}
          </>
        ) : status === "SENT" || status === "PARTIAL" ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={async () => {
              if (!(await confirmDialog({ title: "¿Retirar el menú?", description: "Lo que ya aceptó se queda en su plan.", confirmLabel: "Retirar", destructive: true }))) return;
              const r = await guard(() => api(`/api/coach/menus/${menuId}/withdraw`, { method: "POST", body: {} }), "Menú retirado");
              if (r) router.push(`/coach/athletes/${clientId}/menus`);
            }}
          >
            Retirar menú
          </Button>
        ) : null}
      </div>
    </div>
  );
}
