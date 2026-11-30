"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Chips } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { WeekPlanEditor } from "@/components/nutrition/week-plan-editor";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/client-api";
import { formatDec, formatInt } from "@/lib/format";
import type { MacroGkg, MacroMode, MacroPct } from "@/lib/nutrition/energy";
import type { EnergyOverview } from "@/lib/nutrition/energy-service";
import type { SessionKind } from "@/lib/nutrition/macro-rules";
import { WEEKDAY_LABEL } from "@/lib/nutrition/macro-rules";
import type { Prefs } from "@/lib/rules/prefs";

type PanelPrefs = Pick<Prefs, "energyModel" | "macroMode" | "macroPct" | "macroGkg" | "macroPlan" | "macroFloors">;

const NEAT = [
  { value: 1.3, label: "Sedentaria" },
  { value: 1.45, label: "Normal" },
  { value: 1.6, label: "Activa" },
];
const MODES: Array<{ value: MacroMode; label: string }> = [
  { value: "plan", label: "Plan por días" },
  { value: "rules", label: "Mis reglas" },
  { value: "percent", label: "% semanal" },
  { value: "gkg", label: "g/kg" },
];
const KIND_LABEL: Record<SessionKind, string> = { rest: "Descanso", easy: "Sesión suave", strength: "Fuerza", high: "Series / alta carga", long: "Tirada / competición" };
const METHOD_LABEL = { cunningham: "Cunningham, con tu masa magra del ISAK", mifflin: "Mifflin-St Jeor, con peso, talla, edad y sexo" } as const;
const num = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(",", ".")));

export function EnergyPanel({ energy, prefs }: { energy: EnergyOverview; prefs: PanelPrefs }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState<MacroPct>(prefs.macroPct);
  const [gkg, setGkg] = useState<MacroGkg>(prefs.macroGkg);
  const sum = pct.proteinPct + pct.carbsPct + pct.fatPct;

  async function save(patch: Partial<PanelPrefs>, ok?: string) {
    setBusy(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: patch });
      if (ok) toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function accept() {
    setBusy(true);
    try {
      const r = await api<{ accepted: boolean; reason?: string; calibration?: number }>("/api/nutrition/energy/calibration", { method: "POST" });
      if (r.accepted) toast.success(`Calibración aceptada: ×${formatDec(r.calibration ?? 1, 2)}`);
      else toast.info(r.reason ?? "No hay nada que aceptar");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const { basal, week, calibration } = energy;
  return (
    <div className="grid gap-4">
      <Card data-testid="energy-basal">
        <CardHeader>
          <CardTitle>Tu basal</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          {basal.kcal == null ? (
            <>
              <p className="font-medium">Falta: {basal.missing.join(", ")}</p>
              <p className="text-muted-foreground">
                Sin esos datos no damos un número. Complétalos en <Link href="/settings" className="underline">Ajustes</Link>; el peso sale de tus pesajes de Recuperación.
              </p>
            </>
          ) : (
            <>
              <p className="text-3xl font-semibold tabular-nums" data-testid="basal-kcal">
                ≈ {formatInt(basal.kcal)} kcal/día
              </p>
              <p className="text-muted-foreground" data-testid="basal-method">
                {METHOD_LABEL[basal.method]}. Margen habitual ± {basal.errorPct} %{energy.weightKg ? ` · peso usado ${formatDec(energy.weightKg, 1)} kg` : ""}.
              </p>
              {basal.note ? <p role="note">{basal.note}</p> : null}
              <p className="text-muted-foreground">Ninguna fórmula es exacta: la calibración de abajo la ajusta con tu peso y lo que comes.</p>
            </>
          )}
        </CardContent>
      </Card>

      <Card data-testid="energy-config">
        <CardHeader>
          <CardTitle>Objetivo diario automático</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm">
          <label className="flex min-h-11 items-center justify-between gap-3">
            <span>Calcular cada día con basal + actividad + sesiones</span>
            <Switch checked={prefs.energyModel.enabled} disabled={busy || basal.kcal == null} aria-label="Activar el cálculo automático" data-testid="energy-enabled" onCheckedChange={(v) => void save({ energyModel: { ...prefs.energyModel, enabled: v } })} />
          </label>
          <Chips label="Actividad diaria sin entreno" value={prefs.energyModel.neatFactor} onChange={(v) => v && void save({ energyModel: { ...prefs.energyModel, neatFactor: v } })} options={NEAT} />
          <Chips label="Cómo fijar los macros" value={prefs.macroMode} onChange={(v) => v && void save({ macroMode: v })} options={MODES} />

          {prefs.macroMode === "plan" ? <WeekPlanEditor week={energy.week} weightKg={energy.weightKg} plan={prefs.macroPlan} floors={prefs.macroFloors} /> : null}

          {prefs.macroMode === "percent" ? (
            <div className="grid gap-2" data-testid="macro-percent">
              <div className="grid grid-cols-3 gap-2">
                {(["proteinPct", "carbsPct", "fatPct"] as const).map((k) => (
                  <label key={k} className="grid gap-1">
                    <span className="text-muted-foreground">{k === "proteinPct" ? "Proteína %" : k === "carbsPct" ? "Hidratos %" : "Grasa %"}</span>
                    <Input inputMode="numeric" className="h-11" value={String(pct[k])} data-testid={`pct-${k}`} onChange={(e) => setPct({ ...pct, [k]: Math.round(num(e.target.value) || 0) })} />
                  </label>
                ))}
              </div>
              <p className={sum === 100 ? "text-muted-foreground" : "text-destructive"} role="status">Suman {sum} %{sum === 100 ? "" : sum < 100 ? ` · faltan ${100 - sum} % para llegar a 100` : ` · sobran ${sum - 100} % para quedar en 100`}</p>
              <Button className="h-11" disabled={busy || sum !== 100} data-testid="pct-save" onClick={() => void save({ macroPct: pct }, "Porcentajes guardados")}>Guardar porcentajes</Button>
            </div>
          ) : null}

          {prefs.macroMode === "gkg" ? (
            <div className="grid gap-2" data-testid="macro-gkg">
              <label className="grid gap-1">
                <span className="text-muted-foreground">Proteína (g por kg, cada día)</span>
                <Input inputMode="decimal" className="h-11" value={String(gkg.proteinGKg).replace(".", ",")} data-testid="gkg-protein" onChange={(e) => setGkg({ ...gkg, proteinGKg: num(e.target.value) || 0 })} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(KIND_LABEL) as SessionKind[]).map((k) => (
                  <label key={k} className="grid gap-1">
                    <span className="text-muted-foreground">Hidratos g/kg · {KIND_LABEL[k]}</span>
                    <Input inputMode="decimal" className="h-11" value={String(gkg.carbsGKg[k]).replace(".", ",")} data-testid={`gkg-${k}`} onChange={(e) => setGkg({ ...gkg, carbsGKg: { ...gkg.carbsGKg, [k]: num(e.target.value) || 0 } })} />
                  </label>
                ))}
              </div>
              <p className="text-muted-foreground">La grasa es el resto de las kcal del día, con un mínimo del 20 %.</p>
              <Button className="h-11" disabled={busy} data-testid="gkg-save" onClick={() => void save({ macroGkg: gkg }, "g/kg guardados")}>Guardar g/kg</Button>
            </div>
          ) : null}
          {prefs.macroMode === "rules" ? <p className="text-muted-foreground">Con «Mis reglas» se usan los objetivos de Ajustes; las kcal las pone el cálculo automático y los hidratos absorben la diferencia.</p> : null}
        </CardContent>
      </Card>

      {week ? (
        <Card data-testid="energy-week">
          <CardHeader>
            <CardTitle>Esta semana</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[20rem] text-left tabular-nums">
                <caption className="sr-only">Objetivo de kcal y macros de cada día de la semana</caption>
                <thead className="text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-1 pr-2 font-normal">Día</th>
                    <th scope="col" className="px-1 font-normal">kcal</th>
                    <th scope="col" className="px-1 font-normal">P</th>
                    <th scope="col" className="px-1 font-normal">H</th>
                    <th scope="col" className="px-1 font-normal">G</th>
                  </tr>
                </thead>
                <tbody>
                  {week.days.map((d, i) => (
                    <tr key={d.day} className="border-t">
                      <th scope="row" className="py-2 pr-2 font-normal capitalize">{WEEKDAY_LABEL[i].slice(0, 3)}{d.sessions.length ? ` · +${formatInt(d.energy.sessionsKcal)}` : ""}</th>
                      <td className="px-1">{formatInt(d.macros?.kcal ?? d.energy.targetKcal)}</td>
                      <td className="px-1">{d.macros ? d.macros.proteinG : "—"}</td>
                      <td className="px-1">{d.macros ? d.macros.carbsG : "—"}</td>
                      <td className="px-1">{d.macros ? d.macros.fatG : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {prefs.macroMode !== "rules" ? (
              <p data-testid="week-pct">
                Reparto semanal: proteína {week.summary.pct.protein} % · hidratos {week.summary.pct.carbs} % · grasa {week.summary.pct.fat} % ({formatInt(week.summary.kcal)} kcal).
              </p>
            ) : (
              <p className="text-muted-foreground">Con «Mis reglas» solo se muestran las kcal; elige % o g/kg para ver el reparto de cada día.</p>
            )}
            {week.days.flatMap((d) => d.warnings).filter((w, i, a) => a.indexOf(w) === i).map((w) => (
              <p key={w} className="text-muted-foreground" role="note">{w}</p>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card data-testid="energy-calibration">
        <CardHeader>
          <CardTitle>Calibración</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <p>Factor actual: ×{formatDec(energy.current.calibration, 2)}</p>
          {calibration.status === "none" ? (
            <p className="text-muted-foreground">{calibration.reason}</p>
          ) : (
            <>
              <p data-testid="calibration-draft">
                Con tu peso y lo que comes, propongo pasar de ×{formatDec(calibration.from, 2)} a <strong>×{formatDec(calibration.to, 2)}</strong>
                {calibration.capped ? ` (el ideal sería ×${formatDec(calibration.ideal, 2)}; se mueve como mucho 0,05 por semana)` : ""}. Nada cambia hasta que aceptes.
              </p>
              <Button className="h-11" disabled={busy} data-testid="calibration-accept" onClick={() => void accept()}>Aceptar calibración</Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
