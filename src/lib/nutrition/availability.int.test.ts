// Integración (NE3) con BD real: la disponibilidad usa la masa libre de grasa de la báscula (aproximada) y las kcal netas
// de las sesiones sin restar el factor de actividad, y nunca mezcla datos de otra usuaria. Datos sintéticos.
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

describe.skipIf(!process.env.DATABASE_URL)("disponibilidad energética (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./availability-service");
  let dates: typeof import("@/lib/dates");
  let a: string;
  let b: string;
  let ref: string;

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./availability-service");
    dates = await import("@/lib/dates");
    ref = dates.toIsoDay(dates.today());
    const t = `${testStamp()}-${randomBytes(3).toString("hex")}`;
    a = (await prisma.user.create({ data: { email: `ea1-${t}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `ea2-${t}@test.dev` } })).id;
    for (const id of [a, b]) await prisma.athleteProfile.create({ data: { userId: id, birthDate: new Date("1990-01-01"), sex: "MALE", heightCm: 175, bodyWeightKg: 70, prefs: { energyModel: { enabled: true, neatFactor: 1.9, calibration: 1, calibrationAcceptedAt: null } } as never } });
    await prisma.recoveryMetrics.create({ data: { userId: a, date: dates.dateOnly(ref), bodyWeightKg: 70, bodyFatPct: 20, bodyCompSource: "APPLE_BIA" } });
    for (let i = 0; i < 6; i++) await prisma.macros.create({ data: { userId: a, date: dates.dateOnly(dates.toIsoDay(dates.addDays(dates.dateOnly(ref), -i))), mealType: "LUNCH", quantityG: 500, kcal: 2800, proteinG: 100, carbsG: 300, fatG: 80 } });
    await prisma.trainingSession.create({ data: { userId: a, date: dates.dateOnly(ref), type: "STRENGTH", status: "COMPLETED", durationSec: 3600, kcal: 700, strength: { create: {} } } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  it("MLG de la báscula (aproximada) y kcal del reloj enteras, aunque el factor de actividad sea alto", async () => {
    const r = (await svc.availabilityFor(a, ref)).result;
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.approximate).toBe(true);
    expect(r.ffmKg).toBe(56); // 70 × (1 − 0,20)
    const today = r.days.at(-1)!;
    expect(today.exerciseKcal).toBe(700); // sin restar el factor 1,9 (eso es solo del objetivo de energía)
    expect(today.ea).toBe(37.5); // (2800 − 700) / 56
    expect(r.target).toBe(40);
  });

  it("otra usuaria no recibe nada ajeno: sin MLG ni comida, solo el motivo", async () => {
    const r = (await svc.availabilityFor(b, ref)).result;
    expect(r.ok).toBe(false);
    expect(r.days.every((d) => d.ea === null && d.intakeKcal === null)).toBe(true);
  });
});
