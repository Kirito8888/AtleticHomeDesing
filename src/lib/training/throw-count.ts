import { z } from "zod";

/**
 * v3.7 AT3 · Conteo real de lanzamientos (puro, sin BD).
 *
 * Una sola función, `countThrows`, sustituye a las antiguas constantes `COMPETITION_THROWS` (reglas, material y
 * temporadas). Lee los intentos con su tipo (`TechnicalAttempt.kind`, `null` = completo: antes de AT3 no había
 * campo y lo anotado eran lanzamientos de verdad) y el recuento rápido de la sesión (`TechnicalSession.quickCounts`,
 * para quien no anota intento a intento).
 *
 * **Qué cuenta (Puerta 0.7):** lo decide la usuaria (`prefs.throwCount`). Sin configurar no hay valor de partida:
 * `total` es el de siempre (todo intento cuenta; competición sin intentos = 6) para que los datos antiguos den el
 * mismo número, pero `configured = false` y los topes de AT3 (`throw-cap-session`, `throw-cap-week`) no se evalúan.
 */

export const THROW_KINDS = ["FULL", "APPROACH", "STANDING", "WARMUP", "DRILL"] as const;
export type ThrowKind = (typeof THROW_KINDS)[number];

export const THROW_KIND_LABEL: Record<ThrowKind, string> = {
  FULL: "Completo",
  APPROACH: "Aproximación",
  STANDING: "Desde parado",
  WARMUP: "Calentamiento",
  DRILL: "Ejercicio técnico",
};

/** Una competición sin intentos ni recuento cuenta como 6 lanzamientos completos (lo de siempre). */
export const COMPETITION_ATTEMPTS = 6;

/** Recuento rápido por tipo (solo enteros ≥ 0; los tipos ausentes no suman). */
export const quickCountsSchema = z.partialRecord(z.enum(THROW_KINDS), z.number().int().min(0).max(500));
export type QuickCounts = z.infer<typeof quickCountsSchema>;

/**
 * Configuración de la usuaria: qué tipos cuentan y qué pesos de implemento no cuentan (p. ej. balones pesados).
 * Sin valor por defecto: `null` = sin configurar.
 */
export const throwCountConfigSchema = z
  .object({
    kinds: z.array(z.enum(THROW_KINDS)).min(1).max(THROW_KINDS.length),
    excludeWeightsG: z.array(z.number().int().min(1).max(20_000)).max(20).optional(),
  })
  .strict();
export type ThrowCountConfig = z.infer<typeof throwCountConfigSchema>;

export type CountableSession = {
  isCompetition: boolean;
  implementWeightG: number | null;
  attempts: Array<{ kind?: ThrowKind | null; implementWeightG?: number | null }>;
  quickCounts?: unknown;
};

export type ThrowCount = {
  /** Lo que cuenta: según `config` o, sin configurar, todo (igual que antes de AT3). */
  total: number;
  /** Todos los lanzamientos hechos, cuenten o no (desgaste del material). */
  all: number;
  /** Desglose por tipo (todos, cuenten o no). */
  byKind: Record<ThrowKind, number>;
  /** Todos por peso de implemento (`null` = sin peso). */
  byWeight: Array<{ weightG: number | null; count: number }>;
  configured: boolean;
};

export const emptyByKind = (): Record<ThrowKind, number> => ({ FULL: 0, APPROACH: 0, STANDING: 0, WARMUP: 0, DRILL: 0 });

/** Recuento rápido guardado → válido (lo que no valida no suma). */
export function readQuickCounts(raw: unknown): QuickCounts {
  const r = quickCountsSchema.safeParse(raw ?? {});
  return r.success ? r.data : {};
}

export function countThrows(session: CountableSession, config: ThrowCountConfig | null): ThrowCount {
  const items: Array<{ kind: ThrowKind; weightG: number | null; n: number }> = session.attempts.map((a) => ({
    kind: a.kind ?? "FULL",
    weightG: a.implementWeightG ?? session.implementWeightG ?? null,
    n: 1,
  }));
  const quick = readQuickCounts(session.quickCounts);
  for (const k of THROW_KINDS) if (quick[k]) items.push({ kind: k, weightG: session.implementWeightG ?? null, n: quick[k]! });
  if (!items.length && session.isCompetition) items.push({ kind: "FULL", weightG: session.implementWeightG ?? null, n: COMPETITION_ATTEMPTS });

  const byKind = emptyByKind();
  const weights = new Map<number | null, number>();
  let all = 0;
  let total = 0;
  const kinds = config ? new Set(config.kinds) : null;
  const excluded = new Set(config?.excludeWeightsG ?? []);
  for (const it of items) {
    byKind[it.kind] += it.n;
    weights.set(it.weightG, (weights.get(it.weightG) ?? 0) + it.n);
    all += it.n;
    // Un peso desconocido nunca se excluye (contar de más es lo prudente para un tope)
    if (!kinds || (kinds.has(it.kind) && (it.weightG == null || !excluded.has(it.weightG)))) total += it.n;
  }
  return { total, all, byKind, byWeight: [...weights].map(([weightG, count]) => ({ weightG, count })), configured: Boolean(config) };
}

/** Configuración guardada → válida o `null` (sin configurar). */
export function readThrowConfig(raw: unknown): ThrowCountConfig | null {
  if (raw == null) return null;
  const r = throwCountConfigSchema.safeParse(raw);
  return r.success ? r.data : null;
}

const DAY = 864e5;
/**
 * Lunes (semana lunes-domingo) del día de `Europe/Madrid` que contiene `d`. Un string «AAAA-MM-DD» ya es un día de
 * Madrid (las columnas `@db.Date` se guardan así); un instante se pasa antes a su día de Madrid, así el cambio de hora
 * de marzo y de octubre no mueve una sesión de semana.
 */
export function madridWeekOf(d: string | Date): string {
  const day = typeof d === "string" ? d.slice(0, 10) : new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const t = Date.parse(`${day}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * DAY).toISOString().slice(0, 10);
}

/** Una sesión ya contada, para los topes y la vista semanal. */
export type CountedSession = { id?: string; date: string; order?: number; count: ThrowCount };

/** Semanas (lunes) con total contado y desglose por tipo, de las últimas `n` hasta `today`, con 0 en las vacías. */
export function throwWeeksBreakdown(sessions: CountedSession[], today: string, n = 5): Array<{ week: string; throws: number; byKind: Record<ThrowKind, number> }> {
  const current = madridWeekOf(today);
  const out: Array<{ week: string; throws: number; byKind: Record<ThrowKind, number> }> = [];
  for (let i = n - 1; i >= 0; i--) {
    const week = new Date(Date.parse(`${current}T00:00:00Z`) - i * 7 * DAY).toISOString().slice(0, 10);
    const byKind = emptyByKind();
    let throws = 0;
    for (const s of sessions) {
      if (madridWeekOf(s.date) !== week) continue;
      throws += s.count.total;
      for (const k of THROW_KINDS) byKind[k] += s.count.byKind[k];
    }
    out.push({ week, throws, byKind });
  }
  return out;
}

export type CapRule = { key: string; kind: "throw-cap-session" | "throw-cap-week"; params: { max: number }; message: string | null };
export type CapHit = { key: string; kind: CapRule["kind"]; max: number; value: number; date: string; sessionId?: string; message: string | null };

/**
 * Topes de AT3 (puro). Sin configuración de «qué cuenta» no se evalúa nada (Puerta 0.7). Por sesión: cada sesión que
 * pasa de `max`. Semanal: la sesión con la que el acumulado de su semana (lunes-domingo, día de Madrid, por fecha y
 * orden) pasa de `max`, y las siguientes de esa semana.
 */
export function throwCapHits(sessions: CountedSession[], rules: CapRule[], configured: boolean): CapHit[] {
  if (!configured) return [];
  const sorted = [...sessions].sort((a, b) => (a.date === b.date ? (a.order ?? 0) - (b.order ?? 0) : a.date < b.date ? -1 : 1));
  const hits: CapHit[] = [];
  for (const r of rules) {
    if (r.kind === "throw-cap-session") {
      for (const s of sorted) if (s.count.total > r.params.max) hits.push({ key: r.key, kind: r.kind, max: r.params.max, value: s.count.total, date: s.date, sessionId: s.id, message: r.message });
    } else {
      const acc = new Map<string, number>();
      for (const s of sorted) {
        const w = madridWeekOf(s.date);
        const v = (acc.get(w) ?? 0) + s.count.total;
        acc.set(w, v);
        if (v > r.params.max && s.count.total > 0) hits.push({ key: r.key, kind: r.kind, max: r.params.max, value: v, date: s.date, sessionId: s.id, message: r.message });
      }
    }
  }
  return hits;
}
