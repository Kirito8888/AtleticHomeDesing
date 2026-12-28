import { z } from "zod";

import { MAX_POINTS, MAX_SHAPES, type Measure } from "@/lib/training/throw-video-measure";

/** v3.18 V3 · Lo que se guarda de una medida: solo marcas, nunca resultados. Todo acotado: va en una columna JSON. */
const rel = z.number().min(0).max(1);
const second = z.number().min(0).max(3600);
const pt = z.object({ x: rel, y: rel }).strict();
const timed = z.object({ t: second, x: rel, y: rel }).strict();
const segment = z.object({ t: second, a: pt, b: pt }).strict();

export const measureSchema: z.ZodType<Measure> = z
  .object({
    v: z.literal(1),
    w: z.number().int().min(16).max(8192),
    h: z.number().int().min(16).max(8192),
    shapes: z
      .array(z.union([z.object({ kind: z.literal("line"), t: second, pts: z.array(pt).length(2) }).strict(), z.object({ kind: z.literal("angle"), t: second, pts: z.array(pt).length(3) }).strict()]))
      .max(MAX_SHAPES),
    horizon: segment.nullable(),
    scale: segment.extend({ lengthM: z.number().min(0.05).max(100) }).strict().nullable(),
    points: z
      .array(timed)
      .max(MAX_POINTS)
      .refine((ps) => new Set(ps.map((p) => p.t)).size === ps.length, "Solo un punto del implemento por fotograma"),
    repeat: segment.extend({ of: z.enum(["point", "shape"]) }).strict().nullable(),
    fixed: z.object({ a: timed, b: timed }).strict().nullable(),
    javelin: segment.nullable(),
  })
  .strict();

/** El último segundo marcado (para comprobar que cae dentro del vídeo). */
export function lastSecond(m: Measure): number {
  return Math.max(0, ...[...m.shapes, ...m.points, m.horizon, m.scale, m.repeat, m.javelin, m.fixed?.a, m.fixed?.b].flatMap((x) => (x ? [x.t] : [])));
}

/** Lo guardado con otra forma (o corrupto) no se enseña ni rompe la página: `null`. */
export const readMeasure = (raw: unknown): Measure | null => measureSchema.safeParse(raw).data ?? null;
