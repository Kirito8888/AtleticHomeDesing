import { z } from "zod";

import { isoDate } from "@/lib/date-schema";

export const MAX_RUN_UPS = 40;
export const MAX_CHECKS = 500;

const mark = z.object({ label: z.string().trim().min(1).max(40), distanceM: z.number().min(0).max(100) }).strict();

export const runUpSchema = z
  .object({
    event: z.enum(["JAVELIN", "LONG_JUMP", "TRIPLE_JUMP", "HIGH_JUMP", "POLE_VAULT"]),
    name: z.string().trim().min(1).max(60),
    steps: z.number().int().min(0).max(60).nullish(),
    marks: z.array(mark).min(1).max(12),
    note: z.string().trim().max(300).nullish(),
  })
  .strict();

export const runUpCheckSchema = z
  .object({
    date: isoDate,
    distanceM: z.number().min(0).max(100),
    windMs: z.number().min(-20).max(20).nullish(),
    offsetCm: z.number().int().min(-200).max(500).nullish(),
    place: z.string().trim().max(60).nullish(),
    note: z.string().trim().max(200).nullish(),
  })
  .strict();
