// v3.4 NC1B · Importa en bloque los ficheros oficiales de ANSES-CIQUAL (Etalab 2.0) y USDA FoodData Central
// (Foundation + SR Legacy, CC0) como `FoodProduct` con source = ciqual | usda, sin dueña ni código de barras.
//   npm run ref:import -- --dry-run                       (informe de mapeo, sin escribir; úsalo la primera vez)
//   npm run ref:import                                    (descarga y guarda las tres fuentes)
//   npm run ref:import -- --source usda
//   npm run ref:import -- --ciqual <zip|carpeta|https://…> --usda-foundation <…> --usda-sr <…>   («-» salta esa edición)
// Idempotente: se puede repetir (actualiza lo que cambie y respeta nombres en español ya revisados). Nunca borra ni toca OFF
// ni alimentos propios. Sin coste ni claves. Los datos no se guardan en el repo: se descargan al ejecutar.
// Las URL por defecto se pueden cambiar con CIQUAL_URL, USDA_FOUNDATION_URL y USDA_SR_URL si la fuente las mueve.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { config } from "dotenv";
import { unzipSync } from "fflate";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../../src/generated/prisma/client";
import { decodeXml, parseCiqual } from "../../src/lib/nutrition/reference/ciqual";
import { upsertReferenceFoods } from "../../src/lib/nutrition/reference/store";
import type { ParseReport } from "../../src/lib/nutrition/reference/types";
import { parseUsda } from "../../src/lib/nutrition/reference/usda";

config({ path: [".env.local", ".env"], quiet: true });

const DEFAULTS = {
  ciqual: process.env.CIQUAL_URL ?? "https://ciqual.anses.fr/cms/sites/default/files/inline-files/Table_Ciqual_XML.zip",
  usdaFoundation: process.env.USDA_FOUNDATION_URL ?? "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2025-04-24.zip",
  usdaSr: process.env.USDA_SR_URL ?? "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip",
};
const MAX_BYTES = 400 * 1024 * 1024;

const args = process.argv.slice(2);
const flag = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const only = flag("source") ?? "all";
if (!["all", "ciqual", "usda"].includes(only)) {
  console.error("--source debe ser ciqual, usda o all");
  process.exit(2);
}

type Files = Map<string, Uint8Array>;

/** Zip (local o https) o carpeta → ficheros por nombre base en minúsculas. */
async function load(where: string): Promise<{ files: Files; label: string }> {
  const files: Files = new Map();
  if (/^https?:\/\//i.test(where)) {
    if (!/^https:\/\//i.test(where)) throw new Error("solo se descarga por https");
    const res = await fetch(where, { redirect: "follow", signal: AbortSignal.timeout(10 * 60_000) });
    if (!res.ok) throw new Error(`descarga de ${new URL(where).host} fallida (HTTP ${res.status}). Descarga el fichero a mano y pásalo como ruta, o cambia la URL con la variable de entorno`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("fichero demasiado grande");
    console.log(`  descargado ${new URL(where).host}${new URL(where).pathname.split("/").pop() ? "/" + new URL(where).pathname.split("/").pop() : ""}: ${(buf.length / 1e6).toFixed(1)} MB, sha256 ${createHash("sha256").update(buf).digest("hex").slice(0, 16)}…`);
    return { files: unzip(buf), label: path.basename(new URL(where).pathname) };
  }
  if (statSync(where).isDirectory()) {
    for (const f of readdirSync(where)) files.set(f.toLowerCase(), readFileSync(path.join(where, f)));
    return { files, label: path.basename(where) };
  }
  return { files: unzip(readFileSync(where)), label: path.basename(where) };
}

function unzip(buf: Uint8Array): Files {
  const out: Files = new Map();
  const wanted = /(^|\/)(alim_[^/]*\.xml|const_[^/]*\.xml|compo_[^/]*\.xml|food\.csv|nutrient\.csv|food_nutrient\.csv)$/i;
  const z = unzipSync(buf, { filter: (f) => wanted.test(f.name) });
  for (const [name, data] of Object.entries(z)) out.set(path.basename(name).toLowerCase(), data);
  return out;
}

const pick = (files: Files, re: RegExp, what: string) => {
  const hit = [...files].find(([n]) => re.test(n));
  if (!hit) throw new Error(`falta ${what} en el fichero`);
  return hit;
};
const text = (b: Uint8Array) => new TextDecoder("utf-8").decode(b);

async function ciqual(): Promise<ParseReport> {
  const { files } = await load(flag("ciqual") ?? DEFAULTS.ciqual);
  const [alimName, alim] = pick(files, /^alim_(?!grp_).*\.xml$/, "alim_*.xml");
  const [, constants] = pick(files, /^const_.*\.xml$/, "const_*.xml");
  const [, compo] = pick(files, /^compo_.*\.xml$/, "compo_*.xml");
  const year = alimName.match(/(20\d{2})/)?.[1] ?? "";
  return parseCiqual({ alim: decodeXml(alim), constants: decodeXml(constants), compo: decodeXml(compo) }, year);
}

async function usda(where: string, fallback: string): Promise<ParseReport> {
  const { files, label } = await load(where);
  const [, food] = pick(files, /^food\.csv$/, "food.csv");
  const [, nutrient] = pick(files, /^nutrient\.csv$/, "nutrient.csv");
  const [, foodNutrient] = pick(files, /^food_nutrient\.csv$/, "food_nutrient.csv");
  const date = label.match(/(\d{4}-\d{2}(?:-\d{2})?)/)?.[1];
  const kind = /sr_legacy/i.test(label + where) ? "SR Legacy" : /foundation/i.test(label + where) ? "Foundation Foods" : fallback;
  return parseUsda({ food: text(food), nutrient: text(nutrient), foodNutrient: text(foodNutrient) }, date ? `${kind} ${date}` : kind);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Falta DATABASE_URL");
  process.exit(1);
}
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

let failed = false;
async function run(name: string, job: () => Promise<ParseReport>) {
  console.log(`\n${name}${dryRun ? " (simulación: no se escribe nada)" : ""}`);
  try {
    const r = await job();
    if (r.foods.length === 0) throw new Error("0 alimentos: ¿ha cambiado el formato del fichero?");
    const c = await upsertReferenceFoods(db, r.foods, { dryRun });
    console.log(`  ${r.foods.length} alimentos leídos · ${c.created} nuevos · ${c.updated} actualizados · ${c.unchanged} sin cambios`);
    for (const s of r.skipped.slice(0, 25)) console.log(`  aviso: ${s}`);
    if (r.skipped.length > 25) console.log(`  … y ${r.skipped.length - 25} avisos más`);
  } catch (e) {
    failed = true;
    console.error(`  ERROR: ${e instanceof Error ? e.message : String(e)}`);
  }
}

try {
  if (only === "all" || only === "ciqual") await run("ANSES-CIQUAL", ciqual);
  if (only === "all" || only === "usda") {
    // «-» salta esa edición (p. ej. --usda-foundation -)
    const f = flag("usda-foundation") ?? DEFAULTS.usdaFoundation;
    const sr = flag("usda-sr") ?? DEFAULTS.usdaSr;
    if (f !== "-") await run("USDA · Foundation Foods", () => usda(f, "Foundation Foods"));
    if (sr !== "-") await run("USDA · SR Legacy", () => usda(sr, "SR Legacy"));
  }
} finally {
  await db.$disconnect();
}
process.exit(failed ? 1 : 0);
