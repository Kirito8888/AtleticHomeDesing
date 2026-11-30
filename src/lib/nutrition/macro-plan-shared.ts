/**
 * Bloque NE2 · lo mínimo del plan de macros que comparten las preferencias (`lib/rules/prefs.ts`, legibles también
 * desde `lib/ai/**`) y el cálculo (`energy-plan.ts`, solo para la dueña). **Sin pesos, sin kcal de nadie: solo
 * tipos y valores de partida genéricos.** Si algo aquí empieza a usar datos de la usuaria, va a `energy-plan.ts`.
 */
export type SessionKindKey = "long" | "high" | "strength" | "easy" | "rest";
export type Floors = { proteinGKg: number; fatGKg: number; carbsGKg: Record<SessionKindKey, number> };
/** Mínimos de partida (consenso de nutrición deportiva): editables en «Mis mínimos». */
export const DEFAULT_FLOORS: Floors = { proteinGKg: 1.6, fatGKg: 0.8, carbsGKg: { rest: 3, easy: 5, strength: 4, high: 6, long: 7 } };

export type MacroUnit = "min" | "g" | "gkg" | "kcal" | "pct";
export type MacroSpec = { unit: MacroUnit; value: number };
export type KcalSpec = { mode: "auto" } | { mode: "fixed"; value: number };
/** `flex` propio del día (sobreescribe el general): quién absorbe el resto de las kcal; `none` = los tres fijos y las kcal salen de su suma. */
export type DayFlex = "carbs" | "fat" | "proportional" | "none";
export type DayPlan = { kcal: KcalSpec; protein: MacroSpec; carbs: MacroSpec; fat: MacroSpec; flex?: DayFlex };

export const isDayPlan = (x: unknown): x is DayPlan => typeof x === "object" && x !== null && typeof (x as DayPlan).kcal === "object" && (x as DayPlan).kcal !== null && "protein" in x;
