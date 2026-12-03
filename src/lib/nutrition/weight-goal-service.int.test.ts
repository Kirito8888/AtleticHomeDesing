// NC8: barreras del peso objetivo y plantillas de dieta con BD real (el servidor decide, no la interfaz).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("peso objetivo y plantillas de dieta (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let wg: typeof import("./weight-goal-service");
  let diet: typeof import("./diet-service");
  let prefsSvc: typeof import("@/lib/rules/prefs-service");
  let adult: string;
  let minor: string;
  let other: string;
  const year = new Date().getFullYear();

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    wg = await import("./weight-goal-service");
    diet = await import("./diet-service");
    prefsSvc = await import("@/lib/rules/prefs-service");
    const mk = async (n: string, birth: Date | null) => {
      const u = await prisma.user.create({ data: { email: `${n}-${Date.now()}@test.dev`, name: n } });
      await prisma.athleteProfile.create({ data: { userId: u.id, birthDate: birth, heightCm: 170, bodyWeightKg: 70 } });
      return u.id;
    };
    adult = await mk("wga", new Date(`${year - 30}-05-05`));
    minor = await mk("wgm", new Date(`${year - 15}-05-05`));
    other = await mk("wgo", new Date(`${year - 30}-05-05`));
  });
  afterAll(async () => {
    for (const id of [adult, minor, other]) await prisma.user.delete({ where: { id } }).catch(() => undefined);
  });

  it("IMC bajo o ritmo > 1 % → 422 y no se guarda nada", async () => {
    await expect(wg.setWeightGoal(adult, { targetKg: 50, weeklyRateKg: 0.3 })).rejects.toMatchObject({ status: 422 });
    await expect(wg.setWeightGoal(adult, { targetKg: 65, weeklyRateKg: 0.9 })).rejects.toMatchObject({ status: 422 });
    expect((await wg.getWeightGoalView(adult)).goal).toBeNull();
  });
  it("un objetivo válido se guarda y alinea energyGoal; solo lo ve su dueña", async () => {
    await wg.setWeightGoal(adult, { targetKg: 66, weeklyRateKg: 0.3 });
    expect((await prefsSvc.getPrefs(adult)).energyGoal).toBe("lose");
    expect((await wg.getWeightGoalView(adult)).goal?.targetKg).toBe(66);
    expect((await wg.getWeightGoalView(other)).goal).toBeNull();
    await wg.deleteWeightGoal(adult);
    expect((await wg.getWeightGoalView(adult)).goal).toBeNull();
  });
  it("menor de 18: cambiar de peso da 403; mantener sí", async () => {
    await expect(wg.setWeightGoal(minor, { targetKg: 60, weeklyRateKg: 0.3 })).rejects.toMatchObject({ status: 403 });
    await wg.setWeightGoal(minor, { targetKg: 70, weeklyRateKg: 0 });
    expect((await prefsSvc.getPrefs(minor)).energyGoal).toBe("maintain");
  });
  it("plantilla: Aceptar rellena macroPlan y activa el modo plan; la cetogénica es 403 para menores", async () => {
    await diet.applyDietTemplate(adult, "mediterranean");
    const p = await prefsSvc.getPrefs(adult);
    expect(p.macroMode).toBe("plan");
    expect(Object.keys(p.macroPlan.byWeekday)).toHaveLength(7);
    await expect(diet.applyDietTemplate(minor, "keto")).rejects.toMatchObject({ status: 403 });
    await diet.applyDietTemplate(minor, "mediterranean");
  });
});
