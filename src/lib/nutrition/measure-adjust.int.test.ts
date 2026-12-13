// v3.8 AT7b · Ajuste de kcal por medidas con BD real (datos sintéticos): borrador dentro de topes, «Aceptar» cambia el
// objetivo, uno cada 7 días, menores 403, otra cuenta sin efecto y avisos de peso desactivables.
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);
const PARAMS = { metric: "waist", when: "up", change: 1, weeks: 4, kcal: -150 };

describe.skipIf(!HAS_DB)("ajuste de kcal por medidas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./measure-adjust-service");
  let ms: typeof import("@/lib/recovery/body-measures-service");
  let dates: typeof import("@/lib/dates");
  let rules: typeof import("@/lib/rules/alerts-service");
  let ar: typeof import("@/lib/rules/athlete-rules-service");
  const t = testStamp();
  const saved = { ...process.env };
  let a: string;
  let minor: string;
  let other: string;

  beforeAll(async () => {
    process.env.DATA_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./measure-adjust-service");
    ms = await import("@/lib/recovery/body-measures-service");
    dates = await import("@/lib/dates");
    rules = await import("@/lib/rules/alerts-service");
    ar = await import("@/lib/rules/athlete-rules-service");
    const mk = async (tag: string, birth: string) => {
      const id = (await prisma.user.create({ data: { email: `adj-${tag}-${t}@test.dev` } })).id;
      await prisma.athleteProfile.create({ data: { userId: id, birthDate: new Date(birth), heightCm: 175, sex: "FEMALE" } });
      return id;
    };
    a = await mk("a", "1995-05-05");
    other = await mk("o", "1995-05-05");
    minor = await mk("m", `${new Date().getUTCFullYear() - 16}-01-01`);
    const today = dates.today();
    // 30 días comiendo 2400 y bajando 0,2 kg/semana → gasto ≈ 2620
    for (let i = 1; i <= 30; i++) {
      const date = dates.addDays(today, -i);
      await prisma.macros.create({ data: { userId: a, date, mealType: "LUNCH", customName: "Comida", quantityG: 500, kcal: 1400, proteinG: 60, carbsG: 180, fatG: 40 } });
      await prisma.macros.create({ data: { userId: a, date, mealType: "DINNER", customName: "Cena", quantityG: 400, kcal: 1000, proteinG: 50, carbsG: 120, fatG: 30 } });
      if (i % 3 === 0) await prisma.recoveryMetrics.create({ data: { userId: a, date, bodyWeightKg: 65 + (0.2 / 7) * i } });
    }
    await prisma.nutritionGoal.create({ data: { userId: a, effectiveFrom: dates.addDays(today, -40), kcal: 2400, proteinG: 120, carbsG: 300, fatG: 65, fiberG: 25 } });
    await ms.createMeasure(a, { date: dates.toIsoDay(dates.addDays(today, -35)), girths: { cintura: 70 } });
    await ms.createMeasure(a, { date: dates.toIsoDay(dates.addDays(today, -7)), girths: { cintura: 72 } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
    process.env = saved;
  });

  it("sin regla activa no hay borrador ni se puede aceptar", async () => {
    expect(await svc.measureAdjustView(a)).toMatchObject({ rule: null, draft: null });
    await ar.upsertRule(a, { key: "ajuste", kind: "measure-adjust", enabled: false, params: PARAMS });
    expect((await svc.measureAdjustView(a)).rule).toBeNull();
    await expect(svc.acceptMeasureAdjust(a)).rejects.toMatchObject({ status: 409 });
  });

  it("con la regla activa y medidas que la justifican aparece un borrador dentro de los topes; no cambia nada hasta aceptar", async () => {
    await ar.setRuleEnabled(a, "ajuste", true);
    const v = await svc.measureAdjustView(a);
    expect(v.draft?.status).toBe("draft");
    if (v.draft?.status !== "draft") return;
    expect(v.draft.fromKcal).toBe(2400);
    expect(v.draft.goal.kcal).toBeLessThanOrEqual(2400);
    expect(v.draft.goal.kcal).toBeGreaterThanOrEqual(2400 - 150);
    expect(v.draft.goal.kcal).toBeGreaterThanOrEqual(v.draft.maintenanceKcal - 300);
    expect((await prisma.nutritionGoal.findMany({ where: { userId: a } })).map((g) => g.kcal)).toEqual([2400]);
  });

  it("«Aceptar» cambia el objetivo (conserva proteína, grasa y fibra) y no deja aceptar otra vez en 7 días", async () => {
    const r = await svc.acceptMeasureAdjust(a);
    expect(r.accepted).toBe(true);
    const goals = await prisma.nutritionGoal.findMany({ where: { userId: a }, orderBy: { effectiveFrom: "desc" } });
    expect(goals[0].kcal).toBe(r.goal.kcal);
    expect(goals[0].kcal).toBeLessThan(2400);
    expect(goals[0]).toMatchObject({ proteinG: 120, fatG: 65, fiberG: 25 });
    await expect(svc.acceptMeasureAdjust(a)).rejects.toMatchObject({ status: 409 });
    expect((await svc.measureAdjustView(a)).draft).toMatchObject({ status: "none", code: "recent" });
  });

  it("dos «Aceptar» a la vez: solo uno se aplica", async () => {
    await prisma.athleteProfile.update({ where: { userId: a }, data: { prefs: {} } });
    await prisma.nutritionGoal.deleteMany({ where: { userId: a, effectiveFrom: dates.today() } });
    const res = await Promise.allSettled([svc.acceptMeasureAdjust(a), svc.acceptMeasureAdjust(a)]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("menor de 18 años: solo mantener; el servidor responde 403 aunque la regla y las medidas lo pidan", async () => {
    await ar.upsertRule(minor, { key: "ajuste", kind: "measure-adjust", enabled: true, params: PARAMS });
    expect((await svc.measureAdjustView(minor)).draft).toMatchObject({ status: "none", code: "maintain_only" });
    await expect(svc.acceptMeasureAdjust(minor)).rejects.toMatchObject({ status: 403 });
    expect(await prisma.nutritionGoal.count({ where: { userId: minor } })).toBe(0);
  });

  it("sin fecha de nacimiento: solo mantener", async () => {
    await prisma.athleteProfile.update({ where: { userId: minor }, data: { birthDate: null } });
    await expect(svc.acceptMeasureAdjust(minor)).rejects.toMatchObject({ status: 403 });
  });

  it("otra cuenta no ve ni cambia la de la usuaria", async () => {
    expect(await svc.measureAdjustView(other)).toMatchObject({ rule: null });
    await expect(svc.acceptMeasureAdjust(other)).rejects.toMatchObject({ status: 409 });
  });

  it("los avisos de peso son reglas desactivables: desactivados no vuelven", async () => {
    const today = dates.today();
    // 4 semanas con media subiendo 1 kg por semana y % de grasa subiendo
    for (let w = 0; w < 4; w++) {
      for (let d = 0; d < 7; d++) {
        const date = dates.addDays(today, -(w * 7 + d) - 40);
        await prisma.recoveryMetrics.upsert({ where: { userId_date: { userId: other, date } }, create: { userId: other, date, bodyWeightKg: 80 - w, bodyFatPct: 30 - w * 3 }, update: {} });
      }
    }
    const day = dates.toIsoDay(dates.addDays(today, -40));
    for (const [key, kind, params] of [
      ["weight-up", "weight-gain", { kg: 0.5 }],
      ["weight-block", "weight-change", { kg: 1 }],
      ["weight-min", "weight-min", { kg: 200 }],
      ["fat", "fat-change", { pts: 1 }],
    ] as const) await ar.upsertRule(other, { key, kind, enabled: true, params });
    // la semana más reciente (la de hoy -40) es la de mayor peso en esta serie sintética: se evalúa a esa fecha
    const on = async () => (await rules.rulesToday(other, day)).map((x) => x.id).sort();
    const active = await on();
    expect(active).toEqual(expect.arrayContaining(["weight-min"]));
    for (const key of ["weight-up", "weight-block", "weight-min", "fat"]) await ar.setRuleEnabled(other, key, false);
    expect(await on()).toEqual([]);
    expect(await on()).toEqual([]);
  });
});
