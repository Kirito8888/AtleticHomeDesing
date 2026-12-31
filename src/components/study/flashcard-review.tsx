"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { CardFace } from "@/components/study/card-face";
import { DeckShares } from "@/components/study/deck-shares";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import type { CardView } from "@/lib/study/cards/card-view";

interface Deck {
  id: string;
  name: string;
  total: number;
  due: number;
  mastered: number;
  reviewed: number;
  shared: boolean;
  ownerName: string | null;
  sharedWith: number;
}
/** `next`: cuándo volvería la tarjeta con cada botón. */
type Card = CardView & { next: Record<number, string> };

const GRADES = [
  { grade: 1, label: "Otra vez" },
  { grade: 3, label: "Difícil" },
  { grade: 4, label: "Bien" },
  { grade: 5, label: "Fácil" },
];

/** Tope diario de repaso (V3-N03): `remaining` null = sin tope. */
export interface DailyCap {
  cap: number;
  reviewed: number;
  remaining: number | null;
}

/** v3.24 · Con qué probabilidad de recordarla vuelve cada tarjeta. */
const RETENTION_OPTIONS = [
  { value: 0.8, label: "80 % · menos repasos" },
  { value: 0.85, label: "85 %" },
  { value: 0.9, label: "90 % · recomendado" },
  { value: 0.95, label: "95 % · muchos más repasos" },
];

const CAP_OPTIONS = [0, 10, 20, 30, 50, 100];

export function FlashcardReview({ decks, cap, retention }: { decks: Deck[]; cap: DailyCap; retention: number }) {
  const router = useRouter();
  const capReached = cap.remaining === 0;
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [managing, setManaging] = useState<string | null>(null);

  async function start(deckId: string) {
    try {
      setQueue(await api<Card[]>(`/api/ai/flashcards/due?deckId=${deckId}&limit=50`));
      setFlipped(false);
      setDone(0);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function leave(deckId: string) {
    if (!(await confirmDialog({ title: "¿Dejar este mazo?", description: "Se borra también tu progreso en él.", confirmLabel: "Dejar mazo", destructive: true }))) return;
    try {
      await api(`/api/ai/flashcards/decks/${deckId}/shares`, { method: "DELETE" });
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function grade(g: number) {
    if (!queue?.length || busy) return;
    setBusy(true);
    const [card, ...rest] = queue;
    try {
      await api(`/api/ai/flashcards/${card.id}/review`, { body: { grade: g } });
      setQueue(rest);
      setFlipped(false);
      setDone((d) => d + 1);
      if (!rest.length) router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (queue) {
    const card = queue[0];
    return (
      <div className="grid gap-3">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {done} repasadas · {queue.length} pendientes
          </span>
          <Button variant="ghost" size="sm" onClick={() => setQueue(null)}>
            Salir
          </Button>
        </div>
        {card ? (
          <>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="grid min-h-56 place-items-center rounded-xl border bg-card p-6 text-center text-lg shadow-sm"
              aria-label={flipped ? "Respuesta (pulsa para ver la pregunta)" : "Pregunta (pulsa para ver la respuesta)"}
            >
              <div className="grid w-full min-w-0 justify-items-center">
                <div className="mb-2 text-xs tracking-wide text-muted-foreground uppercase">{flipped ? "Respuesta" : "Pregunta"}</div>
                <CardFace card={card} side={flipped ? "back" : "front"} />
              </div>
            </button>
            {flipped ? (
              <div className="grid grid-cols-4 gap-2">
                {GRADES.map((g) => (
                  <Button key={g.grade} variant={g.grade === 1 ? "outline" : "secondary"} className="grid h-14 content-center gap-0 px-1" disabled={busy} onClick={() => grade(g.grade)}>
                    <span>{g.label}</span>
                    <span className="text-xs font-normal">{card.next[g.grade]}</span>
                  </Button>
                ))}
              </div>
            ) : (
              <Button className="h-12" onClick={() => setFlipped(true)}>
                Mostrar respuesta
              </Button>
            )}
          </>
        ) : (
          <p className="text-sm">{cap.remaining !== null && cap.reviewed + done >= cap.cap ? `Tope de hoy cumplido (${cap.cap} tarjetas). Mañana sigues.` : "¡Mazo al día! 🎉"}</p>
        )}
      </div>
    );
  }

  const mine = decks.filter((d) => !d.shared);
  const shared = decks.filter((d) => d.shared);
  const row = (d: Deck) => (
    <li key={d.id} className="grid gap-2 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-medium">{d.name}</div>
          <div className="text-xs text-muted-foreground">
            {d.total} tarjetas · {d.due} para hoy
          </div>
          <div className="text-xs text-muted-foreground">
            Mi progreso: {d.reviewed} vistas · {d.mastered} dominadas
          </div>
          {d.shared ? (
            <div className="truncate text-xs text-muted-foreground">
              De {d.ownerName} · <span className="font-medium">solo lectura</span>
            </div>
          ) : d.sharedWith ? (
            <div className="text-xs text-muted-foreground">Compartido con {d.sharedWith}</div>
          ) : null}
        </div>
        <Button size="sm" className="h-11" disabled={!d.due || capReached} onClick={() => start(d.id)}>
          Repasar
        </Button>
      </div>
      <div className="flex gap-2">
        <Button asChild variant="ghost" size="sm" className="h-11">
          <Link href={`/study/cards/${d.id}`} aria-label={`Ver las tarjetas de ${d.name}`}>
            Ver tarjetas
          </Link>
        </Button>
        {d.shared ? (
          <Button variant="ghost" size="sm" className="h-11" onClick={() => leave(d.id)}>
            Dejar mazo
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className="h-11" aria-expanded={managing === d.id} onClick={() => setManaging(managing === d.id ? null : d.id)}>
            Compartir
          </Button>
        )}
      </div>
      {managing === d.id && !d.shared ? <DeckShares deckId={d.id} /> : null}
    </li>
  );

  return decks.length ? (
    <div className="grid gap-4">
      <CapControl cap={cap} />
      <RetentionControl value={retention} />
      {mine.length ? (
        <section className="grid gap-2">
          <h3 className="text-sm font-medium">Mis mazos</h3>
          <ul className="grid gap-2">{mine.map(row)}</ul>
        </section>
      ) : null}
      {shared.length ? (
        <section className="grid gap-2">
          <h3 className="text-sm font-medium">Compartidos conmigo</h3>
          <ul className="grid gap-2">{shared.map(row)}</ul>
        </section>
      ) : null}
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">Genera flashcards desde tus apuntes.</p>
  );
}

/** Tope diario: cuántas llevas hoy y selector (se guarda en tus preferencias). */
function CapControl({ cap }: { cap: DailyCap }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function save(value: number) {
    setBusy(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { flashcardDailyCap: value } });
      toast.success(value ? `Tope diario: ${value} tarjetas` : "Sin tope diario");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm" data-testid="cards-cap">
      <span role="status">
        {cap.cap ? (cap.remaining === 0 ? `Tope de hoy cumplido: ${cap.reviewed} de ${cap.cap}. Mañana sigues.` : `Hoy: ${cap.reviewed} de ${cap.cap} tarjetas`) : `Hoy: ${cap.reviewed} tarjetas repasadas`}
      </span>
      <label className="flex min-h-11 items-center gap-2 text-xs text-muted-foreground">
        Tope diario
        <select
          aria-label="Tope diario de tarjetas"
          className="h-11 rounded-md border bg-transparent px-2 text-sm text-foreground"
          value={cap.cap}
          disabled={busy}
          onChange={(e) => void save(Number(e.target.value))}
        >
          {[...new Set([...CAP_OPTIONS, cap.cap])].sort((a, b) => a - b).map((n) => (
            <option key={n} value={n}>
              {n ? `${n} tarjetas` : "Sin tope"}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** Avanzado y plegado: cuánto quieres recordar. Cambia los próximos repasos, no las fechas que ya tienes. */
function RetentionControl({ value }: { value: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function save(v: number) {
    setBusy(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { flashcardRetention: v } });
      toast.success("Guardado: vale para tus próximos repasos");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const options = RETENTION_OPTIONS.some((o) => o.value === value) ? RETENTION_OPTIONS : [...RETENTION_OPTIONS, { value, label: `${Math.round(value * 100)} %` }].sort((a, b) => a.value - b.value);
  return (
    <details className="rounded-lg border text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium">Cómo se calculan los repasos</summary>
      <div className="grid gap-2 px-3 pb-3">
        <p className="text-muted-foreground">Cada tarjeta vuelve justo antes de que la olvides, según lo difícil que te resulta (método FSRS). Las fechas que ya tenías no cambian: el nuevo cálculo entra la próxima vez que repases cada una.</p>
        <label className="flex min-h-11 flex-wrap items-center justify-between gap-2">
          Cuánto quiero recordar
          <select aria-label="Cuánto quiero recordar" className="h-11 max-w-full rounded-md border bg-transparent px-2" value={value} disabled={busy} onChange={(e) => void save(Number(e.target.value))}>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </details>
  );
}
