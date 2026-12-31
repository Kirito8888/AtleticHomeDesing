import { z } from "zod";

import { manualCardSchema } from "@/lib/study/coursework";

import { clozeNumbers } from "./cloze";
import { MASK_LIMITS } from "./masks";

const extra = z.string().trim().max(1000).nullish();
const frac = z.number().min(0).max(1);
const mask = z.object({ ord: z.number().int().min(1).max(200), x: frac, y: frac, w: frac.min(MASK_LIMITS.minSide), h: frac.min(MASK_LIMITS.minSide), label: z.string().trim().max(MASK_LIMITS.label).optional() });

const text = z
  .string()
  .trim()
  .max(2000)
  .refine((t) => clozeNumbers(t).length > 0, "Tapa al menos una palabra")
  .refine((t) => clozeNumbers(t).length <= 40, "Demasiados huecos en una sola frase (máx. 40)");
export const masksSchema = z.array(mask).min(1, "Tapa al menos una zona").max(MASK_LIMITS.max);

export const clozeNoteSchema = z.object({ deck: manualCardSchema.shape.deck, text, extra });
/** Lo que acompaña a la imagen en el formulario (campo `data`). */
export const imageNoteSchema = z.object({ deck: manualCardSchema.shape.deck, title: z.string().trim().max(200).default(""), extra, masks: masksSchema, hideAll: z.boolean().default(true) });
export const notePatchSchema = z.object({ text: z.string().trim().max(2000).optional(), extra, masks: masksSchema.optional(), hideAll: z.boolean().optional() });
