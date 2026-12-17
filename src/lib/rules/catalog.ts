import { z } from "zod";

/**
 * v3.7 AT1a · Catálogo de TIPOS de regla de aviso (puro, sin BD).
 *
 * Regla del documento: **ningún tipo trae valor por defecto**. Cada regla de la usuaria (`AthleteRule`)
 * guarda sus propios `params`, validados aquí; sin regla activa no se evalúa nada (ni avisa ni bloquea).
 * Nada personal en este fichero: ni cifras, ni zonas propias, ni textos de pauta ligados a una lesión
 * (`src/lib/rules/catalog.test.ts` falla si un tipo trae un número o un `default`).
 */

/** Controles diarios de dolor 0-10 que ya existen como columnas de `RecoveryMetrics` (AT5 los hará zonas genéricas). */
export const PAIN_FIELDS = ["squeezePain", "heelPain"] as const;
/** Síntomas sí/no de `RecoveryMetrics`. */
export const SYMPTOM_FIELDS = ["elbowSymptoms"] as const;
/** Focos técnicos contados en vídeo (`TechnicalSession.videoElbowOk|videoHeadOk`). */
export const VIDEO_FOCUS = ["elbow", "head"] as const;

/** Nombre en pantalla de cada campo (el de la interfaz actual; la regla puede llevar `label` propia). */
export const FIELD_LABEL: Record<(typeof PAIN_FIELDS)[number] | (typeof SYMPTOM_FIELDS)[number], string> = {
  squeezePain: "Squeeze",
  heelPain: "Talón",
  elbowSymptoms: "Codo",
};
export const VIDEO_LABEL: Record<(typeof VIDEO_FOCUS)[number], string> = {
  elbow: "el codo estirado al apoyar",
  head: "la cabeza estable en los cruces",
};

/**
 * Quién puede ver el aviso además de la dueña:
 * - `pain`: dolor o síntomas (art. 9) → solo con `RECOVERY` + consentimiento `COACH_RECOVERY`.
 * - `recovery`: peso, grasa, VFC, sueño, vuelta tras lesión → `RECOVERY` (que ya exige `COACH_RECOVERY`).
 * - `load`: carga y técnica → `LOAD`.
 */
export type RuleScope = "pain" | "recovery" | "load";

/** v3.8 AT7b · medida que mira la regla «ajuste por medidas» (cintura en cm, suma de 6 pliegues en mm, peso en kg). */
export const MEASURE_METRICS = ["waist", "skinfolds", "weight"] as const;
export const MEASURE_METRIC_LABEL: Record<(typeof MEASURE_METRICS)[number], string> = { waist: "Cintura (cm)", skinfolds: "Suma de 6 pliegues (mm)", weight: "Peso (kg, media semanal)" };
export const MEASURE_WHEN = ["up", "down"] as const;
export const MEASURE_WHEN_LABEL: Record<(typeof MEASURE_WHEN)[number], string> = { up: "Sube", down: "Baja" };

/** `harder` = RIR real por debajo del pedido (más duro: propone menos kg); `easier` = por encima (más kg); `both`. */
export const RIR_DIRECTIONS = ["harder", "easier", "both"] as const;
export const RIR_DIRECTION_LABEL: Record<(typeof RIR_DIRECTIONS)[number], string> = { harder: "Más duro de lo pedido (RIR más bajo)", easier: "Más fácil de lo pedido (RIR más alto)", both: "Cualquiera de los dos" };

const label = z.string().trim().min(1).max(40).optional();
const int010 = z.number().int().min(0).max(10);
/** v3.9 AT11 · a qué competición se aplica una condición: «all» o `ev:<id>` / `ses:<id>`. */
const competitionRef = z.string().regex(/^(all|(ev|ses):[a-zA-Z0-9_-]{1,40})$/);
export const COMPETE_KINDS = ["compete-pain", "compete-phase", "compete-criteria"] as const;

export const RULE_KINDS = {
  "pain-check": {
    title: "Dolor en un control diario",
    scope: "pain",
    params: z.object({ field: z.enum(PAIN_FIELDS), max: int010, repeat: z.boolean(), label }).strict(),
  },
  "symptom-check": {
    title: "Síntomas sí/no en un control diario",
    scope: "pain",
    params: z.object({ field: z.enum(SYMPTOM_FIELDS), label }).strict(),
  },
  // v3.8 AT5 · zonas y síntomas propios del control de la mañana (`BodyZone`/`MorningSymptom`): `zone`/`symptom` es su id
  "zone-pain": {
    title: "Dolor en una zona propia (control de la mañana)",
    scope: "pain",
    params: z.object({ zone: z.string().min(1).max(40), max: int010, repeat: z.boolean(), label }).strict(),
  },
  "zone-symptom": {
    title: "Síntoma sí/no propio (control de la mañana)",
    scope: "pain",
    params: z.object({ symptom: z.string().min(1).max(40), label }).strict(),
  },
  // v3.8 AT6 · dolor de una zona propia ligado a una sesión, en los momentos que la usuaria marque (al menos uno)
  "session-pain": {
    title: "Dolor tras una sesión (durante, a la hora o al día siguiente)",
    scope: "pain",
    params: z.object({ zone: z.string().min(1).max(40), max: int010, during: z.boolean(), hour: z.boolean(), nextDay: z.boolean(), label }).strict(),
  },
  "feeling-pain": {
    title: "Molestia anotada al cerrar una sesión",
    scope: "pain",
    params: z.object({ max: int010 }).strict(),
  },
  "weight-gain": {
    title: "Peso subiendo dos semanas seguidas",
    scope: "recovery",
    params: z.object({ kg: z.number().min(0).max(5) }).strict(),
  },
  "weight-change": {
    title: "Cambio de peso en un mes",
    scope: "recovery",
    params: z.object({ kg: z.number().min(0).max(10) }).strict(),
  },
  "weight-min": {
    title: "Peso por debajo de un mínimo",
    scope: "recovery",
    params: z.object({ kg: z.number().min(30).max(250) }).strict(),
  },
  "fat-change": {
    title: "Cambio del % de grasa en un mes",
    scope: "recovery",
    params: z.object({ pts: z.number().min(0).max(20) }).strict(),
  },
  "hrv-drop": {
    title: "Caída de la VFC en semana marcada",
    scope: "recovery",
    params: z.object({ pct: z.number().min(0).max(30) }).strict(),
  },
  "throw-cap": {
    title: "Tope semanal de lanzamientos (× media de 4 semanas)",
    scope: "load",
    params: z.object({ ratio: z.number().min(1).max(3) }).strict(),
  },
  "throw-cap-session": {
    title: "Tope de lanzamientos por sesión",
    scope: "load",
    params: z.object({ max: z.number().int().min(1).max(1000) }).strict(),
  },
  "throw-cap-week": {
    title: "Tope de lanzamientos por semana (lunes-domingo)",
    scope: "load",
    params: z.object({ max: z.number().int().min(1).max(5000) }).strict(),
  },
  "throw-gap": {
    title: "Horas mínimas entre sesiones de lanzamiento",
    scope: "load",
    params: z.object({ hours: z.number().int().min(0).max(168) }).strict(),
  },
  "sprint-cap": {
    title: "Tope semanal de metros en series (× media de 4 semanas)",
    scope: "load",
    params: z.object({ ratio: z.number().min(1).max(3) }).strict(),
  },
  "jump-cap": {
    title: "Tope semanal de saltos (× media de 4 semanas)",
    scope: "load",
    params: z.object({ ratio: z.number().min(1).max(3) }).strict(),
  },
  "km-ramp": {
    title: "Subida de kilómetros frente a la semana anterior",
    scope: "load",
    params: z.object({ pct: z.number().min(1).max(100), minKm: z.number().min(0).max(100) }).strict(),
  },
  monotony: {
    title: "Monotonía de Foster (7 días)",
    scope: "load",
    params: z.object({ max: z.number().min(1).max(5) }).strict(),
  },
  "sleep-debt": {
    title: "Deuda de sueño (7 días)",
    scope: "recovery",
    params: z.object({ targetH: z.number().min(5).max(12), maxH: z.number().min(1).max(30) }).strict(),
  },
  "video-check": {
    title: "Vídeo contado: % correcto dos semanas seguidas",
    scope: "load",
    params: z.object({ focus: z.enum(VIDEO_FOCUS), pct: z.number().min(0).max(100) }).strict(),
  },
  "rir-deviation": {
    title: "RIR real distinto del pedido en varias sesiones seguidas (propone kg para la próxima)",
    scope: "load",
    params: z.object({ rir: z.number().min(0.5).max(5), sessions: z.number().int().min(1).max(10), direction: z.enum(RIR_DIRECTIONS) }).strict(),
  },
  // v3.9 AT11 · condiciones para competir: no emiten aviso; dan el estado «puedes / no todavía / falta dato» de una
  // competición (`competeStatus`, `lib/planning/competition.ts`). Salud (art. 9): ámbito `pain`, como la vuelta de AT2.
  // `competition` = «all» (todas las próximas) o la clave de una (`ev:<id>` del calendario, `ses:<id>` de una sesión
  // planificada de competición). Nunca bloquean: solo avisan.
  "compete-pain": {
    title: "Para competir: dolor de una zona en los días previos",
    scope: "pain",
    params: z.object({ competition: competitionRef, zone: z.string().min(1).max(40), max: int010, days: z.number().int().min(1).max(30), label }).strict(),
  },
  "compete-phase": {
    title: "Para competir: fase de la vuelta tras lesión alcanzada",
    scope: "pain",
    params: z.object({ competition: competitionRef, injury: z.string().min(1).max(40), phase: z.number().int().min(1).max(8), days: z.number().int().min(1).max(60) }).strict(),
  },
  "compete-criteria": {
    title: "Para competir: criterios de una fase de la vuelta marcados",
    scope: "pain",
    params: z.object({ competition: competitionRef, injury: z.string().min(1).max(40), phase: z.number().int().min(1).max(8) }).strict(),
  },
  // v3.8 AT7b · no emite aviso: propone un BORRADOR de cambio de kcal (`lib/nutrition/measure-adjust.ts`) que solo cambia con «Aceptar»
  "measure-adjust": {
    title: "Ajuste de kcal por medidas (propone un borrador)",
    scope: "recovery",
    params: z
      .object({
        metric: z.enum(MEASURE_METRICS),
        when: z.enum(MEASURE_WHEN),
        change: z.number().min(0.1).max(50),
        weeks: z.number().int().min(1).max(12),
        kcal: z.number().int().min(-150).max(150).refine((v) => v !== 0, "El cambio de kcal no puede ser 0"),
      })
      .strict(),
  },
} as const satisfies Record<string, { title: string; scope: RuleScope; params: z.ZodType }>;

export type RuleKind = keyof typeof RULE_KINDS;
export type RuleParams<K extends RuleKind> = z.infer<(typeof RULE_KINDS)[K]["params"]>;
export const RULE_KIND_LIST = Object.keys(RULE_KINDS) as RuleKind[];

/** Clave de la regla (única por usuaria; es también el id del aviso). */
export const ruleKeySchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/);

/** Regla ya validada y lista para el motor. */
export type ActiveRule = { [K in RuleKind]: { key: string; kind: K; params: RuleParams<K>; message: string | null } }[RuleKind];

/** Valida una regla guardada (tipo + parámetros). `null` si el tipo no existe o los parámetros no valen: esa regla no se evalúa. */
export function parseRule(row: { key: string; kind: string; params: unknown; message?: string | null }): ActiveRule | null {
  if (!(row.kind in RULE_KINDS) || !ruleKeySchema.safeParse(row.key).success) return null;
  const kind = row.kind as RuleKind;
  const p = RULE_KINDS[kind].params.safeParse(row.params);
  if (!p.success) return null;
  const message = row.message?.trim() ? row.message.trim().slice(0, 500) : null;
  return { key: row.key, kind, params: p.data, message } as ActiveRule;
}

/** Entrada de alta/edición de una regla (la usará la UI de AT1b; hoy, el servicio y los tests). */
export const ruleInputSchema = z
  .object({
    key: ruleKeySchema,
    kind: z.enum(RULE_KIND_LIST as [RuleKind, ...RuleKind[]]),
    enabled: z.boolean(),
    params: z.unknown(),
    message: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const r = RULE_KINDS[v.kind].params.safeParse(v.params);
    if (!r.success) ctx.addIssue({ code: "custom", path: ["params"], message: `Parámetros no válidos para «${RULE_KINDS[v.kind].title}»` });
  });
export type RuleInput = z.infer<typeof ruleInputSchema>;

/** Ámbito de visibilidad de un tipo. */
export const scopeOf = (kind: RuleKind): RuleScope => RULE_KINDS[kind].scope;
