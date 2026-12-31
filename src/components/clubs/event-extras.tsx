"use client";

// v3.26 · Dentro de cada evento: pasar lista (staff) y coche compartido (mayores de edad).
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { MAX_SEATS, RIDE_LEG_LABEL, RIDE_LEGS, RIDE_POINT_LABEL, RIDE_POINTS, type RideAccess, type RideLegKey, type RidePointKey } from "@/lib/clubs/club-rules";

export interface RollRow {
  memberId: string;
  name: string;
  saidYes: boolean;
  present: boolean | null;
}

export interface RideRow {
  id: string;
  driver: string;
  mine: boolean;
  joined: boolean;
  free: number;
  seats: number;
  point: RidePointKey;
  leg: RideLegKey;
  departTime: string | null;
  passengers: string[] | null;
}

const toggle =
  "min-h-11 min-w-16 rounded-md border px-3 text-sm aria-pressed:border-2 aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:font-semibold disabled:opacity-60";
const select = "min-h-11 rounded-md border border-input bg-transparent px-2 text-base text-foreground md:text-sm";

type Run = (fn: () => Promise<unknown>) => Promise<void>;

export function Roll({ base, title, roll, busy, run }: { base: string; title: string; roll: RollRow[]; busy: boolean; run: Run }) {
  const present = roll.filter((r) => r.present === true).length;
  const marked = roll.filter((r) => r.present !== null).length;
  const save = (marks: Array<{ memberId: string; present: boolean | null }>) => run(() => api(`${base}/attendance`, { method: "PUT", body: { marks } }));
  const pendingYes = roll.filter((r) => r.saidYes && r.present === null);
  return (
    <details className="rounded-md border">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">
        {marked ? `Lista: vinieron ${present} de ${marked}` : "Pasar lista"}
      </summary>
      <div className="grid gap-2 p-3 pt-0">
        {pendingYes.length ? (
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => save(pendingYes.map((r) => ({ memberId: r.memberId, present: true })))}>
            Marcar presentes a quienes dijeron «Sí» ({pendingYes.length})
          </Button>
        ) : null}
        {roll.length ? (
          <ul className="grid gap-1">
            {roll.map((r) => (
              <li key={r.memberId} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm">{r.name}</span>
                <span role="group" aria-label={`Asistencia de ${r.name} a ${title}`} className="flex shrink-0 gap-1">
                  {([[true, "Vino"], [false, "Faltó"]] as const).map(([value, label]) => (
                    <button
                      key={label}
                      type="button"
                      className={toggle}
                      disabled={busy}
                      aria-pressed={r.present === value}
                      // Tocar otra vez la marca la quita
                      onClick={() => save([{ memberId: r.memberId, present: r.present === value ? null : value }])}
                    >
                      {label}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">El club no tiene atletas.</p>
        )}
      </div>
    </details>
  );
}

export function Rides({ base, title, rides, access, staff, past, busy, run }: { base: string; title: string; rides: RideRow[] | null; access: RideAccess; staff: boolean; past: boolean; busy: boolean; run: Run }) {
  const own = rides?.find((r) => r.mine);
  const [seats, setSeats] = useState(String(own?.seats ?? 3));
  const [point, setPoint] = useState<RidePointKey>(own?.point ?? "CLUB");
  const [leg, setLeg] = useState<RideLegKey>(own?.leg ?? "BOTH");
  const [time, setTime] = useState(own?.departTime ?? "");
  if (past && !rides?.length) return null;
  const free = rides?.reduce((n, r) => n + r.free, 0) ?? 0;
  return (
    <details className="rounded-md border">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">
        Coche compartido{rides?.length ? ` · ${free} ${free === 1 ? "plaza libre" : "plazas libres"}` : ""}
      </summary>
      <div className="grid gap-2 p-3 pt-0 text-sm">
        {rides === null ? (
          <p className="text-muted-foreground">
            {access === "nodate" ? (
              <>
                Es solo para mayores de edad. Pon tu fecha de nacimiento en{" "}
                <a href="/settings" className="inline-flex min-h-11 items-center text-primary underline underline-offset-2">
                  Ajustes
                </a>
                .
              </>
            ) : (
              "Es solo para mayores de edad: que lo organice tu familia con el club."
            )}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">Solo puntos de encuentro públicos de la lista: no escribas ni guardes direcciones de casa.</p>
            {rides.length ? (
              <ul className="grid gap-2">
                {rides.map((r) => (
                  <li key={r.id} className="grid gap-1 rounded-md border p-2" data-testid={`ride-${r.id}`}>
                    <p className="font-medium">
                      {r.mine ? "Tu coche" : `Coche de ${r.driver}`} · {r.seats - r.free}/{r.seats} ocupadas
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {RIDE_LEG_LABEL[r.leg]}
                      {r.departTime ? ` · sale ${r.departTime}` : ""} · {RIDE_POINT_LABEL[r.point]}
                    </p>
                    {r.passengers ? <p className="text-xs text-muted-foreground">Van: {r.passengers.join(", ") || "nadie todavía"}</p> : null}
                    {!past && !r.mine ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={busy || (!r.joined && r.free === 0)}
                        onClick={() => run(() => api(`${base}/rides/${r.id}/seat`, { method: r.joined ? "DELETE" : "PUT" }))}
                      >
                        {r.joined ? "Bajarme" : r.free ? "Apuntarme" : "Completo"}
                      </Button>
                    ) : null}
                    {r.mine || staff ? (
                      <Button type="button" variant="ghost" className="min-h-11" disabled={busy} aria-label={`Retirar el coche de ${r.driver} para ${title}`} onClick={() => run(() => api(`${base}/rides/${r.id}`, { method: "DELETE" }))}>
                        Retirar coche
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">Nadie ha ofrecido coche.</p>
            )}
            {!past ? (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-sm text-primary">{own ? "Cambiar mi coche" : "Ofrecer mi coche"}</summary>
                <form
                  className="grid gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(() => api(`${base}/rides`, { method: "PUT", body: { seats: Number(seats), point, leg, departTime: time || undefined } }));
                  }}
                >
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Plazas libres
                    <select className={select} value={seats} onChange={(e) => setSeats(e.target.value)}>
                      {Array.from({ length: MAX_SEATS }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Punto de encuentro
                    <select className={select} value={point} onChange={(e) => setPoint(e.target.value as RidePointKey)}>
                      {RIDE_POINTS.map((p) => (
                        <option key={p} value={p}>
                          {RIDE_POINT_LABEL[p]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Trayecto
                    <select className={select} value={leg} onChange={(e) => setLeg(e.target.value as RideLegKey)}>
                      {RIDE_LEGS.map((l) => (
                        <option key={l} value={l}>
                          {RIDE_LEG_LABEL[l]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Hora de salida (opcional)
                    <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="min-h-11" />
                  </label>
                  <Button type="submit" className="min-h-11" disabled={busy}>
                    Guardar coche
                  </Button>
                </form>
              </details>
            ) : null}
          </>
        )}
      </div>
    </details>
  );
}
