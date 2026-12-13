"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Chips, Field } from "@/components/form/chips";
import { Stepper } from "@/components/form/stepper";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import type { Prefs } from "@/lib/rules/prefs";

type RuleKeys =
  | "kgStep"
  | "rmTestThreshold"
  | "rmRound"
  | "rmTestWeeks"
  | "sleepTargetH"
  | "vbtMvt"
  | "vbtLossMax"
  | "autoregMaxPct"
  | "taperDays"
  | "taperPct"
  | "lightReadinessAmber"
  | "lightReadinessRed"
  | "lightHooperAmber"
  | "lightHooperRed"
  | "lightPainRed"
  | "lightZoneAmber"
  | "trendMonths"
  | "trendSleepDropH"
  | "trendHrvDropPct"
  | "trendLoadRisePct"
  | "trendPainDaysRise";
export type RuleValues = Pick<Prefs, RuleKeys>;

const KG_STEPS = [0.5, 1, 1.25, 2.5] as const;

/**
 * «Mis reglas»: cálculo de kg, semáforo, tendencias y sueño (valores por defecto genéricos). v3.7 AT1a: los umbrales
 * de avisos (squeeze, peso, VFC, lanzamientos, vídeo…) ya son reglas (`AthleteRule`, sin valor por defecto) y salen de aquí;
 * su editor es `/settings/reglas` (AT1b).
 */
export function RulesForm({ initial }: { initial: RuleValues }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<RuleValues>) => setV((cur) => ({ ...cur, ...patch }));
  const num = (k: Exclude<RuleKeys, "kgStep" | "rmRound" | "rmTestWeeks">, label: string, o: { step?: number; decimals?: number; min?: number; max: number; suffix?: string }, hint?: string) => (
    <Field label={label} hint={hint}>
      <Stepper label={label} value={v[k]} onChange={(x) => x != null && set({ [k]: x })} {...o} />
    </Field>
  );

  async function save() {
    setSaving(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: v });
      toast.success("Reglas guardadas");
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Tus avisos ahora son reglas: sin una regla activa no sale ningún aviso. Las que tenías cambiadas a mano se conservaron como reglas activas.
      </p>
      <Field label="Redondeo de los kg (%RM)">
        <Chips
          label="Redondeo"
          options={KG_STEPS.map((s) => ({ value: s, label: `${String(s).replace(".", ",")} kg` }))}
          value={v.kgStep}
          onChange={(x) => x != null && set({ kgStep: x })}
        />
      </Field>
      <Field label="Redondeo de los kg del %RM" hint="«Hacia abajo» nunca pasa del cálculo exacto (también por mano).">
        <Chips
          label="Modo de redondeo"
          options={[
            { value: "nearest", label: "Al más cercano" },
            { value: "down", label: "Hacia abajo" },
          ]}
          value={v.rmRound}
          onChange={(x) => x != null && set({ rmRound: x })}
        />
      </Field>
      <Field label="Semanas de test del bloque" hint="Números separados por comas (p. ej. «4, 8»). En esas semanas no se propone ajuste por RIR; la RM solo cambia si aceptas el test.">
        <input
          aria-label="Semanas de test del bloque"
          inputMode="numeric"
          className="h-11 w-full rounded-md border bg-background px-3 text-base"
          defaultValue={(v.rmTestWeeks ?? []).join(", ")}
          onChange={(e) => {
            const ws = [...new Set(e.target.value.split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 52))].slice(0, 20);
            set({ rmTestWeeks: ws.length ? ws : null });
          }}
        />
      </Field>
      <Field label="Serie de test: cambio mínimo para actualizar la RM">
        <Stepper label="Cambio mínimo de RM" value={Math.round(v.rmTestThreshold * 100)} onChange={(x) => x != null && set({ rmTestThreshold: x / 100 })} max={50} suffix="%" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {num("sleepTargetH", "Sueño: horas objetivo", { step: 0.5, decimals: 1, min: 5, max: 12, suffix: "h" })}
        {num("vbtMvt", "VBT: velocidad mínima (RM)", { step: 0.05, decimals: 2, min: 0.1, max: 1, suffix: "m/s" })}
        {num("vbtLossMax", "VBT: pérdida de velocidad para avisar", { step: 1, min: 5, max: 60, suffix: "%" })}
        {num("autoregMaxPct", "Kg del día: como mucho ± respecto al plan", { step: 1, min: 0, max: 20, suffix: "%" })}
        {num("taperDays", "Afinamiento: días antes de competir", { step: 1, min: 2, max: 21, suffix: "d" })}
        {num("taperPct", "Afinamiento: series que se recortan", { step: 5, min: 10, max: 60, suffix: "%" })}
        {num("lightReadinessAmber", "Semáforo: readiness ámbar por debajo de", { step: 5, min: 0, max: 100 })}
        {num("lightReadinessRed", "Semáforo: readiness rojo por debajo de", { step: 5, min: 0, max: 100 })}
        {num("lightHooperAmber", "Semáforo: índice Hooper ámbar desde", { step: 1, min: 4, max: 20 })}
        {num("lightHooperRed", "Semáforo: índice Hooper rojo desde", { step: 1, min: 4, max: 20 })}
        {num("lightPainRed", "Semáforo: dolor rojo desde", { step: 1, min: 1, max: 10, suffix: "/10" })}
        {num("lightZoneAmber", "Semáforo: fatiga de una zona ámbar desde", { step: 1, min: 1, max: 10, suffix: "/10" })}
        {num("trendMonths", "Tendencias: meses a mostrar", { step: 1, min: 3, max: 12, suffix: "meses" })}
        {num("trendSleepDropH", "Tendencias: bajada de sueño", { step: 0.1, decimals: 1, min: 0.1, max: 3, suffix: "h" }, "Mes reciente frente a los anteriores")}
        {num("trendHrvDropPct", "Tendencias: caída de VFC", { step: 0.5, decimals: 1, min: 1, max: 40, suffix: "%" })}
        {num("trendLoadRisePct", "Tendencias: subida de carga", { step: 5, min: 5, max: 200, suffix: "%" })}
        {num("trendPainDaysRise", "Tendencias: más días con molestia", { step: 1, min: 1, max: 30, suffix: "días/30" })}
      </div>
      <Button type="button" onClick={save} disabled={saving}>
        {saving ? "Guardando…" : "Guardar mis reglas"}
      </Button>
    </div>
  );
}
