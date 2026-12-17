/** «D−3», «Día D», «D+1»: días hasta la competición (fechas ISO). */
export function countdownLabel(eventDay: string, today: string): string {
  const n = Math.round((Date.parse(`${eventDay}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
  return n === 0 ? "Día D" : n > 0 ? `D−${n}` : `D+${-n}`;
}

export type SheetAttempt = { markM: number | null; isFoul: boolean; windMs: number | null };

/** Mejor intento válido de la hoja (null si todos nulos o sin medir). */
export function sheetBest(attempts: SheetAttempt[]): number | null {
  const valid = attempts.filter((a) => !a.isFoul && a.markM != null && a.markM > 0).map((a) => a.markM!);
  return valid.length ? Math.max(...valid) : null;
}

/** Calentamiento por bloques contando hacia atrás desde la hora de la prueba (minutos desde las 00:00). */
export type WarmupState = { startMin: number; blocks: Array<{ name: string; from: number; to: number }>; current: number | null; remainingSec: number | null; phase: "before" | "during" | "done" };

export function warmupSchedule(blocks: Array<{ name: string; minutes: number }>, eventMin: number, nowSec: number): WarmupState {
  const total = blocks.reduce((a, b) => a + b.minutes, 0);
  const startMin = eventMin - total;
  let t = startMin;
  const list = blocks.map((b) => {
    const from = t;
    t += b.minutes;
    return { name: b.name, from, to: t };
  });
  if (nowSec < startMin * 60) return { startMin, blocks: list, current: null, remainingSec: startMin * 60 - nowSec, phase: "before" };
  const i = list.findIndex((b) => nowSec < b.to * 60);
  if (i === -1) return { startMin, blocks: list, current: null, remainingSec: null, phase: "done" };
  return { startMin, blocks: list, current: i, remainingSec: list[i].to * 60 - nowSec, phase: "during" };
}

export const hhmm = (min: number) => `${String(Math.floor((((min % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String((((min % 60) + 60) % 60)).padStart(2, "0")}`;

/** Minutos que faltan hasta una fecha y hora (negativo si ya pasó). */
export function minutesUntil(at: Date, now: Date = new Date()): number {
  return Math.round((at.getTime() - now.getTime()) / 60000);
}

/* ───────────── v3.9 AT11 · Condiciones para competir (puro) ───────────── */

/**
 * Estado de una competición según sus condiciones (reglas `compete-*` de «Mis reglas»). Nunca bloquea: solo avisa.
 * **Sin dato = «falta dato», nunca «puedes».** Sin condiciones no hay estado (null): no se inventa ninguna.
 * Salud (art. 9, ámbito `pain` como la vuelta de AT2): solo la dueña; nada a la IA, al informe, al club ni al `.ics`.
 */
export type CompeteState = "ok" | "not-yet" | "missing";
export const COMPETE_STATE_LABEL: Record<CompeteState, string> = { ok: "Puedes", "not-yet": "No todavía", missing: "Falta dato" };

export type CompeteRule =
  | { key: string; kind: "compete-pain"; params: { competition: string; zone: string; max: number; days: number; label?: string } }
  | { key: string; kind: "compete-phase"; params: { competition: string; injury: string; phase: number; days: number } }
  | { key: string; kind: "compete-criteria"; params: { competition: string; injury: string; phase: number } };

export type CompeteProtocol = {
  area: string;
  /** Índice 0-based de la fase actual (la columna `current`, acotada). */
  current: number;
  /** `since` = día (Madrid, AAAA-MM-DD) en que empezó la fase, si consta. */
  phases: { name: string; criteria: { text: string; done: boolean }[]; since: string | null }[];
  /** Día en que se creó el protocolo (inicio de la fase 1 si no consta otro). */
  createdDay: string;
};

export type CompeteData = {
  today: string;
  /** Controles de la mañana: por día, dolor 0–10 por id de zona (lo ausente = sin dato). */
  morning: Record<string, Record<string, number>>;
  zoneNames: Record<string, string>;
  /** Vueltas por fases activas, por id de lesión. */
  protocols: Record<string, CompeteProtocol>;
};

export type CompeteCheck = { key: string; kind: CompeteRule["kind"]; state: CompeteState; title: string; reason: string };
export type CompeteVerdict = { state: CompeteState; checks: CompeteCheck[] };

const isoAdd = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const isoDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5);
const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** ¿La condición se aplica a esta competición? («all» = a todas las próximas). */
export const competeApplies = (rule: CompeteRule, compKey: string) => rule.params.competition === "all" || rule.params.competition === compKey;

/**
 * Evalúa una condición para la competición del día `compDay`. La ventana mira los `days` días que terminan hoy (o el
 * día de la competición si ya ha llegado): así, a D−N, el estado es exactamente «los N días antes de competir».
 */
export function competeCheck(rule: CompeteRule, compDay: string, data: CompeteData): CompeteCheck {
  const end = data.today < compDay ? data.today : compDay;
  const base = { key: rule.key, kind: rule.kind };
  if (rule.kind === "compete-pain") {
    const { zone, max, days } = rule.params;
    const name = rule.params.label ?? data.zoneNames[zone] ?? "(zona borrada)";
    const title = `Dolor de ${name} ≤ ${max}/10 en los ${days === 1 ? "último día" : `últimos ${days} días`}`;
    const vals: { day: string; pain: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const day = isoAdd(end, -i);
      const v = data.morning[day]?.[zone];
      if (typeof v === "number" && Number.isFinite(v)) vals.push({ day, pain: v });
    }
    const over = vals.filter((v) => v.pain > max);
    if (over.length) {
      const last = over.at(-1)!;
      const clears = isoAdd(last.day, days);
      return { ...base, title, state: "not-yet", reason: `dolor ${last.pain}/10 el ${dmy(last.day)} (máximo ${max}); sin otro por encima, cumple a partir del ${dmy(clears)}` };
    }
    if (!vals.length) return { ...base, title, state: "missing", reason: `no hay control de la mañana de ${name} en ese periodo` };
    return { ...base, title, state: "ok", reason: `${vals.length} ${vals.length === 1 ? "control" : "controles"} sin pasar de ${max}` };
  }
  const p = data.protocols[rule.params.injury];
  const k = rule.params.phase - 1;
  if (rule.kind === "compete-phase") {
    const { days } = rule.params;
    const title = `Fase ${rule.params.phase} de la vuelta tras lesión alcanzada hace ${days === 1 ? "1 día" : `${days} días`} o más`;
    if (!p) return { ...base, title, state: "missing", reason: "esa lesión no tiene vuelta por fases activa" };
    if (k >= p.phases.length) return { ...base, title, state: "missing", reason: `la vuelta tiene ${p.phases.length} fases: no existe la ${rule.params.phase}` };
    if (p.current < k) return { ...base, title, state: "not-yet", reason: `estás en «${p.phases[p.current].name}»; hace falta «${p.phases[k].name}»` };
    const since = p.phases[k].since ?? (k === 0 ? p.createdDay : null);
    if (!since) return { ...base, title, state: "missing", reason: `no consta desde cuándo estás en «${p.phases[k].name}»` };
    const held = isoDiff(end, since);
    if (held < days) return { ...base, title, state: "not-yet", reason: `en «${p.phases[k].name}» desde el ${dmy(since)}: llevas ${Math.max(0, held)} de ${days} días` };
    return { ...base, title, state: "ok", reason: `en «${p.phases[Math.max(k, p.current)].name}»; la fase ${rule.params.phase} desde el ${dmy(since)}` };
  }
  const title = `Criterios de la fase ${rule.params.phase} de la vuelta marcados`;
  if (!p) return { ...base, title, state: "missing", reason: "esa lesión no tiene vuelta por fases activa" };
  if (k >= p.phases.length) return { ...base, title, state: "missing", reason: `la vuelta tiene ${p.phases.length} fases: no existe la ${rule.params.phase}` };
  const crit = p.phases[k].criteria;
  if (!crit.length) return { ...base, title, state: "missing", reason: `«${p.phases[k].name}» no tiene criterios que marcar` };
  const left = crit.filter((c) => !c.done).map((c) => c.text);
  if (left.length) return { ...base, title, state: "not-yet", reason: `falta: ${left.join("; ")}` };
  return { ...base, title, state: "ok", reason: `${crit.length} de ${crit.length} marcados en «${p.phases[k].name}»` };
}

/**
 * Estado de la competición: «no todavía» si alguna no se cumple; si no, «falta dato» si a alguna le falta; «puedes»
 * solo si TODAS se cumplen con dato. Sin condiciones aplicables = null.
 */
export function competeStatus(rules: CompeteRule[], comp: { key: string; day: string }, data: CompeteData): CompeteVerdict | null {
  const checks = rules.filter((r) => competeApplies(r, comp.key)).map((r) => competeCheck(r, comp.day, data));
  if (!checks.length) return null;
  const state: CompeteState = checks.some((c) => c.state === "not-yet") ? "not-yet" : checks.some((c) => c.state === "missing") ? "missing" : "ok";
  return { state, checks };
}
