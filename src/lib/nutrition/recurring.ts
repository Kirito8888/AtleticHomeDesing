import { z } from "zod";

import { dateOnly, diffDays } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";
import { timeSchema } from "@/lib/nutrition/entry-time";

const mealTypeEnum = z.enum(["BREAKFAST", "MID_MORNING", "LUNCH", "SNACK", "DINNER", "PRE_WORKOUT", "POST_WORKOUT", "OTHER"]);

/**
 * v3.5 NC7 · Reglas recurrentes (puro). Un día se evalúa siempre como fecha de calendario de Madrid («AAAA-MM-DD»).
 * Una regla NO escribe nada: solo dice si ese día toca; el borrador cuenta cuando la usuaria lo anota.
 */
export type RecurringRule = {
  repeat: "DAILY" | "WEEKDAYS" | "EVERY_N";
  weekdays: number[];
  everyN: number | null;
  startDate: string;
  endDate: string | null;
};

export function occursOn(rule: RecurringRule, day: string): boolean {
  if (day < rule.startDate) return false;
  if (rule.endDate && day > rule.endDate) return false;
  if (rule.repeat === "DAILY") return true;
  if (rule.repeat === "WEEKDAYS") return rule.weekdays.includes(dateOnly(day).getUTCDay());
  const n = rule.everyN ?? 0;
  if (n < 2) return false;
  return diffDays(dateOnly(day), dateOnly(rule.startDate)) % n === 0;
}

const base = {
  mealType: mealTypeEnum,
  time: timeSchema.nullish(),
  repeat: z.enum(["DAILY", "WEEKDAYS", "EVERY_N"]),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  everyN: z.number().int().min(2).max(60).nullish(),
  startDate: isoDate,
  endDate: isoDate.nullish(),
};

export const recurringCreateSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("FOOD"), foodProductId: z.string().min(1), quantityG: z.number().positive().max(5000), ...base }),
    z.object({ kind: z.literal("MEAL"), mealTemplateId: z.string().min(1), ...base }),
    z.object({ kind: z.literal("RECIPE"), recipeId: z.string().min(1), servings: z.number().min(0.25).max(10).default(1), ...base }),
  ])
  .superRefine((v, ctx) => {
    if (v.repeat === "WEEKDAYS" && !v.weekdays.length) ctx.addIssue({ code: "custom", path: ["weekdays"], message: "Elige al menos un día" });
    if (v.repeat === "EVERY_N" && !v.everyN) ctx.addIssue({ code: "custom", path: ["everyN"], message: "Indica cada cuántos días" });
    if (v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "El fin no puede ser anterior al inicio" });
  });
export type RecurringCreate = z.infer<typeof recurringCreateSchema>;

export const recurringPatchSchema = z
  .object({ active: z.boolean(), endDate: isoDate.nullable(), time: timeSchema.nullable(), mealType: mealTypeEnum })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nada que cambiar" });

export const resolveSchema = z.object({ date: isoDate, action: z.enum(["log", "skip"]) });

const WD = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export function describeRule(r: RecurringRule): string {
  if (r.repeat === "DAILY") return "Cada día";
  if (r.repeat === "EVERY_N") return `Cada ${r.everyN} días`;
  return [...r.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WD[d]).join(", ");
}
