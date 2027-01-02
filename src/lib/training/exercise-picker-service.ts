import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { figureBody } from "@/lib/figure/body-service";
import { prisma } from "@/lib/prisma";

import type { ExerciseOption, PickerContext } from "./exercise-search";

const SELECT = { id: true, name: true, bodyweightFactor: true, loadType: true, primaryMuscle: true, secondaryMuscles: true, primaryDetail: true, secondaryDetail: true, aliases: true, equipment: true, pattern: true } as const;

/** Fuera lo vacío: son ~860 y viajan por el móvil. */
function compact(e: Record<string, unknown>): ExerciseOption {
  return Object.fromEntries(Object.entries(e).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length))) as unknown as ExerciseOption;
}

/** Cambia al importar un catálogo nuevo: el cliente guarda el que tiene mientras no cambie. Solo ejercicios globales, sin nada de nadie. */
async function catalogVersion(): Promise<string> {
  const [r] = await prisma.$queryRaw<Array<{ v: string }>>(Prisma.sql`
    SELECT count(*)::text || '-' || coalesce(extract(epoch FROM max("updatedAt")) * 1000, 0)::bigint::text AS v FROM "Exercise" WHERE "userId" IS NULL`);
  return r.v;
}

export async function exerciseCatalog(): Promise<{ version: string; items: ExerciseOption[] }> {
  const [version, rows] = await Promise.all([catalogVersion(), prisma.exercise.findMany({ where: { userId: null }, orderBy: { name: "asc" }, select: SELECT })]);
  return { version, items: rows.map(compact) };
}

/**
 * Lo que necesita un selector en la página: los ejercicios propios, los usados (del más reciente al más antiguo) y los
 * de `ids` (series ya precargadas). Nunca el catálogo entero.
 */
export async function pickerContext(userId: string, ids: readonly string[] = []): Promise<PickerContext> {
  const [used, version, figure] = await Promise.all([
    prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT s."exerciseId" AS id
      FROM "StrengthSet" s
      JOIN "StrengthSession" ss ON ss.id = s."strengthSessionId"
      JOIN "TrainingSession" ts ON ts.id = ss."sessionId"
      WHERE ts."userId" = ${userId} AND ts.status = 'COMPLETED'::"SessionStatus"
      GROUP BY s."exerciseId"
      ORDER BY max(ts.date) DESC, max(ts."createdAt") DESC`),
    catalogVersion(),
    figureBody(userId),
  ]);
  const order = new Map(used.map((r, i) => [r.id, i]));
  const rows = await prisma.exercise.findMany({
    where: { OR: [{ userId }, { userId: null, id: { in: [...new Set([...order.keys(), ...ids])] } }] },
    orderBy: { name: "asc" },
    select: { ...SELECT, userId: true },
  });
  return { version, figure, known: rows.map(({ userId: owner, ...e }) => ({ ...compact(e), ...(owner ? { mine: true } : {}), ...(order.has(e.id) ? { recent: order.get(e.id) } : {}) })) };
}
