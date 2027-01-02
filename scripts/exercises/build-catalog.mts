// v3.29 F4 · Genera `prisma/catalog/exercises.json` desde el catálogo de MoveKit (datos CC BY 4.0, © MoveKit).
//   npx tsx scripts/exercises/build-catalog.mts [carpeta]   (usa exercises.json y es.json de ahí, o los baja)
// SOLO datos: `videos/`, `images/` y `previews/` de ese repositorio tienen otra licencia y no se pueden publicar.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { CatalogExercise } from "../../prisma/catalog/import";
import { EQUIPMENT_LABEL, type Equipment } from "../../src/lib/training/exercise-equipment";
import type { LoadKind } from "../../src/lib/training/load-types";
import { MUSCLE_UNIT_LABEL, type MuscleUnit, unitGroup } from "../../src/lib/training/muscle-units";
import { ALIASES, BODYWEIGHT_FACTOR, BODYWEIGHT_ON_BAR, NAMES, OLYMPIC, OTHER_BAR, VERTICAL_PULL, VERTICAL_PUSH } from "./overrides";

const COMMIT = "c461d622fa3788ce51f6ace7cfb3131d110ecdc7";
const FILES = {
  "exercises.json": { path: "data/exercises.json", sha256: "188d5a88747bc707f7a99552279b444669591ffdbdf56cd0a04c4060754b459b" },
  "es.json": { path: "data/i18n/es.json", sha256: "c44b6f46c76dbb92dccebd5036b65f902ebab038b9b869d126a770ccc425c143" },
} as const;
const OUT = "prisma/catalog/exercises.json";

type Source = { id: string; slug: string; name: string; primaryMuscles: string[]; secondaryMuscles: string[]; equipment: string[]; movementPattern: string[]; difficulty: string; isUnilateral: boolean };
type Text = { name: string; aliases: string[]; description: string; instructions: string[] };

const MUSCLE: Record<string, MuscleUnit> = { Adductors: "ADDUCTORS", Back: "LATS", Biceps: "BICEPS", Calves: "CALVES", Chest: "CHEST", Core: "CORE", Forearms: "FOREARMS", Glutes: "GLUTES", Hamstrings: "HAMSTRINGS", "Lower Back": "LOWER_BACK", Neck: "NECK", Quadriceps: "QUADS", Shoulders: "SHOULDERS", Tibialis: "TIBIALIS", Trapezius: "TRAPS", Triceps: "TRICEPS" };
const eqKey = (e: string): Equipment => {
  const k = e.toUpperCase().replace(/[^A-Z]+/g, "_") as Equipment;
  if (!(k in EQUIPMENT_LABEL)) throw new Error(`equipo sin mapa: ${e}`);
  return k;
};
const muscle = (m: string): MuscleUnit => {
  if (!MUSCLE[m]) throw new Error(`músculo sin mapa: ${m}`);
  return MUSCLE[m];
};

function load(r: Source, eq: Equipment[]): LoadKind {
  const has = (e: Equipment) => eq.includes(e);
  if (BODYWEIGHT_ON_BAR.includes(r.id)) return "BODYWEIGHT";
  if (OTHER_BAR.includes(r.id)) return "OTHER";
  if (has("BARBELL")) return "BARBELL";
  if (has("DUMBBELL")) return "DUMBBELL";
  if (has("KETTLEBELL")) return "KETTLEBELL";
  if (has("MACHINE")) return "MACHINE";
  if (has("CABLE_MACHINE")) return "CABLE";
  if (has("MEDICINE_BALL")) return "MEDBALL";
  if (has("BAND")) return "BAND";
  if (has("PULL_UP_BAR") || has("DIP_BARS")) return "BODYWEIGHT"; // también lastradas: el lastre es lo que se apunta
  return (["WEIGHT_PLATE", "BACKPACK", "SLED", "BATTLE_ROPES", "WRIST_ROLLER", "BICYCLE"] as const).some(has) ? "OTHER" : "BODYWEIGHT";
}

function pattern(r: Source): CatalogExercise["pattern"] {
  if (OLYMPIC.includes(r.id)) return "OLYMPIC_LIFT";
  const p = new Set(r.movementPattern);
  const first = (["Squat", "Hinge", "Lunge", "Plyometric", "Carry"] as const).find((x) => p.has(x));
  if (first) return first.toUpperCase() as CatalogExercise["pattern"];
  // Aperturas, extensiones y curls que el origen marca además como empuje o tirón; y los pullover, como el que ya había
  if (p.has("Isolation") || /pullover|\bcurl|triceps extension|skull/i.test(r.name)) return "ISOLATION";
  if (p.has("Push")) return VERTICAL_PUSH.includes(r.id) || r.primaryMuscles[0] === "Shoulders" ? "VERTICAL_PUSH" : r.primaryMuscles[0] === "Quadriceps" ? "SQUAT" : "HORIZONTAL_PUSH";
  if (p.has("Pull")) return VERTICAL_PULL.test(r.name) ? "VERTICAL_PULL" : "HORIZONTAL_PULL";
  if (p.has("Rotation")) return "ROTATION";
  return p.has("Core") || p.has("Hip Abduction") ? "ISOLATION" : null; // cardio, movilidad y estiramientos no tienen patrón nuestro
}

const dir = process.argv[2] ?? "/tmp/atlenza-catalog";
mkdirSync(dir, { recursive: true });
async function read(name: keyof typeof FILES): Promise<unknown> {
  const { path, sha256 } = FILES[name];
  const file = join(dir, name);
  if (!existsSync(file)) {
    const res = await fetch(`https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/${COMMIT}/${path}`);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const buf = readFileSync(file);
  const got = createHash("sha256").update(buf).digest("hex");
  if (got !== sha256) throw new Error(`${path}: sha256 ${got}, se esperaba ${sha256}`);
  return JSON.parse(buf.toString("utf8"));
}

const source = (await read("exercises.json")) as Source[];
const texts = ((await read("es.json")) as { exercises: Record<string, Text> }).exercises;
const uniq = <T,>(a: T[]) => [...new Set(a)];

const out = source
  .map((r): CatalogExercise => {
    const t = texts[r.slug] ?? texts[r.id];
    if (!t) throw new Error(`sin texto en español: ${r.slug}`);
    const eq = uniq(r.equipment.map(eqKey));
    const primary = uniq(r.primaryMuscles.map(muscle));
    const secondary = uniq(r.secondaryMuscles.map(muscle)).filter((m) => !primary.includes(m));
    // Nuestro grupo: el primero de los principales que tenga; los demás cuentan como apoyo (media serie)
    const groups = uniq([...primary, ...secondary].flatMap((m) => unitGroup(m) ?? []));
    const primaryMuscle = primary.map(unitGroup).find((g) => g !== null) ?? null;
    const name = NAMES[r.id] ?? t.name;
    return {
      key: `mk:${r.id}`,
      name,
      aliases: uniq([...(ALIASES[r.id] ?? []), ...(name === t.name ? [] : [t.name]), ...t.aliases]).filter((a) => a.toLowerCase() !== name.toLowerCase()),
      primaryMuscle,
      secondaryMuscles: primaryMuscle ? groups.filter((g) => g !== primaryMuscle) : [],
      primaryDetail: primary,
      secondaryDetail: secondary,
      equipment: eq,
      pattern: pattern(r),
      loadType: load(r, eq),
      isUnilateral: r.isUnilateral,
      bodyweightFactor: BODYWEIGHT_FACTOR[r.id] ?? 0,
      difficulty: r.difficulty.toUpperCase() as CatalogExercise["difficulty"],
      description: `${t.description}\n\n${t.instructions.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
    };
  })
  .sort((a, b) => Number(a.key.slice(3)) - Number(b.key.slice(3)));

const lower = out.map((e) => e.name.toLowerCase());
const dup = lower.filter((n, i) => lower.indexOf(n) !== i);
if (dup.length) throw new Error(`nombres repetidos: ${dup.join(", ")}`);
writeFileSync(OUT, `[\n${out.map((e) => JSON.stringify(e)).join(",\n")}\n]\n`);
const count = (f: (e: CatalogExercise) => string | null) => Object.entries(out.reduce<Record<string, number>>((a, e) => ((a[f(e) ?? "—"] = (a[f(e) ?? "—"] ?? 0) + 1), a), {})).map(([k, n]) => `${k} ${n}`).join(", ");
console.log(`${out.length} ejercicios → ${OUT}\nCarga: ${count((e) => e.loadType)}\nPatrón: ${count((e) => e.pattern)}\nGrupo: ${count((e) => e.primaryMuscle)}\nDetalle: ${Object.keys(MUSCLE_UNIT_LABEL).length} músculos`);
