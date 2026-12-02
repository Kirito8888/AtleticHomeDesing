import "server-only";

import { z } from "zod";

import { assertAiConsent } from "@/lib/ai/guard";
import { localJson } from "@/lib/ai/local-json";
import { NUTRIENT_KEYS, NUTRIENTS, sanitizeNutrients } from "@/lib/nutrition/nutrients";
import { normalizeLabel, type LabelRaw } from "@/lib/nutrition/label-normalize";

/** v3.4 NC3 · Foto de la etiqueta → borrador revisable (solo IA local; la foto no se guarda ni se registra). */
const num = z.number().finite().nullish();
export const labelSchema = z.object({
  name: z.string().max(120).nullish(),
  brand: z.string().max(80).nullish(),
  basis: z.enum(["100g", "serving"]),
  servingG: num,
  kcal: num,
  kJ: num,
  protein: num,
  carbs: num,
  fat: num,
  carbsIncludeFiber: z.boolean().nullish(),
  nutrients: z.record(z.string(), z.number().finite()).default({}),
});

const KEYS = NUTRIENT_KEYS.map((k) => `${k} (${NUTRIENTS[k].unit})`).join(", ");

const SYSTEM = `Lees la tabla nutricional de la foto de una etiqueta de alimento y la devuelves como JSON.
Reglas: copia SOLO lo que se ve; lo que no aparezca, omítelo (nunca pongas 0 por no verlo). «basis» = "100g" si la tabla da valores por 100 g o 100 ml;
"serving" si solo da por ración (entonces pon «servingG» con los gramos de la ración). kcal y kJ por separado (no conviertas tú).
«protein», «carbs», «fat» en gramos. «carbsIncludeFiber» = true solo si la etiqueta es de EE. UU. («Total Carbohydrate» incluye la fibra).
En «nutrients» solo estas claves, con su unidad: ${KEYS}. Sal en g; sodio en mg; vitaminas y minerales en la unidad indicada (mg o µg).
Nombre y marca solo si se leen en el envase.`;

/** La IA local lee la foto y se normaliza (ración → 100 g, kJ → kcal…). */
export async function labelToDraft(userId: string, image: { mime: "image/jpeg" | "image/png"; base64: string }) {
  await assertAiConsent(userId);
  const raw = await localJson(labelSchema, { system: SYSTEM, prompt: "Lee esta etiqueta nutricional.", images: [image], temperature: 0.1 });
  return normalizeLabel({ ...raw, nutrients: sanitizeNutrients(raw.nutrients) } satisfies LabelRaw);
}
