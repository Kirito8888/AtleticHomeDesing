// Integración (v3.4 NC2): copiar, mover y borrar varias tomas; idempotencia, aislamiento y papelera.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("tomas en bloque (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let bulk: typeof import("./diary-bulk");
  let trash: typeof import("@/lib/account/trash");
  let svc: typeof import("./service");
  const t = testStamp();
  let a: string;
  let b: string;
  let ids: string[] = [];

  beforeAll(async () => {
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    bulk = await import("./diary-bulk");
    trash = await import("@/lib/account/trash");
    svc = await import("./service");
    a = (await prisma.user.create({ data: { email: `bulk-a-${t}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `bulk-b-${t}@test.dev` } })).id;
    const mk = (name: string, time?: string) => svc.createEntry(a, { date: "2026-10-24", mealType: "DINNER", customName: name, quantityG: 100, kcal: 200, proteinG: 10, carbsG: 20, fatG: 5, time });
    ids = [(await mk("Cena uno", "21:15")).id, (await mk("Cena dos")).id];
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  const day = (d: string, u = a) => prisma.macros.findMany({ where: { userId: u, date: new Date(`${d}T00:00:00Z`) }, orderBy: { createdAt: "asc" } });

  it("la hora «HH:mm» se guarda como instante de Madrid", async () => {
    const [m] = await day("2026-10-24");
    expect(m.eatenAt?.toISOString()).toBe("2026-10-24T19:15:00.000Z");
  });

  it("copiar es idempotente con la misma clientKey y conserva la hora de pared", async () => {
    const input = { action: "copy" as const, ids, toDate: "2026-10-26", clientKey: `k-${t}` };
    expect((await bulk.bulkEntries(a, input)).action).toBe("copy");
    await bulk.bulkEntries(a, input);
    const rows = await day("2026-10-26");
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.customName === "Cena uno")?.eatenAt?.toISOString()).toBe("2026-10-26T20:15:00.000Z");
    expect(rows.find((r) => r.customName === "Cena dos")?.eatenAt).toBeNull();
  });

  it("mover cambia día y comida", async () => {
    const [x] = await day("2026-10-26");
    await bulk.bulkEntries(a, { action: "move", ids: [x.id], toDate: "2026-10-27", toMealType: "SNACK" });
    const moved = await prisma.macros.findUniqueOrThrow({ where: { id: x.id } });
    expect(moved.mealType).toBe("SNACK");
    expect(moved.date.toISOString().slice(0, 10)).toBe("2026-10-27");
  });

  it("lo de otra usuaria no existe: 404 y no se toca", async () => {
    await expect(bulk.bulkEntries(b, { action: "delete", ids })).rejects.toMatchObject({ status: 404 });
    await expect(bulk.bulkEntries(b, { action: "copy", ids, toDate: "2026-10-28" })).rejects.toMatchObject({ status: 404 });
    expect(await prisma.macros.count({ where: { id: { in: ids } } })).toBe(2);
  });

  it("borrar varias deja una entrada en la papelera y deshacer las recupera con sus ids", async () => {
    const r = await bulk.bulkEntries(a, { action: "delete", ids });
    expect(r).toMatchObject({ deleted: 2 });
    expect(await prisma.macros.count({ where: { id: { in: ids } } })).toBe(0);
    if (r.action !== "delete") throw new Error("x");
    await trash.restoreTrash(a, r.trashId);
    expect(await prisma.macros.count({ where: { id: { in: ids }, userId: a } })).toBe(2);
    // segunda vez: la papelera ya está vacía
    await expect(trash.restoreTrash(a, r.trashId)).rejects.toMatchObject({ status: 404 });
  });

  it("el tope es de 200 tomas", () => {
    const many = Array.from({ length: 201 }, (_, i) => `x${i}`);
    expect(bulk.bulkSchema.safeParse({ action: "delete", ids: many }).success).toBe(false);
  });
});
