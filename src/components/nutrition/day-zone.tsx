"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { AddMenu } from "@/components/nutrition/add-menu";
import { BulkBar, EntriesMenu, EntryTime } from "@/components/nutrition/diary-bulk-ui";
import { DeleteEntry, IronToggle } from "@/components/nutrition/delete-entry";
import { LoadTemplate, MenuManager, RepeatYesterday, SaveMealFavorite } from "@/components/nutrition/meal-shortcuts";
import { MEAL_LABEL } from "@/components/nutrition/meals";
import { SleepAndGlucose } from "@/components/health/glucose-day";
import { RecurringDrafts } from "@/components/nutrition/recurring-drafts";
import { WaterCard } from "@/components/nutrition/water-card";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ZoneProvider, useZoneData } from "@/components/zone-refresh";
import { addDays, dateOnly, today, toIsoDay } from "@/lib/dates";
import { capitalizeFirst, formatDate, formatNum, formatTime } from "@/lib/format";
import { madridTimeOf } from "@/lib/nutrition/entry-time-client";
import { DayTargetSheet } from "@/components/nutrition/day-target-sheet";
import { CARB_DAY_LABEL } from "@/lib/nutrition/carbs";
import type { NutritionDayView } from "@/lib/nutrition/day-view";
import { entryNutrients, formatNutrient, NUTRIENT_GROUPS, NUTRIENT_KEYS, nutrientDef } from "@/lib/nutrition/nutrients";

/** v3.4 NC1 · Nutrientes de una toma (los que trae su alimento); sin ninguno, «sin datos». */
function EntryNutrients({ entry }: { entry: Parameters<typeof entryNutrients>[0] }) {
  const n = entryNutrients(entry);
  const keys = NUTRIENT_KEYS.filter((k) => n[k] != null);
  if (!keys.length) return <p className="pb-2 text-xs text-muted-foreground">Nutrientes: sin datos (este alimento solo trae kcal y macros).</p>;
  return (
    <div className="grid gap-2 pb-2 text-xs">
      {NUTRIENT_GROUPS.map((g) => {
        const ks = keys.filter((k) => nutrientDef(k).group === g.id);
        if (!ks.length) return null;
        return (
          <dl key={g.id} className="grid grid-cols-[1fr_auto] gap-x-3" aria-label={g.label}>
            {ks.map((k) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{nutrientDef(k).label}</dt>
                <dd className="tabular-nums">{formatNutrient(n[k]!, nutrientDef(k).unit)}</dd>
              </div>
            ))}
          </dl>
        );
      })}
    </div>
  );
}

/** Zona de `/nutrition` (O16): todo lo que cambia al registrar o quitar; se recarga con `GET /api/nutrition/day-view`. */
export function NutritionDayZone({ initial, date, showIron }: { initial: NutritionDayView; date: string; showIron: boolean }) {
  const { data, reload } = useZoneData(initial, `/api/nutrition/day-view?date=${date}`);
  const { day, allergens, yesterday, favorites, water, recents, drafts, fasting, sleepHours, glucose, glucoseUnit, glucoseTarget, appleEnergy } = data;
  const totals = day.totals as Record<"kcal" | "proteinG" | "carbsG" | "fatG", number>;
  const prev = toIsoDay(addDays(dateOnly(date), -1));
  const next = toIsoDay(addDays(dateOnly(date), 1));
  const isToday = date === toIsoDay(today());
  const meals = Object.keys(MEAL_LABEL) as Array<keyof typeof MEAL_LABEL>;
  // v3.4 NC2 · selección de tomas (copiar, mover, borrar con deshacer)
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (ids: string[], on: boolean) => setSel((p) => { const n = new Set(p); for (const i of ids) { if (on) n.add(i); else n.delete(i); } return n; });
  const startSelect = (ids: string[]) => { setSelecting(true); setSel(new Set(ids)); };
  const stopSelect = () => { setSelecting(false); setSel(new Set()); };

  return (
    <ZoneProvider reload={reload}>
      <PageHeader title="Nutrición" action={<AddMenu date={date} menus={favorites} recents={recents} />} />
      <div className="mb-4 flex items-center justify-between">
        <Button asChild variant="ghost" size="icon" aria-label="Día anterior">
          <Link href={`?date=${prev}`}>
            <ChevronLeft />
          </Link>
        </Button>
        <div className="text-center">
          <div className="font-semibold">{capitalizeFirst(formatDate(date, { weekday: "long", day: "numeric", month: "long" }))}</div>
          {day.target.label && !day.carbsAdjusted ? (
            <div className="text-xs text-muted-foreground" data-testid="day-target-source">{day.target.label}</div>
          ) : day.carbsAdjusted ? (
            <div className="text-xs text-muted-foreground">Hidratos de {CARB_DAY_LABEL[day.carbDay]}</div>
          ) : day.isTrainingDay ? (
            <div className="text-xs text-muted-foreground">Día de entreno</div>
          ) : null}
        </div>
        <Button asChild variant="ghost" size="icon" aria-label="Día siguiente">
          <Link href={`?date=${next}`}>
            <ChevronRight />
          </Link>
        </Button>
      </div>
      {!isToday ? (
        <div className="mb-4 flex justify-center">
          <Button asChild variant="outline" size="sm">
            <Link href="/nutrition" data-testid="nutrition-today">
              Hoy
            </Link>
          </Button>
        </div>
      ) : null}

      <Card className="mb-4 py-4">
        <CardContent className="grid gap-3 px-4 sm:grid-cols-2">
          {(
            [
              ["Energía", totals.kcal, day.goal?.kcal, "kcal"],
              ["Proteína", totals.proteinG, day.goal?.proteinG, "g"],
              ["Hidratos (netos)", totals.carbsG, day.goal?.carbsG, "g"],
              ["Grasa", totals.fatG, day.goal?.fatG, "g"],
            ] as const
          ).map(([label, value, goal, unit]) => (
            <div key={label} className="grid gap-1">
              <div className="flex justify-between text-sm">
                <span>{label}</span>
                <span className="tabular-nums">
                  <span className="font-semibold">{Math.round(value)}</span>
                  <span className="text-muted-foreground">
                    {goal ? ` / ${goal}` : ""} {unit}
                  </span>
                </span>
              </div>
              {goal ? <Progress value={(value / goal) * 100} aria-label={label} /> : null}
            </div>
          ))}
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm sm:col-span-2">
            {(
              [
                ["Azúcar", day.extra.sugarsG, "day-sugars"],
                ["Fibra", day.extra.fiberG, "day-fiber"],
              ] as const
            ).map(([label, x, id]) => (
              <div key={id} className="flex gap-1" data-testid={id}>
                <dt>{label}</dt>
                <dd className="tabular-nums">
                  {x.value == null ? (
                    <span className="text-muted-foreground">sin datos</span>
                  ) : (
                    <>
                      <span className="font-semibold">{formatNum(x.value)} g</span>
                      {x.known < x.of ? <span className="text-xs text-muted-foreground"> (en {x.known} de {x.of})</span> : null}
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {day.remaining ? (
            <section aria-label="Lo que te queda hoy" className="grid gap-1 rounded-md border bg-muted/40 p-3 text-sm sm:col-span-2" data-testid="remaining-today">
              <h2 className="text-sm font-semibold">{isToday ? "Lo que te queda hoy" : "Lo que te quedará ese día"}</h2>
              <dl className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                {(
                  [
                    ["Energía", day.remaining.kcal, "kcal", "remaining-kcal"],
                    ["Proteína", day.remaining.proteinG, "g", "remaining-protein"],
                    ["Hidratos", day.remaining.carbsG, "g", "remaining-carbs"],
                    ["Grasa", day.remaining.fatG, "g", "remaining-fat"],
                  ] as const
                ).map(([label, v, unit, id]) => (
                  <div key={id} className="flex gap-1" data-testid={id}>
                    <dt>{label}</dt>
                    <dd className="font-semibold">
                      {v} {unit}
                    </dd>
                  </div>
                ))}
              </dl>
              {day.remaining.carbsTrimmedG > 0 ? (
                <p className="text-xs text-muted-foreground" data-testid="remaining-trim">
                  Te has pasado de grasa: se quitan {day.remaining.carbsTrimmedG} g de hidratos de tu objetivo (10 g de grasa = 22,5 g de hidratos).
                </p>
              ) : null}
              <div role="status">
                {day.remaining.warnings.map((w) => (
                  <p key={w} className="text-xs text-amber-700 dark:text-amber-400" data-testid="remaining-warning">
                    {w}
                  </p>
                ))}
              </div>
            </section>
          ) : null}
          {!day.goal ? <p className="text-xs text-muted-foreground sm:col-span-2">Define tu objetivo diario en Ajustes para ver el progreso.</p> : null}
        </CardContent>
      </Card>

      {day.energy ? (
        <details data-testid="energy-breakdown" className="mb-4 rounded-lg border px-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">¿Cómo se calcula tu objetivo de hoy?</summary>
          <ul className="grid gap-1 pb-3 text-sm">
            <li className="flex justify-between"><span>Basal ({day.energy.method === "cunningham" ? "con tu masa magra" : "fórmula"})</span><span className="tabular-nums">{day.energy.bmr} kcal</span></li>
            <li className="flex justify-between" data-testid="energy-base"><span>Basal + actividad diaria{day.energy.commute === "bike" ? " (hoy en bici)" : day.energy.commute === "car" ? " (hoy en coche)" : ""}</span><span className="tabular-nums">{day.energy.baseKcal} kcal</span></li>
            {day.energy.sessions.map((s, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span className="min-w-0 truncate">{s.title}{s.planned ? " (planificada)" : ""} · {s.source === "device" ? "reloj" : s.source === "manual" ? "anotada" : s.source === "hr" ? "por pulso" : s.source === "met" ? "estimada" : "sin datos"}</span>
                <span className="shrink-0 tabular-nums">+{s.kcal} kcal</span>
              </li>
            ))}
            {day.energy.adjustKcal ? <li className="flex justify-between"><span>Ajuste de tu meta</span><span className="tabular-nums">{day.energy.adjustKcal > 0 ? "+" : ""}{day.energy.adjustKcal} kcal</span></li> : null}
            {day.energy.warnings.map((w) => <li key={w} className="text-xs text-muted-foreground">{w}</li>)}
            {appleEnergy ? (
              <li className="grid gap-0.5 border-t pt-1 text-xs text-muted-foreground" data-testid="apple-energy">
                <span>
                  Para contrastar, Apple Salud midió <strong className="tabular-nums">{Math.round(appleEnergy.total ?? 0)} kcal</strong> hoy (activa + basal).
                  {appleEnergy.impliedFactor != null
                    ? ` Fuera de las sesiones, equivale a un factor de actividad de ${formatNum(appleEnergy.impliedFactor, 2)}; el de tu modelo hoy es ${appleEnergy.modelFactor != null ? formatNum(appleEnergy.modelFactor, 2) : "—"}. No cambia tu objetivo.`
                    : ""}
                </span>
                {appleEnergy.note ? <span>{appleEnergy.note}</span> : null}
              </li>
            ) : null}
            <li className="text-xs text-muted-foreground">Es una estimación: el margen habitual es del 10 % o más. <Link href="/nutrition/gasto" className="underline underline-offset-2">Calibrar con tu peso</Link></li>
          </ul>
        </details>
      ) : null}

      <SleepAndGlucose sleepHours={sleepHours} glucose={glucose} unit={glucoseUnit} target={glucoseTarget} />

      <DayTargetSheet key={`${date}-${day.target.source}`} date={date} goal={day.goal} manual={day.target.source === "manual" || Boolean(day.planCtx?.custom)} ctx={day.planCtx} />

      <div id="agua" className="mb-4 scroll-mt-20">
        <WaterCard date={date} ml={water.ml} target={water.target} hot={water.hot} hasSession={water.hasSession} maxTemp={water.maxTemp} />
      </div>
      <RepeatYesterday date={date} yesterday={yesterday} />
      {day.entries.length ? (
        <div className="mb-2 flex items-center justify-end gap-1 text-xs text-muted-foreground">
          <span>Todo el día</span>
          <EntriesMenu allergens={allergens} title="Todo el día" ids={day.entries.map((e) => e.id)} date={date} onSelect={() => startSelect(day.entries.map((e) => e.id))} testId="day-menu" />
        </div>
      ) : null}

      <RecurringDrafts date={date} drafts={drafts} />

      <div className="grid gap-3">
        {meals
          .filter((m) => day.entries.some((e) => e.mealType === m))
          .map((m) => {
            const list = day.entries.filter((e) => e.mealType === m);
            const kcal = list.reduce((a, e) => a + e.kcal, 0);
            return (
              <Card key={m} className="gap-2 py-3">
                <CardHeader className="flex flex-row items-center justify-between px-4">
                  <CardTitle className="flex items-center gap-1 text-sm">
                    {selecting ? <input type="checkbox" className="size-5" aria-label={`Seleccionar ${MEAL_LABEL[m]}`} checked={list.every((e) => sel.has(e.id))} onChange={(ev) => toggle(list.map((e) => e.id), ev.target.checked)} /> : null}
                    {MEAL_LABEL[m]}
                  </CardTitle>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                    {Math.round(kcal)} kcal
                    <EntriesMenu allergens={allergens} title={MEAL_LABEL[m]} ids={list.map((e) => e.id)} date={date} onSelect={() => startSelect(list.map((e) => e.id))} testId={`meal-menu-${m}`} />
                    <LoadTemplate date={date} mealType={m} templates={favorites} />
                    <SaveMealFavorite date={date} mealType={m} existing={favorites.map((f) => f.name)} />
                  </span>
                </CardHeader>
                <CardContent className="px-4">
                  <ul className="grid gap-1">
                    {list.map((e) => {
                      const name = e.foodProduct?.name ?? e.customName ?? "Alimento";
                      return (
                        <li key={e.id} className="flex items-start gap-2 text-sm">
                          {selecting ? (
                            <label className="grid size-11 shrink-0 place-items-center">
                              <input type="checkbox" className="size-5" aria-label={`Seleccionar ${name}`} checked={sel.has(e.id)} onChange={(ev) => toggle([e.id], ev.target.checked)} />
                            </label>
                          ) : null}
                          <details className="group min-w-0 flex-1" data-testid="entry-nutrients">
                            <summary className="min-h-11 cursor-pointer list-none py-1 [&::-webkit-details-marker]:hidden">
                              <div className="truncate">
                                {e.eatenAt ? <span className="text-muted-foreground tabular-nums">{formatTime(e.eatenAt)} · </span> : null}
                                {name}
                              </div>
                              <div className="text-xs text-muted-foreground tabular-nums">
                                {formatNum(e.quantityG, 1)} g · P {formatNum(e.proteinG)} · H {formatNum(e.carbsG)} · G {formatNum(e.fatG)}
                              </div>
                              <span className="sr-only">Ver nutrientes</span>
                            </summary>
                            <EntryTime id={e.id} name={name} initial={e.eatenAt ? madridTimeOf(new Date(e.eatenAt)) : null} />
                            <EntryNutrients entry={e} />
                          </details>
                          <span className="shrink-0 py-1 tabular-nums">{Math.round(e.kcal)}</span>
                          {showIron && !selecting ? <IronToggle id={e.id} name={name} initial={e.ironRich} /> : null}
                          {selecting ? null : <DeleteEntry id={e.id} name={name} />}
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        {!day.entries.length ? <p className="text-sm text-muted-foreground">Nada registrado este día.</p> : null}
      </div>
      <details data-testid="nutrition-more" className="mt-4 rounded-lg border">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Cocina y herramientas</summary>
        <div className="grid gap-4 px-3 pb-3">
          <nav aria-label="Cocina" className="grid">
            {(
              [
                ["/nutrition/shopping", "Lista de la compra"],
                ["/nutrition/recipes", "Recetas"],
                ["/nutrition/compartir", "Compartir alimentos y recetas"],
                ["/nutrition/plan", "Plan semanal"],
                ["/nutrition/menus", "Menús recibidos"],
                ["/nutrition/alergias", "Alergias e intolerancias"],
                ["/nutrition/gasto", "Gasto energético"],
                ["/nutrition/dietas", "Dietas y peso objetivo"],
                ["/nutrition/disponibilidad", "Disponibilidad energética"],
                ["/nutrition/recurrentes", "Recurrentes"],
                ...(fasting ? ([["/nutrition/ayuno", "Ayuno"]] as const) : []),
                ["/nutrition/sweat", "Sudoración"],
                ["/nutrition/informe", "Informe e historial"],
                ["/nutrition/graficos", "Gráficos"],
                ["/nutrition/asesor", "Asesor y tendencias"],
                ["/nutrition/puntuaciones", "Puntuaciones"],
                ["/nutrition/ricos-en", "Alimentos ricos en…"],
                ["/nutrition/micros", "Micronutrientes y mis alimentos"],
                ["/nutrition/composition", "Composición corporal"],
              ] as const
            ).map(([href, label]) => (
              <Link key={href} href={href} className="flex min-h-11 items-center justify-between border-b py-2 text-sm last:border-b-0">
                {label}
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            ))}
          </nav>
          <MenuManager date={date} favorites={favorites} />
        </div>
      </details>
      <p className="mt-6 text-xs text-muted-foreground">
        Datos de alimentos de{" "}
        <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener" className="underline underline-offset-2">
          Open Food Facts
        </a>{" "}
        (ODbL), © sus colaboradores.
      </p>
      {selecting ? <BulkBar allergens={allergens} ids={[...sel]} date={date} onClear={stopSelect} /> : null}
    </ZoneProvider>
  );
}
