/**
 * v3.4 NC1B · Guarda los alimentos de referencia (CIQUAL/USDA) como `FoodProduct` con `source = ciqual|usda`, sin dueña ni
 * código de barras. Idempotente por (`source`, `sourceRef`). Sin `server-only` ni `@/lib/prisma`: lo usa también el script
 * `scripts/nutrition/import-reference.ts` (con su propio cliente).
 *
 * - **Nunca toca** OFF ni alimentos propios (otra `source`) y **nunca borra** (hay tomas que apuntan).
 * - Si el nombre original no cambia, **conserva el nombre en español** (borrador o revisado); si cambia, vuelve a `original`.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { NUTRIENT_KEYS, nutrientDef } from "@/lib/nutrition/nutrients";

import type { ReferenceFood } from "./types";

export interface ImportCounts {
  created: number;
  updated: number;
  unchanged: number;
}

const BATCH = 200;
/** JSON con las claves ordenadas: `jsonb` de Postgres no conserva el orden de las claves. */
const canon = (v: unknown): string => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const same = (a: unknown, b: unknown) => canon(a) === canon(b);

/** Columnas de `FoodProduct` que escribe la importación (el nombre se decide aparte). */
export function referenceColumns(f: ReferenceFood) {
  const cols: Record<string, number | null> = {
    kcalPer100g: f.kcal,
    proteinPer100g: f.proteinG,
    carbsPer100g: f.carbsG,
    fatPer100g: f.fatG,
  };
  // Columnas antiguas de NC1 (se mantienen): salen del mismo mapa
  for (const k of NUTRIENT_KEYS) {
    const col = (nutrientDef(k).legacy as { food?: string } | undefined)?.food;
    if (col) cols[col] = f.nutrients[k] ?? null;
  }
  return cols;
}

export async function upsertReferenceFoods(db: PrismaClient, foods: ReferenceFood[], opts: { dryRun?: boolean; now?: Date } = {}): Promise<ImportCounts> {
  const counts: ImportCounts = { created: 0, updated: 0, unchanged: 0 };
  const now = opts.now ?? new Date();
  for (let i = 0; i < foods.length; i += BATCH) {
    const chunk = foods.slice(i, i + BATCH);
    const existing = await db.foodProduct.findMany({
      where: { source: chunk[0].source, ownerId: null, sourceRef: { in: chunk.map((f) => f.sourceRef) } },
    });
    const byRef = new Map(existing.map((e) => [e.sourceRef, e]));
    const creates: Prisma.FoodProductCreateManyInput[] = [];
    const updates: Array<{ id: string; data: Prisma.FoodProductUpdateInput }> = [];
    for (const f of chunk) {
      const cur = byRef.get(f.sourceRef);
      const base = {
        ...referenceColumns(f),
        sourceVersion: f.sourceVersion,
        nutrients: f.nutrients as Prisma.InputJsonValue,
        raw: f.raw as Prisma.InputJsonValue,
      };
      if (!cur) {
        creates.push({ ...base, source: f.source, sourceRef: f.sourceRef, name: f.name, originalName: f.name, nameStatus: "original", fetchedAt: now });
        continue;
      }
      const nameChanged = cur.originalName !== f.name;
      const data = { ...base, ...(nameChanged ? { name: f.name, originalName: f.name, nameStatus: "original" } : {}) };
      const differs = Object.entries(data).some(([k, v]) => !same((cur as Record<string, unknown>)[k], v));
      if (!differs) counts.unchanged++;
      else updates.push({ id: cur.id, data: { ...data, fetchedAt: now } as Prisma.FoodProductUpdateInput });
    }
    counts.created += creates.length;
    counts.updated += updates.length;
    if (opts.dryRun) continue;
    if (creates.length) await db.foodProduct.createMany({ data: creates, skipDuplicates: true });
    if (updates.length) await db.$transaction(updates.map((u) => db.foodProduct.update({ where: { id: u.id }, data: u.data })));
  }
  return counts;
}
