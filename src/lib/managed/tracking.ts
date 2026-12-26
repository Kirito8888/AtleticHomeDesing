import { compliance, type WeekCompliance } from "@/lib/planning/compliance";

/** v3.12 E6 · Seguimiento de una ficha por su entrenadora: funciones puras (sin zod: las usa el cliente). */

export const TRACKING_NOTICE = "Sin nombre real ni datos de salud (dolor, lesiones, ciclo, peso).";

/** Días hacia atrás en los que una sesión sin anotar se ofrece en la ficha para marcarla. */
export const PENDING_DAYS = 14;

const DAY = 864e5;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
/** Días enteros de `a` a `b` (días ISO). */
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);

/** «12,34» · «1:02,35» · «1:02:03» → segundos (centésimas); null si no se entiende. */
export function parseMarkTime(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!/^(\d{1,2}:){0,2}\d{1,4}(\.\d{1,2})?$/.test(s)) return null;
  const parts = s.split(":").map(Number);
  if (parts.length > 1 && parts.slice(1).some((p) => p >= 60)) return null;
  const sec = parts.reduce((t, p) => t * 60 + p, 0);
  return sec > 0 ? Math.round(sec * 100) / 100 : null;
}

/** Segundos → «12,34 s» · «1:02,35» · «1:02:03,00» (siempre con centésimas). */
export function formatMarkTime(sec: number): string {
  const c = Math.round(sec * 100);
  const cc = String(c % 100).padStart(2, "0");
  const t = Math.floor(c / 100);
  if (t < 60) return `${t},${cc} s`;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s},${cc}` : `${m}:${s},${cc}`;
}

export interface MarkRow {
  id: string;
  /** Prueba (+ implemento) o distancia: las marcas solo se comparan dentro de la misma clave. */
  key: string;
  label: string;
  value: number;
  /** En tiempo gana el menor; en metros, el mayor. */
  lowerIsBetter: boolean;
  date: string;
  competition: boolean;
  /** Sale de una sesión con intentos: se corrige en la sesión, no aquí. */
  fromSession: boolean;
}

/** Marcas agrupadas por prueba, con la mejor de cada una señalada; dentro, de la más reciente a la más antigua. */
export function groupMarks(rows: MarkRow[]): Array<{ key: string; label: string; best: MarkRow; rows: MarkRow[] }> {
  const by = new Map<string, MarkRow[]>();
  for (const r of rows) by.set(r.key, [...(by.get(r.key) ?? []), r]);
  return [...by.values()]
    .map((list) => {
      const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
      const best = sorted.reduce((a, b) => ((b.lowerIsBetter ? b.value < a.value : b.value > a.value) ? b : a));
      return { key: list[0].key, label: list[0].label, best, rows: sorted };
    })
    .sort((a, b) => b.rows[0].date.localeCompare(a.rows[0].date) || a.label.localeCompare(b.label, "es"));
}

type Sess = { date: string; status: "PLANNED" | "COMPLETED" | "SKIPPED" };

/**
 * Cumplimiento de las últimas `weeks` semanas (lunes a domingo, la de hoy incluida) con la misma regla que el plan
 * (`planning/compliance.ts`): «no hecha» y «sin anotar» cuentan en contra. La semana 1 es la más antigua.
 */
export function fichaCompliance(sessions: Sess[], todayIso: string, weeks = 4): { weeks: Array<WeekCompliance & { start: string }>; total: WeekCompliance } {
  const monday = ms(todayIso) - ((new Date(ms(todayIso)).getUTCDay() + 6) % 7) * DAY;
  const start = monday - (weeks - 1) * 7 * DAY;
  const end = monday + 7 * DAY;
  const c = compliance(
    sessions.filter((s) => ms(s.date) >= start && ms(s.date) < end).map((s) => ({ week: Math.floor((ms(s.date) - start) / (7 * DAY)) + 1, date: s.date, status: s.status })),
    todayIso,
  );
  return { total: c.total, weeks: c.weeks.map((w) => ({ ...w, start: new Date(start + (w.week - 1) * 7 * DAY).toISOString().slice(0, 10) })) };
}
