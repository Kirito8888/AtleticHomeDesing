/**
 * Bloque NC8 · plantillas genéricas de dieta. **Puras, sin IA, sin datos de nadie y sin marcas.** Rellenan el
 * `macroPlan` como **borrador**: nada se guarda hasta «Aceptar». Son valores fijos de partida (no umbrales
 * personales); lo que no se cubre queda avisado por `resolveDayPlan` (que avisa y deja, nunca recorta).
 */
import { DEFAULT_FLOORS, type DayPlan, type Floors, resolveDayPlan } from "./energy-plan";
import type { SessionKind } from "./macro-rules";

export type DietId = "low-carb" | "keto" | "mediterranean" | "high-protein" | "vegetarian";
export type DietTemplate = {
  id: DietId;
  name: string;
  summary: string;
  /** Aviso fijo que se enseña siempre con el borrador. */
  note: string;
  /** Falsa = no se ofrece a menores de 18 ni sin fecha de nacimiento (el servidor lo hace cumplir). */
  minorAllowed: boolean;
  flex: "carbs" | "fat";
  day: DayPlan;
};

const auto = { mode: "auto" } as const;

export const DIET_TEMPLATES: DietTemplate[] = [
  {
    id: "low-carb",
    name: "Baja en hidratos",
    summary: "Proteína 1,8 g/kg, hidratos el 25 % de las kcal y la grasa absorbe el resto.",
    note: "Si entrenas fuerte o largo, mira el aviso de tus mínimos de hidratos: la app avisa pero no recorta.",
    minorAllowed: true,
    flex: "fat",
    day: { kcal: auto, protein: { unit: "gkg", value: 1.8 }, carbs: { unit: "pct", value: 25 }, fat: { unit: "min", value: 0 }, flex: "fat" },
  },
  {
    id: "keto",
    name: "Cetogénica",
    summary: "Hidratos fijos en 30 g, proteína 1,6 g/kg y la grasa aporta el resto de las kcal.",
    note: "Es una dieta restrictiva: no es para menores de 18 años ni para deporte de alta intensidad sin supervisión. Habla con un profesional sanitario antes de mantenerla.",
    minorAllowed: false,
    flex: "fat",
    day: { kcal: auto, protein: { unit: "gkg", value: 1.6 }, carbs: { unit: "g", value: 30 }, fat: { unit: "min", value: 0 }, flex: "fat" },
  },
  {
    id: "mediterranean",
    name: "Mediterránea",
    summary: "Proteína 1,6 g/kg, grasa el 35 % de las kcal (sobre todo insaturada) y los hidratos ocupan el resto.",
    note: "El reparto es orientativo: el patrón mediterráneo también es verdura, legumbre, pescado y aceite de oliva, algo que los macros no miden.",
    minorAllowed: true,
    flex: "carbs",
    day: { kcal: auto, protein: { unit: "gkg", value: 1.6 }, carbs: { unit: "min", value: 0 }, fat: { unit: "pct", value: 35 }, flex: "carbs" },
  },
  {
    id: "high-protein",
    name: "Alta en proteína",
    summary: "Proteína 2,2 g/kg, grasa en tu mínimo y los hidratos ocupan el resto.",
    note: "Con enfermedad renal o hepática, consulta antes con un profesional sanitario.",
    minorAllowed: true,
    flex: "carbs",
    day: { kcal: auto, protein: { unit: "gkg", value: 2.2 }, carbs: { unit: "min", value: 0 }, fat: { unit: "min", value: 0 }, flex: "carbs" },
  },
  {
    id: "vegetarian",
    name: "Vegetariana",
    summary: "Proteína 1,8 g/kg (la vegetal se digiere algo peor), grasa el 30 % y los hidratos ocupan el resto.",
    note: "Vigila la vitamina B12, el hierro, el calcio y los omega-3: mira «Puntuaciones» para ver cómo vas.",
    minorAllowed: true,
    flex: "carbs",
    day: { kcal: auto, protein: { unit: "gkg", value: 1.8 }, carbs: { unit: "min", value: 0 }, fat: { unit: "pct", value: 30 }, flex: "carbs" },
  },
];

export const isDietId = (x: unknown): x is DietId => DIET_TEMPLATES.some((t) => t.id === x);
export const dietTemplate = (id: DietId): DietTemplate => DIET_TEMPLATES.find((t) => t.id === id)!;

/** `macroPlan` resultante: los 7 días iguales (1 = lunes … 7 = domingo). */
export function templatePlan(id: DietId): { flex: "carbs" | "fat"; byWeekday: Record<string, DayPlan> } {
  const t = dietTemplate(id);
  return { flex: t.flex, byWeekday: Object.fromEntries(["1", "2", "3", "4", "5", "6", "7"].map((k) => [k, structuredClone(t.day)])) };
}

export const DIET_MINOR_TEXT = "Esta plantilla no se ofrece antes de los 18 años. Si quieres cambiar tu alimentación, hazlo con un profesional sanitario.";
export const DIET_NO_BIRTH_TEXT = "Para ofrecerte esta plantilla necesitamos tu fecha de nacimiento (Ajustes → Perfil): no se ofrece a menores de 18 años.";

export type DietPreview = { kind: SessionKind; label: string; result: ReturnType<typeof resolveDayPlan> };
const PREVIEW_KINDS: Array<[SessionKind, string]> = [["rest", "Día de descanso"], ["long", "Día de entreno largo"]];

/** Borrador que se enseña antes de aceptar: dos días tipo resueltos con tus kcal, tu peso y tus mínimos. */
export function templateDraft(i: { id: DietId; autoKcal: number | null; weightKg: number | null; floors?: Floors }): DietPreview[] {
  const t = dietTemplate(i.id);
  return PREVIEW_KINDS.map(([kind, label]) => ({
    kind,
    label,
    result: resolveDayPlan({ plan: t.day, autoKcal: i.autoKcal, weightKg: i.weightKg, kind, floors: i.floors ?? DEFAULT_FLOORS, flex: t.flex }),
  }));
}
