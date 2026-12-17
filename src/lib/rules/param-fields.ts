import { type RuleKind, FIELD_LABEL, MEASURE_METRIC_LABEL, MEASURE_METRICS, MEASURE_WHEN, MEASURE_WHEN_LABEL, RIR_DIRECTION_LABEL, RIR_DIRECTIONS, PAIN_FIELDS, SYMPTOM_FIELDS, VIDEO_FOCUS, VIDEO_LABEL } from "./catalog";

/**
 * v3.7 AT1b · Descriptores de los parámetros de cada tipo para el editor (puro). Sin valores por defecto:
 * los límites de rango son los del esquema zod del catálogo, no valores propuestos.
 */
export type ParamField =
  | { name: string; label: string; type: "number"; min: number; max: number; step: number; int?: boolean; unit?: string }
  | { name: string; label: string; type: "enum"; options: { value: string; label: string }[]; dynamic?: "zones" | "symptoms" | "competitions" | "injuries" }
  | { name: string; label: string; type: "bool" }
  | { name: string; label: string; type: "text"; max: number; optional: true };

const lbl: ParamField = { name: "label", label: "Nombre en pantalla (opcional)", type: "text", max: 40, optional: true };
const opts = (vals: readonly string[], labels: Record<string, string>) => vals.map((v) => ({ value: v, label: labels[v] ?? v }));
const n = (name: string, label: string, min: number, max: number, step: number, o: { int?: boolean; unit?: string } = {}): ParamField => ({ name, label, type: "number", min, max, step, ...o });

export const PARAM_FIELDS: Record<RuleKind, ParamField[]> = {
  "pain-check": [
    { name: "field", label: "Control", type: "enum", options: opts(PAIN_FIELDS, FIELD_LABEL) },
    n("max", "Avisar por encima de", 0, 10, 1, { int: true, unit: "/10" }),
    { name: "repeat", label: "Solo si se repite varios días", type: "bool" },
    lbl,
  ],
  "symptom-check": [{ name: "field", label: "Control", type: "enum", options: opts(SYMPTOM_FIELDS, FIELD_LABEL) }, lbl],
  // v3.8 AT5 · las opciones son las zonas/síntomas propios de la usuaria: las pone la página (`dynamic`)
  "zone-pain": [
    { name: "zone", label: "Zona", type: "enum", options: [], dynamic: "zones" },
    n("max", "Avisar por encima de", 0, 10, 1, { int: true, unit: "/10" }),
    { name: "repeat", label: "Solo si se repite en el control anterior", type: "bool" },
    lbl,
  ],
  "zone-symptom": [{ name: "symptom", label: "Síntoma", type: "enum", options: [], dynamic: "symptoms" }, lbl],
  // v3.8 AT6 · la zona la pone la página (`dynamic`); se marca al menos un momento (sin ninguno, la regla no avisa)
  "session-pain": [
    { name: "zone", label: "Zona", type: "enum", options: [], dynamic: "zones" },
    n("max", "Avisar por encima de", 0, 10, 1, { int: true, unit: "/10" }),
    { name: "during", label: "Contar el dolor durante la sesión", type: "bool" },
    { name: "hour", label: "Contar el dolor a la hora", type: "bool" },
    { name: "nextDay", label: "Contar el dolor al día siguiente", type: "bool" },
    lbl,
  ],
  "feeling-pain": [n("max", "Avisar por encima de", 0, 10, 1, { int: true, unit: "/10" })],
  "weight-gain": [n("kg", "Subida en dos semanas", 0, 5, 0.1, { unit: "kg" })],
  "weight-change": [n("kg", "Cambio en un mes", 0, 10, 0.1, { unit: "kg" })],
  "weight-min": [n("kg", "Peso mínimo", 30, 250, 0.1, { unit: "kg" })],
  "fat-change": [n("pts", "Cambio en un mes", 0, 20, 0.1, { unit: "puntos" })],
  "hrv-drop": [n("pct", "Caída de la VFC", 0, 30, 0.5, { unit: "%" })],
  "throw-cap": [n("ratio", "Veces la media de 4 semanas", 1, 3, 0.05, { unit: "×" })],
  "throw-cap-session": [n("max", "Lanzamientos máximos por sesión", 1, 1000, 1, { int: true })],
  "throw-cap-week": [n("max", "Lanzamientos máximos por semana", 1, 5000, 1, { int: true })],
  "throw-gap": [n("hours", "Horas mínimas entre sesiones", 0, 168, 1, { int: true, unit: "h" })],
  "sprint-cap": [n("ratio", "Veces la media de 4 semanas", 1, 3, 0.05, { unit: "×" })],
  "jump-cap": [n("ratio", "Veces la media de 4 semanas", 1, 3, 0.05, { unit: "×" })],
  "km-ramp": [n("pct", "Subida frente a la semana anterior", 1, 100, 1, { unit: "%" }), n("minKm", "Solo si la semana pasa de", 0, 100, 1, { unit: "km" })],
  monotony: [n("max", "Monotonía máxima", 1, 5, 0.1)],
  "sleep-debt": [n("targetH", "Horas objetivo por noche", 5, 12, 0.5, { unit: "h" }), n("maxH", "Deuda máxima en 7 días", 1, 30, 0.5, { unit: "h" })],
  "video-check": [
    { name: "focus", label: "Foco", type: "enum", options: opts(VIDEO_FOCUS, VIDEO_LABEL) },
    n("pct", "Avisar por debajo de", 0, 100, 1, { unit: "%" }),
  ],
  // v3.9 AT11 · competición e lesión las pone la página (`dynamic`); la competición admite «Todas las próximas»
  "compete-pain": [
    { name: "competition", label: "Competición", type: "enum", options: [], dynamic: "competitions" },
    { name: "zone", label: "Zona", type: "enum", options: [], dynamic: "zones" },
    n("max", "Dolor máximo permitido", 0, 10, 1, { int: true, unit: "/10" }),
    n("days", "En los días previos", 1, 30, 1, { int: true, unit: "días" }),
    lbl,
  ],
  "compete-phase": [
    { name: "competition", label: "Competición", type: "enum", options: [], dynamic: "competitions" },
    { name: "injury", label: "Lesión con vuelta por fases", type: "enum", options: [], dynamic: "injuries" },
    n("phase", "Fase mínima (nº)", 1, 8, 1, { int: true }),
    n("days", "Alcanzada al menos hace", 1, 60, 1, { int: true, unit: "días" }),
  ],
  "compete-criteria": [
    { name: "competition", label: "Competición", type: "enum", options: [], dynamic: "competitions" },
    { name: "injury", label: "Lesión con vuelta por fases", type: "enum", options: [], dynamic: "injuries" },
    n("phase", "Fase cuyos criterios deben estar marcados (nº)", 1, 8, 1, { int: true }),
  ],
  "measure-adjust": [
    { name: "metric", label: "Medida", type: "enum", options: opts(MEASURE_METRICS, MEASURE_METRIC_LABEL) },
    { name: "when", label: "Cuando", type: "enum", options: opts(MEASURE_WHEN, MEASURE_WHEN_LABEL) },
    n("change", "Cambio (en la unidad de la medida)", 0.1, 50, 0.1),
    n("weeks", "En cuántas semanas", 1, 12, 1, { int: true, unit: "semanas" }),
    n("kcal", "Cambio de kcal que propone (negativo = bajar)", -150, 150, 10, { int: true, unit: "kcal" }),
  ],
  "rir-deviation": [
    n("rir", "Desviación del RIR (media por ejercicio)", 0.5, 5, 0.5, { unit: "RIR" }),
    n("sessions", "Sesiones seguidas", 1, 10, 1, { int: true }),
    { name: "direction", label: "Sentido", type: "enum", options: opts(RIR_DIRECTIONS, RIR_DIRECTION_LABEL) },
  ],
};
