"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Chips } from "@/components/form/chips";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { WEEKDAY_LABEL } from "@/lib/nutrition/macro-rules";
import type { Prefs } from "@/lib/rules/prefs";

type Model = Prefs["energyModel"];
type Mode = "base" | "bike" | "car";
type WeekKey = keyof Model["commute"]["byWeekday"];
const MODES: Array<{ value: Mode; label: string }> = [
  { value: "base", label: "Base" },
  { value: "bike", label: "Bici" },
  { value: "car", label: "Coche" },
];

/**
 * NE3 · Desplazamientos. No son sesiones: cambian el factor de actividad de ese día (bici o coche), así no hay doble conteo
 * con el entreno ni se mezclan con la carga. Día de la semana habitual + excepción por fecha.
 */
export function CommutePanel({ model }: { model: Model }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState("");
  const c = model.commute;

  async function save(commute: Model["commute"]) {
    setBusy(true);
    try {
      // La excepción por fecha caduca a los 90 días (como los objetivos marcados a mano)
      const limit = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
      const byDate = Object.fromEntries(Object.entries(commute.byDate).filter(([d]) => d >= limit));
      await api("/api/settings/prefs", { method: "PATCH", body: { energyModel: { ...model, commute: { ...commute, byDate } } } });
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const setWeekday = (k: WeekKey, m: Mode) => {
    const byWeekday = { ...c.byWeekday };
    if (m === "base") delete byWeekday[k];
    else byWeekday[k] = m;
    void save({ ...c, byWeekday });
  };
  const factor = (k: "bikeFactor" | "carFactor", v: string) => {
    const n = Number(v.replace(",", "."));
    if (Number.isFinite(n) && n >= 1.2 && n <= 1.9) void save({ ...c, [k]: n });
  };
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);

  return (
    <Card data-testid="commute-panel">
      <CardHeader>
        <CardTitle>Desplazamientos</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p className="text-muted-foreground">
          Ir en bici al trabajo o a clase no cuenta como sesión: sube el factor de actividad de ese día. Marca tus días habituales; «Base» usa tu actividad diaria de siempre.
          Si un trayecto entra como entreno (reloj), no lo aceptes o marca ese día como «Coche»: contaría dos veces.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1">
            <span className="text-muted-foreground">Factor en bici</span>
            <Input inputMode="decimal" className="h-11" defaultValue={String(c.bikeFactor).replace(".", ",")} disabled={busy} data-testid="commute-bike-factor" onBlur={(e) => factor("bikeFactor", e.target.value)} />
          </label>
          <label className="grid gap-1">
            <span className="text-muted-foreground">Factor en coche</span>
            <Input inputMode="decimal" className="h-11" defaultValue={String(c.carFactor).replace(".", ",")} disabled={busy} data-testid="commute-car-factor" onBlur={(e) => factor("carFactor", e.target.value)} />
          </label>
        </div>
        {WEEKDAY_LABEL.map((name, i) => (
          <div key={name} className="grid gap-1">
            <span className="capitalize">{name}</span>
            <Chips label={`Desplazamiento del ${name}`} value={c.byWeekday[String(i + 1) as WeekKey] ?? "base"} onChange={(v) => v && setWeekday(String(i + 1) as WeekKey, v)} options={MODES} />
          </div>
        ))}
        <div className="grid gap-1 border-t pt-3">
          <span>Excepción por fecha</span>
          <Input type="date" className="h-11" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Fecha de la excepción" data-testid="commute-date" />
          {validDate ? (
            <Chips label="Desplazamiento de esa fecha" value={c.byDate[date] ?? "base"} onChange={(v) => v && void save({ ...c, byDate: { ...c.byDate, [date]: v } })} options={MODES} />
          ) : null}
          {Object.keys(c.byDate).length ? (
            <ul className="text-xs text-muted-foreground" data-testid="commute-exceptions">
              {Object.entries(c.byDate)
                .sort()
                .map(([d, m]) => (
                  <li key={d}>
                    {d}: {m === "bike" ? "bici" : m === "car" ? "coche" : "base"}
                  </li>
                ))}
            </ul>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
