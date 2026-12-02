// NC10a · La báscula (bioimpedancia) vive solo en RecoveryMetrics: no toca el ISAK, no entra en el basal y genera conflictos como el peso.
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("báscula separada del ISAK (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let ingest: typeof import("./health-sync-service").ingestHealthDays;
  let parse: typeof import("./apple-health");
  let schema: typeof import("./health-sync");
  let es: typeof import("@/lib/nutrition/energy-service");
  let ffm: typeof import("@/lib/health/ffm-service");
  let sealJson: typeof import("@/lib/security/data-key").sealJson;
  let dates: typeof import("@/lib/dates");
  let a: string;
  let day: string;
  const isak = (date: string) => ({
    input: { date, sex: "M", weightKg: 80, heightCm: 180, triceps: 10, subscapular: 10, biceps: 5, iliacCrest: 12, supraspinale: 8, abdominal: 14, frontThigh: 12, medialCalf: 6, armFlexedGirth: 33, calfGirth: 38, humerusBreadth: 7, femurBreadth: 10, wristBreadth: 5.6 },
    result: { masses: { fat: { kg: 10, pct: 12.5 } } },
    source: "manual",
  });

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    ingest = (await import("./health-sync-service")).ingestHealthDays;
    parse = await import("./apple-health");
    schema = await import("./health-sync");
    es = await import("@/lib/nutrition/energy-service");
    ffm = await import("@/lib/health/ffm-service");
    sealJson = (await import("@/lib/security/data-key")).sealJson;
    dates = await import("@/lib/dates");
    day = dates.toIsoDay(dates.today());
    const t = `${testStamp()}-${randomBytes(3).toString("hex")}`;
    a = (await prisma.user.create({ data: { email: `bia-${t}@test.dev` } })).id;
    await prisma.athleteProfile.create({ data: { userId: a, birthDate: new Date("1990-01-01"), sex: "MALE", heightCm: 175, bodyWeightKg: 80 } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: a } });
  });

  it("un export.xml con grasa y masa magra de la báscula NO cambia BodyComposition y marca APPLE_BIA", async () => {
    const before = await prisma.bodyComposition.count({ where: { userId: a } });
    const xml = `<HealthData><Record type="HKQuantityTypeIdentifierBodyFatPercentage" unit="%" startDate="${day} 07:00:00 +0100" endDate="${day} 07:00:00 +0100" value="0.25"/><Record type="HKQuantityTypeIdentifierLeanBodyMass" unit="kg" startDate="${day} 07:00:00 +0100" endDate="${day} 07:00:00 +0100" value="60"/></HealthData>`;
    const st = parse.newAppleState();
    parse.feedApple(st, xml, null);
    const days = schema.healthImportSchema.parse({ days: parse.appleDays(st).map((d) => ({ date: d.date, fatPct: d.fatPct, leanMassKg: d.leanMassKg })) });
    const r = await ingest(a, days);
    expect(r.saved).toBe(2);
    expect(await prisma.bodyComposition.count({ where: { userId: a } })).toBe(before);
    const row = await prisma.recoveryMetrics.findUnique({ where: { userId_date: { userId: a, date: dates.dateOnly(day) } } });
    expect(row).toMatchObject({ bodyFatPct: 25, leanMassKg: 60, bodyCompSource: "APPLE_BIA" });
    expect(row?.healthSync).toMatchObject({ bodyFatPct: 25, leanMassKg: 60 });
  });

  it("sin ISAK y con grasa de báscula: basal de Mifflin (nunca Cunningham) y MLG aproximada", async () => {
    const p = await es.energyProfile(a);
    expect(p.basal.method).toBe("mifflin");
    const f = await ffm.fatFreeMass(a, day, 80);
    expect(f).toMatchObject({ source: "bia", approximate: true, kg: 60 });
  });

  it("con ISAK de ≤ 90 días: Cunningham con la MLG del ISAK aunque la báscula diga otra cosa", async () => {
    await prisma.bodyComposition.create({ data: { userId: a, date: dates.dateOnly(day), data: sealJson(isak(day)) } });
    const p = await es.energyProfile(a);
    const f = await ffm.fatFreeMass(a, day, 80);
    expect(f).toMatchObject({ source: "isak", approximate: false });
    expect(f!.kg).not.toBe(60); // la báscula decía 60 kg
    expect(p.basal.method).toBe("cunningham");
    expect(Math.abs((p.basal.kcal ?? 0) - (500 + 22 * f!.kg))).toBeLessThanOrEqual(1);
  });

  it("valor editado a mano + envío distinto de Apple → HealthSyncConflict (BODY_FAT_PCT)", async () => {
    const d = dates.toIsoDay(dates.addDays(dates.dateOnly(day), -3));
    await prisma.recoveryMetrics.create({ data: { userId: a, date: dates.dateOnly(d), bodyFatPct: 18, bodyCompSource: "MANUAL" } });
    const r = await ingest(a, [{ date: d, sleepHours: null, hrvSdnnMs: null, restingHr: null, bodyWeightKg: null, bodyFatPct: 24, leanMassKg: null }]);
    expect(r.conflicts).toBe(1);
    const c = await prisma.healthSyncConflict.findFirst({ where: { userId: a, date: dates.dateOnly(d) } });
    expect(c).toMatchObject({ metric: "BODY_FAT_PCT", currentValue: 18, incomingValue: 24, status: "PENDING" });
    const row = await prisma.recoveryMetrics.findUnique({ where: { userId_date: { userId: a, date: dates.dateOnly(d) } } });
    expect(row).toMatchObject({ bodyFatPct: 18, bodyCompSource: "MANUAL" });
  });
});
