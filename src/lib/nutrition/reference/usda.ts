/**
 * v3.4 NC1B · USDA FoodData Central (CC0): Foundation Foods y SR Legacy, en CSV. Puro: recibe el texto de los ficheros.
 *
 * Cada nutriente se identifica por `id` **y** se comprueba su nombre y unidad en `nutrient.csv`; si no coinciden se
 * salta y se avisa (nunca se adivina). **Hidratos:** USDA da «por diferencia», que incluye la fibra; aquí se guardan
 * netos (`netCarbs(…, true)`, regla de NC1) y el total queda en `raw`. Sin fibra no se resta nada (y se anota en `raw`).
 */
import { parseCsv } from "@/lib/finance/bank-import";
import { netCarbs, NUTRIENTS, type NutrientKey, type NutrientMap } from "@/lib/nutrition/nutrients";

import { convertUnit, fillSodium, parseAmount, plausible, round3 } from "./common";
import type { ParseReport, ReferenceFood } from "./types";

type Target = NutrientKey | "kcal" | "protein" | "carbs" | "fat";
type Rule = { id: string; target: Target; name: RegExp; unit: string; rank: number };
const rule = (id: number, target: Target, name: RegExp, unit: string, rank = 0): Rule => ({ id: String(id), target, name, unit, rank });

const RULES: Rule[] = [
  rule(1008, "kcal", /^energy$/i, "kcal", 0),
  rule(2048, "kcal", /^energy \(atwater specific/i, "kcal", 1),
  rule(2047, "kcal", /^energy \(atwater general/i, "kcal", 2),
  rule(1003, "protein", /^protein$/i, "g"),
  rule(1004, "fat", /^total lipid/i, "g"),
  rule(1005, "carbs", /^carbohydrate, by difference/i, "g"),
  rule(1079, "fiber", /^fiber, total dietary/i, "g"),
  rule(2000, "sugars", /^sugars, total/i, "g", 0),
  rule(1063, "sugars", /^sugars, total/i, "g", 1),
  rule(1009, "starch", /^starch/i, "g"),
  rule(1258, "saturatedFat", /saturated/i, "g"),
  rule(1292, "monounsaturatedFat", /monounsaturated/i, "g"),
  rule(1293, "polyunsaturatedFat", /polyunsaturated/i, "g"),
  rule(1253, "cholesterol", /^cholesterol/i, "mg"),
  rule(1093, "sodium", /^sodium/i, "mg"),
  rule(1092, "potassium", /^potassium/i, "mg"),
  rule(1087, "calcium", /^calcium/i, "mg"),
  rule(1090, "magnesium", /^magnesium/i, "mg"),
  rule(1091, "phosphorus", /^phosphorus/i, "mg"),
  rule(1089, "iron", /^iron/i, "mg"),
  rule(1095, "zinc", /^zinc/i, "mg"),
  rule(1098, "copper", /^copper/i, "mg"),
  rule(1101, "manganese", /^manganese/i, "mg"),
  rule(1103, "selenium", /^selenium/i, "µg"),
  rule(1100, "iodine", /^iodine/i, "µg"),
  rule(1107, "betaCarotene", /^carotene, beta/i, "µg"),
  rule(1114, "vitaminD", /^vitamin d \(d2 \+ d3\)$/i, "µg"),
  rule(1109, "vitaminE", /^vitamin e \(alpha-tocopherol\)/i, "mg"),
  rule(1185, "vitaminK", /^vitamin k \(phylloquinone\)/i, "µg"),
  rule(1162, "vitaminC", /^vitamin c/i, "mg"),
  rule(1165, "thiamin", /^thiamin/i, "mg"),
  rule(1166, "riboflavin", /^riboflavin/i, "mg"),
  rule(1167, "niacin", /^niacin/i, "mg"),
  rule(1170, "pantothenicAcid", /^pantothenic acid/i, "mg"),
  rule(1175, "vitaminB6", /^vitamin b-6/i, "mg"),
  rule(1177, "folate", /^folate, total/i, "µg"),
  rule(1178, "vitaminB12", /^vitamin b-12$/i, "µg"),
  rule(1180, "choline", /^choline, total/i, "mg"),
  rule(1057, "caffeine", /^caffeine/i, "mg"),
];

const DATA_TYPES = new Set(["foundation_food", "sr_legacy_food"]);
const norm = (u: string) => u.trim().toLowerCase().replace(/[µμ]/g, "u");

function table(text: string): Array<Record<string, string>> {
  const rows = parseCsv(text, ",");
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

export interface UsdaFiles {
  food: string;
  nutrient: string;
  foodNutrient: string;
}

/** `version`: etiqueta de la edición, p. ej. «SR Legacy 2018-04» o «Foundation Foods 2025-04». */
export function parseUsda(files: UsdaFiles, version: string): ParseReport {
  const skipped: string[] = [];
  const defs = new Map(table(files.nutrient).map((n) => [n.id, n]));
  const ok = new Map<string, Rule>();
  for (const r of RULES) {
    const d = defs.get(r.id);
    if (!d) continue; // no está en esta edición: normal (p. ej. Foundation no trae todo)
    if (!r.name.test(d.name ?? "") || norm(d.unit_name ?? "") !== norm(r.unit)) {
      skipped.push(`nutriente ${r.id} «${d.name}» (${d.unit_name}): no es lo esperado para ${r.target}`);
      continue;
    }
    ok.set(r.id, r);
  }

  const foods = new Map<string, { name: string; best: Map<Target, { rank: number; value: number }> }>();
  for (const f of table(files.food)) {
    if (DATA_TYPES.has((f.data_type ?? "").trim()) && f.fdc_id && f.description) foods.set(f.fdc_id.trim(), { name: f.description.trim(), best: new Map() });
  }
  for (const fn of table(files.foodNutrient)) {
    const food = foods.get((fn.fdc_id ?? "").trim());
    const r = ok.get((fn.nutrient_id ?? "").trim());
    if (!food || !r) continue;
    const v = parseAmount((fn.amount ?? "").trim());
    if (v == null) continue;
    const prev = food.best.get(r.target);
    if (!prev || r.rank < prev.rank) food.best.set(r.target, { rank: r.rank, value: v });
  }

  const out: ReferenceFood[] = [];
  for (const [ref, f] of foods) {
    const nutrients: NutrientMap = {};
    const macro: Partial<Record<"kcal" | "protein" | "carbs" | "fat", number>> = {};
    for (const [target, { value }] of f.best) {
      if (target === "kcal" || target === "protein" || target === "carbs" || target === "fat") {
        macro[target] = value;
        continue;
      }
      const unit = RULES.find((x) => x.target === target)!.unit;
      const converted = convertUnit(value, unit, NUTRIENTS[target].unit);
      if (converted != null && plausible(target, converted)) nutrients[target] = converted;
    }
    fillSodium(nutrients);
    const raw: Record<string, unknown> = {};
    let carbs = macro.carbs ?? null;
    if (carbs != null) {
      raw.carbsByDifferenceG = carbs;
      raw.carbsNet = nutrients.fiber != null;
      carbs = round3(netCarbs(carbs, nutrients.fiber, true));
    }
    if (Object.keys(nutrients).length === 0 && macro.kcal == null) continue;
    out.push({ source: "usda", sourceRef: ref, sourceVersion: version, name: f.name, kcal: macro.kcal ?? null, proteinG: macro.protein ?? null, carbsG: carbs, fatG: macro.fat ?? null, nutrients, raw });
  }
  return { foods: out, skipped };
}
