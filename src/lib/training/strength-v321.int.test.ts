// Integración con BD real (v3.21): tipos de serie y superseries al guardar, editar y recuperar; series semanales por grupo.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { testStamp } from "@/test/stamp";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("fuerza v3.21 (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./service");
  let weekly: typeof import("./weekly-sets-service");
  let schemas: typeof import("./schemas");
  const t = testStamp();
  let userId: string;
  let otherId: string;
  let squat: string;
  let row: string;
  const day = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const body = (date: string, sets: object[], extra: object = {}) => schemas.createSessionSchema.parse({ type: "STRENGTH", date, strength: { sets }, ...extra });
  const saved = (id: string) => prisma.strengthSet.findMany({ where: { strengthSession: { sessionId: id } }, orderBy: { order: "asc" } });

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./service");
    weekly = await import("./weekly-sets-service");
    schemas = await import("./schemas");
    userId = (await prisma.user.create({ data: { email: `v321a-${t}@test.dev` } })).id;
    otherId = (await prisma.user.create({ data: { email: `v321b-${t}@test.dev` } })).id;
    squat = (await prisma.exercise.create({ data: { name: `Sentadilla ${t}`, userId, primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES"] } })).id;
    row = (await prisma.exercise.create({ data: { name: `Remo ${t}`, userId, primaryMuscle: "BACK" } })).id;
  });

  afterAll(async () => {
    await prisma.trainingSession.deleteMany({ where: { userId: { in: [userId, otherId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
  });

  const mix = () => [
    { exerciseId: squat, reps: 5, weightKg: 40, isWarmup: true, setType: "AMRAP", groupKey: 9 },
    { exerciseId: squat, reps: 5, weightKg: 100, rpe: 8, groupKey: 9 },
    { exerciseId: squat, reps: 10, weightKg: 120, setType: "DROP", groupKey: 9 },
    { exerciseId: row, reps: 6, weightKg: 200, setType: "CLUSTER", clusterReps: 2, clusterRestSec: 15, groupKey: 9 },
    { exerciseId: row, reps: 8, weightKg: 60, setType: "AMRAP" },
  ];

  it("guarda tipo, cluster y superserie; descendente y cluster no estiman 1RM ni dan marca personal", async () => {
    const s = await svc.createTrainingSession(userId, null, body(day(0), mix()));
    const sets = await saved(s.id);
    expect(sets.map((x) => [x.setType, x.clusterReps, x.clusterRestSec, x.groupKey])).toEqual([[null, null, null, 1], [null, null, null, 1], ["DROP", null, null, 1], ["CLUSTER", 2, 15, 1], ["AMRAP", null, null, null]]);
    expect(sets.map((x) => x.est1RmKg != null)).toEqual([false, true, false, false, true]);
    const pr = await prisma.personalRecord.findFirst({ where: { userId, exerciseId: row, kind: "ONE_RM" } });
    expect(pr!.value).toBeLessThan(100);
  });

  it("recuperar de la papelera conserva tipos y superseries", async () => {
    const { trashSession, restoreTrash } = await import("@/lib/account/trash");
    const s = await svc.createTrainingSession(userId, null, body(day(-40), mix()));
    const { id: trashId } = await trashSession(userId, s.id);
    await restoreTrash(userId, trashId);
    const back = await prisma.trainingSession.findFirstOrThrow({ where: { userId, date: new Date(`${day(-40)}T00:00:00Z`) } });
    expect((await saved(back.id)).map((x) => [x.setType, x.clusterReps, x.groupKey])).toEqual([[null, null, 1], [null, null, 1], ["DROP", null, 1], ["CLUSTER", 2, 1], ["AMRAP", null, null]]);
  });

  it("series de la semana: solo hechas y propias, sin la que se edita", async () => {
    const { mondayOf } = await import("./weekly-sets");
    const week = mondayOf(day(0))!;
    await svc.createTrainingSession(userId, null, body(day(0), [{ exerciseId: squat, reps: 5, weightKg: 100 }], { status: "PLANNED" }));
    const extra = await svc.createTrainingSession(userId, null, body(day(0), [{ exerciseId: squat, reps: 5, weightKg: 100 }, { exerciseId: squat, reps: 5, weightKg: 100 }]));
    const all = await weekly.weeklySetTallies(userId);
    expect(Object.keys(all)).toHaveLength(4);
    expect(all[week].muscles).toEqual({ QUADS: { direct: 3, secondary: 0 }, GLUTES: { direct: 0, secondary: 3 }, BACK: { direct: 2, secondary: 0 } });
    expect((await weekly.weeklySetTallies(userId, { excludeSessionId: extra.id }))[week].muscles.QUADS).toEqual({ direct: 1, secondary: 0 });
    // al editar una sesión antigua, su semana también viene
    const old = await weekly.weeklySetTallies(userId, { date: new Date(`${day(-40)}T00:00:00Z`) });
    expect(old[mondayOf(day(-40))!].muscles.QUADS).toEqual({ direct: 1, secondary: 0 });
    expect((await weekly.weeklySetTallies(otherId))[week]).toEqual({ muscles: {}, noMuscle: {} });
  });

  it("discos y pauta: sin valor de partida, y lo inválido se rechaza sin tocar lo guardado", async () => {
    const { getPrefs, updatePrefs } = await import("@/lib/rules/prefs-service");
    const p = await getPrefs(userId);
    expect([p.plates, p.weeklySets]).toEqual([null, null]);
    const plates = { barKg: 20, plates: [{ kg: 1.25, pairs: 1 }] };
    await updatePrefs(userId, { plates });
    await expect(updatePrefs(userId, { plates: { barKg: 20, plates: [{ kg: 1.1, pairs: 1 }] } })).rejects.toThrow();
    await expect(updatePrefs(userId, { weeklySets: { goal: "fuerza", level: "avanzado", own: { QUADS: { min: 9, max: 3 } } } })).rejects.toThrow();
    expect((await getPrefs(userId)).plates).toEqual(plates);
  });

  it("el grupo muscular se cambia solo en un ejercicio propio", async () => {
    const { updateExercise } = await import("./exercise-library");
    expect((await updateExercise(userId, row, { primaryMuscle: "BACK", secondaryMuscles: ["BICEPS"], loadType: "DUMBBELL" })).secondaryMuscles).toEqual(["BICEPS"]);
    await expect(updateExercise(otherId, row, { primaryMuscle: "CHEST" })).rejects.toMatchObject({ status: 404 });
  });
});
