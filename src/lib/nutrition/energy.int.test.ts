// Integración (Bloque NE) con BD real: el objetivo del día sale de basal + actividad + sesiones solo si se activa,
// lo marcado a mano prevalece y el ISAK de otra usuaria nunca se usa. Datos sintéticos.
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("energía y macros (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./service");
  let es: typeof import("./energy-service");
  let sealJson: typeof import("@/lib/security/data-key").sealJson;
  let dates: typeof import("@/lib/dates");
  let ageAt: typeof import("@/lib/training/reference-curves").ageAt;
  let a: string;
  let b: string;
  let day: string;
  const prefs = (o: object) => ({ energyModel: { enabled: true, neatFactor: 1.45, calibration: 1, calibrationAcceptedAt: null }, ...o });
  const setPrefs = (userId: string, p: object) => prisma.athleteProfile.update({ where: { userId }, data: { prefs: p as never } });
  const isak = (date: string) => ({
    input: { date, sex: "M", weightKg: 80, heightCm: 180, triceps: 10, subscapular: 10, biceps: 5, iliacCrest: 12, supraspinale: 8, abdominal: 14, frontThigh: 12, medialCalf: 6, armFlexedGirth: 33, calfGirth: 38, humerusBreadth: 7, femurBreadth: 10, wristBreadth: 5.6 },
    result: { masses: { fat: { kg: 10, pct: 12.5 } } },
    source: "manual",
  });

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./service");
    es = await import("./energy-service");
    sealJson = (await import("@/lib/security/data-key")).sealJson;
    dates = await import("@/lib/dates");
    ageAt = (await import("@/lib/training/reference-curves")).ageAt;
    day = dates.toIsoDay(dates.today());
    const t = `${testStamp()}-${randomBytes(3).toString("hex")}`;
    a = (await prisma.user.create({ data: { email: `en1-${t}@test.dev` } })).id;
    b = (await prisma.user.create({ data: { email: `en2-${t}@test.dev` } })).id;
    for (const id of [a, b]) await prisma.athleteProfile.create({ data: { userId: id, birthDate: new Date("1990-01-01"), sex: "MALE", heightCm: 175, bodyWeightKg: 70 } });
    await prisma.nutritionGoal.create({ data: { userId: a, effectiveFrom: new Date("2026-01-01"), kcal: 2400, proteinG: 120, carbsG: 300, fatG: 70, trainingDayKcalFactor: 1 } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [a, b] } } });
  });

  it("apagado (por defecto): getDay es el de siempre y no trae desglose", async () => {
    const d = await svc.getDay(a, day);
    expect(d.target.source).toBe("base");
    expect(d.energy).toBeNull();
    expect(d.goal?.kcal).toBe(2400);
  });

  it("activado: basal × actividad (+ sesión hecha con kcal) y macros en g/kg", async () => {
    await setPrefs(a, prefs({ macroMode: "gkg" }));
    await prisma.trainingSession.create({ data: { userId: a, date: dates.dateOnly(day), type: "STRENGTH", status: "COMPLETED", durationSec: 3600, kcal: 500, strength: { create: {} } } });
    const age = Math.floor(ageAt("1990-01-01", day));
    const bmr = Math.round(10 * 70 + 6.25 * 175 - 5 * age + 5);
    const d = await svc.getDay(a, day);
    expect(d.target.source).toBe("energy");
    expect(d.energy).toMatchObject({ bmr, sessionsKcal: 500, method: "mifflin" });
    expect(d.goal?.kcal).toBe(Math.round((bmr * 1.45 + 500) / 10) * 10);
    expect(d.goal?.proteinG).toBe(Math.round(1.8 * 70));
  });

  it("lo marcado a mano prevalece sobre el cálculo", async () => {
    await svc.setDayTarget(a, day, { kcal: 2000, proteinG: 100, carbsG: 250, fatG: 55 });
    const d = await svc.getDay(a, day);
    expect(d.target.source).toBe("manual");
    expect(d.energy).toBeNull();
    await svc.clearDayTarget(a, day);
  });

  it("el ISAK de otra usuaria no se usa; el propio (≤ 90 días) pasa a Cunningham", async () => {
    await prisma.bodyComposition.create({ data: { userId: b, date: dates.dateOnly(day), data: sealJson(isak(day)) } });
    expect((await es.energyProfile(a)).basal.method).toBe("mifflin");
    await prisma.bodyComposition.create({ data: { userId: a, date: dates.dateOnly(day), data: sealJson(isak(day)) } });
    const p = await es.energyProfile(a);
    expect(p.basal.method).toBe("cunningham");
    const rec = (await (await import("@/lib/health/isak-service")).listBodyComposition(a)).at(-1)!;
    const lean = Math.round((rec.input.weightKg - rec.result.masses.fat.kg) * 10) / 10; // masa magra = peso − grasa
    expect(p.basal.kcal).toBe(Math.round(500 + 22 * lean));
  });

  it("sin datos del perfil: dice qué falta y getDay usa las reglas de siempre", async () => {
    const c = (await prisma.user.create({ data: { email: `en3-${randomBytes(3).toString("hex")}@test.dev` } })).id;
    try {
      await prisma.athleteProfile.create({ data: { userId: c, prefs: prefs({}) as never } });
      expect((await es.energyProfile(c)).basal.missing).toEqual(expect.arrayContaining(["peso", "talla", "sexo"]));
      expect((await svc.getDay(c, day)).energy).toBeNull();
    } finally {
      await prisma.user.delete({ where: { id: c } });
    }
  });

  it("la vista semanal reparte la semana y no hay borrador de calibración sin datos", async () => {
    await setPrefs(a, prefs({ macroMode: "percent", macroPct: { proteinPct: 20, carbsPct: 50, fatPct: 30 } }));
    const o = await es.energyOverview(a, day);
    expect(o.week?.days).toHaveLength(7);
    expect(o.week?.summary.pct.carbs).toBe(50);
    expect(o.calibration.status).toBe("none");
    expect((await es.acceptCalibration(a)).accepted).toBe(false);
  });
});
