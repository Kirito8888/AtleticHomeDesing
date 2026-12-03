"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client-api";
import { formatDec } from "@/lib/format";
import { checkWeightGoal, type WeightGoalCheck } from "@/lib/nutrition/weight-goal";
import type { WeightGoalView } from "@/lib/nutrition/weight-goal-service";

const num = (s: string) => Number(s.replace(",", "."));

export function WeightGoalPanel({ view }: { view: WeightGoalView }) {
  const router = useRouter();
  const [target, setTarget] = useState(view.goal ? String(view.goal.targetKg) : "");
  const [rate, setRate] = useState(view.goal ? String(view.goal.weeklyRateKg) : "0.5");
  const [check, setCheck] = useState<WeightGoalCheck | null>(view.check);
  const [busy, setBusy] = useState(false);

  // Misma función pura que el servidor (que vuelve a validar al guardar): sin red mientras escribes
  function validate(t: string, r: string) {
    const targetKg = num(t);
    const weeklyRateKg = num(r);
    if (!(targetKg > 0) || !(weeklyRateKg >= 0)) return setCheck(null);
    setCheck(checkWeightGoal({ currentKg: view.currentKg, heightCm: view.heightCm, age: view.age, targetKg, weeklyRateKg }));
  }
  async function save() {
    setBusy(true);
    try {
      await api("/api/nutrition/weight-goal", { method: "PUT", body: { targetKg: num(target), weeklyRateKg: num(rate) } });
      toast.success("Peso objetivo guardado");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await api("/api/nutrition/weight-goal", { method: "DELETE" });
      setTarget("");
      setCheck(null);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card data-testid="weight-goal">
      <CardHeader>
        <CardTitle>Peso objetivo</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p className="text-muted-foreground">
          Peso actual: {view.currentKg ? `${formatDec(view.currentKg, 1)} kg` : "sin datos"} · Altura: {view.heightCm ? `${formatDec(view.heightCm, 0)} cm` : "sin datos"}.
          Topes fijos de seguridad: IMC objetivo de {formatDec(view.limits.minBmi, 1)} o más, como mucho el {view.limits.maxWeeklyPct} % de tu peso por semana, y antes de los 18 años solo mantener.
        </p>
        {view.minor ? <p role="note" data-testid="weight-goal-minor">Antes de los 18 años solo se puede mantener el peso: pon tu peso actual como objetivo.</p> : null}
        {view.unknownAge ? <p role="note">Sin fecha de nacimiento (Ajustes → Perfil) solo se puede mantener el peso.</p> : null}
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1">
            <Label htmlFor="wg-target">Peso objetivo (kg)</Label>
            <Input id="wg-target" inputMode="decimal" value={target} onChange={(e) => { setTarget(e.target.value); validate(e.target.value, rate); }} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="wg-rate">Ritmo (kg/semana)</Label>
            <Input id="wg-rate" inputMode="decimal" value={rate} onChange={(e) => { setRate(e.target.value); validate(target, e.target.value); }} />
          </div>
        </div>
        {check && !check.ok ? (
          <p role="alert" data-testid="weight-goal-blocked" data-code={check.code}>{check.message}</p>
        ) : check?.ok ? (
          <div data-testid="weight-goal-ok" className="grid gap-1">
            <p>IMC objetivo: {formatDec(check.targetBmi, 1)} · ritmo: {formatDec(check.ratePct, 1)} % del peso por semana.</p>
            {check.direction === "maintain" ? (
              <p>Mantener el peso actual.</p>
            ) : (
              <p data-testid="weight-goal-eta">
                {check.direction === "lose" ? "Bajar" : "Subir"} a {formatDec(check.effectiveRateKg, 2)} kg/semana ({Math.abs(check.kcalPerDay)} kcal/día {check.direction === "lose" ? "por debajo" : "por encima"}){check.weeks ? `: unas ${check.weeks} semanas` : ""}.
                {check.cappedByKcal ? " Tu ritmo pedido pasa del tope de kcal diarias (300 de déficit o 250 de superávit): se usa el tope." : ""}
              </p>
            )}
          </div>
        ) : null}
        <div className="flex gap-2">
          <Button onClick={() => void save()} disabled={busy || !check?.ok} data-testid="weight-goal-save">Guardar objetivo</Button>
          {view.goal ? <Button variant="outline" onClick={() => void remove()} disabled={busy}>Quitar</Button> : null}
        </div>
        <p className="text-muted-foreground">Si quieres cambiar de peso, hazlo con un dietista-nutricionista colegiado, mejor si trabaja con deportistas.</p>
      </CardContent>
    </Card>
  );
}
