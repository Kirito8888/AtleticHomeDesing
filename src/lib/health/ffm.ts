/**
 * NC10a · Masa libre de grasa (MLG). Puro: sin BD. La usan la disponibilidad energética y, luego, NE3.
 * 1) ISAK de ≤ 90 días: peso del ISAK − masa grasa del ISAK (preciso; salud cifrada).
 * 2) Si no hay: la báscula (bioimpedancia): peso × (1 − %grasa), marcada **aproximada**.
 * 3) Si no hay ninguna: null (nunca se inventa).
 * La bioimpedancia nunca se usa mientras haya un ISAK vigente.
 */
export const ISAK_MAX_AGE_DAYS = 90;

export type Ffm = {
  kg: number;
  source: "isak" | "bia";
  /** true = bioimpedancia: la interfaz debe decir «aproximada (bioimpedancia)». */
  approximate: boolean;
  /** Día de la medición de la que sale. */
  date: string;
};

export const FFM_APPROX_LABEL = "aproximada (bioimpedancia)";

export type IsakPoint = { date: string; source: "manual" | "import"; weightKg: number; fatKg: number };
export type BiaPoint = { date: string; fatPct: number; weightKg: number | null };

const r1 = (n: number) => Math.round(n * 10) / 10;
const ageDays = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** El ISAK vigente: solo `manual`/`import` (nunca la báscula), el más reciente y de ≤ 90 días. */
export function freshIsak<T extends { date: string; source: string }>(records: T[], today: string): T | null {
  const last = records.filter((r) => r.source === "manual" || r.source === "import").at(-1);
  return last && ageDays(last.date, today) <= ISAK_MAX_AGE_DAYS ? last : null;
}

export function pickFfm(i: { today: string; isak: IsakPoint[]; bia: BiaPoint | null; weightKg: number | null }): Ffm | null {
  const k = freshIsak(i.isak, i.today);
  if (k) return { kg: r1(k.weightKg - k.fatKg), source: "isak", approximate: false, date: k.date };
  if (i.bia && i.weightKg && i.weightKg > 0) return { kg: r1(i.weightKg * (1 - i.bia.fatPct / 100)), source: "bia", approximate: true, date: i.bia.date };
  return null;
}
