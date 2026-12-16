import { z } from "zod";

import type { ParsedDay, ParsedMeso, ParsedWeek, PlanBlock, PlanRow, SessionKind } from "./types";

/**
 * v3.9 AT9 · Plan en JSON versionado (`docs/formato-plan-json.md`). Puro (solo zod). Devuelve el mismo `ParsedMeso`
 * que el PDF y el Word, así que entra por el mismo camino (`previewPlanImport` → `commitPlanImport`/`materialize`).
 * Todo error lleva la ruta del campo (`semanas[1].dias[0].bloques[0].filas[2].pctRm`). Las claves desconocidas son
 * error (una errata como «pctRM» no debe perder la carga en silencio).
 */
export const PLAN_FILE_FORMAT = "atlenza-plan";
export const PLAN_FILE_VERSION = 1;
export const PLAN_JSON_LIMITS = { bytes: 2 * 1024 * 1024, weeks: 60, daysPerWeek: 14, days: 400, blocks: 30, rows: 60, errors: 20 } as const;

/** Título fijo del bloque de texto que guarda el tope de lanzamientos de la sesión (se lee con `planThrowCap`). */
export const PLAN_THROW_CAP_TITLE = "Tope de lanzamientos";

const KIND: Record<string, SessionKind> = { fuerza: "STRENGTH", tecnica: "TECHNICAL", pista: "TRACK", mixta: "MIXED" };
const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

const validIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "fecha con formato AAAA-MM-DD")
  .refine(validIso, "esa fecha no existe");
const text = (max: number) => z.string().trim().min(1, "no puede estar vacío").max(max, `como mucho ${max} caracteres`);
const optText = (max: number) => z.string().trim().max(max, `como mucho ${max} caracteres`).optional();

const rowSchema = z
  .object({
    ejercicio: text(120),
    series: z.number().int().min(1).max(20).optional(),
    reps: z.union([z.number().int().min(1).max(100), text(40)]).optional(),
    pctRm: z.number().gt(0).max(120).optional(),
    kg: z.number().min(0).max(1000).optional(),
    // AT10 · carga escrita como texto («RPE 8», «75%»…) cuando no es %RM ni kg canónicos (ida y vuelta sin pérdidas)
    carga: optText(40),
    rir: z.union([z.number().int().min(0).max(10), text(10)]).optional(),
    descanso: optText(40),
    como: optText(500),
    rampa: z.boolean().optional(),
  })
  .strict()
  .refine((r) => [r.pctRm, r.kg, r.carga].filter((x) => x != null).length <= 1, { message: "usa pctRm, kg o carga, no varios", path: ["kg"] });

const blockSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("texto"), titulo: optText(120), texto: text(8000) }).strict(),
  z.object({ tipo: z.literal("tabla"), filas: z.array(rowSchema).min(1, "la tabla no tiene filas").max(PLAN_JSON_LIMITS.rows) }).strict(),
  z.object({ tipo: z.literal("porque"), texto: text(4000) }).strict(),
]);

const daySchema = z
  .object({
    fecha: isoDate,
    titulo: text(160),
    tipo: z.enum(["fuerza", "tecnica", "pista", "mixta"]),
    duracionMin: z.number().int().min(1).max(600).optional(),
    competicion: z.boolean().optional(),
    topeLanzamientos: z.number().int().min(1).max(1000).optional(),
    bloques: z.array(blockSchema).min(1, "el día no tiene bloques").max(PLAN_JSON_LIMITS.blocks),
  })
  .strict();

const weekSchema = z
  .object({
    numero: z.number().int().min(1).max(PLAN_JSON_LIMITS.weeks),
    titulo: optText(120),
    inicio: isoDate.optional(),
    fin: isoDate.optional(),
    texto: optText(4000),
    vfc: z.boolean().optional(),
    dias: z.array(daySchema).max(PLAN_JSON_LIMITS.daysPerWeek),
  })
  .strict();

const section = z.object({ titulo: optText(120), texto: text(8000) }).strict();

const planSchema = z
  .object({
    format: z.literal(PLAN_FILE_FORMAT),
    version: z.literal(PLAN_FILE_VERSION),
    notice: z.string().max(2000).optional(),
    exportedAt: z.string().max(40).optional(),
    // AT10 · exportación de una semana: solo se tocan los días de este rango (los de fuera del rango se conservan)
    parcial: z.object({ desde: isoDate, hasta: isoDate }).strict().optional(),
    // AT10 · lo hecho de la semana exportada: se admite y se ignora al importar (no es plan)
    registro: z.record(z.string(), z.unknown()).optional(),
    mesociclo: z
      .object({
        codigo: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,15}$/, "código de 1 a 16 letras, números, - o _ (p. ej. «M1»)"),
        nombre: text(120),
        inicio: isoDate,
        fin: isoDate,
        version: z.union([text(40), z.number().int().min(0).max(1_000_000)]),
        notas: z.array(section).max(40).optional(),
        anexos: z.array(section).max(40).optional(),
      })
      .strict(),
    semanas: z.array(weekSchema).min(1, "no hay ninguna semana").max(PLAN_JSON_LIMITS.weeks),
  })
  .strict()
  .superRefine((p, ctx) => {
    const m = p.mesociclo;
    if (m.fin < m.inicio) ctx.addIssue({ code: "custom", path: ["mesociclo", "fin"], message: "termina antes de empezar" });
    const scope = p.parcial;
    if (scope && scope.hasta < scope.desde) ctx.addIssue({ code: "custom", path: ["parcial", "hasta"], message: "termina antes de empezar" });
    const seen = new Set<number>();
    let total = 0;
    p.semanas.forEach((w, i) => {
      if (seen.has(w.numero)) ctx.addIssue({ code: "custom", path: ["semanas", i, "numero"], message: `la semana ${w.numero} está repetida` });
      seen.add(w.numero);
      if ((w.inicio == null) !== (w.fin == null)) ctx.addIssue({ code: "custom", path: ["semanas", i, w.inicio ? "fin" : "inicio"], message: "pon inicio y fin, o ninguno" });
      if (w.inicio && w.fin && w.fin < w.inicio) ctx.addIssue({ code: "custom", path: ["semanas", i, "fin"], message: "termina antes de empezar" });
      w.dias.forEach((d, j) => {
        total++;
        if (d.fecha < m.inicio || d.fecha > m.fin) ctx.addIssue({ code: "custom", path: ["semanas", i, "dias", j, "fecha"], message: `fuera del mesociclo (${m.inicio} – ${m.fin})` });
        else if (scope && (d.fecha < scope.desde || d.fecha > scope.hasta)) ctx.addIssue({ code: "custom", path: ["semanas", i, "dias", j, "fecha"], message: `fuera del rango parcial (${scope.desde} – ${scope.hasta})` });
        else if (w.inicio && w.fin && (d.fecha < w.inicio || d.fecha > w.fin)) ctx.addIssue({ code: "custom", path: ["semanas", i, "dias", j, "fecha"], message: `fuera de su semana (${w.inicio} – ${w.fin})` });
      });
    });
    if (total > PLAN_JSON_LIMITS.days) ctx.addIssue({ code: "custom", path: ["semanas"], message: `como mucho ${PLAN_JSON_LIMITS.days} días` });
    if (!total) ctx.addIssue({ code: "custom", path: ["semanas"], message: "no hay ningún día" });
  });

export type PlanFile = z.infer<typeof planSchema>;
export type PlanJsonResult = { ok: true; meso: ParsedMeso } | { ok: false; errors: string[] };

/** `["semanas", 2, "dias", 0, "fecha"]` → `semanas[2].dias[0].fecha`. */
export function fieldPath(path: ReadonlyArray<PropertyKey>): string {
  let s = "";
  for (const p of path) s += typeof p === "number" ? `[${p}]` : `${s ? "." : ""}${String(p)}`;
  return s || "(fichero)";
}

function issueText(i: z.core.$ZodIssue): string {
  const at = fieldPath(i.path);
  if (i.code === "unrecognized_keys") return `${at}: clave desconocida ${i.keys.map((k) => `«${k}»`).join(", ")}`;
  if (i.code === "invalid_type" && i.input === undefined) return `${at}: falta este campo`;
  if (i.code === "invalid_union" && "discriminator" in i) return `${at}: tiene que ser «texto», «tabla» o «porque»`;
  if (i.code === "invalid_value") return `${at}: valor no admitido (${i.values.map((v) => `«${String(v)}»`).join(", ")})`;
  return `${at}: ${i.message}`;
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace(".", ","));

export type PlanFileRow = z.infer<typeof rowSchema>;

/** Fila del fichero → fila del plan (la usa también la exportación de AT10 para comprobar la ida y vuelta). */
export function rowFromJson(r: PlanFileRow): PlanRow {
  const reps = r.reps == null ? "" : String(r.reps);
  const sets = r.series != null ? `${r.series} ×${reps ? ` ${reps}` : ""}` : reps;
  const load = r.pctRm != null ? `${num(r.pctRm)} %` : r.kg != null ? `${num(r.kg)} kg` : (r.carga ?? "");
  return { exercise: r.ejercicio, sets, load, rir: r.rir == null ? "" : String(r.rir), rest: r.descanso ?? "", how: r.como ?? "", ramp: r.rampa ?? false };
}

function toBlock(b: z.infer<typeof blockSchema>): PlanBlock {
  if (b.tipo === "texto") return { kind: "text", title: b.titulo || null, text: b.texto };
  if (b.tipo === "porque") return { kind: "why", text: b.texto };
  return { kind: "table", rows: b.filas.map(rowFromJson) };
}

/** Bloque que muestra el tope de lanzamientos de la sesión (va el primero del día). */
export function throwCapBlock(max: number): PlanBlock {
  return { kind: "text", title: PLAN_THROW_CAP_TITLE, text: `Como mucho ${max} lanzamientos en esta sesión.` };
}

/** Tope de lanzamientos de un día del plan (el bloque de `throwCapBlock`), o null. */
export function planThrowCap(blocks: PlanBlock[]): number | null {
  const b = blocks.find((x) => x.kind === "text" && x.title === PLAN_THROW_CAP_TITLE);
  const n = b && b.kind === "text" ? /(\d+)/.exec(b.text)?.[1] : undefined;
  return n ? Number(n) : null;
}

/** Valida un plan ya parseado de JSON y lo convierte al mesociclo común. */
export function parsePlanJson(input: unknown): PlanJsonResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, errors: ["(fichero): no es un objeto JSON de plan"] };
  const o = input as Record<string, unknown>;
  if (o.format !== PLAN_FILE_FORMAT) return { ok: false, errors: [`format: se esperaba «${PLAN_FILE_FORMAT}»`] };
  if (o.version !== PLAN_FILE_VERSION) return { ok: false, errors: [`version: versión del formato ${JSON.stringify(o.version ?? null)} no admitida (esta versión de Atlenza lee la ${PLAN_FILE_VERSION})`] };
  const r = planSchema.safeParse(input);
  if (!r.success) {
    const errors = [...new Set(r.error.issues.map(issueText))];
    return { ok: false, errors: errors.length > PLAN_JSON_LIMITS.errors ? [...errors.slice(0, PLAN_JSON_LIMITS.errors), `… y ${errors.length - PLAN_JSON_LIMITS.errors} errores más`] : errors };
  }
  return { ok: true, meso: toMeso(r.data) };
}

/** Lee los bytes de un .json (UTF-8) y lo valida. */
export function parsePlanJsonBytes(bytes: Uint8Array): PlanJsonResult {
  if (bytes.length > PLAN_JSON_LIMITS.bytes) return { ok: false, errors: [`(fichero): el JSON supera ${PLAN_JSON_LIMITS.bytes / 1024 / 1024} MB`] };
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, ""));
  } catch {
    return { ok: false, errors: ["(fichero): no es un JSON válido (UTF-8)"] };
  }
  return parsePlanJson(data);
}

/** ¿Parece un JSON? (empieza por «{» tras espacios o BOM). */
export function looksLikeJson(name: string, bytes: Uint8Array): boolean {
  if (/\.json$/i.test(name)) return true;
  for (let i = 0; i < Math.min(bytes.length, 64); i++) {
    const c = bytes[i];
    if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0xef || c === 0xbb || c === 0xbf) continue;
    return c === 0x7b;
  }
  return false;
}

function toMeso(p: PlanFile): ParsedMeso {
  const m = p.mesociclo;
  const code = m.codigo;
  const weeks: ParsedWeek[] = [];
  const days: ParsedDay[] = [];
  for (const w of [...p.semanas].sort((a, b) => a.numero - b.numero)) {
    const dates = w.dias.map((d) => d.fecha).sort();
    const title = w.titulo || `Semana ${w.numero}`;
    weeks.push({ variant: null, number: w.numero, title, start: w.inicio ?? dates[0] ?? null, end: w.fin ?? dates.at(-1) ?? null, text: w.texto ?? "", ...(w.vfc ? { hrv: true } : {}) });
    for (const d of w.dias) {
      const blocks = d.bloques.map(toBlock);
      days.push({
        key: "",
        meso: code,
        variant: null,
        week: w.numero,
        code: `S${w.numero}`,
        date: d.fecha,
        relDay: null,
        weekday: WEEKDAYS[new Date(`${d.fecha}T00:00:00Z`).getUTCDay()],
        title: d.titulo,
        durationMin: d.duracionMin ?? null,
        competition: d.competicion ?? false,
        type: KIND[d.tipo],
        weekTitle: title,
        blocks: d.topeLanzamientos != null ? [throwCapBlock(d.topeLanzamientos), ...blocks] : blocks,
      });
    }
  }
  // Clave estable como la del Word: código|-|fecha|orden dentro del día (en el orden del fichero).
  const seen = new Map<string, number>();
  for (const d of days) {
    const base = `${code}|-|${d.date}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    d.key = `${base}|${n}`;
  }
  days.sort((a, b) => a.date!.localeCompare(b.date!) || a.key.localeCompare(b.key));
  const sections = (s: PlanFile["mesociclo"]["notas"]) => (s ?? []).map((x) => ({ title: x.titulo || null, text: x.texto }));
  return {
    code,
    name: m.nombre,
    start: m.inicio,
    end: m.fin,
    version: String(m.version),
    intro: sections(m.notas),
    annexes: sections(m.anexos),
    weeks,
    days,
    variants: [],
    defaultVariant: null,
    warnings: [],
    ...(p.parcial ? { scope: { from: p.parcial.desde, to: p.parcial.hasta } } : {}),
  };
}
