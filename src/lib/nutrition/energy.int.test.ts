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
    // NE3: las kcal del reloj no cuentan dos veces la actividad diaria de esa hora: 500 − 0,45 × basal/24
    const net = Math.round(500 - 0.45 * (bmr / 24));
    expect(d.energy).toMatchObject({ bmr, sessionsKcal: net, method: "mifflin" });
    expect(d.goal?.kcal).toBe(Math.round((bmr * 1.45 + net) / 10) * 10);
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

  it("NE2 · modo plan por defecto: proteína y grasa en su mínimo y los hidratos absorben el gasto del día", async () => {
    await setPrefs(a, prefs({ macroMode: "plan" }));
    const d = await svc.getDay(a, day);
    expect(d.target.source).toBe("energy");
    expect(d.goal?.proteinG).toBe(Math.round(1.6 * 70));
    expect(d.planCtx).not.toBeNull();
    expect(d.planCtx?.custom).toBe(false);
    const kcal = d.goal!.kcal;
    expect(Math.abs(d.goal!.proteinG * 4 + d.goal!.carbsG * 4 + d.goal!.fatG * 9 - kcal)).toBeLessThanOrEqual(10);
    // más gasto (otra sesión de 400 kcal) → más hidratos, igual proteína
    await prisma.trainingSession.create({ data: { userId: a, date: dates.dateOnly(day), type: "STRENGTH", status: "COMPLETED", durationSec: 1800, kcal: 400, strength: { create: {} } } });
    const d2 = await svc.getDay(a, day);
    expect(d2.goal!.carbsG).toBeGreaterThan(d.goal!.carbsG);
    expect(d2.goal!.proteinG).toBe(d.goal!.proteinG);
  });

  it("NE2 · el plan de una fecha prevalece y «volver al automático» lo quita", async () => {
    const plan = { kcal: { mode: "auto" }, protein: { unit: "g", value: 200 }, carbs: { unit: "min", value: 0 }, fat: { unit: "gkg", value: 1 } };
    await svc.setDayTarget(a, day, plan as never);
    const d = await svc.getDay(a, day);
    expect(d.goal?.proteinG).toBe(200);
    expect(d.goal?.fatG).toBe(70); // 1 g/kg × 70 kg
    expect(d.planCtx?.custom).toBe(true);
    await svc.clearDayTarget(a, day);
    expect((await svc.getDay(a, day)).goal?.proteinG).toBe(Math.round(1.6 * 70));
  });

  it("NE2 · sin el modelo de energía, el plan reparte las kcal del objetivo general", async () => {
    await setPrefs(a, { macroMode: "plan", macroPlan: { flex: "fat", byWeekday: {} } });
    const d = await svc.getDay(a, day);
    expect(d.target.source).toBe("plan");
    expect(d.energy?.bmr).toBe(0);
    expect(d.goal?.kcal).toBe(2400);
    expect(d.goal?.proteinG).toBe(112);
    expect(d.goal?.carbsG).toBe(Math.round(4 * 70)); // mínimo de un día de fuerza: 4 g/kg × 70
    expect(Math.abs(d.goal!.proteinG * 4 + d.goal!.carbsG * 4 + d.goal!.fatG * 9 - 2400)).toBeLessThanOrEqual(10);
  });

  it("NE2 · lo guardado antes (gramos por fecha, % y g/kg) sigue leyéndose", async () => {
    const { readPrefs } = await import("@/lib/rules/prefs");
    const old = readPrefs({ nutritionDayTargets: { "2026-12-01": { kcal: 2000, proteinG: 100, carbsG: 250, fatG: 55 } }, macroMode: "gkg" });
    expect(old.nutritionDayTargets["2026-12-01"]).toMatchObject({ kcal: 2000 });
    const nu = readPrefs({ nutritionDayTargets: { "2026-12-01": { kcal: { mode: "auto" }, protein: { unit: "min", value: 0 }, carbs: { unit: "g", value: 300 }, fat: { unit: "pct", value: 25 } } } });
    expect(nu.nutritionDayTargets["2026-12-01"]).toHaveProperty("protein");
    expect(readPrefs({}).macroFloors.proteinGKg).toBe(1.6);
    expect(readPrefs({}).macroPlan.flex).toBe("carbs");
  });

  it("el editor por unidades sale también sin objetivo ni modelo de energía (dayPlanCtx)", async () => {
    const ctx = await svc.dayPlanCtx(b, day);
    expect(ctx.autoKcal).toBeNull();
    expect(ctx.weightKg).toBe(70);
    expect(ctx.plan.kcal).toEqual({ mode: "fixed", value: 2200 });
    await svc.setDayTarget(b, day, { kcal: { mode: "fixed", value: 2000 }, protein: { unit: "pct", value: 30 }, carbs: { unit: "pct", value: 40 }, fat: { unit: "pct", value: 30 } } as never);
    const d = await svc.getDay(b, day);
    expect(d.target.source).toBe("plan");
    expect(d.goal).toMatchObject({ kcal: 2000, proteinG: 150, carbsG: 200, fatG: 67 });
    expect((await svc.dayPlanCtx(b, day)).custom).toBe(true);
    await svc.clearDayTarget(b, day);
    expect((await svc.getDay(b, day)).goal).toBeNull();
  });
});
