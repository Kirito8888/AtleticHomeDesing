// NC10 · Series de Apple Salud: idempotencia, agregado de glucosa desde las muestras, aislamiento entre cuentas y contraste de energía.
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("series de Apple Salud (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./series-service");
  let schema: typeof import("@/lib/recovery/health-sync");
  let ea: typeof import("@/lib/nutrition/energy-apple");
  let steps: typeof import("./steps");
  let a: string;
  let b: string;
  const D = "2026-11-20";

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./series-service");
    schema = await import("@/lib/recovery/health-sync");
    ea = await import("@/lib/nutrition/energy-apple");
    steps = await import("./steps");
    const t = `${testStamp()}-${randomBytes(3).toString("hex")}`;
    a = (await prisma.user.create({ data: { email: `ser-a-${t}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `ser-b-${t}@test.dev` } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  const days = (o: Record<string, unknown>) => schema.healthPayloadSchema.parse({ date: D, ...o });

  it("guarda las series y reenviar es idempotente (el último gana, lo ausente no borra)", async () => {
    await svc.ingestSeries(a, days({ steps: 8000, hrAvg: 70, activeKcal: 500, basalKcal: 1700 }));
    await svc.ingestSeries(a, days({ steps: 9000 }));
    await svc.ingestSeries(a, days({ steps: 9000 }));
    const row = await prisma.healthDaily.findUnique({ where: { userId_date: { userId: a, date: new Date(`${D}T00:00:00Z`) } } });
    expect(row).toMatchObject({ steps: 9000, hrAvg: 70, activeKcal: 500, basalKcal: 1700 });
    expect(await prisma.healthDaily.count({ where: { userId: a } })).toBe(1);
  });

  it("muestras de glucosa: no se duplican y el agregado sale de TODAS las muestras del día", async () => {
    const s1 = days({ glucoseSamples: [{ at: `${D}T08:00:00Z`, value: "90 mg/dL" }, { at: `${D}T10:00:00Z`, value: "5,5 mmol/L" }] });
    const r1 = await svc.ingestSeries(a, s1);
    const r2 = await svc.ingestSeries(a, s1);
    expect(r1.glucoseSamples).toBe(2);
    expect(r2.glucoseSamples).toBe(0);
    await svc.ingestSeries(a, days({ glucoseSamples: [{ at: `${D}T12:00:00Z`, value: "150 mg/dL" }] }));
    const g = await svc.glucoseForDay(a, D);
    expect(g?.count).toBe(3);
    expect(g?.min).toBe(90);
    expect(g?.max).toBe(150);
    expect(g?.avg).toBeCloseTo((90 + 99.1 + 150) / 3, 0);
    const row = await prisma.healthDaily.findUnique({ where: { userId_date: { userId: a, date: new Date(`${D}T00:00:00Z`) } } });
    expect(row?.glucoseCount).toBe(3);
  });

  it("otra cuenta no ve nada", async () => {
    expect(await svc.glucoseForDay(b, D)).toBeNull();
    expect((await svc.seriesRange(b, D, D)).size).toBe(0);
    expect(await steps.weeklySteps(b, new Date(`${D}T00:00:00Z`), new Date(`${D}T00:00:00Z`))).toBeNull();
  });

  it("pasos (lo único para la IA): media de los días con dato", async () => {
    expect(await steps.weeklySteps(a, new Date(`${D}T00:00:00Z`), new Date(`${D}T00:00:00Z`))).toEqual({ avgPerDay: 9000, days: 1 });
  });

  it("contraste de energía: resta las kcal de las sesiones hechas con kcal y no escribe el modelo", async () => {
    await prisma.trainingSession.create({ data: { userId: a, date: new Date(`${D}T00:00:00Z`), type: "TRACK", status: "COMPLETED", kcal: 300, title: "Rodaje" } });
    const [r] = await ea.appleEnergyForDays(a, [D]);
    expect(r.total).toBe(2200);
    expect(r.outsideSessions).toBe(1900);
    expect(r.impliedFactor).toBeCloseTo(1.12, 2);
    expect(r.modelFactor).not.toBeNull();
  });
});
