"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { AllergenNote } from "@/components/nutrition/allergen-note";
import { MEAL_LABEL } from "@/components/nutrition/meals";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client-api";

type Item = { id: string; kind: "FOOD" | "MEAL" | "RECIPE"; name: string; mealType: keyof typeof MEAL_LABEL; time: string | null; description: string; kcal: number | null; active: boolean; startDate: string; endDate: string | null; warning?: string | null };
type Opt = { id: string; name: string };
const DAYS: Array<[number, string]> = [[1, "L"], [2, "M"], [3, "X"], [4, "J"], [5, "V"], [6, "S"], [0, "D"]];
const KIND_LABEL = { FOOD: "Alimento", MEAL: "Comida favorita", RECIPE: "Receta" } as const;
const selectCls = "min-h-11 w-full rounded-md border bg-background px-3 text-sm";

export function RecurringManager({ items, meals, recipes, foods, todayIso }: { items: Item[]; meals: Opt[]; recipes: Opt[]; foods: Array<Opt & { usualG: number }>; todayIso: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<"FOOD" | "MEAL" | "RECIPE">("MEAL");
  const [target, setTarget] = useState("");
  const [grams, setGrams] = useState("100");
  const [servings, setServings] = useState("1");
  const [mealType, setMealType] = useState<keyof typeof MEAL_LABEL>("BREAKFAST");
  const [time, setTime] = useState("");
  const [repeat, setRepeat] = useState<"DAILY" | "WEEKDAYS" | "EVERY_N">("DAILY");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [everyN, setEveryN] = useState("2");
  const [busy, setBusy] = useState(false);
  const options = kind === "FOOD" ? foods : kind === "MEAL" ? meals : recipes;

  const create = async () => {
    setBusy(true);
    try {
      const common = { mealType, time: time || null, repeat, weekdays, everyN: repeat === "EVERY_N" ? Number(everyN) : null, startDate: todayIso };
      const body = kind === "FOOD" ? { kind, foodProductId: target, quantityG: Number(grams), ...common } : kind === "MEAL" ? { kind, mealTemplateId: target, ...common } : { kind, recipeId: target, servings: Number(servings), ...common };
      await api("/api/nutrition/recurring", { method: "POST", body });
      toast.success("Recurrente creado");
      setTarget("");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const patch = async (id: string, body: object) => {
    try {
      await api(`/api/nutrition/recurring/${id}`, { method: "PATCH", body });
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const remove = async (it: Item) => {
    if (!(await confirmDialog({ title: `¿Quitar «${it.name}»?`, description: "Deja de salir como borrador. Lo ya anotado no cambia.", confirmLabel: "Quitar" }))) return;
    try {
      await api(`/api/nutrition/recurring/${it.id}`, { method: "DELETE" });
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="grid gap-4">
      <Card className="gap-3 py-4">
        <CardContent className="grid gap-3 px-4">
          <h2 className="text-sm font-semibold">Nuevo recurrente</h2>
          <div className="grid gap-1.5">
            <Label htmlFor="rc-kind">Qué se repite</Label>
            <select id="rc-kind" className={selectCls} value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setTarget(""); }}>
              {(Object.keys(KIND_LABEL) as Array<keyof typeof KIND_LABEL>).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="rc-target">{KIND_LABEL[kind]}</Label>
            <select id="rc-target" className={selectCls} value={target} onChange={(e) => { setTarget(e.target.value); const f = foods.find((x) => x.id === e.target.value); if (f) setGrams(String(f.usualG)); }}>
              <option value="">Elige…</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            {!options.length ? <p className="text-xs text-muted-foreground">{kind === "FOOD" ? "Aquí salen los alimentos que has anotado hace poco." : "Aún no tienes ninguno guardado."}</p> : null}
          </div>
          {kind === "FOOD" ? (
            <div className="grid gap-1.5"><Label htmlFor="rc-grams">Cantidad (g)</Label><Input id="rc-grams" inputMode="decimal" className="min-h-11" value={grams} onChange={(e) => setGrams(e.target.value)} /></div>
          ) : null}
          {kind === "RECIPE" ? (
            <div className="grid gap-1.5"><Label htmlFor="rc-serv">Raciones</Label><Input id="rc-serv" inputMode="decimal" className="min-h-11" value={servings} onChange={(e) => setServings(e.target.value)} /></div>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="rc-meal">Comida</Label>
              <select id="rc-meal" className={selectCls} value={mealType} onChange={(e) => setMealType(e.target.value as typeof mealType)}>
                {(Object.keys(MEAL_LABEL) as Array<keyof typeof MEAL_LABEL>).map((m) => <option key={m} value={m}>{MEAL_LABEL[m]}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5"><Label htmlFor="rc-time">Hora (Madrid, opcional)</Label><Input id="rc-time" type="time" className="min-h-11" value={time} onChange={(e) => setTime(e.target.value)} /></div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="rc-repeat">Cada…</Label>
            <select id="rc-repeat" className={selectCls} value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)}>
              <option value="DAILY">Cada día</option>
              <option value="WEEKDAYS">Ciertos días de la semana</option>
              <option value="EVERY_N">Cada N días</option>
            </select>
          </div>
          {repeat === "WEEKDAYS" ? (
            <div role="group" aria-label="Días de la semana" className="flex flex-wrap gap-2">
              {DAYS.map(([n, l]) => (
                <button key={n} type="button" aria-pressed={weekdays.includes(n)} onClick={() => setWeekdays((w) => (w.includes(n) ? w.filter((x) => x !== n) : [...w, n]))} className={`size-11 rounded-md border text-sm ${weekdays.includes(n) ? "bg-primary text-primary-foreground" : ""}`}>{l}</button>
              ))}
            </div>
          ) : null}
          {repeat === "EVERY_N" ? (
            <div className="grid gap-1.5"><Label htmlFor="rc-n">Cada cuántos días (2–60)</Label><Input id="rc-n" inputMode="numeric" className="min-h-11" value={everyN} onChange={(e) => setEveryN(e.target.value)} /></div>
          ) : null}
          <p className="text-xs text-muted-foreground">Empieza hoy. Los días son de Madrid.</p>
          <Button className="min-h-11" disabled={busy || !target} onClick={create} data-testid="recurring-create">Crear recurrente</Button>
        </CardContent>
      </Card>

      <section aria-label="Tus recurrentes" className="grid gap-2" data-testid="recurring-list">
        {!items.length ? <p className="text-sm text-muted-foreground">Aún no tienes ningún recurrente.</p> : null}
        {items.map((it) => (
          <Card key={it.id} className="gap-2 py-3">
            <CardContent className="grid gap-2 px-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{it.name}{it.active ? "" : " (en pausa)"}</div>
                  <div className="text-xs text-muted-foreground">{KIND_LABEL[it.kind]} · {MEAL_LABEL[it.mealType]}{it.time ? ` · ${it.time}` : ""} · {it.description}</div>
                  <AllergenNote text={it.warning} />
                </div>
                <span className="shrink-0 tabular-nums text-muted-foreground">{it.kcal != null ? `≈ ${it.kcal} kcal` : "sin datos"}</span>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="min-h-11 flex-1" onClick={() => patch(it.id, { active: !it.active })}>{it.active ? "Pausar" : "Reanudar"}</Button>
                <Button variant="outline" className="min-h-11 flex-1" onClick={() => remove(it)}>Quitar</Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
