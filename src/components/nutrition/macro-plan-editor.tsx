"use client";

import { Chips, Field } from "@/components/form/chips";
import { Stepper } from "@/components/form/stepper";
import { Button } from "@/components/ui/button";
import { formatInt } from "@/lib/format";
import { DEFAULT_DAY_PLAN, type DayPlan, FLEX_LABEL, type Flex, type MacroKey, type MacroUnit, type PlanResult, UNIT_LABEL, UNITS } from "@/lib/nutrition/energy-plan";

const MACROS: Array<{ key: MacroKey; label: string }> = [
  { key: "protein", label: "Proteína" },
  { key: "carbs", label: "Hidratos" },
  { key: "fat", label: "Grasa" },
];
const STEP: Record<Exclude<MacroUnit, "min">, { step: number; max: number; decimals: number; suffix: string }> = {
  g: { step: 5, max: 1500, decimals: 0, suffix: "g" },
  gkg: { step: 0.1, max: 8, decimals: 1, suffix: "g/kg" },
  kcal: { step: 50, max: 6000, decimals: 0, suffix: "kcal" },
  pct: { step: 1, max: 100, decimals: 0, suffix: "%" },
};
const DEFAULT_VALUE: Record<MacroUnit, number> = { min: 0, g: 100, gkg: 1.6, kcal: 600, pct: 25 };
const UNIT_OPTIONS = UNITS.map((u) => ({ value: u, label: UNIT_LABEL[u] }));

/**
 * Un día: kcal (auto o fijas) y cada macro en su unidad. El macro que absorbe el resto (`flex`) no se fija: muestra lo
 * que sale. Con `preview` enseña los gramos resultantes y los avisos al momento (misma función pura que el servidor).
 */
export function DayPlanFields({ plan, onChange, flex, preview, idPrefix, autoKcal }: { plan: DayPlan; onChange: (p: DayPlan) => void; flex: Flex; preview: PlanResult | null; idPrefix: string; autoKcal: number | null }) {
  const grams = preview?.ok ? { protein: preview.proteinG, carbs: preview.carbsG, fat: preview.fatG } : null;
  const isFlex = (k: MacroKey) => (flex === "carbs" && k === "carbs") || (flex === "fat" && k === "fat");
  return (
    <div className="grid gap-3" data-testid={`${idPrefix}-fields`}>
      <Field label="Energía del día" hint="«Auto» sigue tu gasto de cada día; «Fija» ignora el gasto.">
        <Chips
          label={`Energía ${idPrefix}`}
          value={plan.kcal.mode}
          onChange={(m) => m && onChange({ ...plan, kcal: m === "auto" ? { mode: "auto" } : { mode: "fixed", value: Math.round((preview?.ok ? preview.kcal : (autoKcal ?? 2500)) / 50) * 50 } })}
          options={[
            { value: "auto", label: autoKcal != null ? `Auto · ${formatInt(autoKcal)} kcal` : "Auto" },
            { value: "fixed", label: "Fija" },
          ]}
        />
        {plan.kcal.mode === "fixed" ? (
          <div className="mt-2">
            <Stepper label={`kcal fijas ${idPrefix}`} value={plan.kcal.value} step={50} max={10000} suffix="kcal" onChange={(x) => x != null && onChange({ ...plan, kcal: { mode: "fixed", value: Math.round(x) } })} />
          </div>
        ) : null}
      </Field>
      {MACROS.map(({ key, label }) => {
        const spec = plan[key];
        const flexed = isFlex(key);
        return (
          <Field key={key} label={flexed ? `${label} · el resto` : label}>
            {flexed ? (
              <p className="min-h-11 py-2 text-sm text-muted-foreground" data-testid={`${idPrefix}-${key}-flex`}>
                Lo que sobra de las kcal{grams ? `: ${grams[key]} g` : ""}
              </p>
            ) : (
              <div className="grid gap-2">
                <Chips label={`Unidad de ${label} ${idPrefix}`} value={spec.unit} onChange={(u) => u && onChange({ ...plan, [key]: { unit: u, value: u === spec.unit ? spec.value : DEFAULT_VALUE[u] } })} options={UNIT_OPTIONS} />
                {spec.unit === "min" ? null : (
                  <Stepper
                    label={`${label} ${idPrefix}`}
                    value={spec.value}
                    step={STEP[spec.unit].step}
                    max={STEP[spec.unit].max}
                    decimals={STEP[spec.unit].decimals}
                    suffix={STEP[spec.unit].suffix}
                    onChange={(x) => x != null && onChange({ ...plan, [key]: { unit: spec.unit, value: x } })}
                  />
                )}
                {grams ? <p className="text-xs text-muted-foreground" data-testid={`${idPrefix}-${key}-g`}>= {grams[key]} g</p> : null}
              </div>
            )}
          </Field>
        );
      })}
      {preview && !preview.ok ? <p className="text-sm text-muted-foreground" role="note">{preview.reason}</p> : null}
      {preview?.ok ? (
        <p className="text-sm tabular-nums" data-testid={`${idPrefix}-result`}>
          {formatInt(preview.kcal)} kcal · P {preview.proteinG} · H {preview.carbsG} · G {preview.fatG}
        </p>
      ) : null}
      {preview?.ok ? preview.warnings.map((w) => <p key={w} className="text-xs text-muted-foreground" role="note">⚠ {w}</p>) : null}
    </div>
  );
}

export { DEFAULT_DAY_PLAN, FLEX_LABEL };

/** «A quién va el resto de las kcal» (hidratos por defecto: lo habitual en deporte). */
export function FlexChips({ value, onChange }: { value: Flex; onChange: (f: Flex) => void }) {
  return (
    <Field label="El resto de las kcal va a" hint="Cuando cambia tu gasto, este macro sube o baja; los otros quedan como los fijaste.">
      <Chips label="El resto de las kcal va a" value={value} onChange={(f) => f && onChange(f)} options={(Object.keys(FLEX_LABEL) as Flex[]).map((f) => ({ value: f, label: FLEX_LABEL[f] }))} />
    </Field>
  );
}

export function CopyButtons({ onCopyAll, onCopyWeek }: { onCopyAll: () => void; onCopyWeek: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" className="min-h-11" data-testid="plan-copy-all" onClick={onCopyAll}>Copiar este día a todos</Button>
      <Button type="button" variant="outline" size="sm" className="min-h-11" data-testid="plan-copy-week" onClick={onCopyWeek}>Copiar a entre semana</Button>
    </div>
  );
}
