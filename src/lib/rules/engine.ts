import { sleepDebt } from "@/lib/recovery/wellness";
import type { Family } from "@/lib/training/disciplines";
import { fosterWeek } from "@/lib/training/load-metrics";
import { type CapRule, type ThrowCount, throwCapHits } from "@/lib/training/throw-count";

import type { ActiveRule, RuleKind, RuleScope } from "./catalog";
import { FIELD_LABEL, scopeOf, VIDEO_LABEL } from "./catalog";

/**
 * Motor de reglas con avisos (puro). v3.7 AT1a: recorre SOLO las reglas activas de la usuaria
 * (`AthleteRule`, validadas con `catalog.ts`); sin regla no hay aviso. Los textos son genéricos (sin zonas
 * ni pautas con cifras): la pauta concreta la escribe la usuaria en `message`.
 */
export type DayCheck = {
  date: string;
  squeezePain: number | null;
  heelPain: number | null;
  jumpCm: number | null;
  elbowSymptoms: boolean | null;
  bodyWeightKg: number | null;
  bodyFatPct: number | null;
  hrvRmssdMs: number | null;
  sleepHours?: number | null;
  /** v3.8 AT5 · control de la mañana: dolor 0-10 por zona propia (id → valor) y síntomas sí/no propios (id → sí/no). */
  zones?: Record<string, number>;
  symptoms?: Record<string, boolean>;
};
/** `throws` = lo que cuenta (`countThrows`); `count` (AT3) trae el desglose para los topes por sesión y semana. */
export type ThrowSession = { date: string; throws: number; videoTotal: number | null; videoElbowOk: number | null; videoHeadOk: number | null; id?: string; order?: number; count?: ThrowCount };
/** v2.2 · carga de pista/saltos de una sesión: metros en series (velocidad/vallas), km de carrera y saltos. */
export type TrackLoad = { date: string; fastM: number; runKm: number; jumps: number };
/** Molestia anotada al cerrar una sesión. */
export type FeelingCheck = { date: string; area: string; label: string; pain: number };
/**
 * `title`/`message` son para la dueña (pueden llevar su umbral). `publicTitle` no lleva umbral ni cifras de la
 * regla: es lo único que ve la entrenadora o el club (`staffAlerts`). `scope` decide quién puede verlo.
 */
export type Alert = { id: string; level: "warn" | "info"; title: string; message: string };
export type RuleAlert = Alert & { publicTitle: string; scope: RuleScope; kind: RuleKind | "return" };

const DAY = 864e5;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const days = (a: string, b: string) => Math.round((ms(a) - ms(b)) / DAY);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Lunes de la semana ISO de una fecha. */
export function weekOf(date: string): string {
  const t = ms(date);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * DAY).toISOString().slice(0, 10);
}

/** Medias semanales (por lunes) de un valor; solo semanas con ≥ min lecturas. */
export function weeklyMeans(checks: DayCheck[], pick: (c: DayCheck) => number | null, min = 1): Array<{ week: string; mean: number; n: number }> {
  const by = new Map<string, number[]>();
  for (const c of checks) {
    const v = pick(c);
    if (v == null) continue;
    const w = weekOf(c.date);
    by.set(w, [...(by.get(w) ?? []), v]);
  }
  return [...by.entries()]
    .filter(([, v]) => v.length >= min)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([week, v]) => ({ week, mean: mean(v)!, n: v.length }));
}

/** Lanzamientos por semana (lunes → total) de las últimas `n` semanas hasta `today`, con 0 en las vacías. */
export function weeklyThrows(sessions: ThrowSession[], today: string, n = 5): Array<{ week: string; throws: number }> {
  const current = weekOf(today);
  const out: Array<{ week: string; throws: number }> = [];
  for (let i = n - 1; i >= 0; i--) {
    const week = new Date(ms(current) - i * 7 * DAY).toISOString().slice(0, 10);
    out.push({ week, throws: sessions.filter((s) => weekOf(s.date) === week).reduce((a, s) => a + s.throws, 0) });
  }
  return out;
}

/**
 * Tope semanal: ratio × media de las 4 semanas anteriores (redondeado). null si
 * no hay base fiable (menos de 3 de esas semanas con lanzamientos: vuelta a lanzar).
 */
export function throwCap(weeks: Array<{ throws: number }>, ratio: number): number | null {
  const prev = weeks.slice(-5, -1);
  if (prev.length < 4 || prev.filter((w) => w.throws > 0).length < 3) return null;
  const m = mean(prev.map((w) => w.throws))!;
  return m > 0 ? Math.round(m * ratio) : null;
}

/** Suma semanal (lunes → total) de un campo de las cargas de pista, con el mismo formato que `weeklyThrows`. */
export function weeklyTrack(loads: TrackLoad[], pick: (l: TrackLoad) => number, today: string, n = 5): Array<{ week: string; throws: number }> {
  return weeklyThrows(loads.map((l) => ({ date: l.date, throws: pick(l), videoTotal: null, videoElbowOk: null, videoHeadOk: null })), today, n);
}

export function evaluateRules(input: {
  today: string;
  /** Reglas activas ya validadas (`parseRule`). Sin reglas = sin avisos (salvo la vuelta tras lesión, que es de la usuaria). */
  rules: ActiveRule[];
  checks: DayCheck[];
  throws: ThrowSession[];
  feelings?: FeelingCheck[];
  /** Carga sRPE de los últimos 7 días (para la monotonía de Foster). */
  loads?: number[];
  /** Hay una vuelta tras lesión por fases activa: manda ella, no la rampa genérica. */
  returnProtocol?: { phase: string; caps?: CapRule[] } | null;
  /** Lunes ISO de las semanas marcadas «VFC» en el plan importado. Sin marca no hay aviso de VFC. */
  hrvWeeks?: string[];
  /** v2.2 · familia de la prueba y su carga: sin ellas (o con familia `throws`/`other`) no hay reglas de pista. */
  family?: Family;
  trackLoads?: TrackLoad[];
  /** v3.7 AT3 · la usuaria configuró «qué cuenta» (Puerta 0.7): sin eso los topes por sesión y semana no se evalúan. */
  throwConfigured?: boolean;
  /** v3.8 AT5 · nombres (descifrados en el servidor) de las zonas y síntomas propios, por id. */
  zoneNames?: Record<string, string>;
  symptomNames?: Record<string, string>;
  /** v3.8 AT6 · dolor por zona propia ligado a una sesión (fecha de la sesión, momento y valores por zona). */
  sessionPain?: Array<{ date: string; moment: "DURING" | "HOUR" | "NEXT_DAY"; zones: Record<string, number> }>;
}): RuleAlert[] {
  const { today, checks } = input;
  const alerts: RuleAlert[] = [];
  const recent = (d: number) => checks.filter((c) => days(today, c.date) >= 0 && days(today, c.date) < d);
  const of = <K extends RuleKind>(kind: K) => input.rules.filter((r): r is Extract<ActiveRule, { kind: K }> => r.kind === kind);
  const push = (r: ActiveRule, a: Omit<RuleAlert, "scope" | "kind">, own = true) => alerts.push({ ...a, scope: scopeOf(r.kind), kind: r.kind, message: own && r.message ? r.message : a.message });
  const latest = (field: keyof DayCheck, within: number) => recent(within).filter((c) => c[field] != null).sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null;
  const painHigh: string[] = [];

  // Dolor en un control diario (0-10): el último de 7 días por encima del umbral; con `repeat`, dos controles seguidos
  for (const r of of("pain-check")) {
    const { field, max, repeat } = r.params;
    const name = r.params.label ?? FIELD_LABEL[field];
    const c = latest(field, 7);
    const v = c?.[field] as number | null | undefined;
    if (!c || v == null || v <= max) continue;
    painHigh.push(r.key);
    push(r, { id: r.key, level: "warn", title: `${name} ${v}/10`, publicTitle: `${name}: dolor por encima del umbral`, message: "Dolor por encima de tu umbral en este control. Ajusta hoy la sesión según tu pauta." });
    if (!repeat) continue;
    const prev = checks.filter((x) => x[field] != null && days(today, x.date) >= 0).find((x) => days(c.date, x.date) >= 5 && days(c.date, x.date) <= 9);
    if (prev && (prev[field] as number) > max) {
      push(r, { id: `${r.key}-2`, level: "warn", title: `${name}: dos controles seguidos por encima del umbral`, publicTitle: `${name}: dos controles seguidos por encima del umbral`, message: "Se repite: pide que te valore un profesional antes de volver a cargar esa zona." }, false);
    }
  }

  // Síntomas sí/no (últimos 3 días)
  for (const r of of("symptom-check")) {
    const name = r.params.label ?? FIELD_LABEL[r.params.field];
    if (recent(3).some((c) => c[r.params.field] === true)) {
      push(r, { id: r.key, level: "warn", title: `Síntomas: ${name.toLowerCase()}`, publicTitle: `Síntomas: ${name.toLowerCase()}`, message: "Los anotaste en los últimos días. Sigue tu pauta y, si se repiten, pide que te valoren." });
    }
  }

  // v3.8 AT5 · Dolor en una zona propia (control de la mañana): el último de 7 días por encima del umbral; con `repeat`,
  // además el control anterior de esa zona (≤ 9 días antes) también por encima
  for (const r of of("zone-pain")) {
    const { zone, max, repeat } = r.params;
    const name = r.params.label ?? input.zoneNames?.[zone];
    if (!name) continue; // zona borrada: la regla deja de evaluarse
    const withZone = checks.filter((c) => c.zones?.[zone] != null && days(today, c.date) >= 0).sort((a, b) => (a.date < b.date ? 1 : -1));
    const c = withZone[0];
    if (!c || days(today, c.date) >= 7) continue;
    const v = c.zones![zone];
    if (v <= max) continue;
    if (repeat) {
      const prev = withZone[1];
      if (!prev || days(c.date, prev.date) > 9 || prev.zones![zone] <= max) continue;
    }
    painHigh.push(r.key);
    push(r, { id: r.key, level: "warn", title: `${name} ${v}/10`, publicTitle: `${name}: dolor por encima del umbral`, message: repeat ? "Se repite por encima de tu umbral. Ajusta hoy la sesión según tu pauta y, si sigue, pide que te valoren." : "Dolor por encima de tu umbral en el control de la mañana. Ajusta hoy la sesión según tu pauta." });
  }

  // v3.8 AT5 · Síntoma sí/no propio marcado en los últimos 3 días
  for (const r of of("zone-symptom")) {
    const name = r.params.label ?? input.symptomNames?.[r.params.symptom];
    if (!name) continue;
    if (recent(3).some((c) => c.symptoms?.[r.params.symptom] === true)) {
      push(r, { id: r.key, level: "warn", title: `Síntomas: ${name.toLowerCase()}`, publicTitle: `Síntomas: ${name.toLowerCase()}`, message: "Los anotaste en los últimos días. Sigue tu pauta y, si se repiten, pide que te valoren." });
    }
  }

  // v3.8 AT6 · Dolor ligado a una sesión (últimos 3 días): el peor valor de la zona en los momentos marcados.
  // Sin ningún momento marcado la regla no evalúa; sin dato no avisa (nunca se lee como 0).
  for (const r of of("session-pain")) {
    const { zone, max, during, hour, nextDay } = r.params;
    const name = r.params.label ?? input.zoneNames?.[zone];
    if (!name || !(during || hour || nextDay)) continue;
    const on = new Set<string>([...(during ? ["DURING"] : []), ...(hour ? ["HOUR"] : []), ...(nextDay ? ["NEXT_DAY"] : [])]);
    let worst: { v: number; date: string } | null = null;
    for (const p of input.sessionPain ?? []) {
      const d = days(today, p.date);
      const v = p.zones[zone];
      if (d < 0 || d >= 3 || !on.has(p.moment) || v == null) continue;
      if (!worst || v > worst.v) worst = { v, date: p.date };
    }
    if (!worst || worst.v <= max) continue;
    painHigh.push(r.key);
    push(r, { id: r.key, level: "warn", title: `${name} ${worst.v}/10 tras la sesión`, publicTitle: `${name}: dolor por encima del umbral tras una sesión`, message: "Dolor por encima de tu umbral tras entrenar. Ajusta hoy la sesión según tu pauta y, si se repite, pide que te valoren." });
  }

  // Sensaciones al cerrar la sesión (últimos 3 días): la más alta por zona
  for (const r of of("feeling-pain")) {
    const worst = new Map<string, FeelingCheck>();
    for (const f of input.feelings ?? []) {
      const d = days(today, f.date);
      if (d < 0 || d >= 3 || f.pain <= r.params.max) continue;
      const cur = worst.get(f.area);
      if (!cur || f.pain > cur.pain || (f.pain === cur.pain && f.date > cur.date)) worst.set(f.area, f);
    }
    for (const f of worst.values()) {
      push(r, {
        id: `${r.key}-${f.area}`,
        level: "warn",
        title: `Molestia en ${f.label.toLowerCase()} (${f.pain}/10)`,
        publicTitle: `Molestia en ${f.label.toLowerCase()} al terminar una sesión`,
        message: "La anotaste al terminar una sesión. Si sigue hoy, regístrala en Recuperación → Molestias y quita de la sesión lo que la provoque.",
      });
    }
  }

  // Peso (media semanal)
  const wm = weeklyMeans(checks, (c) => c.bodyWeightKg);
  for (const r of of("weight-gain")) {
    if (wm.length < 3) break;
    const [a, b, c] = wm.slice(-3);
    if (b.mean - a.mean >= r.params.kg && c.mean - b.mean >= r.params.kg) {
      push(r, { id: r.key, level: "warn", title: "Peso subiendo dos semanas seguidas", publicTitle: "Peso subiendo dos semanas seguidas", message: `Media semanal ${r1(a.mean)} → ${r1(b.mean)} → ${r1(c.mean)} kg. Revísalo con tu plan de nutrición.` });
    }
  }
  if (wm.length >= 2) {
    const last = wm.at(-1)!;
    const base = wm.find((w) => days(last.week, w.week) >= 28) ?? null;
    const ref = [...wm].reverse().find((w) => days(last.week, w.week) >= 21 && days(last.week, w.week) <= 35) ?? base;
    for (const r of of("weight-change")) {
      if (ref && Math.abs(last.mean - ref.mean) >= r.params.kg) {
        push(r, { id: r.key, level: "info", title: `Peso ${last.mean > ref.mean ? "+" : ""}${r1(last.mean - ref.mean)} kg en un mes`, publicTitle: "Cambio de peso notable en un mes", message: "Cambio de peso notable respecto a hace unas semanas: revisa la ingesta con tu plantilla." });
      }
    }
    for (const r of of("weight-min")) {
      if (last.mean < r.params.kg) {
        push(r, { id: r.key, level: "warn", title: `Peso por debajo de ${r.params.kg} kg`, publicTitle: "Peso por debajo del mínimo", message: `Media de esta semana: ${r1(last.mean)} kg. Revisa la ingesta.` });
      }
    }
  }
  const fm = weeklyMeans(checks, (c) => c.bodyFatPct);
  for (const r of of("fat-change")) {
    if (fm.length < 2) break;
    const last = fm.at(-1)!;
    const ref = [...fm].reverse().find((w) => days(last.week, w.week) >= 21);
    if (ref && Math.abs(last.mean - ref.mean) >= r.params.pts) {
      push(r, { id: r.key, level: "info", title: `% de grasa ${last.mean > ref.mean ? "+" : ""}${r1(last.mean - ref.mean)} puntos`, publicTitle: "Cambio grande del % de grasa", message: "Solo como tendencia: la báscula no es precisa, pero el cambio es grande." });
    }
  }

  // VFC: solo en semanas marcadas «VFC» del plan y con ≥3 mañanas; frente a la media de las semanas anteriores con ≥3
  const hm = weeklyMeans(checks, (c) => c.hrvRmssdMs, 3);
  const thisWeek = weekOf(today);
  for (const r of of("hrv-drop")) {
    if (!(input.hrvWeeks ?? []).includes(thisWeek) || hm.length < 2 || hm.at(-1)!.week !== thisWeek) break;
    const cur = hm.at(-1)!;
    const prior = hm.slice(0, -1);
    const ref = mean(prior.map((w) => w.mean))!;
    const drop = ((ref - cur.mean) / ref) * 100;
    const jumps = weeklyMeans(checks, (c) => c.jumpCm);
    const jumpDown = jumps.length >= 2 && jumps.at(-1)!.mean < jumps.at(-2)!.mean;
    const why = `Media de ${cur.n} mañanas: ${r1(cur.mean)} ms frente a ${r1(ref)} ms de base (${prior.length} semana${prior.length === 1 ? "" : "s"} con ≥3 mañanas); umbral ${r.params.pct} %.`;
    if (drop > r.params.pct && (jumpDown || painHigh.length > 0)) {
      push(r, { id: r.key, level: "warn", title: `VFC −${r1(drop)} % esta semana`, publicTitle: "VFC baja esta semana, con otras señales", message: `${why} Con el salto más bajo o un control de dolor alto: baja la intensidad de la semana según tu plan.` });
    } else if (drop > r.params.pct) {
      push(r, { id: `${r.key}-info`, level: "info", title: `VFC −${r1(drop)} % esta semana`, publicTitle: "VFC baja esta semana", message: `${why} Solo lo anoto: sin otras señales no cambia nada.` }, false);
    }
  }

  // Lanzamientos: tope semanal (y vuelta tras parar) y horas entre sesiones
  const wt = weeklyThrows(input.throws, today, 5);
  const now = wt.at(-1)!;
  for (const r of of("throw-cap")) {
    const cap = throwCap(wt, r.params.ratio);
    if (cap != null && now.throws > cap) {
      push(r, { id: r.key, level: "warn", title: `Lanzamientos: ${now.throws} esta semana (tope ${cap})`, publicTitle: "Lanzamientos por encima del tope semanal", message: `Superas ${r.params.ratio} × la media de las 4 semanas anteriores. Corta aquí la semana.` });
    } else if (!input.returnProtocol && wt.slice(-3, -1).every((w) => w.throws === 0) && wt.slice(0, -1).some((w) => w.throws > 0)) {
      push(r, { id: `${r.key}-return`, level: "info", title: "Vuelta a lanzar", publicTitle: "Vuelta a lanzar tras parar", message: "Tras 2 semanas o más sin lanzar, el tope no sirve: vuelve a subir de forma progresiva según tu plan." }, false);
    }
  }
  // AT3 · topes absolutos por sesión y por semana (lunes-domingo, día de Madrid): solo con «qué cuenta» configurado.
  // AT2 · con vuelta tras lesión activa, los topes de su fase mandan: sustituyen a los de AT3 del mismo tipo y se
  // evalúan aunque «qué cuenta» no esté configurado (lo no definido por la fase sigue con la regla).
  const protoCaps = input.returnProtocol?.caps ?? [];
  const overridden = new Set(protoCaps.map((r) => r.kind));
  const capRules = input.rules.filter((r): r is Extract<ActiveRule, { kind: "throw-cap-session" | "throw-cap-week" }> => (r.kind === "throw-cap-session" || r.kind === "throw-cap-week") && !overridden.has(r.kind));
  if ((capRules.length && input.throwConfigured) || protoCaps.length) {
    const week = input.throws.filter((s) => s.count && weekOf(s.date) === thisWeek && days(today, s.date) >= 0).map((s) => ({ id: s.id, date: s.date, order: s.order, count: s.count! }));
    const hits = [...(input.throwConfigured ? throwCapHits(week, capRules as CapRule[], true) : []), ...throwCapHits(week, protoCaps, true)];
    for (const r of capRules) {
      const h = hits.filter((x) => x.key === r.key).at(-1);
      if (!h) continue;
      if (r.kind === "throw-cap-session") {
        push(r, { id: r.key, level: "warn", title: `Sesión del ${h.date}: ${h.value} lanzamientos (tope ${h.max})`, publicTitle: "Una sesión por encima de su tope de lanzamientos", message: "Esa sesión pasó de tu tope por sesión. Ajusta las siguientes según tu plan." });
      } else {
        push(r, { id: r.key, level: "warn", title: `Lanzamientos: ${h.value} esta semana (tope ${h.max})`, publicTitle: "Lanzamientos por encima del tope semanal", message: "Has pasado tu tope semanal. Corta aquí los lanzamientos de la semana." });
      }
    }
    for (const r of protoCaps) {
      const h = hits.filter((x) => x.key === r.key).at(-1);
      if (!h) continue;
      const title = r.kind === "throw-cap-session" ? `Sesión del ${h.date}: ${h.value} lanzamientos (tope de tu fase ${h.max})` : `Lanzamientos: ${h.value} esta semana (tope de tu fase ${h.max})`;
      alerts.push({ id: r.key, kind: "return", level: "warn", scope: "pain", title, publicTitle: "Tope de lanzamientos de la vuelta tras lesión superado", message: "Pasas el tope de tu fase de vuelta tras lesión: corta aquí los lanzamientos y no subas de fase hasta que lo revises." });
    }
  }
  const throwDays = [...new Set(input.throws.filter((s) => s.throws > 0 && days(today, s.date) >= 0).map((s) => s.date))].sort().reverse();
  for (const r of of("throw-gap")) {
    if (throwDays.length >= 2 && days(throwDays[0], throwDays[1]) * 24 < r.params.hours) {
      push(r, { id: r.key, level: "warn", title: `Dos sesiones de lanzamiento con menos de ${r.params.hours} h`, publicTitle: "Dos sesiones de lanzamiento muy seguidas", message: `${throwDays[1]} y ${throwDays[0]}. Deja al menos ${r.params.hours} h entre sesiones de lanzamiento.` });
    }
  }

  // Pista y saltos (v2.2): la misma idea que el tope de lanzamientos, según la familia de la prueba; combinadas (v2.4), los dos topes
  const fam = input.family;
  if (input.trackLoads && (fam === "sprint" || fam === "combined")) {
    const wk = weeklyTrack(input.trackLoads, (l) => l.fastM, today, 5);
    const cur = wk.at(-1)!.throws;
    for (const r of of("sprint-cap")) {
      const cap = throwCap(wk, r.params.ratio);
      if (cap != null && cur > cap) push(r, { id: r.key, level: "warn", title: `Series: ${Math.round(cur)} m esta semana (tope ${cap} m)`, publicTitle: "Metros en series por encima del tope semanal", message: `Superas ${r.params.ratio} × la media de las 4 semanas anteriores en metros de series. Corta aquí el volumen rápido de la semana.` });
    }
  }
  if (input.trackLoads && (fam === "jumps" || fam === "combined")) {
    const wk = weeklyTrack(input.trackLoads, (l) => l.jumps, today, 5);
    const cur = wk.at(-1)!.throws;
    for (const r of of("jump-cap")) {
      const cap = throwCap(wk, r.params.ratio);
      if (cap != null && cur > cap) push(r, { id: r.key, level: "warn", title: `Saltos: ${cur} esta semana (tope ${cap})`, publicTitle: "Saltos por encima del tope semanal", message: `Superas ${r.params.ratio} × la media de las 4 semanas anteriores. Baja los saltos de la semana y prioriza la calidad.` });
    }
  }
  if (input.trackLoads && fam === "endurance") {
    const wk = weeklyTrack(input.trackLoads, (l) => l.runKm, today, 2);
    const [prev, cur] = [wk[0].throws, wk[1].throws];
    for (const r of of("km-ramp")) {
      if (prev >= r.params.minKm && prev > 0 && cur > prev && ((cur - prev) / prev) * 100 > r.params.pct) {
        push(r, { id: r.key, level: "warn", title: `Kilómetros +${Math.round(((cur - prev) / prev) * 100)} % frente a la semana pasada`, publicTitle: "Subida fuerte de kilómetros frente a la semana pasada", message: `${r1(prev)} → ${r1(cur)} km; tu límite es +${r.params.pct} %. Recorta o reparte lo que falta de la semana.` });
      }
    }
  }

  // Vuelta tras lesión por fases (no es una regla: es el protocolo de la propia usuaria)
  if (input.returnProtocol) {
    // Salud (art. 9): ámbito `pain` → la entrenadora solo con `RECOVERY` + `COACH_RECOVERY` (AT2)
    alerts.push({ id: "return", kind: "return", level: "info", scope: "pain", title: `Vuelta tras lesión: ${input.returnProtocol.phase}`, publicTitle: "Vuelta tras lesión en curso", message: "Entrena dentro de lo que permite esta fase. Marca sus criterios en Recuperación → Molestias: la propuesta de subir, repetir o bajar sale ahí y en «Hoy», y solo cambia al aceptarla." });
  }

  // Monotonía de Foster (7 días)
  const f = input.loads?.length ? fosterWeek(input.loads) : null;
  for (const r of of("monotony")) {
    if (f?.monotony != null && f.monotony > r.params.max) {
      push(r, { id: r.key, level: "info", title: `Monotonía ${f.monotony} esta semana`, publicTitle: "Carga muy igual todos los días", message: `Carga muy igual todos los días (strain ${f.strain}). Alterna días duros y suaves y mete al menos un día de descanso de verdad.` });
    }
  }

  // Deuda de sueño (7 días)
  for (const r of of("sleep-debt")) {
    const sd = sleepDebt(checks.map((c) => ({ date: c.date, sleepHours: c.sleepHours ?? null })), today, r.params.targetH);
    if (sd.nights >= 3 && sd.debtH >= r.params.maxH) {
      push(r, { id: r.key, level: "info", title: `Deuda de sueño: ${sd.debtH} h en 7 días`, publicTitle: "Deuda de sueño esta semana", message: `Por debajo de tus ${r.params.targetH} h en las noches registradas. Adelanta la hora de acostarte unos días antes de la próxima sesión dura.` });
    }
  }

  // Vídeo contado: dos semanas seguidas por debajo del mínimo
  const vw = new Map<string, { t: number; elbow: number; head: number }>();
  for (const s of input.throws) {
    if (!s.videoTotal) continue;
    const w = weekOf(s.date);
    const v = vw.get(w) ?? { t: 0, elbow: 0, head: 0 };
    v.t += s.videoTotal;
    v.elbow += s.videoElbowOk ?? 0;
    v.head += s.videoHeadOk ?? 0;
    vw.set(w, v);
  }
  const vlast = [...vw.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).slice(-2);
  for (const r of of("video-check")) {
    if (vlast.length !== 2 || days(vlast[1][0], vlast[0][0]) !== 7) break;
    const { focus, pct } = r.params;
    if (vlast.every(([, v]) => (v[focus] / v.t) * 100 < pct)) {
      push(r, { id: r.key, level: "info", title: `Vídeo: menos del ${pct} % con ${VIDEO_LABEL[focus]}`, publicTitle: `Vídeo: pocos lanzamientos con ${VIDEO_LABEL[focus]}`, message: "Dos semanas seguidas: la semana que viene, todos los focos técnicos para ese error." });
    }
  }
  return alerts;
}

/**
 * Lo que ve la entrenadora o el club (Puerta 0.4): solo el título sin umbral (`publicTitle`), nunca el mensaje;
 * los avisos de dolor o síntomas solo si la atleta concede `RECOVERY` y su consentimiento `COACH_RECOVERY`,
 * los de recuperación con `RECOVERY` y los de carga con `LOAD`.
 */
export function staffAlerts(alerts: RuleAlert[], can: { recovery: boolean; recoveryConsent: boolean; load: boolean }): RuleAlert[] {
  return alerts
    .filter((a) => (a.scope === "pain" ? can.recovery && can.recoveryConsent : a.scope === "recovery" ? can.recovery : can.load))
    .map((a) => ({ ...a, title: a.publicTitle, message: "" }));
}
