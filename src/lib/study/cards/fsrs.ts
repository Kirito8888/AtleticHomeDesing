// =============================================================================
// v3.24 · Repetición espaciada FSRS-6 (algoritmo y parámetros por defecto publicados por open-spaced-repetition). Puro, sin BD.
// Memoria de una tarjeta = estabilidad (días hasta que el recuerdo baja al 90 %) y dificultad (1–10).
// Quien venía de SM-2 conserva su fecha: el estado se convierte la primera vez que repasa (`fromSm2`), no antes.
// Sin pasos de minutos: «Otra vez» vuelve mañana, como siempre en Atlenza.
// =============================================================================

const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542] as const;
const DECAY = -W[20];
const FACTOR = 0.9 ** (1 / DECAY) - 1;
const S_MIN = 0.001;
const MAX_DAYS = 36_500;

export const RETENTION = { min: 0.8, max: 0.95, default: 0.9 } as const;

export interface Memory {
  stability: number;
  difficulty: number;
}

/** 1 otra vez · 2 difícil · 3 bien · 4 fácil. */
export type Rating = 1 | 2 | 3 | 4;

/** Las notas de la app (0–5, herencia de SM-2: 0–2 fallo, 3 difícil, 4 bien, 5 fácil). */
export const ratingOf = (grade: number): Rating => (grade < 3 ? 1 : grade < 4 ? 2 : grade < 5 ? 3 : 4);

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const s0 = (r: Rating) => Math.max(W[r - 1], S_MIN);
const d0 = (r: Rating) => W[4] - Math.exp(W[5] * (r - 1)) + 1;

/** Probabilidad de recordarla pasados `days` días. */
export const retrievability = (days: number, stability: number) => (1 + (FACTOR * Math.max(0, days)) / stability) ** DECAY;

/** Días hasta que el recuerdo baja a `retention`. */
export function intervalFor(stability: number, retention: number): number {
  return clamp(Math.round((stability / FACTOR) * (retention ** (1 / DECAY) - 1)), 1, MAX_DAYS);
}

/** Estado equivalente de una tarjeta que venía de SM-2: el intervalo es la estabilidad; la facilidad, la dificultad. */
export function fromSm2(s: { easeFactor: number; intervalDays: number }): Memory {
  const stability = clamp(s.intervalDays, S_MIN, MAX_DAYS);
  const difficulty = 11 - (s.easeFactor - 1) / (Math.exp(W[8]) * stability ** -W[9] * Math.expm1((1 - 0.9) * W[10]));
  return { stability, difficulty: clamp(difficulty, 1, 10) };
}

/** Memoria tras un repaso. `prev` null = primera vez; `days` = días naturales desde el anterior. */
export function nextMemory(prev: Memory | null, days: number, r: Rating): Memory {
  if (!prev) return { stability: s0(r), difficulty: clamp(d0(r), 1, 10) };
  const { stability: s, difficulty: d } = prev;
  const damped = d + (-W[6] * (r - 3) * (10 - d)) / 9;
  const difficulty = clamp(W[7] * d0(4) + (1 - W[7]) * damped, 1, 10);
  let stability: number;
  if (days <= 0) {
    // Segundo repaso el mismo día: apenas consolida
    const inc = Math.exp(W[17] * (r - 3 + W[18])) * s ** -W[19];
    stability = s * (r >= 2 ? Math.max(1, inc) : inc);
  } else {
    const rec = retrievability(days, s);
    if (r === 1) stability = Math.min(s / Math.exp(W[17] * W[18]), W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - rec)));
    else stability = s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * Math.expm1(W[10] * (1 - rec)) * (r === 2 ? W[15] : 1) * (r === 4 ? W[16] : 1));
  }
  return { stability: clamp(stability, S_MIN, MAX_DAYS), difficulty };
}

export interface Step extends Memory {
  intervalDays: number;
}

/** Los cuatro resultados posibles, con intervalos en orden: otra vez (mañana) ≤ difícil < bien < fácil. */
export function schedule(prev: Memory | null, days: number, retention: number): Record<Rating, Step> {
  const m = ([1, 2, 3, 4] as const).map((r) => nextMemory(prev, days, r));
  const [, h, g, e] = m.map((x) => intervalFor(x.stability, retention));
  const hard = Math.min(h, g);
  const good = Math.max(g, hard + 1);
  const easy = Math.max(e, good + 1);
  return { 1: { ...m[0], intervalDays: 1 }, 2: { ...m[1], intervalDays: hard }, 3: { ...m[2], intervalDays: good }, 4: { ...m[3], intervalDays: easy } };
}

/** «1 d», «3 sem», «5 meses», «2 años»: lo que se enseña en cada botón. */
export function intervalText(days: number): string {
  if (days < 14) return `${days} d`;
  if (days < 60) return `${Math.round(days / 7)} sem`;
  if (days < 365) return `${Math.round(days / 30.4)} meses`;
  const y = Math.round((days / 365) * 10) / 10;
  return `${String(y).replace(".", ",")} ${y === 1 ? "año" : "años"}`;
}
