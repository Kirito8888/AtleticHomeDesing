"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { formatDate, formatNum } from "@/lib/format";
import { type TravelConfig, travelPlan } from "@/lib/finance/travel-tz";

const hours = (min: number) => `${formatNum(Math.abs(min) / 60, 1)} h`;
const zones = () => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []);

/** v3.27 · Cambio de huso del viaje: horarios de sueño antes de salir y al llegar. Plegado. */
export function TripTravel({ tripId, departOn, eventOn, saved }: { tripId: string; departOn: string; eventOn: string | null; saved: TravelConfig | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(() => ({
    fromTz: saved?.fromTz ?? "Europe/Madrid",
    toTz: saved?.toTz ?? "",
    arriveOn: saved?.arriveOn ?? departOn,
    bed: saved?.bed ?? "",
    wake: saved?.wake ?? "",
    stepMin: String(saved?.stepMin ?? 60),
    daysBefore: String(saved?.daysBefore ?? 3),
  }));
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const plan = saved ? travelPlan(saved, departOn, eventOn) : null;

  async function send(travel: TravelConfig | null, ok: string) {
    try {
      await api(`/api/finance/trips/${tripId}`, { method: "PATCH", body: { travel } });
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const complete = f.toTz && f.fromTz && f.bed && f.wake && f.arriveOn;

  return (
    <details className="rounded-md border p-3" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="min-h-11 cursor-pointer content-center font-medium">
        Cambio de huso{plan ? (plan.shiftMin ? ` · ${hours(plan.shiftMin)} al ${plan.shiftMin > 0 ? "este" : "oeste"}` : " · sin diferencia") : ""}
      </summary>
      <div className="mt-2 grid gap-3">
        {plan && plan.shiftMin ? (
          <>
            {plan.atEventMin !== null && eventOn ? (
              <p className="rounded-md bg-muted p-2" data-testid="travel-event">
                {plan.atEventMin ? `El día de la competición te faltará${plan.atEventMin > 60 ? "n" : ""} unas ${hours(plan.atEventMin)} por adaptar.` : "El día de la competición ya deberías estar en hora."}
              </p>
            ) : null}
            <ul className="grid gap-1" aria-label="Horarios del viaje">
              {plan.rows.map((r) => (
                <li key={r.date + r.where} className="flex justify-between gap-2 border-b pb-1 tabular-nums">
                  <span>
                    {formatDate(r.date, { weekday: "short", day: "numeric", month: "short" })} · en {r.where}
                  </span>
                  <span>
                    {r.bed} – {r.wake}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Acostarte – levantarte, en la hora del sitio donde estés. {plan.shiftMin > 0 ? "Hacia el este: al llegar, luz de día y evita pantallas y luz fuerte por la noche." : "Hacia el oeste: al llegar, luz por la tarde y evita la luz fuerte muy de madrugada."} Es una guía aproximada (se adapta cerca de 1 h al día hacia el este y 1,5 h hacia el oeste), no una pauta médica.
            </p>
          </>
        ) : null}
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send({ ...f, stepMin: Number(f.stepMin), daysBefore: Number(f.daysBefore) }, "Plan guardado");
          }}
        >
          {open ? (
            <datalist id={`tz-${tripId}`}>
              {zones().map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
          ) : null}
          <Field label="Zona de salida" htmlFor={`tz-from-${tripId}`}>
            <Input id={`tz-from-${tripId}`} list={`tz-${tripId}`} value={f.fromTz} onChange={(e) => set("fromTz", e.target.value)} />
          </Field>
          <Field label="Zona de destino" htmlFor={`tz-to-${tripId}`} hint="Escribe la ciudad, p. ej. Tokyo o New_York">
            <Input id={`tz-to-${tripId}`} list={`tz-${tripId}`} value={f.toTz} placeholder="Asia/Tokyo" onChange={(e) => set("toTz", e.target.value)} />
          </Field>
          <Field label="Día de llegada" htmlFor={`tz-arr-${tripId}`}>
            <Input id={`tz-arr-${tripId}`} type="date" className="w-full min-w-0" value={f.arriveOn} onChange={(e) => set("arriveOn", e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Suelo acostarme" htmlFor={`tz-bed-${tripId}`}>
              <Input id={`tz-bed-${tripId}`} type="time" className="w-full min-w-0" value={f.bed} onChange={(e) => set("bed", e.target.value)} />
            </Field>
            <Field label="Suelo levantarme" htmlFor={`tz-wake-${tripId}`}>
              <Input id={`tz-wake-${tripId}`} type="time" className="w-full min-w-0" value={f.wake} onChange={(e) => set("wake", e.target.value)} />
            </Field>
            <Field label="Minutos por día antes" htmlFor={`tz-step-${tripId}`}>
              <Input id={`tz-step-${tripId}`} inputMode="numeric" value={f.stepMin} onChange={(e) => set("stepMin", e.target.value)} />
            </Field>
            <Field label="Días antes de salir" htmlFor={`tz-days-${tripId}`}>
              <Input id={`tz-days-${tripId}`} inputMode="numeric" value={f.daysBefore} onChange={(e) => set("daysBefore", e.target.value)} />
            </Field>
          </div>
          <Button type="submit" className="min-h-11" disabled={!complete}>
            Guardar plan
          </Button>
          {saved ? (
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => void send(null, "Plan quitado")}>
              Quitar plan
            </Button>
          ) : null}
        </form>
      </div>
    </details>
  );
}
