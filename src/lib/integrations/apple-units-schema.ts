import { z } from "zod";

import { convertQuantity, type Kind } from "./apple-units";

// AT13: el preprocesador zod va aparte para que `apple-units.ts` (lo usa la importación de `export.xml` en el navegador) no meta zod en el cliente.

/** Preprocesador zod: número o texto con unidad → número canónico; vacío → undefined. */
export function quantity(kind: Kind, min: number, max: number) {
  return z
    .unknown()
    .transform((v, ctx) => {
      const r = convertQuantity(v, kind);
      if (typeof r === "string") {
        ctx.addIssue({ code: "custom", message: r });
        return z.NEVER;
      }
      return r;
    })
    .pipe(z.number().finite().min(min).max(max).nullish())
    .optional();
}
