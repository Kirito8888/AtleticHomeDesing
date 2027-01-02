import { afterAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { importCatalog, readCatalog } from "../../../prisma/catalog/import";

const stamp = Date.now();
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: `cat${stamp}@int.test` } });
});

describe.skipIf(!process.env.DATABASE_URL)("importar el catálogo (con BD)", () => {
  it("repetido no escribe nada, conserva el ejercicio de siempre y no toca los propios", async () => {
    const catalog = readCatalog();
    await importCatalog(prisma, catalog);
    const before = await prisma.exercise.findFirstOrThrow({ where: { userId: null, name: "Press banca" } });
    expect(before).toMatchObject({ catalogKey: "mk:19", primaryMuscle: "CHEST", loadType: "BARBELL", equipment: ["BARBELL", "BENCH"] });
    const user = await prisma.user.create({ data: { email: `cat${stamp}@int.test`, name: "Cat", role: "ATHLETE" } });
    const mine = await prisma.exercise.create({ data: { userId: user.id, name: "Press de banca con barra" } });

    // Como en un servidor que viene de la v3.28: sin clave ni instrucciones
    await prisma.exercise.update({ where: { id: before.id }, data: { catalogKey: null, description: null, equipment: [], aliases: [] } });
    expect(await importCatalog(prisma, catalog)).toMatchObject({ base: 0, created: 0, updated: 1, skipped: [] });
    const after = await prisma.exercise.findUniqueOrThrow({ where: { id: before.id } });
    expect(after).toMatchObject({ name: "Press banca", catalogKey: "mk:19", createdAt: before.createdAt, secondaryMuscles: before.secondaryMuscles });
    expect(after.description).toMatch(/1\. /);

    expect(await importCatalog(prisma, catalog)).toMatchObject({ created: 0, updated: 0, unchanged: 849 });
    expect(await prisma.exercise.count({ where: { userId: null, catalogKey: { not: null } } })).toBe(849);
    expect(await prisma.exercise.findUniqueOrThrow({ where: { id: mine.id } })).toMatchObject({ name: "Press de banca con barra", catalogKey: null, description: null });
  });
});
