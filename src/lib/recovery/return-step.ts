import type { ProtocolPhases } from "./return-protocol";

/** Una sesión hecha desde que empezó la fase; `pain` = mayor dolor de la zona (null = sin dato: no cuenta ni penaliza). */
export type StepSession = { date: string; pain: number | null };
export type StepHistory = { sessions: StepSession[]; painNow?: number | null };
export type StepKind = "advance" | "repeat" | "step-down" | "blocked";
export type StepResult = { kind: StepKind; from: number; to: number; reason: string; missing: string[] };

/**
 * Propuesta de escalón (puro; v3.7 AT2). NUNCA cambia nada: solo propone, y solo «Aceptar» mueve `current`.
 * Orden: dolor por encima de `maxPain` (última sesión o dolor de hoy) → repetir; dos seguidas por encima (o la
 * última y hoy) con fase > 0 → bajar; faltas (criterios sin marcar y sesiones sin dolor) → bloqueado con el motivo;
 * última fase cumplida → repetir (no hay a dónde subir); si no → subir.
 * `advanceAfter` sin definir = sin exigencia de sesiones (solo criterios).
 */
export function returnStep(phases: ProtocolPhases, current: number, history: StepHistory): StepResult {
  const from = Math.max(0, Math.min(phases.length - 1, Number.isInteger(current) ? current : 0));
  const ph = phases[from];
  const sessions = [...history.sessions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const over = (p: number | null | undefined) => p != null && p > ph.maxPain;
  const last = sessions.at(-1)?.pain ?? null;
  const prev = sessions.at(-2)?.pain ?? null;
  const now = history.painNow ?? null;

  const twice = (over(last) && over(prev)) || (over(last) && over(now));
  if (twice && from > 0) return { kind: "step-down", from, to: from - 1, reason: `dolor por encima de ${ph.maxPain} en dos ocasiones seguidas: baja a «${phases[from - 1].name}»`, missing: [] };
  if (over(last) || over(now)) {
    const v = over(now) ? now : last;
    return { kind: "repeat", from, to: from, reason: `dolor ${v} por encima de ${ph.maxPain}: repite la fase «${ph.name}»${twice ? " (es la primera, no hay fase anterior)" : ""}`, missing: [] };
  }

  const missing = ph.criteria.filter((x) => !x.done).map((x) => x.text);
  if (ph.advanceAfter) {
    // Sesiones seguidas, de la última hacia atrás, sin dolor por encima (las que no traen dato no suman ni cortan)
    let run = 0;
    for (let i = sessions.length - 1; i >= 0; i--) {
      const p = sessions[i].pain;
      if (p == null) continue;
      if (p > ph.maxPain) break;
      run++;
    }
    if (run < ph.advanceAfter) missing.push(`${ph.advanceAfter - run} ${ph.advanceAfter - run === 1 ? "sesión" : "sesiones"} sin dolor por encima de ${ph.maxPain} (llevas ${run} de ${ph.advanceAfter})`);
  }
  if (missing.length) return { kind: "blocked", from, to: from, reason: `bloqueado: falta ${missing.join("; ")}`, missing };
  if (from === phases.length - 1) return { kind: "repeat", from, to: from, reason: "última fase cumplida: da la lesión por resuelta cuando tu fisio lo confirme", missing: [] };
  return { kind: "advance", from, to: from + 1, reason: `cumples la fase «${ph.name}»: puedes subir a «${phases[from + 1].name}»`, missing: [] };
}
