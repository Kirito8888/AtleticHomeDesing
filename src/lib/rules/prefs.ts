import { z } from "zod";

import { throwCountConfigSchema } from "@/lib/training/throw-count";
import { MUSCLES } from "@/lib/training/weekly-sets";

import { DEFAULT_FLOORS } from "@/lib/nutrition/macro-plan-shared";
import { compMealSchema, DEFAULT_COMP_MEALS } from "@/lib/nutrition/kitchen";

/**
 * «Mis reglas»: umbrales y preferencias del usuario (AthleteProfile.prefs).
 * Los valores por defecto son genéricos; ninguno es un dato personal. Los umbrales de avisos (v3.7 AT1a)
 * no tienen valor por defecto: viven en `AthleteRule`.
 */
/** v3.0 extra · regla de macros: suma (`delta`) o fija (`set`) sobre el objetivo base; null = sin cambio en ese macro. */
export const macroRuleSchema = z.object({
  mode: z.enum(["delta", "set"]),
  kcal: z.number().int().min(-5000).max(10000).nullable().default(null),
  proteinG: z.number().int().min(-1000).max(1500).nullable().default(null),
  carbsG: z.number().int().min(-1500).max(1500).nullable().default(null),
  fatG: z.number().int().min(-1000).max(1500).nullable().default(null),
});
export type MacroRule = z.infer<typeof macroRuleSchema>;
export const SESSION_KINDS = ["rest", "strength", "high", "long"] as const;
export const WEEKDAY_KEYS = ["1", "2", "3", "4", "5", "6", "7"] as const;
const dayTargetSchema = z.object({
  kcal: z.number().int().min(0).max(10000),
  proteinG: z.number().int().min(0).max(1500),
  carbsG: z.number().int().min(0).max(1500),
  fatG: z.number().int().min(0).max(1500),
});
export type DayTarget = z.infer<typeof dayTargetSchema>;
/** Bloque NE2 · cada macro en su unidad (mín = «mi mínimo», g, g/kg, kcal, % de las kcal) y las kcal en auto o fijas. */
const macroSpecSchema = z.object({ unit: z.enum(["min", "g", "gkg", "kcal", "pct"]), value: z.number().min(0).max(10000) });
export const dayPlanSchema = z.object({
  kcal: z.union([z.object({ mode: z.literal("auto") }), z.object({ mode: z.literal("fixed"), value: z.number().int().min(0).max(10000) })]),
  protein: macroSpecSchema,
  carbs: macroSpecSchema,
  fat: macroSpecSchema,
  flex: z.enum(["carbs", "fat", "proportional", "none"]).optional(),
});
const floorKind = z.number().min(0).max(12);

export const prefsSchema = z.object({
  /** Redondeo de los kg calculados desde %RM. */
  kgStep: z.union([z.literal(0.5), z.literal(1), z.literal(1.25), z.literal(2.5)]).default(2.5),
  /** Cambio mínimo para actualizar la RM con una serie de test (5 %). */
  rmTestThreshold: z.number().min(0).max(0.5).default(0.05),
  /** v3.7 AT4 · redondeo de los kg del %RM: al más cercano (el de siempre) o hacia abajo (nunca pasa del cálculo exacto). Es un modo, no un umbral. */
  rmRound: z.enum(["nearest", "down"]).default("nearest"),
  /** v3.7 AT4 · semanas del bloque (1-based) que son de test de RM: sin sugerencia por desviación de RIR. `null` = solo las filas «SERIE DE TEST» del plan. */
  rmTestWeeks: z.array(z.number().int().min(1).max(52)).max(20).nullable().default(null),
  /**
   * v3.7 AT1a · LEGADO. Los umbrales de avisos ya no tienen valor por defecto ni se leen: la fuente es `AthleteRule`
   * (`lib/rules/catalog.ts`). Solo los usó la migración de datos `20280201080000_v3_7_features` (Puerta 0.2:
   * los distintos del valor por defecto antiguo pasaron a reglas activas). `null` = sin regla. AT1b los retira del todo.
   */
  /** AT1b · cuándo cerró el aviso único «Tus avisos ahora son reglas» (no es un umbral). */
  rulesNoticeSeenAt: z.string().max(40).nullable().default(null),
  /** v3.8 AT7b · día (AAAA-MM-DD) en que aceptó el último ajuste de kcal por medidas: como mucho uno cada 7 días. No es un umbral. */
  measureAdjustAcceptedAt: z.string().max(10).nullable().default(null),
  /**
   * v3.7 AT3 · Puerta 0.7: qué cuenta como lanzamiento (tipos y pesos que no cuentan). Sin valor de partida:
   * `null` = sin configurar → los topes `throw-cap-session`/`throw-cap-week` no se evalúan (`lib/training/throw-count.ts`).
   */
  throwCount: throwCountConfigSchema.nullable().default(null),
  /**
   * v3.8 AT5 · días (ISO, 1 = lunes) en que el control de la mañana pide la VFC por series. Sin valor por defecto:
   * `null` = no se pide. Solo días, ningún dato de salud (las lecturas van cifradas en `MorningCheck`).
   */
  morningHrvDays: z.array(z.number().int().min(1).max(7)).max(7).nullable().default(null),
  /**
   * v3.8 AT6 · avisos push para anotar el dolor «a la hora» y «al día siguiente» de una sesión. Sin valor por defecto:
   * `null` = no se avisa. Solo interruptores, ningún dato de salud (el dolor va cifrado en `SessionPain`).
   */
  painFollowUp: z.object({ hour: z.boolean(), nextDay: z.boolean() }).nullable().default(null),
  /**
   * v3.11 E11 · meses que puede llevar archivada una ficha sin cuenta antes de avisar a su entrenadora (retención, RGPD).
   * Sin valor por defecto: `null` = no se avisa. Solo avisa; nunca borra.
   */
  fichaRetentionMonths: z.number().int().min(1).max(120).nullable().default(null),
  /**
   * v3.12 E8 · días sin anotar nada en una ficha sin cuenta antes de avisar a su entrenadora en el panel.
   * Sin valor por defecto: `null` = no se evalúa.
   */
  fichaNoLogDays: z.number().int().min(1).max(365).nullable().default(null),
  /**
   * v3.8 AT7a · topes de las fotos de progreso del domingo (Puerta 0.5): tamaño máximo por foto (MB) y número por
   * domingo. `null` = valores de partida del producto; el servidor recorta al techo fijo del producto (antropometría del domingo).
   * No son datos de salud ni umbrales personales; las fotos van cifradas en `ProgressPhoto`.
   */
  progressPhotos: z.object({ maxMb: z.number().min(0.5).max(4), perSunday: z.number().int().min(1).max(6) }).nullable().default(null),
  /** Dolor (0-10) a partir del cual saltan los avisos. */
  squeezeMax: z.number().int().min(0).max(10).nullable().default(null),
  heelMax: z.number().int().min(0).max(10).nullable().default(null),
  /** Sensaciones al cerrar la sesión: avisar por encima de este dolor. */
  feelingPainMax: z.number().int().min(0).max(10).nullable().default(null),
  /** Peso: aviso si sube ≥ X kg dos semanas seguidas, si cambia ≥ Y kg en el bloque o si baja de un mínimo (opcional). */
  weightGainWeekKg: z.number().min(0).max(5).nullable().default(null),
  weightBlockKg: z.number().min(0).max(10).nullable().default(null),
  weightMinKg: z.number().min(30).max(250).nullable().default(null),
  bodyFatBlockPts: z.number().min(0).max(20).nullable().default(null),
  /** Lanzamientos: tope semanal = ratio × media de las 4 semanas previas; horas mínimas entre sesiones. */
  throwCapRatio: z.number().min(1).max(3).nullable().default(null),
  throwMinHours: z.number().int().min(0).max(168).nullable().default(null),
  /** v2.2 · pista: velocistas, tope semanal de metros en series = ratio × media de 4 semanas; fondistas, subida máxima de km frente a la semana anterior (y km mínimos para que cuente); saltadoras, tope semanal de saltos (ratio). */
  sprintVolumeRatio: z.number().min(1).max(3).nullable().default(null),
  kmRampPct: z.number().min(1).max(100).nullable().default(null),
  kmRampMinKm: z.number().min(0).max(100).nullable().default(null),
  jumpCapRatio: z.number().min(1).max(3).nullable().default(null),
  /** VFC: caída (%) de la media de la semana marcada frente a la referencia. */
  hrvDropPct: z.number().min(0).max(30).nullable().default(null),
  /** Vídeo contado: % mínimo de lanzamientos correctos antes de avisar (dos semanas seguidas). */
  videoMinPct: z.number().min(0).max(100).nullable().default(null),
  /** Recordatorios push. */
  remindTomorrowHour: z.number().int().min(0).max(23).nullable().default(20),
  remindMondayCheck: z.boolean().default(true),
  remindWeigh: z.boolean().default(false),
  /** Hidratos (g) según el día del plan; null = no ajustar. */
  carbsThrowDayG: z.number().int().min(0).max(1500).nullable().default(null),
  carbsHeavyDayG: z.number().int().min(0).max(1500).nullable().default(null),
  carbsRestDayG: z.number().int().min(0).max(1500).nullable().default(null),
  /** v3.0 extra · reglas de macros por tipo de sesión y día de la semana (1 = lunes … 7 = domingo); null = sin configurar. */
  macroRules: z
    .object({
      bySession: z.partialRecord(z.enum(SESSION_KINDS), macroRuleSchema).default({}),
      byWeekday: z.partialRecord(z.enum(WEEKDAY_KEYS), macroRuleSchema).default({}),
    })
    .nullable()
    .default(null),
  /** Umbrales para decidir el tipo de sesión: tirada larga (km o minutos) y esfuerzo percibido de «alta carga». */
  longRunMinKm: z.number().min(1).max(100).default(16),
  longRunMinMin: z.number().int().min(10).max(600).default(75),
  highLoadRpe: z.number().min(1).max(10).default(8),
  /** Objetivo marcado a mano por fecha (AAAA-MM-DD); prevalece sobre las reglas. */
  nutritionDayTargets: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.union([dayTargetSchema, dayPlanSchema])).default({}),
  /** Checklist de la bolsa de competición. */
  checklist: z.array(z.string().min(1).max(60)).max(40).default(["Licencia / DNI", "Dorsal e imperdibles", "Clavos y llave", "Jabalinas / implementos", "Ropa de calentamiento", "Agua y comida", "Cinta métrica"]),
  /** Objetivos de la temporada (líneas en la gráfica de marcas). */
  seasonGoals: z.array(z.object({ label: z.string().min(1).max(40), markM: z.number().min(0).max(120) })).max(6).default([]),
  // --- v1.5 ---
  /** Monotonía de Foster (media / desviación de la carga diaria de 7 días): aviso por encima. */
  monotonyMax: z.number().min(1).max(5).nullable().default(null),
  /** Sueño: horas objetivo y deuda de 7 días a partir de la que se avisa. */
  sleepTargetH: z.number().min(5).max(12).default(8),
  sleepDebtMaxH: z.number().min(1).max(30).nullable().default(null),
  /** v3.22 · Hora de acostarse: hora habitual de levantarse (`null` = sin configurar, no se recomienda) y ajustes. */
  bedtime: z
    .object({
      wake: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
      latencyMin: z.number().int().min(0).max(90),
      prepMin: z.number().int().min(0).max(240),
      maxDebtExtraMin: z.number().int().min(0).max(120),
      hardExtraMin: z.number().int().min(0).max(90),
    })
    .default({ wake: null, latencyMin: 15, prepMin: 60, maxDebtExtraMin: 60, hardExtraMin: 30 }),
  /** v3.22 · Hábitos y recuperación: mínimo de días con y sin el hábito para comparar. */
  habitAssocMinDays: z.number().int().min(5).max(60).default(7),
  /** Hidratación: ml por kg de peso, extra en días con sesión y en días de calor (≥ hotTempC). */
  waterMlPerKg: z.number().int().min(20).max(60).default(35),
  waterSessionExtraMl: z.number().int().min(0).max(3000).default(500),
  waterHotExtraMl: z.number().int().min(0).max(3000).default(500),
  hotTempC: z.number().min(15).max(45).default(28),
  /** Pista habitual (para las condiciones de Open-Meteo). Solo coordenadas: nada personal. */
  track: z.object({ name: z.string().min(1).max(60), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).nullable().default(null),
  /** Calentamiento de competición por bloques (minutos). */
  warmupBlocks: z
    .array(z.object({ name: z.string().min(1).max(40), minutes: z.number().int().min(1).max(60) }))
    .min(1)
    .max(12)
    .default([
      { name: "Movilidad y activación", minutes: 10 },
      { name: "Carrera y técnica de carrera", minutes: 10 },
      { name: "Lanzamientos de calentamiento", minutes: 15 },
      { name: "Activación final y concentración", minutes: 5 },
    ]),
  /** VBT: velocidad mínima a la que sale la RM (m/s) y pérdida de velocidad para avisar (%). */
  vbtMvt: z.number().min(0.1).max(1).default(0.3),
  vbtLossMax: z.number().min(5).max(60).default(20),
  /** v3.21 · mi barra y mis discos (parejas de cada tamaño, en pasos de 0,25 kg). Sin valor de partida: `null` = sin configurar. */
  plates: z
    .object({
      barKg: z.number().min(0).max(50),
      plates: z.array(z.object({ kg: z.number().min(0.25).max(50).multipleOf(0.25), pairs: z.number().int().min(1).max(10) })).max(12),
    })
    .nullable()
    .default(null),
  /** v3.29 · cuerpo de la figura 3D; `null` = sin elegir (se usa el del perfil). */
  figureBody: z.enum(["male", "female"]).nullable().default(null),
  /** v3.21 · series de calentamiento por % de la carga de trabajo (punto de partida genérico y editable). */
  warmupSets: z
    .array(z.object({ pct: z.number().int().min(5).max(95), reps: z.number().int().min(1).max(20) }))
    .min(1)
    .max(6)
    .default([
      { pct: 40, reps: 5 },
      { pct: 60, reps: 3 },
      { pct: 80, reps: 2 },
    ]),
  /** v3.21 · pauta de series semanales por grupo muscular: objetivo y nivel (rango general) y rangos propios. `null` = no se compara. */
  weeklySets: z
    .object({
      goal: z.enum(["fuerza", "hipertrofia", "resistencia_muscular"]),
      level: z.enum(["principiante", "intermedio", "avanzado"]),
      own: z
        .partialRecord(z.enum(MUSCLES), z.object({ min: z.number().int().min(0).max(60), max: z.number().int().min(0).max(60) }).refine((r) => r.min <= r.max, { message: "El mínimo no puede ser mayor que el máximo" }))
        .default({}),
    })
    .nullable()
    .default(null),
  /** v1.6 · kg del día autorregulados: cuánto pueden alejarse del plan (%) como mucho. */
  autoregMaxPct: z.number().min(0).max(20).default(5),
  /** v1.6 · afinamiento antes de una competición A: días antes y % de series que se recortan. */
  taperDays: z.number().int().min(2).max(21).default(7),
  taperPct: z.number().int().min(10).max(60).default(30),
  /** v1.6 · semáforo del día: readiness por debajo de (ámbar / rojo), índice Hooper desde (ámbar / rojo), dolor desde (rojo) y fatiga de una zona desde (ámbar). */
  lightReadinessAmber: z.number().int().min(0).max(100).default(60),
  lightReadinessRed: z.number().int().min(0).max(100).default(40),
  lightHooperAmber: z.number().int().min(4).max(20).default(14),
  lightHooperRed: z.number().int().min(4).max(20).default(17),
  lightPainRed: z.number().int().min(1).max(10).default(6),
  lightZoneAmber: z.number().int().min(1).max(10).default(7),
  /** v1.6 · comida del día de competición (plantilla genérica editable). */
  compMeals: z.array(compMealSchema).max(10).default(DEFAULT_COMP_MEALS),
  /** v1.6 · plan de estudio: minutos al día como mucho, recorte en días de entreno, bloque y horas por examen (por defecto y por id). */
  studyDailyMin: z.number().int().min(30).max(720).default(180),
  studyTrainingCutMin: z.number().int().min(0).max(300).default(60),
  studyBlockMin: z.number().int().min(15).max(120).default(30),
  studyHoursPerExam: z.number().min(1).max(300).default(15),
  /** v3.2 K (V3-N03) · tope diario de tarjetas repasadas (0 = sin tope). Evita sesiones de repaso interminables. */
  flashcardDailyCap: z.number().int().min(0).max(500).default(0),
  /** v3.24 · FSRS: con qué probabilidad de recordarla vuelve cada tarjeta (más alto = más repasos). */
  flashcardRetention: z.number().min(0.8).max(0.95).default(0.9),
  /** v3.2 M (V3-N01) · meta del gasto adaptativo: mantener (por defecto), bajar o subir despacio. */
  energyGoal: z.enum(["maintain", "lose", "gain"]).default("maintain"),
  /**
   * Bloque NE · modelo de energía (basal + actividad + sesiones). Apagado por defecto: nada cambia hasta activarlo.
   * `neatFactor` = actividad diaria sin entreno (1,3 sedentaria · 1,45 normal · 1,6 activa); `calibration` solo cambia con «Aceptar».
   */
  energyModel: z
    .object({
      enabled: z.boolean().default(false),
      neatFactor: z.number().min(1.2).max(1.9).default(1.45),
      calibration: z.number().min(0.85).max(1.15).default(1),
      calibrationAcceptedAt: z.string().max(40).nullable().default(null),
      /** NE3 · desplazamientos: factor de actividad distinto por día de la semana o por fecha (bici o coche). No suman como sesión. */
      commute: z
        .object({
          bikeFactor: z.number().min(1.2).max(1.9).default(1.6),
          carFactor: z.number().min(1.2).max(1.9).default(1.3),
          byWeekday: z.partialRecord(z.enum(WEEKDAY_KEYS), z.enum(["bike", "car"])).default({}),
          byDate: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.enum(["bike", "car", "base"])).default({}),
        })
        .default({ bikeFactor: 1.6, carFactor: 1.3, byWeekday: {}, byDate: {} }),
    })
    .default({ enabled: false, neatFactor: 1.45, calibration: 1, calibrationAcceptedAt: null, commute: { bikeFactor: 1.6, carFactor: 1.3, byWeekday: {}, byDate: {} } }),
  /** NE3 · disponibilidad energética: objetivo por sexo (kcal/kg de masa libre de grasa) y umbral de «baja». Editables. */
  availability: z
    .object({
      targetMale: z.number().min(15).max(60).default(40),
      targetFemale: z.number().min(15).max(60).default(45),
      low: z.number().min(10).max(55).default(30),
    })
    .refine((v) => v.low < v.targetMale && v.low < v.targetFemale, { message: "El umbral de «baja» debe ser menor que los objetivos" })
    .default({ targetMale: 40, targetFemale: 45, low: 30 }),
  /** Bloque NE · cómo se fijan los macros: reglas actuales, % de las kcal del día o g/kg. */
  macroMode: z.enum(["rules", "percent", "gkg", "plan"]).default("rules"),
  macroPct: z
    .object({ proteinPct: z.number().int().min(0).max(100), carbsPct: z.number().int().min(0).max(100), fatPct: z.number().int().min(0).max(100) })
    .refine((v) => v.proteinPct + v.carbsPct + v.fatPct === 100, { message: "Los porcentajes deben sumar 100" })
    .default({ proteinPct: 20, carbsPct: 50, fatPct: 30 }),
  /** Bloque NE2 · plan por día de la semana (1 = lunes … 7 = domingo) y a quién va el resto de las kcal. Por defecto: mínimos y el resto a hidratos. */
  macroPlan: z
    .object({
      flex: z.enum(["carbs", "fat", "proportional", "none"]).default("carbs"),
      byWeekday: z.partialRecord(z.enum(WEEKDAY_KEYS), dayPlanSchema).default({}),
    })
    .default({ flex: "carbs", byWeekday: {} }),
  /** Bloque NE2 · «mis mínimos»: proteína y grasa en g/kg e hidratos en g/kg según el tipo de día. */
  macroFloors: z
    .object({
      proteinGKg: z.number().min(0.8).max(3).default(DEFAULT_FLOORS.proteinGKg),
      fatGKg: z.number().min(0.3).max(2).default(DEFAULT_FLOORS.fatGKg),
      carbsGKg: z.object({ rest: floorKind.default(DEFAULT_FLOORS.carbsGKg.rest), easy: floorKind.default(DEFAULT_FLOORS.carbsGKg.easy), strength: floorKind.default(DEFAULT_FLOORS.carbsGKg.strength), high: floorKind.default(DEFAULT_FLOORS.carbsGKg.high), long: floorKind.default(DEFAULT_FLOORS.carbsGKg.long) }).default(DEFAULT_FLOORS.carbsGKg),
    })
    .default(DEFAULT_FLOORS),
  macroGkg: z
    .object({
      proteinGKg: z.number().min(0.8).max(3),
      carbsGKg: z.object({ rest: z.number().min(0).max(12), easy: z.number().min(0).max(12), strength: z.number().min(0).max(12), high: z.number().min(0).max(12), long: z.number().min(0).max(12) }),
    })
    .default({ proteinGKg: 1.8, carbsGKg: { rest: 3, easy: 5, strength: 5, high: 7, long: 8 } }),
  examHours: z.record(z.string().max(40), z.number().min(0).max(300)).default({}),
  /** v1.6 · añadir clases y exámenes (solo la asignatura) al calendario .ics. */
  icsStudy: z.boolean().default(false),
  // v1.8
  /** Contar (solo en esta instalación) qué páginas usas, para decidir qué sobra. */
  usageStats: z.boolean().default(true),
  /** Módulos ocultos en la navegación y el panel. */
  hiddenModules: z.array(z.enum(["training", "recovery", "planning", "nutrition", "finance", "study"])).max(6).default([]),
  /**
   * v3.0 G (V3-D01) · Los 3 destinos de la barra inferior del móvil (además de Inicio y «Más»), en orden.
   * `null` = sugerida por el uso (`suggestBar`). Lo que no sea un destino disponible se ignora al pintarla.
   */
  mobileBar: z.array(z.string().regex(/^\/[a-z][a-z/-]*$/).max(40)).max(3).nullable().default(null),
  /** Tamaño de letra (%) y contraste alto. */
  fontScale: z.union([z.literal(100), z.literal(115), z.literal(130)]).default(100),
  highContrast: z.boolean().default(false),
  /** Horas sin notificaciones (salvo seguridad y «entreno sola»). */
  quietHours: z.object({ from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), to: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).nullable().default(null),
  /** Fondo de emergencia: meses de gasto que quieres cubrir. */
  emergencyMonths: z.number().int().min(1).max(24).default(3),
  /** Recordatorio del domingo para la revisión semanal. */
  weeklyReviewPush: z.boolean().default(true),
  /** Mapeo del CSV de VFC y sueño (se recuerda para la próxima importación). */
  hrvCsvMapping: z
    .object({
      delimiter: z.enum([";", ",", "\t"]),
      dateCol: z.number().int().min(0),
      dateFormat: z.enum(["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY", "DD-MM-YYYY"]),
      hrvCol: z.number().int().min(0).nullable(),
      rhrCol: z.number().int().min(0).nullable(),
      sleepCol: z.number().int().min(0).nullable(),
      sleepUnit: z.enum(["h", "min"]),
    })
    .nullable()
    .default(null),
  // --- v1.10 ---
  /** Objetivos diarios de micronutrientes (antiguos, un número); los que falten usan la referencia general (EFSA). NC4 usa `nutrientGoals`. */
  // --- v2.0 · tendencias de meses (umbrales de los avisos de la página Tendencias) ---
  /** Meses que se muestran en las tendencias. */
  trendMonths: z.number().int().min(3).max(12).default(6),
  /** Sueño: aviso si la media del mes reciente baja tantas horas respecto a la de los meses anteriores. */
  trendSleepDropH: z.number().min(0.1).max(3).default(0.5),
  /** VFC: aviso si la media del mes reciente cae este % respecto a los meses anteriores. */
  trendHrvDropPct: z.number().min(1).max(40).default(5),
  /** Carga: aviso si la carga semanal media (sRPE) sube este % respecto a los meses anteriores. */
  trendLoadRisePct: z.number().min(5).max(200).default(25),
  /** Molestias: aviso si los días con molestia por cada 30 días suben tantos respecto a los meses anteriores. */
  trendPainDaysRise: z.number().int().min(1).max(30).default(3),
  microTargets: z.partialRecord(z.enum(["ironMg", "calciumMg", "vitDUg", "b12Ug", "magnesiumMg", "sodiumMg", "potassiumMg"]), z.number().min(0).max(100_000)).default({}),
  // --- v3.4 NC4 · objetivos por nutriente (mín./máx.); las claves se sanean contra el catálogo en `nutrient-goals.ts` ---
  nutrientGoals: z
    .record(
      z.string().regex(/^[a-zA-Z0-9]{1,40}$/),
      z
        .object({ min: z.number().min(0).max(1_000_000).nullable().optional(), max: z.number().min(0).max(1_000_000).nullable().optional() })
        .refine((g) => g.min == null || g.max == null || g.min <= g.max, { message: "El mínimo no puede ser mayor que el máximo" }),
    )
    .refine((r) => Object.keys(r).length <= 80, { message: "Demasiados objetivos" })
    .default({}),
  // --- v3.4 NC5 · «Gráficos»: ids de paneles (se sanean contra el catálogo en `lib/charts/series.ts`, que prefs no importa) y rango ---
  chartSeries: z.array(z.string().regex(/^[a-zA-Z0-9:_-]{1,48}$/)).max(24).default(["macros", "weight", "sleep"]),
  chartRange: z.enum(["7", "30", "90", "180", "365"]).default("30"),
  // --- v3.5 NC10 · glucosa: unidad de lectura (se guarda siempre en mg/dL) y banda objetivo propia (sin valor por defecto: no hay umbral fijo) ---
  glucoseUnit: z.enum(["mgdl", "mmol"]).default("mgdl"),
  glucoseTarget: z.object({ lowMgdl: z.number().min(40).max(300), highMgdl: z.number().min(40).max(400) }).refine((t) => t.lowMgdl < t.highMgdl, { message: "El mínimo debe ser menor que el máximo" }).nullable().default(null),
});

export type Prefs = z.infer<typeof prefsSchema>;

/** Preferencias guardadas (o nada) → preferencias completas con valores por defecto. */
export function readPrefs(raw: unknown): Prefs {
  const r = prefsSchema.safeParse(raw ?? {});
  return r.success ? r.data : prefsSchema.parse({});
}

/** Actualización parcial validada. */
export const prefsUpdateSchema = prefsSchema.partial();

/**
 * Valida un cambio parcial y devuelve SOLO las claves que vienen en él.
 * Ojo: en zod 4, `.partial()` sigue aplicando los `.default()`, así que
 * `partial().parse({ a: 1 })` devuelve también el resto con su valor por
 * defecto y pisaría lo guardado.
 */
export function pickPatch<T extends Record<string, unknown>>(schema: { parse: (v: unknown) => T }, raw: unknown): Partial<T> {
  const parsed = schema.parse(raw ?? {});
  const keys = raw && typeof raw === "object" ? Object.keys(raw) : [];
  return Object.fromEntries(Object.entries(parsed).filter(([k]) => keys.includes(k))) as Partial<T>;
}
