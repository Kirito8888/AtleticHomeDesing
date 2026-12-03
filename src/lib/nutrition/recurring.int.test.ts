// Integración (v3.5 NC7): borradores recurrentes (no cuentan hasta anotarlos) y ayuno (solo mayores de 18).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testStamp } from "@/test/stamp";

vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("recurrentes y ayuno (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let rec: typeof import("./recurring-service");
  let fast: typeof import("./fasting-service");
  let svc: typeof import("./service");
  const t = testStamp();
  let a: string;
  let b: string;
  let minor: string;
  let nobirth: string;
  let tpl: string;

  beforeAll(async () => {
    vi.resetModules();
    prisma = (await import("@/lib/prisma")).prisma;
    rec = await import("./recurring-service");
    fast = await import("./fasting-service");
    svc = await import("./service");
    const mk = async (n: string, birth: string | null) => {
      const u = await prisma.user.create({ data: { email: `rec-${n}-${t}@test.dev` } });
      if (birth) await prisma.athleteProfile.create({ data: { userId: u.id, birthDate: new Date(`${birth}T00:00:00Z`) } });
      return u.id;
    };
    a = await mk("a", "1990-05-05");
    b = await mk("b", "1990-05-05");
    minor = await mk("m", "2015-05-05");
    nobirth = await mk("n", null);
    await svc.createEntry(a, { date: "2026-10-24", mealType: "BREAKFAST", customName: "Avena", quantityG: 50, kcal: 180, proteinG: 6, carbsG: 30, fatG: 3 });
    const m = await prisma.mealTemplate.create({ data: { userId: a, name: `Desayuno ${t}`, mealType: "BREAKFAST", items: { create: [{ customName: "Tostada", quantityG: 60, kcal: 150, proteinG: 5, carbsG: 28, fatG: 1 }] } } });
    tpl = m.id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  const base = { kind: "MEAL" as const, mealType: "BREAKFAST" as const, repeat: "DAILY" as const, weekdays: [], startDate: "2026-10-01" };
  const total = async (d: string) => (await prisma.macros.aggregate({ where: { userId: a, date: new Date(`${d}T00:00:00Z`) }, _sum: { kcal: true } }))._sum.kcal ?? 0;

  it("el borrador sale pero no cuenta; «Anotar» suma una vez (idempotente) y desaparece", async () => {
    const r = await rec.createRecurring(a, { ...base, mealTemplateId: tpl });
    const before = await total("2026-10-25");
    expect((await rec.draftsFor(a, "2026-10-25")).map((x) => x.id)).toEqual([r.id]);
    expect(await total("2026-10-25")).toBe(before);
    expect(await rec.resolveDraft(a, r.id, "2026-10-25", "log")).toMatchObject({ already: false });
    expect(await rec.resolveDraft(a, r.id, "2026-10-25", "log")).toMatchObject({ already: true });
    expect(await total("2026-10-25")).toBe(before + 150);
    expect(await rec.draftsFor(a, "2026-10-25")).toEqual([]);
    expect((await rec.draftsFor(a, "2026-10-26")).length).toBe(1);
  });
  it("«Hoy no» no escribe nada y no vuelve a salir ese día", async () => {
    const [r] = await rec.listRecurring(a);
    await rec.resolveDraft(a, r.id, "2026-10-27", "skip");
    expect(await total("2026-10-27")).toBe(0);
    expect(await rec.draftsFor(a, "2026-10-27")).toEqual([]);
  });
  it("lo de otra cuenta da 404 y un día que no toca da 409", async () => {
    const [r] = await rec.listRecurring(a);
    await expect(rec.resolveDraft(b, r.id, "2026-10-28", "log")).rejects.toMatchObject({ status: 404 });
    await expect(rec.patchRecurring(b, r.id, { active: false })).rejects.toMatchObject({ status: 404 });
    await expect(rec.deleteRecurring(b, r.id)).rejects.toMatchObject({ status: 404 });
    await expect(rec.createRecurring(b, { ...base, mealTemplateId: tpl })).rejects.toMatchObject({ status: 404 });
    expect(await rec.draftsFor(b, "2026-10-28")).toEqual([]);
    const w = await rec.createRecurring(a, { ...base, mealTemplateId: tpl, repeat: "WEEKDAYS", weekdays: [1] });
    await expect(rec.resolveDraft(a, w.id, "2026-10-28", "log")).rejects.toMatchObject({ status: 409 }); // miércoles
  });
  it("en pausa no sale", async () => {
    const [r] = await rec.listRecurring(a);
    await rec.patchRecurring(a, r.id, { active: false });
    expect((await rec.draftsFor(a, "2026-11-02")).find((x) => x.id === r.id)).toBeUndefined();
  });

  it("ayuno: menor y sin fecha de nacimiento → 403 en todo; adulta empieza, no se solapa, edita y para", async () => {
    for (const u of [minor, nobirth]) {
      await expect(fast.startFast(u, { targetMinutes: 960 })).rejects.toMatchObject({ status: 403 });
      await expect(fast.putSchedule(u, { weekdays: [1], startTime: "20:00", targetMinutes: 960, active: true })).rejects.toMatchObject({ status: 403 });
      expect(await fast.fastingToday(u)).toBeNull();
    }
    expect((await fast.fastingOverview(minor)).access).toBe("MINOR");
    const now = new Date("2026-12-03T10:00:00Z");
    const f = await fast.startFast(a, { targetMinutes: 960, startAt: new Date("2026-12-02T20:00:00Z") }, now);
    await expect(fast.startFast(a, { targetMinutes: 600 }, now)).rejects.toMatchObject({ status: 409 });
    await expect(fast.patchFast(b, f.id, { stop: true }, now)).rejects.toMatchObject({ status: 404 });
    await expect(fast.patchFast(a, f.id, { startAt: new Date("2026-12-03T12:00:00Z") }, now)).rejects.toMatchObject({ status: 400 });
    const edited = await fast.patchFast(a, f.id, { startAt: new Date("2026-12-02T19:00:00Z") }, now);
    expect(edited.startAt).toBe("2026-12-02T19:00:00.000Z");
    const stopped = await fast.patchFast(a, f.id, { stop: true }, now);
    expect(stopped.endAt).toBe(now.toISOString());
    await expect(fast.startFast(a, { targetMinutes: 600, startAt: new Date("2026-12-03T09:00:00Z") }, now)).rejects.toMatchObject({ status: 409 });
  });
  it("horario: «Hoy» ofrece la ventana prevista sin arrancar nada", async () => {
    await fast.putSchedule(b, { weekdays: [4], startTime: "21:00", targetMinutes: 600, active: true });
    const now = new Date("2026-12-03T18:00:00Z"); // jueves 19:00 Madrid
    const today = await fast.fastingToday(b, now);
    expect(today?.status).toMatchObject({ state: "PLANNED", started: false });
    expect(await prisma.fast.count({ where: { userId: b } })).toBe(0);
  });
});
