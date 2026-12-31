"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { MAX_WEEKS, type RideAccess } from "@/lib/clubs/club-rules";
import { RSVP_ANSWERS, RSVP_LABEL, type Rsvp } from "@/lib/clubs/events";
import { formatAmount } from "@/lib/clubs/fees";
import { formatDateTime } from "@/lib/format";

import { type RideRow, Rides, Roll, type RollRow } from "./event-extras";

export interface EventRow {
  id: string;
  title: string;
  startsAt: string;
  location: string | null;
  feeCents: number | null;
  past: boolean;
  myAnswer: Rsvp | null;
  myFee: { status: "PENDING" | "PAID"; paidAt: string | null } | null;
  /** Solo staff: a cuántas personas se avisó (sin nombres). */
  reminded?: number | null;
  summary: { yes: number; no: number; maybe: number; none: number; names: Record<Rsvp | "NONE", string[]> } | null;
  capacity: number | null;
  seriesId: string | null;
  mySeat: { state: "confirmed" | "waiting" | "full"; position: number | null } | null;
  myAttendance: boolean | null;
  /** Solo staff: nombres en lista de espera y lista para pasar. */
  waiting: string[] | null;
  roll: RollRow[] | null;
  /** null = sin acceso al coche compartido (menor o sin fecha de nacimiento). */
  rides: RideRow[] | null;
}

/** Cuántos eventos se ven sin desplegar (los semanales alargan la lista). */
const VISIBLE = 5;

/** Lista de eventos del club: responder en 1 toque (sí/no/quizá). El staff ve además el resumen con nombres. */
export function EventList({ orgId, events, canDelete, rideAccess }: { orgId: string; events: EventRow[]; canDelete: boolean; rideAccess: RideAccess }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  // Respuesta mostrada al instante; el servidor manda al refrescar
  const [local, setLocal] = useState<Record<string, Rsvp>>({});

  async function answer(e: EventRow, a: Rsvp) {
    setBusy(e.id);
    setLocal((l) => ({ ...l, [e.id]: a }));
    try {
      await api(`/api/clubs/${orgId}/events/${e.id}/response`, { method: "PUT", body: { answer: a } });
      router.refresh();
    } catch (err) {
      setLocal((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== e.id)));
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy("extra");
    try {
      await fn();
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove(e: EventRow, scope: "one" | "following") {
    const description =
      scope === "following"
        ? "Se borran este evento y los siguientes de la serie, con sus respuestas, listas y cuotas aún pendientes."
        : "Se borran las respuestas, la lista y las cuotas aún pendientes de este evento.";
    if (!(await confirmDialog({ title: scope === "following" ? "¿Borrar la serie desde aquí?" : "¿Borrar el evento?", description, confirmLabel: "Borrar", destructive: true }))) return;
    await run(() => api(`/api/clubs/${orgId}/events/${e.id}${scope === "following" ? "?scope=following" : ""}`, { method: "DELETE" }));
  }

  if (!events.length) return <p className="text-sm text-muted-foreground">Sin eventos próximos.</p>;
  const item = (e: EventRow) => {
        const mine = local[e.id] ?? e.myAnswer;
        return (
          <li key={e.id} id={`ev-${e.id}`} data-testid={`event-${e.id}`} className="grid scroll-mt-20 gap-2 rounded-md border p-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">{e.title}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(e.startsAt, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {e.location ? ` · ${e.location}` : ""}
                  {e.past ? " · ya pasó" : ""}
                </p>
                {e.feeCents ? (
                  <p className="text-xs text-muted-foreground" data-testid={`event-fee-${e.id}`}>
                    Cuota {formatAmount(e.feeCents)}
                    {e.myFee ? ` · ${e.myFee.status === "PAID" ? "pagada" : "pendiente"}` : " · se apunta si dices que sí"}
                  </p>
                ) : null}
              </div>
              {canDelete ? (
                <Button variant="ghost" size="sm" className="max-md:min-h-11" aria-label={`Borrar el evento ${e.title}`} onClick={() => remove(e, "one")}>
                  Borrar
                </Button>
              ) : null}
            </div>
            {canDelete && e.seriesId ? (
              <button type="button" className="flex min-h-11 items-center text-xs text-muted-foreground underline underline-offset-2" onClick={() => remove(e, "following")}>
                Borrar este y los siguientes de la serie
              </button>
            ) : null}
            {e.mySeat ? (
              <p className="text-xs font-medium" data-testid={`seat-${e.id}`}>
                {e.mySeat.state === "confirmed"
                  ? "Tienes plaza."
                  : e.mySeat.state === "waiting"
                    ? `Estás en lista de espera (puesto ${e.mySeat.position}).`
                    : "Completo: si dices que sí, entras en lista de espera."}
              </p>
            ) : null}
            {e.past && e.myAttendance !== null ? <p className="text-xs">{e.myAttendance ? "Asististe." : "No asististe."}</p> : null}
            <div role="group" aria-label={`Tu respuesta a ${e.title}`} data-testid={`rsvp-${e.id}`} className="grid grid-cols-3 gap-2">
              {RSVP_ANSWERS.map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={mine === a}
                  disabled={e.past || busy === e.id}
                  onClick={() => answer(e, a)}
                  className="min-h-11 rounded-md border px-3 text-sm font-medium aria-pressed:border-2 aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:font-semibold aria-pressed:text-foreground disabled:opacity-60"
                >
                  {RSVP_LABEL[a]}
                </button>
              ))}
            </div>
            {!e.past ? (
              <a
                href={`/api/clubs/${orgId}/events/${e.id}/ics`}
                className="flex min-h-11 items-center text-xs text-primary underline underline-offset-2"
                data-testid={`event-ics-${e.id}`}
              >
                Añadir al calendario
              </a>
            ) : null}
            {e.summary ? (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-xs text-muted-foreground" data-testid={`summary-${e.id}`}>
                  Sí {e.summary.yes} · No {e.summary.no} · Quizá {e.summary.maybe} · Sin respuesta {e.summary.none}
                  {e.capacity ? ` · Aforo ${e.capacity}` : ""}
                  {e.waiting?.length ? ` · En espera ${e.waiting.length}` : ""}
                </summary>
                {e.waiting?.length ? <p className="text-xs text-muted-foreground">Lista de espera, por orden: {e.waiting.join(", ")}</p> : null}
                <p className="text-xs text-muted-foreground" data-testid={`reminded-${e.id}`}>
                  Recordatorio enviado a {e.reminded ?? 0}
                </p>
                <dl className="grid gap-1 text-xs">
                  {(["YES", "NO", "MAYBE", "NONE"] as const).map((k) => (
                    <div key={k} className="flex gap-2">
                      <dt className="w-24 shrink-0 text-muted-foreground">{k === "NONE" ? "Sin respuesta" : RSVP_LABEL[k]}</dt>
                      <dd className="min-w-0">{e.summary!.names[k].join(", ") || "—"}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ) : null}
            {e.roll ? <Roll base={`/api/clubs/${orgId}/events/${e.id}`} title={e.title} roll={e.roll} busy={busy !== null} run={run} /> : null}
            <Rides base={`/api/clubs/${orgId}/events/${e.id}`} title={e.title} rides={e.rides} access={rideAccess} staff={canDelete} past={e.past} busy={busy !== null} run={run} />
          </li>
        );
  };

  // Los pasados recientes que el staff tiene a la vista no empujan a los próximos fuera de la pantalla
  const upcoming = events.filter((e) => !e.past);
  const past = events.filter((e) => e.past);
  return (
    <>
      <ul className="grid gap-2">{upcoming.slice(0, VISIBLE).map(item)}</ul>
      {upcoming.length > VISIBLE ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Más adelante ({upcoming.length - VISIBLE})</summary>
          <ul className="grid gap-2">{upcoming.slice(VISIBLE).map(item)}</ul>
        </details>
      ) : null}
      {past.length ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Ya pasaron ({past.length})</summary>
          <ul className="grid gap-2">{past.map(item)}</ul>
        </details>
      ) : null}
    </>
  );
}

export function EventForm({ orgId, canFee }: { orgId: string; canFee: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [location, setLocation] = useState("");
  const [amount, setAmount] = useState("");
  const [capacity, setCapacity] = useState("");
  const [weeks, setWeeks] = useState("1");
  const [more, setMore] = useState(false);
  return (
    <form
      className="grid gap-2 sm:grid-cols-2"
      onSubmit={async (ev) => {
        ev.preventDefault();
        setBusy(true);
        try {
          const repeatWeeks = Number(weeks) || 1;
          await api(`/api/clubs/${orgId}/events`, {
            body: { title, startsAt, location: location || undefined, amount: amount || undefined, capacity: capacity ? Number(capacity) : undefined, repeatWeeks },
          });
          toast.success(repeatWeeks > 1 ? `${repeatWeeks} eventos creados` : "Evento creado");
          setCapacity("");
          setWeeks("1");
          setTitle("");
          setStartsAt("");
          setLocation("");
          setAmount("");
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="grid gap-1 text-xs text-muted-foreground">
        Título
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Entreno conjunto" required maxLength={80} />
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        Fecha y hora (Madrid)
        <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        Lugar (opcional)
        <Input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} />
      </label>
      <Button type="button" variant="ghost" className="min-h-11 justify-start px-0 sm:col-span-2" aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? "▾" : "▸"} Cada semana y aforo (opcional)
      </Button>
      {more ? (
        <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
          <label className="grid gap-1 text-xs text-muted-foreground">
            Semanas seguidas (1 = una sola vez)
            <Input type="number" min={1} max={MAX_WEEKS} value={weeks} onChange={(e) => setWeeks(e.target.value)} inputMode="numeric" />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            Aforo de atletas (vacío = sin límite)
            <Input type="number" min={1} max={500} value={capacity} onChange={(e) => setCapacity(e.target.value)} inputMode="numeric" />
          </label>
        </div>
      ) : null}
      {canFee ? (
        <label className="grid gap-1 text-xs text-muted-foreground">
          Cuota por asistente en € (opcional; solo apunte, no se cobra)
          <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="10,00" />
        </label>
      ) : null}
      <Button type="submit" disabled={busy} className="sm:col-span-2">Crear evento</Button>
    </form>
  );
}
