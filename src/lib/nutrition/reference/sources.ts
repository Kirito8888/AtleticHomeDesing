/**
 * v3.4 NC1B · Fuentes de laboratorio (CIQUAL y USDA FoodData Central). Módulo puro (cliente y servidor).
 * La insignia «datos de laboratorio» solo es para estas dos fuentes: OFF, propios y recetas nunca la llevan.
 */
export const LAB_SOURCES = ["ciqual", "usda"] as const;
export type LabSource = (typeof LAB_SOURCES)[number];

export const LAB_BADGE = "Datos de laboratorio";

export const isLabSource = (source: string | null | undefined): source is LabSource => source === "ciqual" || source === "usda";

/** Estado del nombre en español: original (tal como viene), borrador de la IA local o revisado por la administradora. */
export type NameStatus = "original" | "draft" | "reviewed";

/** «Fuente: ANSES-CIQUAL 2020» / «Fuente: USDA FoodData Central (SR Legacy 2018-04)»; null si no es de laboratorio. */
export function attribution(source: string | null | undefined, version?: string | null): string | null {
  if (source === "ciqual") return `Fuente: ANSES-CIQUAL${version ? ` ${version}` : ""}`;
  if (source === "usda") return `Fuente: USDA FoodData Central${version ? ` (${version})` : ""}`;
  return null;
}

export const ATTRIBUTION_NOTES = {
  ciqual: "Table de composition nutritionnelle des aliments Ciqual, ANSES. Licence Ouverte / Etalab 2.0.",
  usda: "U.S. Department of Agriculture, Agricultural Research Service. FoodData Central (Foundation Foods y SR Legacy). Dominio público, CC0 1.0.",
} as const;
