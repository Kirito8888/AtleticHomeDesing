import { z } from "zod";

import { isoDate } from "@/lib/date-schema";

const MAX = 1_000_000_000;
export const savingsGoalSchema = z.object({
  name: z.string().trim().min(1).max(80),
  targetCents: z.number().int().positive().max(MAX),
  dueOn: isoDate,
  /** Lo que ya tenías ahorrado al crearla (primer apunte). */
  savedCents: z.number().int().min(0).max(MAX).default(0),
});
export const savingsPatchSchema = z.object({ name: savingsGoalSchema.shape.name, targetCents: savingsGoalSchema.shape.targetCents, dueOn: isoDate }).partial();
/** Negativo = retirada. */
export const savingsEntrySchema = z.object({ amountCents: z.number().int().min(-MAX).max(MAX).refine((n) => n !== 0, "Pon un importe"), date: isoDate });
