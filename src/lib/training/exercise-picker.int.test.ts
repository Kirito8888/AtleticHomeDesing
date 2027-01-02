import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";

import { exerciseCatalog, pickerContext } from "./exercise-picker-service";

const stamp = Date.now();
const users: string[] = [];
const global: Record<string, string> = {};

describe.skipIf(!process.env.DATABASE_URL)("selector de ejercicios (con BD)", () => {
  beforeAll(async () => {
    for (const n of ["a", "b"]) users.push((await prisma.user.create({ data: { email: `pick-${n}${stamp}@int.test`, name: n, role: "ATHLETE" } })).id);
    for (const n of ["Press banca", "Peso muerto", "Hip thrust"]) global[n] = (await prisma.exercise.findFirstOrThrow({ where: { userId: null, name: n } })).id;
    const day = (userId: string, date: string, exerciseId: string, status: "COMPLETED" | "PLANNED" = "COMPLETED") =>
      prisma.trainingSession.create({ data: { userId, date: new Date(date), type: "STRENGTH", status, strength: { create: { sets: { create: [{ order: 0, setIndex: 1, exerciseId, reps: 5, weightKg: 50 }] } } } } });
    await day(users[0], "2026-11-01", global["Press banca"]);
    await day(users[0], "2026-11-03", global["Peso muerto"]);
    await day(users[1], "2026-11-04", global["Hip thrust"]);
    await prisma.exercise.create({ data: { userId: users[0], name: "Mío" } });
    await prisma.exercise.create({ data: { userId: users[1], name: "Ajeno" } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: users } } });
  });

  it("la página lleva lo usado por orden, lo propio y lo pedido; nada de otra cuenta ni el catálogo entero", async () => {
    const c = await pickerContext(users[0], [global["Hip thrust"]]);
    expect(Object.fromEntries(c.known.map((e) => [e.name, e.recent ?? (e.mine ? "propio" : null)]))).toEqual({ "Peso muerto": 0, "Press banca": 1, "Mío": "propio", "Hip thrust": null });
    const other = await prisma.exercise.findFirstOrThrow({ where: { userId: users[1], name: "Ajeno" } });
    expect((await pickerContext(users[0], [other.id])).known.map((e) => e.name)).not.toContain("Ajeno");
  });

  it("el catálogo solo trae los globales, con la misma versión que la página", async () => {
    const c = await exerciseCatalog();
    expect(c.items.length).toBeGreaterThanOrEqual(861);
    expect(c.items.map((e) => e.name)).not.toContain("Mío");
    expect(JSON.stringify(c.items[0])).not.toMatch(/userId|null|\[\]/);
    expect(c.version).toBe((await pickerContext(users[0])).version);
  });
});
