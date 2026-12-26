"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { useZoneRefresh } from "@/components/zone-refresh";
import { Field } from "@/components/form/chips";
import { Stepper } from "@/components/form/stepper";
import { BarcodeScanner } from "@/components/nutrition/barcode-scanner";
import { OwnFoodWithLabel } from "@/components/nutrition/micros-forms";
import { sortForMeal, type MealTemplateSummary } from "@/components/nutrition/meal-shortcuts";
import { MEAL_LABEL, defaultMeal } from "@/components/nutrition/meals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/client-api";
import { sendOrQueue } from "@/lib/offline/outbox";
import { allergenCheck, readFoodAllergens, warningText } from "@/lib/nutrition/allergens";
import { AllergenNote } from "@/components/nutrition/allergen-note";
import { formatNum } from "@/lib/format";
import { attribution, isLabSource, LAB_BADGE } from "@/lib/nutrition/reference/sources";
import { sortRecentsForMeal, type RecentFood } from "@/lib/nutrition/recent-foods-rank";

interface Food {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  servingSizeG: number | null;
  kcalPer100g: number | null;
  proteinPer100g: number | null;
  carbsPer100g: number | null;
  fatPer100g: number | null;
  nutriScore: string | null;
  /** NC1B: fuente (openfoodfacts | own | ciqual | usda), versión importada y nombre original de los de laboratorio */
  source?: string | null;
  sourceVersion?: string | null;
  originalName?: string | null;
  nameStatus?: string | null;
  /** v3.6 NC14 · alérgenos del producto (`{ tags, traces, known }`; null = sin datos) */
  allergens?: unknown;
}

/** Insignia solo para CIQUAL y USDA (nunca OFF, propios ni recetas). */
function LabBadge() {
  return <span className="inline-block rounded-sm border border-primary/40 px-1.5 text-xs font-medium text-foreground">{LAB_BADGE}</span>;
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

type AddTab = "menus" | "recents" | "search";

/**
 * Con `open`/`onOpenChange` lo controla el menú «+» del diario (sin botón propio); sin ellos lleva su botón (p. ej. «Hoy»).
 * `initialMode`/`initialTab` dicen por dónde se abre (escáner, menús…).
 */
export function AddFoodSheet({ date, menus = [], recents = [], triggerLabel, triggerClassName, open: openProp, onOpenChange, initialMode = "search", initialTab }: { date: string; menus?: MealTemplateSummary[]; recents?: RecentFood[]; triggerLabel?: string; triggerClassName?: string; open?: boolean; onOpenChange?: (o: boolean) => void; initialMode?: "search" | "scan"; initialTab?: AddTab }) {
  const refresh = useZoneRefresh();
  const controlled = openProp !== undefined;
  const [openState, setOpenState] = useState(false);
  const open = controlled ? openProp : openState;
  const setOpen = (o: boolean) => (controlled ? onOpenChange?.(o) : setOpenState(o));
  const [time, setTime] = useState("");
  const [meal, setMeal] = useState<string>(defaultMeal);
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim(), 450);
  const [results, setResults] = useState<Food[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<Food | null>(null);
  // v3.6 NC14 · tu lista de alergias (se pide una vez al elegir un alimento; sin red o sin lista, sin aviso)
  const [myAllergens, setMyAllergens] = useState<string[] | null>(null);
  useEffect(() => {
    if (!picked || myAllergens) return;
    let live = true;
    api<{ items: { tag: string }[] }>("/api/nutrition/allergies")
      .then((r) => live && setMyAllergens(r.items.map((i) => i.tag)))
      .catch(() => live && setMyAllergens([]));
    return () => {
      live = false;
    };
  }, [picked, myAllergens]);
  // Alimento reciente manual (sin producto): se reescala por gramo al confirmar.
  const [custom, setCustom] = useState<RecentFood | null>(null);
  const [grams, setGrams] = useState<number | null>(100);
  const allergenNote = picked && myAllergens?.length && !custom ? warningText(allergenCheck(myAllergens, readFoodAllergens(picked.allergens))) : null;
  const [busy, setBusy] = useState(false);
  // Escanear y «a mano» son vías secundarias dentro de «Buscar» (una sola acción principal por vista).
  const [mode, setMode] = useState<"search" | "scan" | "manual">(initialMode);
  // El menú «+» monta la hoja ya abierta: `onOpenChange` no se llama y la pestaña pedida solo llega aquí
  const [tab, setTab] = useState<AddTab | null>(initialTab ?? null);
  const sortedMenus = sortForMeal(menus, meal);
  const sortedRecents = sortRecentsForMeal(recents, meal);

  async function loadMenu(m: MealTemplateSummary) {
    setBusy(true);
    try {
      await api(`/api/nutrition/meal-templates/${m.id}/apply`, { body: { date, mealType: meal } });
      toast.success(`«${m.name}» cargado en ${MEAL_LABEL[meal as keyof typeof MEAL_LABEL].toLowerCase()}`);
      if (m.warning) toast.warning(`${m.name}: ${m.warning}`);
      setOpen(false);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (q.length < 2) return;
    let cancelled = false;
    // El estado de carga se actualiza dentro de la promesa, no en el cuerpo del efecto.
    Promise.resolve()
      .then(() => !cancelled && setSearching(true))
      .then(() => api<{ products: Food[]; source: string; warning?: string }>(`/api/nutrition/search?q=${encodeURIComponent(q)}`))
      .then((r) => {
        if (cancelled) return;
        setResults(r.products);
        setWarning(r.source === "cache" ? `OpenFoodFacts no disponible (${r.warning}); resultados del catálogo local.` : null);
      })
      .catch((e) => !cancelled && toast.error((e as Error).message))
      .finally(() => !cancelled && setSearching(false));
    return () => {
      cancelled = true;
    };
  }, [q]);

  const pick = (f: Food) => {
    setCustom(null);
    setPicked(f);
    setGrams(f.servingSizeG ?? 100);
  };

  /** Un toque en un reciente: precarga su cantidad habitual en la ficha de confirmación. */
  const pickRecent = (r: RecentFood) => {
    setGrams(r.usualG);
    if (r.product) {
      setCustom(null);
      setPicked({ id: r.product.id, name: r.name, brand: r.brand, barcode: null, servingSizeG: r.product.servingSizeG, kcalPer100g: r.product.kcalPer100g, proteinPer100g: r.product.proteinPer100g, carbsPer100g: r.product.carbsPer100g, fatPer100g: r.product.fatPer100g, nutriScore: r.product.nutriScore, allergens: r.product.allergens });
    } else if (r.perGram) {
      setCustom(r);
      setPicked({ id: r.key, name: r.name, brand: null, barcode: null, servingSizeG: null, kcalPer100g: r.perGram.kcal * 100, proteinPer100g: r.perGram.proteinG * 100, carbsPer100g: r.perGram.carbsG * 100, fatPer100g: r.perGram.fatG * 100, nutriScore: null });
    }
  };

  const confirmPicked = () => {
    if (!picked || !grams) return;
    if (custom?.perGram) {
      const g = custom.perGram;
      const r1 = (x: number) => Math.round(x * grams * 10) / 10;
      return add({ customName: custom.name, quantityG: grams, kcal: r1(g.kcal), proteinG: r1(g.proteinG), carbsG: r1(g.carbsG), fatG: r1(g.fatG), ...(g.fiberG != null ? { fiberG: r1(g.fiberG) } : {}) });
    }
    return add({ foodProductId: picked.id, quantityG: grams });
  };

  const [missing, setMissing] = useState<{ code: string; down: boolean } | null>(null);
  const onCode = useCallback(async (code: string) => {
    try {
      const res = await fetch(`/api/nutrition/products/${code}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMode("search");
        setPicked(data as Food);
        setGrams((data as Food).servingSizeG ?? 100);
        return;
      }
      // v3.4 NC3 · código que no está en Open Food Facts: se ofrece crear un alimento propio con esa etiqueta
      if (res.status === 404 || data?.details?.code === "off_down") setMissing({ code, down: data?.details?.code === "off_down" });
      else toast.error(data?.error ?? `Error ${res.status}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [setMissing]);

  async function add(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const r = await sendOrQueue("/api/nutrition/entries", { date, mealType: meal, ...(time ? { time } : {}), ...body }, `Comida: ${String(body.customName ?? picked?.name ?? "alimento")}`, "POST", { idempotent: true });
      toast.success(r === "queued" ? "Sin conexión: se añadirá al volver la cobertura" : "Añadido");
      setPicked(null);
      setCustom(null);
      setMode("search");
      setTime("");
      setOpen(false);
      if (r === "sent") refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const f = (k: FormData, n: string) => Number(String(k.get(n) ?? "0").replace(",", ".")) || 0;

  return (
    <Sheet open={open} onOpenChange={(o) => { setOpen(o); if (o) { setMode(initialMode); setTab(initialTab ?? null); } else { setPicked(null); setCustom(null); setMode("search"); } }}>
      {controlled ? null : (
        <SheetTrigger asChild>
          <Button size={triggerClassName ? "default" : "sm"} className={triggerClassName}>
            <Plus /> {triggerLabel ?? "Alimento"}
          </Button>
        </SheetTrigger>
      )}
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Añadir alimento</SheetTitle>
          <SheetDescription>Catálogo local (Hacendado y otras marcas españolas), OpenFoodFacts, escáner o manual.</SheetDescription>
        </SheetHeader>
        <Field label="Comida" htmlFor="meal">
          <Select id="meal" value={meal} onChange={(e) => setMeal(e.target.value)}>
            {Object.entries(MEAL_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Hora (opcional)" htmlFor="meal-time">
          <Input id="meal-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>

        {picked ? (
          <div className="grid gap-3 rounded-lg border p-3">
            <div>
              <div className="font-semibold">{picked.name}</div>
              <div className="text-xs text-muted-foreground">
                {picked.brand ?? (custom ? "Manual" : "—")} · {formatNum(picked.kcalPer100g)} kcal/100 g{picked.nutriScore ? ` · Nutri-Score ${picked.nutriScore}` : ""}
              </div>
              {isLabSource(picked.source) ? (
                <div className="mt-1 grid gap-0.5 text-xs text-muted-foreground" data-testid="lab-source">
                  <LabBadge />
                  <span>{attribution(picked.source, picked.sourceVersion)}</span>
                  {picked.originalName && picked.originalName !== picked.name ? <span>Nombre original: {picked.originalName}</span> : null}
                  {picked.nameStatus === "draft" ? <span>Nombre traducido automáticamente (pendiente de revisión)</span> : null}
                </div>
              ) : null}
            </div>
            {allergenNote ? (
              <p role="status" className="rounded-md border border-amber-600/60 bg-amber-50 p-2 text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" data-testid="allergen-warning">
                ⚠ {allergenNote}. Revisa la etiqueta; puedes añadirlo igualmente.
              </p>
            ) : null}
            <Field label="Cantidad">
              <Stepper label="Cantidad en gramos" value={grams} onChange={setGrams} step={10} max={5000} suffix="g" />
            </Field>
            {grams ? (
              <p className="text-sm tabular-nums">
                {formatNum(((picked.kcalPer100g ?? 0) * grams) / 100, 1)} kcal · P {formatNum(((picked.proteinPer100g ?? 0) * grams) / 100)} g · H{" "}
                {formatNum(((picked.carbsPer100g ?? 0) * grams) / 100)} g · G {formatNum(((picked.fatPer100g ?? 0) * grams) / 100)} g
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => { setPicked(null); setCustom(null); }}>
                Volver
              </Button>
              <Button disabled={!grams || busy} onClick={() => void confirmPicked()}>
                Añadir
              </Button>
            </div>
          </div>
        ) : (
          <Tabs value={tab ?? (recents.length ? "recents" : menus.length ? "menus" : "search")} onValueChange={(v) => setTab(v as AddTab)}>
            <TabsList className="h-auto min-h-11 w-full">
              <TabsTrigger value="menus" className="min-h-11">Menús</TabsTrigger>
              <TabsTrigger value="recents" className="min-h-11">Recientes</TabsTrigger>
              <TabsTrigger value="search" className="min-h-11">Buscar</TabsTrigger>
            </TabsList>
            <TabsContent value="menus" className="grid gap-2">
              {sortedMenus.length ? (
                <ul className="grid gap-2">
                  {sortedMenus.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void loadMenu(m)}
                        className="grid w-full gap-0.5 rounded-md border p-3 text-left text-sm hover:bg-accent disabled:opacity-50"
                      >
                        <span className="font-medium">
                          {m.name} · {m.kcal} kcal
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {m.mealType ? `${MEAL_LABEL[m.mealType]} · ` : ""}
                          {m.foods.join(", ")}
                        </span>
                        <AllergenNote text={m.warning} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Aún no tienes menús. Pulsa ★ en una toma para guardar sus alimentos con un nombre.</p>
              )}
            </TabsContent>
            <TabsContent value="recents" className="grid gap-2">
              {sortedRecents.length ? (
                <section aria-labelledby="recientes-titulo" className="grid gap-1">
                  <h3 id="recientes-titulo" className="text-sm font-semibold">
                    Recientes / Habituales
                  </h3>
                  <ul className="grid gap-1">
                    {sortedRecents.map((r) => (
                      <li key={r.key}>
                        <button
                          type="button"
                          onClick={() => pickRecent(r)}
                          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-2 py-2 text-left hover:bg-accent"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{r.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">{r.brand ?? (r.product ? "—" : "Manual")}</span>
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                            {formatNum(r.usualG)} g · {r.kcal} kcal
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : (
                <p className="text-sm text-muted-foreground">Aún no hay recientes: lo que añadas aparecerá aquí con tu cantidad habitual.</p>
              )}
            </TabsContent>
            <TabsContent value="search" className="grid gap-2">
              {mode === "scan" && missing ? (
                <div className="grid gap-3" data-testid="barcode-missing">
                  <p className="text-sm font-medium">{missing.down ? "No he podido consultar Open Food Facts" : "Este código no está en Open Food Facts"}</p>
                  <p className="text-xs text-muted-foreground">Crea un alimento propio con el código {missing.code}: puedes hacer una foto de la etiqueta o rellenarlo a mano.</p>
                  <OwnFoodWithLabel
                    barcode={missing.code}
                    onSaved={(f) => {
                      setMissing(null);
                      setMode("search");
                      setPicked(f as unknown as Food);
                      setGrams(f.servingSizeG ?? 100);
                    }}
                  />
                  <Button type="button" variant="outline" onClick={() => setMissing(null)}>
                    Escanear otro código
                  </Button>
                </div>
              ) : mode === "scan" ? (
                <div className="grid gap-2">
                  <BarcodeScanner onCode={onCode} />
                  <Button type="button" variant="outline" onClick={() => setMode("search")}>
                    Volver a buscar
                  </Button>
                </div>
              ) : mode === "manual" ? (
                <div className="grid gap-3">
                  <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const k = new FormData(e.currentTarget);
                    void add({
                      customName: String(k.get("name") ?? ""),
                      quantityG: f(k, "qty"),
                      kcal: f(k, "kcal"),
                      proteinG: f(k, "p"),
                      carbsG: f(k, "c"),
                      fatG: f(k, "g"),
                    });
                  }}
                >
                  <Field label="Alimento" htmlFor="m-name">
                    <Input id="m-name" name="name" required />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      ["qty", "Cantidad (g)"],
                      ["kcal", "Kcal"],
                      ["p", "Proteína (g)"],
                      ["c", "Hidratos (g)"],
                      ["g", "Grasa (g)"],
                    ].map(([n, l]) => (
                      <Field key={n} label={l} htmlFor={`m-${n}`}>
                        <Input id={`m-${n}`} name={n} inputMode="decimal" required />
                      </Field>
                    ))}
                  </div>
                  <Button type="submit" disabled={busy}>
                    Añadir
                  </Button>
                </form>
                  <Button type="button" variant="outline" onClick={() => setMode("search")}>
                    Volver a buscar
                  </Button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input className="pl-8" placeholder="p.ej. hacendado yogur griego" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar alimento" />
                  </div>
                  {warning ? <p className="text-xs text-muted-foreground">{warning}</p> : null}
                  {searching ? <p className="text-sm text-muted-foreground">Buscando…</p> : null}
                  <ul className="grid gap-1">
                    {results.map((r) => (
                      <li key={r.id}>
                        <button type="button" onClick={() => pick(r)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-accent">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{r.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">{isLabSource(r.source) ? <LabBadge /> : (r.brand ?? "—")}</span>
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{r.kcalPer100g != null ? `${formatNum(r.kcalPer100g)} kcal` : "s/d"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="button" variant="outline" onClick={() => setMode("scan")}>
                      Escanear código
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setMode("manual")}>
                      Añadir a mano
                    </Button>
                  </div>
                </>
              )}
            </TabsContent>
          </Tabs>
        )}
      </SheetContent>
    </Sheet>
  );
}
