// v3.29 F4 · Mete el catálogo en la base. Se lanza en cada despliegue: una lectura, y escribe solo lo que cambia (en bloque).
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Difficulty, Equipment } from "../../src/lib/training/exercise-equipment";
import type { LoadKind } from "../../src/lib/training/load-types";
import type { MuscleUnit } from "../../src/lib/training/muscle-units";
import type { Muscle } from "../../src/lib/training/weekly-sets";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { BASE, SAME_AS } from "./base";

export type CatalogExercise = {
  key: string;
  name: string;
  aliases: string[];
  primaryMuscle: Exclude<Muscle, "FULL_BODY"> | null;
  secondaryMuscles: Array<Exclude<Muscle, "FULL_BODY">>;
  primaryDetail: MuscleUnit[];
  secondaryDetail: MuscleUnit[];
  equipment: Equipment[];
  pattern: NonNullable<Prisma.ExerciseCreateManyInput["pattern"]> | null;
  loadType: LoadKind;
  isUnilateral: boolean;
  bodyweightFactor: number;
  difficulty: Difficulty;
  description: string;
};

export const readCatalog = (dir = join(process.cwd(), "prisma/catalog")) => JSON.parse(readFileSync(join(dir, "exercises.json"), "utf8")) as CatalogExercise[];

const FIELDS = { id: true, name: true, catalogKey: true, aliases: true, primaryMuscle: true, secondaryMuscles: true, primaryDetail: true, secondaryDetail: true, equipment: true, pattern: true, loadType: true, isUnilateral: true, bodyweightFactor: true, difficulty: true, description: true } as const;
type Row = Prisma.ExerciseGetPayload<{ select: typeof FIELDS }>;

/** Del catálogo, lo que recibe un ejercicio de los de siempre: nada que cambie su historial ni cómo se cuenta. */
function dress(row: Row, c: CatalogExercise): Omit<Row, "id"> {
  const own = BASE.find((b) => b.name === row.name);
  return {
    name: row.name,
    catalogKey: c.key,
    aliases: [c.name, ...c.aliases].filter((a) => a.toLowerCase() !== row.name.toLowerCase()),
    primaryMuscle: row.primaryMuscle,
    secondaryMuscles: row.secondaryMuscles,
    // Sus músculos los fija su ficha: el detalle del catálogo podría decir otra cosa en la misma figura
    primaryDetail: [],
    secondaryDetail: [],
    equipment: c.equipment,
    pattern: row.pattern,
    loadType: row.loadType,
    isUnilateral: row.isUnilateral,
    bodyweightFactor: row.bodyweightFactor,
    difficulty: c.difficulty,
    description: own?.description ?? c.description,
  };
}
const fresh = ({ key, ...c }: CatalogExercise): Omit<Row, "id"> => ({ ...c, catalogKey: key });
const same = (a: Omit<Row, "id">, b: Omit<Row, "id">) => (Object.keys(FIELDS) as Array<keyof typeof FIELDS>).every((k) => k === "id" || JSON.stringify(a[k]) === JSON.stringify(b[k]));

export async function importCatalog(db: PrismaClient, catalog = readCatalog()) {
  const has = new Set((await db.exercise.findMany({ where: { userId: null, name: { in: BASE.map((b) => b.name) } }, select: { name: true } })).map((e) => e.name));
  const base = BASE.filter((b) => !has.has(b.name));
  if (base.length) await db.exercise.createMany({ data: base, skipDuplicates: true });

  const rows = await db.exercise.findMany({ where: { userId: null }, select: FIELDS });
  const byKey = new Map(rows.flatMap((r) => (r.catalogKey ? [[r.catalogKey, r] as const] : [])));
  const byName = new Map(rows.map((r) => [r.name, r]));
  const pair = new Map(Object.entries(SAME_AS).map(([name, key]) => [key, name]));

  const create: Prisma.ExerciseCreateManyInput[] = [];
  const update: Row[] = [];
  const skipped: string[] = [];
  for (const c of catalog) {
    const paired = pair.get(c.key);
    const row = byKey.get(c.key) ?? (paired ? byName.get(paired) : undefined);
    if (row) {
      const next = paired ? dress(row, c) : fresh(c);
      if (!same(row, next)) update.push({ id: row.id, ...next });
    } else if (byName.has(c.name)) skipped.push(c.name); // un global ajeno al catálogo con ese nombre: no se une a ciegas
    else create.push(fresh(c));
  }
  if (create.length) await db.exercise.createMany({ data: create, skipDuplicates: true });
  if (update.length)
    await db.$executeRaw`
      UPDATE "Exercise" e SET
        "name" = d."name", "catalogKey" = d."catalogKey", "aliases" = d."aliases", "primaryMuscle" = d."primaryMuscle", "secondaryMuscles" = d."secondaryMuscles",
        "primaryDetail" = d."primaryDetail", "secondaryDetail" = d."secondaryDetail", "equipment" = d."equipment", "pattern" = d."pattern", "loadType" = d."loadType",
        "isUnilateral" = d."isUnilateral", "bodyweightFactor" = d."bodyweightFactor", "difficulty" = d."difficulty", "description" = d."description", "updatedAt" = now()
      FROM jsonb_populate_recordset(NULL::"Exercise", ${JSON.stringify(update)}::jsonb) d
      WHERE e."id" = d."id" AND e."userId" IS NULL`;
  return { base: base.length, created: create.length, updated: update.length, unchanged: catalog.length - create.length - update.length - skipped.length, skipped };
}
