/**
 * v3.4 NC1B · ANSES-CIQUAL (Licence Ouverte / Etalab 2.0). Lee los XML oficiales (`alim_*.xml`, `const_*.xml`,
 * `compo_*.xml`) y los mapea al catálogo de NC1. Puro: recibe el texto de los ficheros.
 *
 * El mapeo va por el **nombre inglés del constituyente y su unidad** («Vitamin D (µg/100 g)»), no solo por el código:
 * si el nombre o la unidad no son los esperados, el constituyente se salta y se avisa. Nunca se adivina.
 * `teneur`: «12,5» → número; «traces» → 0 (hay, en cantidad despreciable); «< x», «-» o vacío → sin datos.
 */
import { XMLParser } from "fast-xml-parser";

import { NUTRIENTS, type NutrientKey, type NutrientMap } from "@/lib/nutrition/nutrients";

import { convertUnit, fillSodium, parseAmount, plausible } from "./common";
import type { ParseReport, ReferenceFood } from "./types";

type Target = NutrientKey | "kcal" | "protein" | "carbs" | "fat";
type Rule = { target: Target; name: RegExp; unit: string; rank: number };

const rule = (target: Target, name: RegExp, unit: string, rank = 0): Rule => ({ target, name, unit, rank });

const RULES: Rule[] = [
  rule("kcal", /^energy, regulation eu no 1169\/2011$/, "kcal", 0),
  rule("kcal", /^energy, n x jones'? factor, with fibres$/, "kcal", 1),
  rule("protein", /^protein$/, "g", 0),
  rule("protein", /^protein, crude, n x 6\.25$/, "g", 1),
  rule("carbs", /^carbohydrate$/, "g"),
  rule("fat", /^fat$/, "g"),
  rule("fiber", /^fibres$/, "g"),
  rule("sugars", /^sugars$/, "g"),
  rule("starch", /^starch$/, "g"),
  rule("polyols", /^polyols$/, "g"),
  rule("saturatedFat", /^fa saturated$/, "g"),
  rule("monounsaturatedFat", /^fa mono$/, "g"),
  rule("polyunsaturatedFat", /^fa poly$/, "g"),
  rule("cholesterol", /^cholesterol$/, "mg"),
  rule("salt", /^salt$/, "g"),
  rule("sodium", /^sodium$/, "mg"),
  rule("potassium", /^potassium$/, "mg"),
  rule("calcium", /^calcium$/, "mg"),
  rule("magnesium", /^magnesium$/, "mg"),
  rule("phosphorus", /^phosphorus$/, "mg"),
  rule("iron", /^iron$/, "mg"),
  rule("zinc", /^zinc$/, "mg"),
  rule("copper", /^copper$/, "mg"),
  rule("manganese", /^manganese$/, "mg"),
  rule("selenium", /^selenium$/, "µg"),
  rule("iodine", /^iodine$/, "µg"),
  rule("betaCarotene", /^beta-carotene$/, "µg"),
  rule("vitaminD", /^vitamin d$/, "µg"),
  rule("vitaminE", /^vitamin e$/, "mg"),
  rule("vitaminK", /^vitamin k1$/, "µg"),
  rule("vitaminC", /^vitamin c$/, "mg"),
  rule("thiamin", /^vitamin b1 or thiamin$/, "mg"),
  rule("riboflavin", /^vitamin b2 or riboflavin$/, "mg"),
  rule("niacin", /^vitamin b3 or niacin$/, "mg"),
  rule("pantothenicAcid", /^vitamin b5 or pantothenic acid$/, "mg"),
  rule("vitaminB6", /^vitamin b6$/, "mg"),
  rule("folate", /^vitamin b9 or (total )?folates?$/, "µg"),
  rule("vitaminB12", /^vitamin b12$/, "µg"),
];

const xml = new XMLParser({ parseTagValue: false, parseAttributeValue: false, trimValues: true, ignoreAttributes: true });

/** Los ficheros oficiales vienen en UTF-8 o Windows-1252 según la edición: se prueba UTF-8 estricto y, si falla, 1252. */
export function decodeXml(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function rowsOf(text: string, tag: string): Array<Record<string, unknown>> {
  const doc = xml.parse(text) as Record<string, unknown>;
  const root = (doc.TABLE ?? Object.values(doc).find((v) => v && typeof v === "object")) as Record<string, unknown> | undefined;
  const list = root?.[tag];
  return (Array.isArray(list) ? list : list ? [list] : []) as Array<Record<string, unknown>>;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** «Vitamin D (µg/100 g)» → { base: «vitamin d», unit: «µg» }; null si no lleva «(<unidad>/100 g)». */
export function splitConstName(name: string): { base: string; unit: string } | null {
  const m = name.match(/^(.*?)\s*\(([^()]*?)\s*\/\s*100\s*g\)\s*$/i);
  return m ? { base: m[1].trim().toLowerCase(), unit: m[2].trim() } : null;
}

export interface CiqualFiles {
  alim: string;
  constants: string;
  compo: string;
}

/** `version`: año de la edición (p. ej. «2020»), sale del nombre del fichero. */
export function parseCiqual(files: CiqualFiles, version: string): ParseReport {
  const skipped: string[] = [];
  // const_code → regla que le toca (mejor rango por objetivo se resuelve después, por alimento)
  const byConst = new Map<string, Rule>();
  const matched = new Set<Rule>();
  for (const c of rowsOf(files.constants, "CONST")) {
    const code = str(c.const_code);
    const name = str(c.const_nom_eng);
    const split = splitConstName(name);
    if (!code || !split) continue;
    const r = RULES.find((x) => x.name.test(split.base));
    if (!r) continue;
    if (convertUnitCheck(split.unit, r.unit)) {
      skipped.push(`${name}: unidad «${split.unit}», se esperaba «${r.unit}»`);
      continue;
    }
    byConst.set(code, r);
    matched.add(r);
  }
  for (const r of RULES) if (!matched.has(r)) skipped.push(`sin constituyente para ${r.target} (${r.name.source})`);

  const foods = new Map<string, { name: string; best: Map<Target, { rank: number; value: number }> }>();
  for (const a of rowsOf(files.alim, "ALIM")) {
    const code = str(a.alim_code);
    const name = str(a.alim_nom_eng) || str(a.alim_nom_fr);
    if (code && name) foods.set(code, { name, best: new Map() });
  }
  for (const c of rowsOf(files.compo, "COMPO")) {
    const f = foods.get(str(c.alim_code));
    const r = byConst.get(str(c.const_code));
    if (!f || !r) continue;
    const t = str(c.teneur).toLowerCase();
    const v = t === "traces" || t === "trace" ? 0 : parseAmount(t);
    if (v == null) continue;
    const prev = f.best.get(r.target);
    if (!prev || r.rank < prev.rank) f.best.set(r.target, { rank: r.rank, value: v });
  }

  const out: ReferenceFood[] = [];
  for (const [code, f] of foods) {
    const nutrients: NutrientMap = {};
    const macro: Partial<Record<"kcal" | "protein" | "carbs" | "fat", number>> = {};
    for (const [target, { value }] of f.best) {
      if (target === "kcal" || target === "protein" || target === "carbs" || target === "fat") {
        macro[target] = value;
        continue;
      }
      const converted = convertUnit(value, RULES.find((x) => x.target === target)!.unit, NUTRIENTS[target].unit);
      if (converted != null && plausible(target, converted)) nutrients[target] = converted;
    }
    fillSodium(nutrients);
    if (Object.keys(nutrients).length === 0 && macro.kcal == null) continue;
    out.push({
      source: "ciqual",
      sourceRef: code,
      sourceVersion: version,
      name: f.name,
      kcal: macro.kcal ?? null,
      proteinG: macro.protein ?? null,
      carbsG: macro.carbs ?? null,
      fatG: macro.fat ?? null,
      nutrients,
      raw: {},
    });
  }
  return { foods: out, skipped };
}

/** true si la unidad de la fuente NO es la esperada (kcal se compara tal cual; las masas, por su equivalencia). */
function convertUnitCheck(actual: string, expected: string): boolean {
  const norm = (u: string) => u.toLowerCase().replace(/[µμ]/g, "u");
  return norm(actual) !== norm(expected);
}
