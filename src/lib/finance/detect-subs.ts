// v3.23 · Pagos que se repiten en los movimientos → suscripciones propuestas. Puro (sin BD). Solo propone: nada se crea sin aceptar.
import { dateOnly, diffDays, toIsoDay } from "@/lib/dates";
import { normalizeText, patternFor } from "@/lib/finance/category-rules";
import { nextOccurrence, type Period } from "@/lib/finance/ledger";

export interface Charge {
  date: string;
  description: string;
  amountCents: number; // en positivo
  accountId: string | null;
  categoryId: string | null;
}

export interface DetectedSubscription {
  /** Identifica la propuesta para no repetirla si se acepta o se descarta. */
  key: string;
  name: string;
  amountCents: number;
  interval: Period;
  lastDate: string;
  nextDate: string;
  count: number;
  accountId: string | null;
  categoryId: string | null;
}

/** Días entre cobros, cuántos hacen falta y cuánto puede variar el importe (la semana es estricta: es donde caería la compra). */
const CADENCES: Array<{ interval: Period; min: number; max: number; count: number; tolerance: number }> = [
  { interval: "WEEKLY", min: 6, max: 8, count: 4, tolerance: 0.05 },
  { interval: "MONTHLY", min: 26, max: 35, count: 3, tolerance: 0.35 },
  { interval: "QUARTERLY", min: 84, max: 98, count: 3, tolerance: 0.25 },
  { interval: "YEARLY", min: 350, max: 380, count: 2, tolerance: 0.2 },
];

const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= b * tolerance;

/** Racha más reciente de cobros con ese ritmo, contando hacia atrás desde el último. */
function lastRun(charges: Charge[], c: (typeof CADENCES)[number]): number {
  const last = charges[charges.length - 1];
  let n = 1;
  for (let i = charges.length - 2; i >= 0; i--) {
    const gap = diffDays(dateOnly(charges[i + 1].date), dateOnly(charges[i].date));
    if (gap < c.min || gap > c.max || !near(charges[i].amountCents, last.amountCents, c.tolerance)) break;
    n++;
  }
  return n;
}

function recurring(charges: Charge[], today: string) {
  if (charges.length < 2) return null;
  const last = charges[charges.length - 1];
  for (const c of CADENCES) {
    const count = lastRun(charges, c);
    if (count < c.count) continue;
    // Más de un ciclo y medio sin cobro: ya no está activa
    if (diffDays(dateOnly(today), dateOnly(last.date)) > c.max * 1.5) return null;
    return { interval: c.interval, count, last };
  }
  return null;
}

/** Grupos de importe parecido (dos suscripciones del mismo comercio). */
function byAmount(charges: Charge[]): Charge[][] {
  const groups: Charge[][] = [];
  for (const c of [...charges].sort((a, b) => a.amountCents - b.amountCents)) {
    const g = groups[groups.length - 1];
    if (g && near(c.amountCents, g[0].amountCents, 0.05)) g.push(c);
    else groups.push([c]);
  }
  return groups.map((g) => g.sort((a, b) => a.date.localeCompare(b.date)));
}

const titleCase = (s: string) => s.replace(/(^|\s)\S/g, (c) => c.toUpperCase());

export function detectSubscriptions(charges: Charge[], existing: Array<{ name: string; amountCents: number }>, dismissed: Iterable<string>, today: string): DetectedSubscription[] {
  const hidden = new Set(dismissed);
  const groups = new Map<string, Charge[]>();
  for (const c of charges) {
    if (c.date > today || c.amountCents <= 0) continue;
    const pattern = patternFor(c.description);
    if (!pattern) continue;
    const g = groups.get(pattern);
    if (g) g.push(c);
    else groups.set(pattern, [c]);
  }
  const known = existing.map((s) => ({ name: normalizeText(s.name), amountCents: s.amountCents })).filter((s) => s.name.length >= 3);
  const out: DetectedSubscription[] = [];
  for (const [pattern, unsorted] of groups) {
    const all = unsorted.sort((a, b) => a.date.localeCompare(b.date));
    const whole = recurring(all, today);
    const found = whole ? [{ key: pattern, r: whole }] : byAmount(all).flatMap((g) => {
      const r = recurring(g, today);
      // El importe redondeado distingue dos propuestas del mismo comercio
      return r ? [{ key: `${pattern}|${Math.round(r.last.amountCents / 100)}`, r }] : [];
    });
    for (const { key, r } of found) {
      if (hidden.has(key)) continue;
      const text = normalizeText(r.last.description);
      if (known.some((s) => (text.includes(s.name) || s.name.includes(pattern)) && near(r.last.amountCents, s.amountCents, 0.35))) continue;
      const anchor = dateOnly(r.last.date).getUTCDate();
      let next = nextOccurrence(dateOnly(r.last.date), r.interval, anchor);
      while (toIsoDay(next) < today) next = nextOccurrence(next, r.interval, anchor);
      out.push({ key, name: titleCase(pattern), amountCents: r.last.amountCents, interval: r.interval, lastDate: r.last.date, nextDate: toIsoDay(next), count: r.count, accountId: r.last.accountId, categoryId: r.last.categoryId });
    }
  }
  return out.sort((a, b) => b.amountCents - a.amountCents);
}
