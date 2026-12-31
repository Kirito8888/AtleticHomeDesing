// v3.22 · Tareas que se repiten: fechas puras, sin BD ni zod (lo usa también el componente de cliente).
export type RepeatUnit = "DAY" | "WEEK" | "MONTH";

export const REPEAT_OPTIONS = [
  { value: "", label: "No se repite", unit: null, every: 1 },
  { value: "DAY:1", label: "Cada día", unit: "DAY", every: 1 },
  { value: "WEEK:1", label: "Cada semana", unit: "WEEK", every: 1 },
  { value: "WEEK:2", label: "Cada 2 semanas", unit: "WEEK", every: 2 },
  { value: "MONTH:1", label: "Cada mes", unit: "MONTH", every: 1 },
] as const;

const UNIT_LABEL: Record<RepeatUnit, [string, string]> = { DAY: ["día", "días"], WEEK: ["semana", "semanas"], MONTH: ["mes", "meses"] };

export const repeatLabel = (unit: RepeatUnit, every: number) => (every === 1 ? `Cada ${UNIT_LABEL[unit][0]}` : `Cada ${every} ${UNIT_LABEL[unit][1]}`);

const DAY_MS = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Siguiente fecha límite: el primer hueco de la serie posterior a la fecha anterior y a hoy
 * (los atrasados no se acumulan). En «cada mes» manda el día original: 31 → 28 feb → 31 mar.
 */
export function nextDue(due: string, unit: RepeatUnit, every: number, anchorDay: number | null, today: string): string {
  const after = due > today ? due : today;
  const [y, m, d] = due.split("-").map(Number) as [number, number, number];
  for (let k = 1; k <= 5000; k++) {
    let next: string;
    if (unit === "MONTH") {
      const last = new Date(Date.UTC(y, m - 1 + k * every + 1, 0)).getUTCDate();
      next = iso(Date.UTC(y, m - 1 + k * every, Math.min(anchorDay ?? d, last)));
    } else next = iso(utc(due) + k * every * (unit === "WEEK" ? 7 : 1) * DAY_MS);
    if (next > after) return next;
  }
  return iso(utc(after) + DAY_MS);
}
