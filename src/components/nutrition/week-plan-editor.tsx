"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Stepper } from "@/components/form/stepper";
import { CopyButtons, DayPlanFields, FlexChips } from "@/components/nutrition/macro-plan-editor";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import { formatInt } from "@/lib/format";
import { DEFAULT_DAY_PLAN, type DayPlan, type Flex, type Floors, resolveDayPlan } from "@/lib/nutrition/energy-plan";
import type { EnergyOverview } from "@/lib/nutrition/energy-service";
import { SESSION_KIND_LABEL, WEEKDAY_LABEL } from "@/lib/nutrition/macro-rules";

type Props = {
  week: EnergyOverview["week"];
  weightKg: number | null;
  plan: { flex: Flex; byWeekday: Partial<Record<string, DayPlan>> };
  floors: Floors;
};
const KIND_LABEL = { ...SESSION_KIND_LABEL, easy: "Sesión suave" } as const;
const KEYS = ["1", "2", "3", "4", "5", "6", "7"] as const;

/** Plan de la semana: un día por fila, cada macro en su unidad y el resto de kcal a quien elijas. Previsualiza con tu peso y tu gasto. */
export function WeekPlanEditor({ week, weightKg, plan, floors: initialFloors }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [flex, setFlex] = useState<Flex>(plan.flex);
  const [days, setDays] = useState<DayPlan[]>(() => KEYS.map((k) => plan.byWeekday[k] ?? DEFAULT_DAY_PLAN));
  const [floors, setFloors] = useState<Floors>(initialFloors);
  const previews = useMemo(
    () => days.map((p, i) => resolveDayPlan({ plan: p, autoKcal: week?.days[i]?.energy.targetKcal ?? null, weightKg, kind: week?.days[i]?.kind ?? "easy", floors, flex })),
    [days, week, weightKg, floors, flex],
  );
  const setDay = (i: number, p: DayPlan) => setDays((d) => d.map((x, j) => (j === i ? p : x)));

  async function save() {
    setBusy(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { macroPlan: { flex, byWeekday: Object.fromEntries(KEYS.map((k, i) => [k, days[i]])) }, macroFloors: floors } });
      toast.success("Plan de la semana guardado");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const w = weightKg ?? 0;
  const g = (v: number) => (w ? ` · ${Math.round(v * w)} g` : "");
  return (
    <div className="grid gap-3" data-testid="week-plan">
      <p className="text-muted-foreground">
        Por defecto cada día parte de tus <strong>mínimos</strong> y el resto de las kcal va a lo que elijas abajo, así se ajusta solo a lo que gastes. Cambia la unidad de cualquier macro para fijarlo.
      </p>
      <FlexChips value={flex} onChange={setFlex} />
      {week ? null : <p role="note">Completa tu perfil (peso, talla, fecha de nacimiento y sexo) para ver tu gasto de cada día.</p>}
      <div className="grid gap-2">
        {KEYS.map((k, i) => {
          const pv = previews[i];
          const kind = week?.days[i]?.kind;
          return (
            <details key={k} className="rounded-md border px-3" data-testid={`plan-day-${k}`}>
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-medium">
                <span className="capitalize">{WEEKDAY_LABEL[i]}{kind ? <span className="font-normal text-muted-foreground"> · {KIND_LABEL[kind]}</span> : null}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground" data-testid={`plan-day-${k}-summary`}>
                  {pv.ok ? `${formatInt(pv.kcal)} kcal · P ${pv.proteinG} · H ${pv.carbsG} · G ${pv.fatG}` : "—"}
                </span>
              </summary>
              <div className="grid gap-3 pb-3">
                <DayPlanFields idPrefix={`plan-${k}`} plan={days[i]} onChange={(p) => setDay(i, p)} flex={flex} preview={pv} autoKcal={week?.days[i]?.energy.targetKcal ?? null} />
                <CopyButtons onCopyAll={() => setDays(KEYS.map(() => days[i]))} onCopyWeek={() => setDays((d) => d.map((x, j) => (j < 5 ? days[i] : x)))} />
              </div>
            </details>
          );
        })}
      </div>

      <details className="rounded-md border px-3" data-testid="plan-floors">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Mis mínimos (con tu peso{w ? `: ${w} kg` : ""})</summary>
        <div className="grid gap-3 pb-3">
          <p className="text-muted-foreground">Punto de partida del plan. Bajo estos valores la app avisa, y si tu gasto no los cubre sube las kcal hasta cubrirlos.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Proteína${g(floors.proteinGKg)}`}>
              <Stepper label="Mínimo de proteína g/kg" value={floors.proteinGKg} step={0.1} min={0.8} max={3} decimals={1} suffix="g/kg" onChange={(x) => x != null && setFloors({ ...floors, proteinGKg: x })} />
            </Field>
            <Field label={`Grasa${g(floors.fatGKg)}`} hint="Nunca menos del 20 % de las kcal">
              <Stepper label="Mínimo de grasa g/kg" value={floors.fatGKg} step={0.1} min={0.3} max={2} decimals={1} suffix="g/kg" onChange={(x) => x != null && setFloors({ ...floors, fatGKg: x })} />
            </Field>
            {(Object.keys(floors.carbsGKg) as Array<keyof Floors["carbsGKg"]>).map((kind) => (
              <Field key={kind} label={`Hidratos · ${KIND_LABEL[kind]}${g(floors.carbsGKg[kind])}`}>
                <Stepper label={`Mínimo de hidratos ${KIND_LABEL[kind]} g/kg`} value={floors.carbsGKg[kind]} step={0.5} max={12} decimals={1} suffix="g/kg" onChange={(x) => x != null && setFloors({ ...floors, carbsGKg: { ...floors.carbsGKg, [kind]: x } })} />
              </Field>
            ))}
          </div>
        </div>
      </details>

      <Button className="h-11" disabled={busy} data-testid="plan-save" onClick={() => void save()}>
        Guardar plan de la semana
      </Button>
    </div>
  );
}
