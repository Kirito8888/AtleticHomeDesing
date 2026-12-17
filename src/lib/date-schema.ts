import { z } from "zod";

/**
 * Fecha «AAAA-MM-DD» validada (servidor). AT13: separada de `dates.ts` para que las funciones de fechas que usan los
 * componentes de cliente no metan zod (~110 KB) en el JS de cada página.
 */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha YYYY-MM-DD")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Fecha inválida");
