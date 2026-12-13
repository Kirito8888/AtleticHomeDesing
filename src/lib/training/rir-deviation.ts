// v3.7 AT4 · Sugerencia de kg para la PRÓXIMA sesión de un ejercicio cuando el RIR real se aparta del pedido
// varias sesiones seguidas (regla `rir-deviation` de la usuaria; sin regla no se evalúa). Puro.
// Es un borrador con su «por qué»: NUNCA toca la RM ni el plan; solo se aplica al registrar con «Usar».
import { kgForReps } from "./autoreg";
import { roundTo, type RoundMode } from "./rm";
import { estimateOneRm } from "./strength";

export type RirDirection = "harder" | "easier" | "both";
export type RirRule = { rir: number; sessions: number; direction: RirDirection };
/** Una sesión hecha del ejercicio (la más reciente primero): RIR medio pedido y hecho, y su primera serie efectiva. */
export type RirHistoryItem = { date: string; planRir: number | null; doneRir: number | null; kg: number; reps: number };
export type RirNext = { kg: number; reps: number; rir: number };
export type RirSuggestion = { kg: number; planKg: number; direction: "harder" | "easier"; capped: boolean; why: string };

const fmt = (n: number, d = 1) => n.toFixed(d).replace(/\.0+$/, "").replace(".", ",");

/** Sentido de la desviación de una sesión respecto a la regla, o null si no llega o falta un dato. */
function dirOf(h: RirHistoryItem, rule: RirRule): "harder" | "easier" | null {
  if (h.planRir == null || h.doneRir == null) return null;
  const d = h.doneRir - h.planRir;
  if (d <= -rule.rir && rule.direction !== "easier") return "harder";
  if (d >= rule.rir && rule.direction !== "harder") return "easier";
  return null;
}

export function rirDeviationSuggestion(
  exercise: string,
  history: RirHistoryItem[],
  next: RirNext,
  rule: RirRule,
  opts: { maxPct: number; step: number; round?: RoundMode },
): RirSuggestion | null {
  if (!(next.kg > 0) || history.length < rule.sessions) return null;
  const recent = history.slice(0, rule.sessions);
  const dirs = recent.map((h) => dirOf(h, rule));
  const direction = dirs[0];
  // Todas las sesiones de la racha, en el mismo sentido; una sin RIR o dentro de lo pedido la rompe.
  if (!direction || dirs.some((d) => d !== direction)) return null;
  const last = recent[0];
  const e1rm = estimateOneRm(last.kg, last.reps, last.doneRir!);
  const raw = e1rm ? kgForReps(e1rm, next.reps + next.rir) : null;
  if (!raw) return null;
  const lo = next.kg * (1 - opts.maxPct / 100);
  const hi = next.kg * (1 + opts.maxPct / 100);
  // Fuera del tope en el sentido de la propuesta (un cálculo que contradice a la regla no cuenta como «limitado»).
  const capped = direction === "harder" ? raw < lo : raw > hi;
  // Redondeo hacia el sentido de la propuesta: nunca más kg si iba más duro, nunca menos si iba más fácil.
  let kg = roundTo(Math.min(hi, Math.max(lo, raw)), opts.step, opts.round ?? "nearest");
  // Redondear no puede romper el tope (75 con tope 76 → primer escalón dentro del tope).
  if (kg < lo) kg = Math.ceil(lo / opts.step - 1e-9) * opts.step;
  if (kg > hi) kg = Math.floor(hi / opts.step + 1e-9) * opts.step;
  // El sentido manda: si el cálculo no se mueve, un paso de disco.
  if (direction === "harder" && kg >= next.kg) kg = next.kg - opts.step;
  if (direction === "easier" && kg <= next.kg) kg = next.kg + opts.step;
  // El paso forzado tampoco puede salirse del tope ±maxPct; si no cabe un escalón en el sentido pedido, no se propone.
  if (kg < lo - 1e-9 || kg > hi + 1e-9) return null;
  if (!(kg > 0)) return null;
  const avgDone = recent.reduce((a, h) => a + h.doneRir!, 0) / recent.length;
  const avgPlan = recent.reduce((a, h) => a + h.planRir!, 0) / recent.length;
  const why = `En tus ${rule.sessions === 1 ? "última sesión" : `${rule.sessions} últimas sesiones`} de ${exercise} fuiste a RIR medio ${fmt(avgDone)} con ${fmt(avgPlan)} pedido (tu regla: desviación de ${fmt(rule.rir)} en ${rule.sessions} ${rule.sessions === 1 ? "sesión" : "seguidas"}). Propuesta: ${fmt(kg, 2)} kg en vez de ${fmt(next.kg, 2)}${capped ? `; limitado a ±${opts.maxPct} %` : ""}. Ni la RM ni el plan cambian.`;
  return { kg, planKg: next.kg, direction, capped, why };
}
