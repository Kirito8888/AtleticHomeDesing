import { z } from "zod";

import { RULE_KIND_LIST, RULE_KINDS, type RuleKind, ruleKeySchema } from "./catalog";

/**
 * v3.7 AT1b · Fichero JSON de reglas («Exportar / Importar», Puerta 0.6). Puro (solo zod + catálogo).
 * `{ format: "atlenza-rules", version: 1, rules: [...] }`. El servidor nunca lee la carpeta privada de la usuaria: ella sube el fichero desde Ajustes.
 */
export const RULES_FILE_FORMAT = "atlenza-rules";
export const RULES_FILE_VERSION = 1;
export const RULES_FILE_MAX_RULES = 100;
export const RULES_FILE_MAX_CHARS = 64_000;

export type RuleRow = { key: string; kind: string; enabled: boolean; params: unknown; message: string | null };
export type FileRule = { key: string; kind: RuleKind; enabled: boolean; params: Record<string, unknown>; message: string | null };

/** Construye el fichero a exportar (sin ids ni fechas internas). `notice` y `exportedAt` se ignoran al importar. */
export function buildRulesFile(rows: RuleRow[], extra: { notice?: string; exportedAt?: string } = {}) {
  return {
    format: RULES_FILE_FORMAT,
    version: RULES_FILE_VERSION,
    ...(extra.notice ? { notice: extra.notice } : {}),
    ...(extra.exportedAt ? { exportedAt: extra.exportedAt } : {}),
    rules: rows.map((r) => ({ key: r.key, kind: r.kind, enabled: r.enabled, params: r.params, message: r.message })),
  };
}

const fileRuleSchema = z
  .object({
    key: ruleKeySchema,
    kind: z.enum(RULE_KIND_LIST as [RuleKind, ...RuleKind[]]),
    enabled: z.boolean(),
    params: z.unknown(),
    message: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export type InvalidRule = { index: number; key: string | null; reason: string };
export type ParsedRulesFile = { ok: true; rules: FileRule[]; invalid: InvalidRule[] } | { ok: false; error: string };

/** Valida el fichero entero. Errores de fichero → `ok:false`; errores de una regla → `invalid` (se saltan al aceptar). */
export function parseRulesFile(input: unknown): ParsedRulesFile {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "El fichero no es un JSON de reglas." };
  const o = input as Record<string, unknown>;
  if (o.format !== RULES_FILE_FORMAT) return { ok: false, error: `No es un fichero de reglas de Atlenza (se esperaba format «${RULES_FILE_FORMAT}»).` };
  if (o.version !== RULES_FILE_VERSION) {
    return { ok: false, error: `Versión del fichero no admitida: ${String(o.version)}. Esta versión de Atlenza solo lee la versión ${RULES_FILE_VERSION}.` };
  }
  const unknownTop = Object.keys(o).filter((k) => !["format", "version", "notice", "exportedAt", "rules"].includes(k));
  if (unknownTop.length) return { ok: false, error: `Clave desconocida en el fichero: ${unknownTop.slice(0, 3).join(", ")}.` };
  if (!Array.isArray(o.rules)) return { ok: false, error: "Falta la lista «rules»." };
  if (o.rules.length > RULES_FILE_MAX_RULES) return { ok: false, error: `Demasiadas reglas (máximo ${RULES_FILE_MAX_RULES}).` };

  const rules: FileRule[] = [];
  const invalid: InvalidRule[] = [];
  const seen = new Set<string>();
  o.rules.forEach((raw, index) => {
    const keyOf = raw && typeof raw === "object" && typeof (raw as { key?: unknown }).key === "string" ? (raw as { key: string }).key.slice(0, 48) : null;
    const f = fileRuleSchema.safeParse(raw);
    if (!f.success) {
      const issue = f.error.issues[0];
      const reason = issue?.code === "unrecognized_keys" ? `Clave desconocida: ${issue.keys.join(", ")}` : issue?.path[0] === "kind" ? "Tipo de regla desconocido" : issue?.path[0] === "key" ? "Clave de regla no válida" : "Regla mal formada";
      invalid.push({ index, key: keyOf, reason });
      return;
    }
    const v = f.data;
    if (seen.has(v.key)) {
      invalid.push({ index, key: v.key, reason: "Clave repetida en el fichero" });
      return;
    }
    const p = RULE_KINDS[v.kind].params.safeParse(v.params);
    if (!p.success) {
      const i = p.error.issues[0];
      const reason = i?.code === "unrecognized_keys" ? `Parámetro desconocido: ${i.keys.join(", ")}` : `Parámetros no válidos (${i?.path.join(".") || "params"}: ${i?.message ?? "fuera de rango"})`;
      invalid.push({ index, key: v.key, reason });
      return;
    }
    seen.add(v.key);
    rules.push({ key: v.key, kind: v.kind, enabled: v.enabled, params: p.data as Record<string, unknown>, message: v.message?.trim() || null });
  });
  return { ok: true, rules, invalid };
}

/** JSON canónico (claves ordenadas) para comparar parámetros. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

export type RulesDiff = { added: FileRule[]; changed: { before: RuleRow; after: FileRule }[]; same: FileRule[] };

export function diffRules(current: RuleRow[], incoming: FileRule[]): RulesDiff {
  const byKey = new Map(current.map((r) => [r.key, r]));
  const out: RulesDiff = { added: [], changed: [], same: [] };
  for (const r of incoming) {
    const c = byKey.get(r.key);
    if (!c) out.added.push(r);
    else if (c.kind === r.kind && c.enabled === r.enabled && (c.message ?? null) === r.message && canonical(c.params) === canonical(r.params)) out.same.push(r);
    else out.changed.push({ before: c, after: r });
  }
  return out;
}
