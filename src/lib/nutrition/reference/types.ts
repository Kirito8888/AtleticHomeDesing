import type { NutrientMap } from "@/lib/nutrition/nutrients";
import type { LabSource } from "./sources";

/** Un alimento de referencia ya mapeado al catálogo de NC1 (por 100 g). Sin dueña ni código de barras. */
export interface ReferenceFood {
  source: LabSource;
  sourceRef: string;
  sourceVersion: string;
  /** Nombre tal como viene en la fuente (inglés en USDA; francés/inglés en CIQUAL: se guarda el inglés si existe). */
  name: string;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  nutrients: NutrientMap;
  /** Datos de origen que no encajan en el catálogo (p. ej. hidratos totales de USDA). */
  raw: Record<string, unknown>;
}

export interface ParseReport {
  foods: ReferenceFood[];
  /** Constituyentes del fichero que no se han mapeado o cuya unidad no coincide con lo esperado (nunca se adivina). */
  skipped: string[];
}
