import { z } from "zod";

import { isoDate } from "@/lib/date-schema";
import { TECHNICAL_EVENT_LABEL } from "@/lib/format";

/** v3.12 E6 · Cuerpos de las rutas de seguimiento de una ficha. `strict`: un campo de salud (dolor, molestias, peso…) se rechaza. */
export const sessionOutcomeSchema = z
  .object({
    status: z.enum(["PLANNED", "COMPLETED", "SKIPPED"]).optional(),
    rpe: z.number().min(1).max(10).nullable().optional(),
    durationMin: z.number().int().min(1).max(600).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Nada que cambiar" });
export type SessionOutcome = z.infer<typeof sessionOutcomeSchema>;

const EVENTS = Object.keys(TECHNICAL_EVENT_LABEL) as [string, ...string[]];
const common = { value: z.number().positive(), date: isoDate, competition: z.boolean().default(false) };

export const markSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("TECHNICAL_MARK"), event: z.enum(EVENTS), implementWeightG: z.number().int().min(50).max(20_000).nullable().optional(), ...common, value: common.value.max(120) }).strict(),
  z.object({ kind: z.literal("TRACK_TIME"), distanceM: z.number().positive().max(100_000), ...common, value: common.value.max(86_400) }).strict(),
]);
export type MarkInput = z.infer<typeof markSchema>;
