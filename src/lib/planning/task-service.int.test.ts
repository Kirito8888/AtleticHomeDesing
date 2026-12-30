// v3.22 · Integración con BD real: tareas que se repiten y número de avisos sin leer en el push.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { testStamp } from "@/test/stamp";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("tareas que se repiten (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./task-service");
  let userId: string;
  let otherId: string;
  const t = testStamp();

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./task-service");
    userId = (await prisma.user.create({ data: { email: `rec-a-${t}@test.dev` } })).id;
    otherId = (await prisma.user.create({ data: { email: `rec-b-${t}@test.dev` } })).id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
  });

  const create = (title: string) => prisma.task.create({ data: { userId, title, ...svc.repeatFields("WEEK", "2030-01-07"), repeatUnit: "WEEK" } });
  const all = (title: string) => prisma.task.findMany({ where: { userId, title }, orderBy: { dueDate: "asc" } });

  it("sin fecha, una repetida empieza hoy y guarda su día", () => {
    const f = svc.repeatFields("MONTH", null);
    expect(f.dueDate).not.toBeNull();
    expect(f.repeatAnchorDay).toBe(f.dueDate!.getUTCDate());
    expect(svc.repeatFields(null, null)).toEqual({ dueDate: null, repeatAnchorDay: null });
  });

  it("al completarla nace una sola siguiente, aunque se complete dos veces a la vez", async () => {
    const task = await create("Riego");
    await Promise.all([svc.patchTask(userId, task.id, { status: "DONE" }), svc.patchTask(userId, task.id, { status: "DONE" })]);
    const list = await all("Riego");
    expect(list.map((x) => [x.status, x.dueDate?.toISOString().slice(0, 10)])).toEqual([["DONE", "2030-01-07"], ["TODO", "2030-01-14"]]);
  });

  it("al desmarcarla se retira la siguiente sin tocar; si ya se cambió, se queda", async () => {
    const a = await create("Fisio");
    await svc.patchTask(userId, a.id, { status: "DONE" });
    await svc.patchTask(userId, a.id, { status: "TODO" });
    expect(await all("Fisio")).toHaveLength(1);

    await svc.patchTask(userId, a.id, { status: "DONE" });
    const next = (await all("Fisio"))[1]!;
    await svc.patchTask(userId, next.id, { priority: "HIGH" });
    await svc.patchTask(userId, a.id, { status: "TODO" });
    await svc.patchTask(userId, a.id, { status: "DONE" });
    expect(await all("Fisio")).toHaveLength(2);
  });

  it("dejar de repetir y cancelar no crean nada; la tarea ajena no existe", async () => {
    const a = await create("Facturas");
    await expect(svc.patchTask(otherId, a.id, { status: "DONE" })).rejects.toThrow(/no encontrada/);
    await svc.patchTask(userId, a.id, { repeatUnit: null });
    await svc.patchTask(userId, a.id, { status: "DONE" });
    const b = await create("Cancelada");
    await svc.patchTask(userId, b.id, { status: "CANCELLED" });
    expect(await all("Facturas")).toHaveLength(1);
    expect(await all("Cancelada")).toHaveLength(1);
  });
});
