/**
 * NC9 · Biometría propia: definiciones y valores. Puro (sin BD). Salud cifrada (art. 9): solo para la dueña.
 * `lib/ai/**` no importa nada de `lib/health/biomarker*` (`architecture.ts`).
 */
import { z } from "zod";

export const BIOMARKER_KINDS = ["number", "bool", "scale"] as const;
export type BiomarkerKind = (typeof BIOMARKER_KINDS)[number];
export const KIND_LABEL: Record<BiomarkerKind, string> = { number: "Número", bool: "Sí / no", scale: "Escala 0–10" };
export const MAX_BIOMARKERS = 30;
export const SCALE_MAX = 10;
const MAX_ABS = 1_000_000;

const text = (max: number) => z.string().trim().max(max);
export const biomarkerDefSchema = z
  .object({ name: text(60).min(1, "Pon un nombre"), unit: text(20).default(""), kind: z.enum(BIOMARKER_KINDS) })
  .strict()
  .transform((d) => ({ ...d, unit: d.kind === "number" ? d.unit : "" }));
export type BiomarkerDefInput = z.infer<typeof biomarkerDefSchema>;

export const biomarkerPatchSchema = z.object({ name: text(60).min(1).optional(), unit: text(20).optional(), archived: z.boolean().optional() }).strict();

export type BiomarkerValue = number | boolean;

/** Valida el valor según el tipo. Devuelve null si no vale (el servicio lo convierte en 400). */
export function parseBiomarkerValue(kind: BiomarkerKind, raw: unknown): BiomarkerValue | null {
  if (kind === "bool") return typeof raw === "boolean" ? raw : null;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  if (kind === "scale") return Number.isInteger(raw) && raw >= 0 && raw <= SCALE_MAX ? raw : null;
  return Math.abs(raw) <= MAX_ABS ? Math.round(raw * 1000) / 1000 : null;
}

/** Valor para gráficas y tablas: sí/no → 1/0. */
export const chartValue = (kind: BiomarkerKind, v: BiomarkerValue): number => (kind === "bool" ? (v ? 1 : 0) : (v as number));
export const formatBiomarker = (kind: BiomarkerKind, unit: string, v: BiomarkerValue): string =>
  kind === "bool" ? (v ? "Sí" : "No") : kind === "scale" ? `${v} / ${SCALE_MAX}` : `${String(v).replace(".", ",")}${unit ? ` ${unit}` : ""}`;
