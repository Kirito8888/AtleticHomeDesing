import { PLAN_FILE_FORMAT, PLAN_FILE_VERSION, PLAN_THROW_CAP_TITLE, type PlanFileRow, parsePlanJson, rowFromJson, throwCapBlock } from "@/lib/planning/plan-import/json";
import { stableJson } from "@/lib/planning/plan-import/rules";
import type { ParsedWeek, PlanBlock, PlanRow, SessionKind } from "@/lib/planning/plan-import/types";

import { THROW_KIND_LABEL, THROW_KINDS, type ThrowKind } from "./throw-count";

/**
 * v3.9 AT10 · Exportar una semana (lunes-domingo) en markdown y en JSON. Puro: recibe los datos ya leídos
 * (`week-export-service.ts`) y los da forma. El JSON usa el formato de AT9 (`atlenza-plan` v1) para lo planificado,
 * con `parcial` (solo esa semana) y `registro` (lo hecho, que el importador ignora): reimportarlo no pierde nada de lo
 * planificado y no toca los días de fuera de la semana. Dolor, zonas y medidas solo salen si `health` viene relleno
 * (la ruta lo pide con `sensitive=1`).
 */

export const WEEK_FILE_FORMAT = "atlenza-semana";

const KIND_TO_FILE: Record<SessionKind, "fuerza" | "tecnica" | "pista" | "mixta"> = { STRENGTH: "fuerza", TECHNICAL: "tecnica", TRACK: "pista", MIXED: "mixta" };
export const SESSION_TYPE_LABEL: Record<string, string> = { STRENGTH: "Fuerza", TECHNICAL: "Técnica", TRACK: "Pista", MIXED: "Mixta" };
const STATUS_LABEL: Record<string, string> = { PLANNED: "Planificada", COMPLETED: "Hecha", SKIPPED: "Omitida" };
const WEEKDAY = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTH = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export type StoredPlanDay = {
  key: string;
  variant: string | null;
  week: number | null;
  code: string;
  date: string | null;
  relDay: number | null;
  title: string;
  durationMin: number | null;
  competition: boolean;
  type: SessionKind;
  weekTitle: string | null;
  blocks: PlanBlock[];
};

export type StoredMeso = {
  code: string;
  name: string;
  start: string;
  end: string;
  version: string | null;
  intro: Array<{ title: string | null; text: string }>;
  annexes: Array<{ title: string | null; text: string }>;
  weeks: ParsedWeek[];
  hasVariants: boolean;
  days: StoredPlanDay[];
};

type Side = { sets: number; reps: number; avgKg: number | null; rir: number | null };
export type WeekSession = {
  date: string;
  title: string;
  type: string;
  status: string;
  durationMin: number | null;
  srpe: number | null;
  /** Carga interna = sRPE × minutos (null sin alguno de los dos). */
  load: number | null;
  plan: { meso: string; code: string } | null;
  strength: Array<{ exercise: string; plan: Side | null; done: Side | null }>;
  throws: { counted: number; all: number; byKind: Record<ThrowKind, number> } | null;
  /** Avisos de tope de lanzamientos de esa sesión. */
  alerts: string[];
};

export type WeekHealth = {
  /** Dolor por sesión (AT6): fecha y título de la sesión, momento y zona → 0-10. */
  painLog: Array<{ date: string; session: string; moment: string; zones: Record<string, number> }>;
  /** Sensaciones antiguas al cerrar (zona → 0-10). */
  feelings: Array<{ date: string; session: string; zones: Record<string, number> }>;
  /** Control de la mañana (AT5): zona → 0-10 y síntoma → sí/no. */
  morning: Array<{ date: string; zones: Record<string, number>; symptoms: Record<string, boolean> }>;
  /** Medidas del domingo (AT7a). */
  measures: Array<{ date: string; girths: Record<string, number>; skinfolds: Record<string, number> }>;
};

export type WeekData = {
  monday: string;
  sunday: string;
  exportedAt: string;
  notice: string;
  mesos: StoredMeso[];
  /** Código del bloque que va como plan en el JSON (el de más días o el pedido con `meso=`). */
  jsonMeso: string | null;
  sessions: WeekSession[];
  /** Sesiones importadas (Strava, Apple) que no salen. */
  privateSkipped: number;
  week: { counted: number; all: number; byKind: Record<ThrowKind, number>; configured: boolean; cap: number | null };
  /** Avisos de «Mis reglas» al final de la semana (o hoy si la semana sigue en curso). */
  alerts: Array<{ title: string; message: string; scope: string }>;
  alertsDay: string | null;
  health: WeekHealth | null;
};

// ───────────────────────── plan → fichero de AT9 (ida y vuelta) ─────────────────────────

const sameRow = (a: PlanRow, b: PlanRow) => a.exercise === b.exercise && a.sets === b.sets && a.load === b.load && a.rir === b.rir && a.rest === b.rest && a.how === b.how && Boolean(a.ramp) === Boolean(b.ramp);
const numText = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace(".", ","));
const decimal = (s: string) => Number(s.replace(",", "."));

/** Una fila guardada → fila del fichero. Prueba la forma canónica y, si no reproduce la fila exacta, usa texto. */
export function rowToFile(r: PlanRow): { row: PlanFileRow; lost: string[] } {
  const lost: string[] = [];
  const base: PlanFileRow = { ejercicio: r.exercise.trim() || "—" };
  if (base.ejercicio !== r.exercise) lost.push(`ejercicio «${r.exercise}»`);
  if (r.rest) base.descanso = r.rest;
  if (r.how) base.como = r.how;
  if (r.ramp) base.rampa = true;
  // RIR: número 0-10 o texto
  if (r.rir) base.rir = /^\d+$/.test(r.rir) && Number(r.rir) <= 10 && String(Number(r.rir)) === r.rir ? Number(r.rir) : r.rir;
  // Carga: %RM, kg o texto
  const pct = /^(\d+(?:,\d+)?) %$/.exec(r.load);
  const kg = /^(\d+(?:,\d+)?) kg$/.exec(r.load);
  if (pct && decimal(pct[1]) > 0 && decimal(pct[1]) <= 120 && numText(decimal(pct[1])) === pct[1]) base.pctRm = decimal(pct[1]);
  else if (kg && decimal(kg[1]) <= 1000 && numText(decimal(kg[1])) === kg[1]) base.kg = decimal(kg[1]);
  else if (r.load) base.carga = r.load;
  // Series × reps
  const sx = /^(\d+) ×(?: (.+))?$/.exec(r.sets);
  const reps = (s: string): number | string => (/^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= 100 && String(Number(s)) === s ? Number(s) : s);
  if (sx && Number(sx[1]) >= 1 && Number(sx[1]) <= 20 && String(Number(sx[1])) === sx[1]) {
    base.series = Number(sx[1]);
    if (sx[2] != null) base.reps = reps(sx[2]);
  } else if (r.sets) base.reps = reps(r.sets);
  const back = rowFromJson(base);
  if (!sameRow(back, r)) lost.push(`fila «${r.exercise}»`);
  if (r.equipment?.length || r.alternatives?.length || r.original || r.basis) lost.push(`material, alternativas o fuentes de «${r.exercise}» (plan con IA)`);
  return { row: base, lost };
}

type FileBlock = { tipo: "texto"; titulo?: string; texto: string } | { tipo: "porque"; texto: string } | { tipo: "tabla"; filas: PlanFileRow[] };
type FileDay = { fecha: string; titulo: string; tipo: string; duracionMin?: number; competicion?: boolean; topeLanzamientos?: number; bloques: FileBlock[] };

function dayToFile(d: StoredPlanDay): { day: FileDay; lost: string[] } {
  const lost: string[] = [];
  let blocks = d.blocks;
  let cap: number | undefined;
  const first = blocks[0];
  if (first?.kind === "text" && first.title === PLAN_THROW_CAP_TITLE) {
    const n = Number(/(\d+)/.exec(first.text)?.[1]);
    if (n >= 1 && n <= 1000 && stableJson(throwCapBlock(n)) === stableJson(first)) {
      cap = n;
      blocks = blocks.slice(1);
    }
  }
  const bloques: FileBlock[] = [];
  for (const b of blocks) {
    if (b.kind === "why") bloques.push({ tipo: "porque", texto: b.text });
    else if (b.kind === "text") bloques.push({ tipo: "texto", ...(b.title ? { titulo: b.title } : {}), texto: b.text });
    else {
      const rows = b.rows.map(rowToFile);
      lost.push(...rows.flatMap((r) => r.lost));
      bloques.push({ tipo: "tabla", filas: rows.map((r) => r.row) });
    }
  }
  const day: FileDay = {
    fecha: d.date!,
    titulo: d.title,
    tipo: KIND_TO_FILE[d.type],
    ...(d.durationMin != null ? { duracionMin: d.durationMin } : {}),
    ...(d.competition ? { competicion: true } : {}),
    ...(cap != null ? { topeLanzamientos: cap } : {}),
    bloques,
  };
  return { day, lost };
}

export type PlanFilePart = {
  file: Record<string, unknown> | null;
  /** Lo que no cabe en el formato o no vuelve igual (vacío = ida y vuelta sin pérdidas). */
  losses: string[];
  /** Los días se guardaron con otra clave (PDF): al reimportar se sustituyen (mismo contenido). */
  keysChange: boolean;
  /** Motivo por el que no hay plan en el JSON. */
  reason: string | null;
};

/** Huella de lo planificado de un día (los mismos campos que compara la importación, sin la clave). */
const dayPrint = (d: { variant: string | null; week: number | null; code: string; date: string | null; relDay: number | null; title: string; durationMin: number | null; competition: boolean; type: string; weekTitle: string | null; blocks: unknown }) =>
  stableJson([d.variant, d.week, d.code, d.date, d.relDay, d.title, d.durationMin, d.competition, d.type, d.weekTitle, d.blocks]);

/** El plan de un bloque en la semana `[monday, sunday]` → fichero de AT9 parcial, comprobado con el propio importador. */
export function planFileFor(meso: StoredMeso, monday: string, sunday: string): PlanFilePart {
  const none = (reason: string): PlanFilePart => ({ file: null, losses: [], keysChange: false, reason });
  if (meso.hasVariants) return none(`El bloque ${meso.code} tiene versiones (A/B): el formato JSON no las admite. Descárgalo en markdown.`);
  const days = meso.days.filter((d) => d.date && d.date >= monday && d.date <= sunday);
  if (!days.length) return none(`El bloque ${meso.code} no tiene días con fecha esta semana.`);
  const losses: string[] = [];
  const byWeek = new Map<number, FileDay[]>();
  for (const d of days) {
    if (d.week == null || d.week < 1 || d.week > 60) {
      losses.push(`${d.date} «${d.title}»: sin número de semana`);
      continue;
    }
    const r = dayToFile(d);
    losses.push(...r.lost.map((l) => `${d.date} «${d.title}»: ${l}`));
    byWeek.set(d.week, [...(byWeek.get(d.week) ?? []), r.day]);
  }
  if (!byWeek.size) return { ...none(`Los días del bloque ${meso.code} no tienen número de semana.`), losses };
  const semanas = [...byWeek].sort(([a], [b]) => a - b).map(([numero, dias]) => {
    const w = meso.weeks.find((x) => x.variant == null && x.number === numero);
    const s: Record<string, unknown> = { numero };
    if (w?.title) s.titulo = w.title;
    if (w?.start && w.end) Object.assign(s, { inicio: w.start, fin: w.end });
    if (w?.text) s.texto = w.text;
    if (w?.hrv) s.vfc = true;
    s.dias = dias;
    return s;
  });
  const section = (x: { title: string | null; text: string }) => ({ ...(x.title ? { titulo: x.title } : {}), texto: x.text });
  const mesociclo: Record<string, unknown> = { codigo: meso.code, nombre: meso.name, inicio: meso.start, fin: meso.end, version: meso.version ?? "1" };
  if (meso.version == null) losses.push("el bloque no tenía versión: se exporta como «1»");
  if (meso.intro.length) mesociclo.notas = meso.intro.map(section);
  if (meso.annexes.length) mesociclo.anexos = meso.annexes.map(section);
  const file: Record<string, unknown> = { format: PLAN_FILE_FORMAT, version: PLAN_FILE_VERSION, mesociclo, parcial: { desde: monday, hasta: sunday }, semanas };

  // Comprobación con el importador de AT9: lo que vuelve tiene que ser igual a lo guardado
  const back = parsePlanJson(file);
  if (!back.ok) return { file: null, losses: [...losses, ...back.errors], keysChange: false, reason: `El plan del bloque ${meso.code} no cabe en el formato JSON: ${back.errors[0]}` };
  let keysChange = false;
  const parsed = new Map(back.meso.days.map((d) => [`${d.date}|${d.key.split("|").at(-1)}`, d]));
  const order = new Map<string, number>();
  for (const d of days) {
    if (d.week == null) continue;
    const n = (order.get(d.date!) ?? 0) + 1;
    order.set(d.date!, n);
    const p = parsed.get(`${d.date}|${n}`);
    if (!p || dayPrint(p) !== dayPrint(d)) {
      if (!losses.some((l) => l.startsWith(`${d.date} «${d.title}»`))) losses.push(`${d.date} «${d.title}»: no vuelve igual al reimportar (código, semana o título de semana)`);
    }
    if (p && p.key !== d.key) keysChange = true;
  }
  return { file, losses: [...new Set(losses)], keysChange, reason: null };
}

// ───────────────────────── JSON ─────────────────────────

const healthJson = (h: WeekHealth) => ({
  dolorSesion: h.painLog.map((p) => ({ fecha: p.date, sesion: p.session, momento: p.moment, zonas: p.zones })),
  sensaciones: h.feelings.map((p) => ({ fecha: p.date, sesion: p.session, zonas: p.zones })),
  controlManana: h.morning.map((m) => ({ fecha: m.date, zonas: m.zones, sintomas: m.symptoms })),
  medidas: h.measures.map((m) => ({ fecha: m.date, perimetros: m.girths, pliegues: m.skinfolds })),
});

const sideJson = (s: Side | null) => (s ? { series: s.sets, reps: s.reps, kgMedio: s.avgKg, rir: s.rir } : null);

/** El registro de la semana (lo hecho): va dentro del JSON y el importador lo ignora. */
export function weekRecord(data: WeekData, plan: PlanFilePart | null) {
  const others = data.mesos.filter((m) => m.code !== data.jsonMeso).map((m) => m.code);
  return {
    semana: { desde: data.monday, hasta: data.sunday },
    datosDeSalud: data.health != null,
    sesiones: data.sessions.map((s) => ({
      fecha: s.date,
      titulo: s.title,
      tipo: KIND_TO_FILE[s.type as SessionKind] ?? s.type,
      estado: s.status,
      duracionMin: s.durationMin,
      srpe: s.srpe,
      carga: s.load,
      delPlan: s.plan ? { bloque: s.plan.meso, codigo: s.plan.code } : null,
      fuerza: s.strength.map((r) => ({ ejercicio: r.exercise, plan: sideJson(r.plan), hecho: sideJson(r.done) })),
      lanzamientos: s.throws ? { cuentan: s.throws.counted, todos: s.throws.all, porTipo: s.throws.byKind } : null,
      avisos: s.alerts,
    })),
    lanzamientos: { cuentan: data.week.counted, todos: data.week.all, porTipo: data.week.byKind, queCuentaConfigurado: data.week.configured, tope: data.week.cap },
    avisos: data.alerts.map((a) => ({ titulo: a.title, mensaje: a.message })),
    avisosDia: data.alertsDay,
    sesionesImportadasOmitidas: data.privateSkipped,
    plan: plan
      ? { incluido: plan.file != null, motivo: plan.reason, perdidas: plan.losses, sustituyeDias: plan.keysChange, otrosBloques: others }
      : { incluido: false, motivo: "Esta semana no tiene días del plan.", perdidas: [], sustituyeDias: false, otrosBloques: others },
    ...(data.health ? { salud: healthJson(data.health) } : {}),
  };
}

/** JSON de la semana: fichero de plan de AT9 (reimportable) o, sin plan, `atlenza-semana` solo con lo hecho. */
export function buildWeekJson(data: WeekData): Record<string, unknown> {
  const meso = data.mesos.find((m) => m.code === data.jsonMeso) ?? null;
  const plan = meso ? planFileFor(meso, data.monday, data.sunday) : null;
  const registro = weekRecord(data, plan);
  if (plan?.file) {
    const { format, version, ...rest } = plan.file;
    return { format, version, notice: data.notice, exportedAt: data.exportedAt, ...rest, registro };
  }
  return { format: WEEK_FILE_FORMAT, version: 1, notice: data.notice, exportedAt: data.exportedAt, registro };
}

// ───────────────────────── markdown ─────────────────────────

const cell = (s: unknown) => String(s ?? "").replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim() || "—";
const para = (s: string) => s.replace(/\r\n/g, "\n").trim();
const dash = (v: number | null | undefined, unit = "") => (v == null ? "—" : `${numText(v)}${unit}`);

export function longDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const w = WEEKDAY[d.getUTCDay()];
  return `${w[0].toUpperCase()}${w.slice(1)} ${d.getUTCDate()}`;
}
function rangeTitle(monday: string, sunday: string): string {
  const a = new Date(`${monday}T00:00:00Z`);
  const b = new Date(`${sunday}T00:00:00Z`);
  const left = a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}` : a.getUTCFullYear() === b.getUTCFullYear() ? `${a.getUTCDate()} de ${MONTH[a.getUTCMonth()]}` : `${a.getUTCDate()} de ${MONTH[a.getUTCMonth()]} de ${a.getUTCFullYear()}`;
  return `Semana del ${left} al ${b.getUTCDate()} de ${MONTH[b.getUTCMonth()]} de ${b.getUTCFullYear()}`;
}
const side = (s: Side | null) => (s ? `${s.sets} × ${numText(Math.round((s.reps / s.sets) * 10) / 10)}${s.avgKg != null ? ` · ${numText(s.avgKg)} kg` : ""}` : "—");
const byKindText = (b: Record<ThrowKind, number>) => THROW_KINDS.filter((k) => b[k]).map((k) => `${THROW_KIND_LABEL[k].toLowerCase()} ${b[k]}`).join(" · ") || "ninguno";

function blocksMd(blocks: PlanBlock[]): string[] {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.kind === "text") out.push(b.title ? `**${b.title}.** ${para(b.text)}` : para(b.text), "");
    else if (b.kind === "why") out.push(`> **Por qué:** ${para(b.text).replace(/\n/g, "\n> ")}`, "");
    else {
      out.push("| Ejercicio | Series × reps | Carga | RIR | Descanso | Cómo |", "|---|---|---|---|---|---|");
      for (const r of b.rows) out.push(`| ${cell(r.ramp ? `↳ ${r.exercise} (rampa, no cuenta)` : r.exercise)} | ${cell(r.sets)} | ${cell(r.load)} | ${cell(r.rir)} | ${cell(r.rest)} | ${cell(r.how)} |`);
      out.push("");
    }
  }
  return out;
}

/** Markdown legible de la semana (plan, hecho, lanzamientos, avisos y, con `health`, la salud). */
export function renderWeekMarkdown(data: WeekData): string {
  const L: string[] = [`# ${rangeTitle(data.monday, data.sunday)}`, "", `> ${data.notice}`, "", `Exportado: ${data.exportedAt.slice(0, 16).replace("T", " ")} (UTC).`, ""];

  L.push("## Plan", "");
  const days = data.mesos.flatMap((m) => m.days.filter((d) => d.date && d.date >= data.monday && d.date <= data.sunday).map((d) => ({ m, d })));
  if (!days.length) L.push("Sin días del plan esta semana.", "");
  for (const { m, d } of days.sort((a, b) => a.d.date!.localeCompare(b.d.date!) || a.d.key.localeCompare(b.d.key))) {
    const meta = [SESSION_TYPE_LABEL[d.type] ?? d.type, d.durationMin ? `${d.durationMin} min` : null, d.competition ? "competición" : null].filter(Boolean).join(", ");
    L.push(`### ${longDay(d.date!)} · ${d.title}`, "", `${meta} · bloque ${m.code}${m.version ? ` (versión ${m.version})` : ""} · ${d.code}${d.variant ? ` · versión ${d.variant}` : ""}`, "");
    L.push(...blocksMd(d.blocks));
  }

  L.push("## Hecho", "");
  if (!data.sessions.length) L.push("Sin sesiones esta semana.", "");
  for (const s of data.sessions) {
    L.push(`### ${longDay(s.date)} · ${s.title} — ${STATUS_LABEL[s.status] ?? s.status}`, "");
    L.push(`- Tipo: ${SESSION_TYPE_LABEL[s.type] ?? s.type}${s.plan ? ` (plan ${s.plan.meso} · ${s.plan.code})` : ""}`);
    L.push(`- Duración: ${dash(s.durationMin, " min")} · sRPE: ${dash(s.srpe)} · carga (sRPE × min): ${dash(s.load)}`);
    if (s.throws) L.push(`- Lanzamientos: ${s.throws.all} en total, ${s.throws.counted} cuentan (${byKindText(s.throws.byKind)})`);
    for (const a of s.alerts) L.push(`- ⚠ ${a}`);
    L.push("");
    if (s.strength.length) {
      L.push("| Ejercicio | Plan | Hecho | RIR plan | RIR hecho |", "|---|---|---|---|---|");
      for (const r of s.strength) L.push(`| ${cell(r.exercise)} | ${cell(side(r.plan))} | ${cell(side(r.done))} | ${dash(r.plan?.rir)} | ${dash(r.done?.rir)} |`);
      L.push("");
    }
  }
  if (data.privateSkipped) L.push(`_${data.privateSkipped} sesión(es) importada(s) de Strava o Apple no salen en esta exportación._`, "");

  L.push("## Lanzamientos de la semana", "");
  L.push("| Tipo | Lanzamientos |", "|---|---|");
  for (const k of THROW_KINDS) L.push(`| ${THROW_KIND_LABEL[k]} | ${data.week.byKind[k]} |`);
  L.push(`| **Total** | **${data.week.all}** |`, "");
  L.push(data.week.configured ? `Cuentan para el tope: **${data.week.counted}**${data.week.cap != null ? ` de ${data.week.cap}` : " (sin tope semanal activo)"}.` : "«Qué cuenta» sin configurar: no se evalúa el tope.", "");

  L.push("## Avisos", "");
  if (!data.alertsDay) L.push("La semana aún no ha empezado: sin avisos.", "");
  else if (!data.alerts.length) L.push(`Ningún aviso de tus reglas (${longDay(data.alertsDay)}).`, "");
  else {
    L.push(`Avisos de tus reglas a ${longDay(data.alertsDay)}:`, "");
    for (const a of data.alerts) L.push(`- **${a.title}**${a.message ? `: ${para(a.message)}` : ""}`);
    L.push("");
  }

  L.push("## Salud", "");
  if (!data.health) L.push("No incluida. Dolor, zonas y medidas solo salen si marcas «Incluir dolor, zonas y medidas».", "");
  else {
    const h = data.health;
    const zones = (z: Record<string, number>) => Object.entries(z).map(([k, v]) => `${k} ${v}`).join(" · ") || "—";
    L.push("### Dolor por sesión", "");
    if (!h.painLog.length && !h.feelings.length) L.push("Sin datos.", "");
    for (const p of h.painLog) L.push(`- ${longDay(p.date)} · ${p.session} · ${p.moment}: ${zones(p.zones)}`);
    for (const p of h.feelings) L.push(`- ${longDay(p.date)} · ${p.session} · al cerrar: ${zones(p.zones)}`);
    L.push("", "### Control de la mañana", "");
    if (!h.morning.length) L.push("Sin datos.");
    for (const m of h.morning) {
      const sy = Object.entries(m.symptoms).map(([k, v]) => `${k}: ${v ? "sí" : "no"}`).join(" · ");
      L.push(`- ${longDay(m.date)}: ${zones(m.zones)}${sy ? ` · ${sy}` : ""}`);
    }
    L.push("", "### Medidas", "");
    if (!h.measures.length) L.push("Sin datos.");
    for (const m of h.measures) {
      const g = Object.entries(m.girths).map(([k, v]) => `${k} ${numText(v)} cm`);
      const s = Object.entries(m.skinfolds).map(([k, v]) => `${k} ${numText(v)} mm`);
      L.push(`- ${longDay(m.date)}: ${[...g, ...s].join(" · ") || "—"}`);
    }
    L.push("");
  }
  L.push("---", "", data.notice, "");
  return L.join("\n");
}
