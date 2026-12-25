// Integración con BD real: importar el plan, reimportar sin duplicar, respetar lo
// ya hecho y cambiar de versión. Datos ficticios construidos en el test.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { ParsedUpload } from "./files";
import type { ParsedDay, ParsedMeso } from "./types";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const table = (exercise: string) => [{ kind: "table" as const, rows: [{ exercise, sets: "3 × 5", load: "80 %", rir: "2", rest: "3 min", how: "", ramp: false }] }];

function day(meso: string, date: string | null, title: string, extra: Partial<ParsedDay> = {}): ParsedDay {
  const variant = extra.variant ?? null;
  return {
    key: `${meso}|${variant ?? "-"}|${date ?? `D${extra.relDay}`}|1`,
    meso,
    variant,
    week: 1,
    code: "S1",
    date,
    relDay: null,
    weekday: "LUNES",
    title,
    durationMin: 90,
    competition: false,
    type: "STRENGTH",
    weekTitle: "Entrada",
    blocks: table(title),
    ...extra,
  };
}

function meso(code: string, start: string, end: string, days: ParsedDay[], extra: Partial<ParsedMeso> = {}): ParsedMeso {
  return {
    code,
    name: "Acumulación de prueba",
    start,
    end,
    version: "1",
    intro: [],
    annexes: [],
    weeks: [{ variant: null, number: 1, title: "Entrada", start, end: start, text: "" }],
    days,
    variants: [],
    defaultVariant: null,
    warnings: [],
    ...extra,
  };
}

const m5 = (titles = ["Sentadilla", "Press", "Snatch"]) =>
  meso("M5", "2026-10-26", "2026-11-22", [day("M5", "2026-10-26", titles[0]), day("M5", "2026-10-27", titles[1]), ...(titles[2] ? [day("M5", "2026-10-28", titles[2])] : [])]);

const m9 = meso(
  "M9",
  "2027-02-15",
  "2027-02-28",
  [
    day("M9", "2027-02-15", "Taper A", { variant: "A" }),
    day("M9", "2027-02-26", "CAMPEONATO DE ESPAÑA", { variant: "A-V", week: 2, competition: true, type: "TECHNICAL" }),
    day("M9", "2027-02-27", "CAMPEONATO DE ESPAÑA", { variant: "A-S", week: 2, competition: true, type: "TECHNICAL" }),
    day("M9", "2027-02-15", "Carga B", { variant: "B" }),
    day("M9", "2027-02-22", "Carga B 2", { variant: "B", week: 2 }),
  ],
  {
    variants: [
      { code: "A-V", label: "A viernes" },
      { code: "A-S", label: "A sábado" },
      { code: "B", label: "B" },
    ],
    defaultVariant: "B",
  },
);

const m16 = meso(
  "M16",
  "2027-07-12",
  "2027-09-05",
  [
    day("M16", "2027-07-12", "Recuperación", { variant: "N" }),
    day("M16", "2027-08-02", "Descanso activo", { week: 4 }),
    day("M16", null, "Snatch ligero", { variant: "C", relDay: -5, code: "C·D−5" }),
    day("M16", null, "EUROPEO SUB-23", { variant: "C", relDay: 0, code: "C·D", competition: true }),
  ],
  {
    variants: [
      { code: "N", label: "Plan normal" },
      { code: "C", label: "Si me clasifico" },
    ],
    defaultVariant: "N",
  },
);

const upload = (...mesos: ParsedMeso[]): ParsedUpload => ({ mesos, skipped: [], labelled: [] });

describe.skipIf(!HAS_DB)("plan importado (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./service");
  let userId: string;

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./service");
    userId = (await prisma.user.create({ data: { email: `plan-${Date.now()}@test.dev` } })).id;
  });
  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
  });

  const planned = (where: object = {}) =>
    prisma.trainingSession.findMany({ where: { userId, ...where }, orderBy: [{ date: "asc" }, { title: "asc" }], select: { id: true, date: true, title: true, status: true, cycleId: true } });
  const titles = async (where: object = {}) => (await planned(where)).map((s) => `${s.date.toISOString().slice(0, 10)} ${s.title}`);

  it("importa: sesiones planificadas solo de la versión activa, ciclos y vista previa", async () => {
    const preview = await svc.previewPlanImport(userId, upload(m5(), m9, m16));
    expect(preview.totalDays).toBe(12);
    expect(preview.mesos.map((m) => [m.code, m.diff.created, m.currentVariant])).toEqual([
      ["M5", 3, null],
      ["M9", 5, null],
      ["M16", 4, null],
    ]);

    const r = await svc.commitPlanImport(userId, upload(m5(), m9, m16));
    // M5: 3 · M9 (B): 2 · M16 (N): 1 + 1 común; la rama C no tiene fecha hasta elegirla.
    expect(r).toMatchObject({ days: 12, sessionsCreated: 7, events: 0 });
    expect(await titles()).toEqual([
      "2026-10-26 Sentadilla",
      "2026-10-27 Press",
      "2026-10-28 Snatch",
      "2027-02-15 Carga B",
      "2027-02-22 Carga B 2",
      "2027-07-12 Recuperación",
      "2027-08-02 Descanso activo",
    ]);
    expect((await planned()).every((s) => s.status === "PLANNED")).toBe(true);

    const cycles = await prisma.trainingCycle.findMany({ where: { userId }, orderBy: [{ level: "asc" }, { startDate: "asc" }] });
    expect(cycles.filter((c) => c.level === "MACRO").map((c) => [c.name, c.startDate.toISOString().slice(0, 10), c.endDate.toISOString().slice(0, 10)])).toEqual([
      ["Temporada 2026-27", "2026-10-26", "2027-09-05"],
    ]);
    expect(cycles.filter((c) => c.level === "MESO").map((c) => [c.name, c.phase])).toEqual([
      ["M5 · Acumulación de prueba", "GENERAL_PREP"],
      ["M9 · Acumulación de prueba", "GENERAL_PREP"],
      ["M16 · Acumulación de prueba", "GENERAL_PREP"],
    ]);
    // La sesión del lunes cuelga del microciclo S1 de M5.
    const s1 = cycles.find((c) => c.level === "MICRO" && c.name.startsWith("M5 · S1"));
    expect((await planned({ title: "Sentadilla" }))[0].cycleId).toBe(s1?.id);
  });

  it("reimportar lo mismo no cambia nada", async () => {
    const preview = await svc.previewPlanImport(userId, upload(m5(), m9, m16));
    expect(preview.mesos.map((m) => [m.diff.created, m.diff.changed, m.diff.unchanged])).toEqual([
      [0, 0, 3],
      [0, 0, 5],
      [0, 0, 4],
    ]);
    const before = (await planned()).map((s) => s.id);
    const r = await svc.commitPlanImport(userId, upload(m5(), m9, m16));
    expect(r.sessionsCreated).toBe(0);
    expect((await planned()).map((s) => s.id)).toEqual(before);
  });

  it("versión nueva del PDF: actualiza lo planificado, respeta lo hecho y retira lo que sobra", async () => {
    // Registrar como hecha con el mismo camino que la UI (PATCH = sustituir conservando el id).
    const [mon] = await planned({ title: "Sentadilla" });
    expect(mon.cycleId).not.toBeNull();
    const training = await import("@/lib/training/service");
    const { createSessionSchema } = await import("@/lib/training/schemas");
    await training.updateTrainingSession(
      userId,
      mon.id,
      createSessionSchema.parse({ type: "MIXED", date: "2026-10-26", status: "COMPLETED", title: "Sentadilla (hecha)", durationSec: 5400, sessionRpe: 7 }),
    );
    // Conserva el microciclo y el enlace con el día del plan.
    expect(await prisma.trainingSession.findUnique({ where: { id: mon.id }, select: { status: true, cycleId: true } })).toEqual({ status: "COMPLETED", cycleId: mon.cycleId });
    expect((await svc.planDayForSession(userId, mon.id))?.title).toBe("Sentadilla");

    const v2 = m5(["Sentadilla pesada", "Press inclinado", ""]);
    const preview = await svc.previewPlanImport(userId, upload(v2));
    expect(preview.mesos[0].diff).toEqual({ created: 0, changed: 1, unchanged: 0, removed: 1, keptDone: 1 });

    const r = await svc.commitPlanImport(userId, upload(v2));
    expect(r).toMatchObject({ keptDone: 1, sessionsUpdated: 1, sessionsRemoved: 1, removedDays: 1 });
    expect(await titles({ date: { lt: new Date("2027-01-01") } })).toEqual(["2026-10-26 Sentadilla (hecha)", "2026-10-27 Press inclinado"]);
    // El día sigue enlazado a la sesión hecha (el detalle muestra el plan).
    expect((await svc.planDayForSession(userId, mon.id))?.title).toBe("Sentadilla pesada");
  });

  it("cambiar de versión: A (compito el viernes) crea su competición y retira la B", async () => {
    await expect(svc.setPlanVariant(userId, "M9", "Z")).rejects.toThrow(/no existe/);
    await svc.setPlanVariant(userId, "M9", "A-V");
    expect(await titles({ date: { gte: new Date("2027-02-01"), lt: new Date("2027-03-01") } })).toEqual(["2027-02-15 Taper A", "2027-02-26 CAMPEONATO DE ESPAÑA"]);
    const events = await prisma.calendarEvent.findMany({ where: { userId } });
    expect(events.map((e) => [e.type, e.title, e.startAt.toISOString().slice(0, 10)])).toEqual([["COMPETITION", "CAMPEONATO DE ESPAÑA", "2027-02-26"]]);

    await svc.setPlanVariant(userId, "M9", "B");
    expect(await titles({ date: { gte: new Date("2027-02-01"), lt: new Date("2027-03-01") } })).toEqual(["2027-02-15 Carga B", "2027-02-22 Carga B 2"]);
    expect(await prisma.calendarEvent.count({ where: { userId } })).toBe(0);
  });

  it("rama «Si me clasifico»: pide la fecha de la competición y cuenta hacia atrás", async () => {
    await expect(svc.setPlanVariant(userId, "M16", "C")).rejects.toThrow(/indica su fecha/);
    await svc.setPlanVariant(userId, "M16", "C", "2027-07-24");
    expect(await titles({ date: { gte: new Date("2027-07-01") } })).toEqual(["2027-07-19 Snatch ligero", "2027-07-24 EUROPEO SUB-23", "2027-08-02 Descanso activo"]);
    const overview = await svc.planOverview(userId);
    expect(overview.find((m) => m.code === "M16")).toMatchObject({ variant: "C", anchorDate: "2027-07-24" });
    expect(overview.find((m) => m.code === "M16")?.variants).toEqual([
      { code: "N", label: "Plan normal", needsAnchor: false },
      { code: "C", label: "Si me clasifico", needsAnchor: true },
    ]);
  });

  it("borrar un bloque quita lo planificado y deja lo hecho", async () => {
    const r = await svc.deletePlanMeso(userId, "M5");
    expect(r).toEqual({ sessionsRemoved: 1 });
    expect(await titles({ date: { lt: new Date("2027-01-01") } })).toEqual(["2026-10-26 Sentadilla (hecha)"]);
    expect(await prisma.planMeso.count({ where: { userId, code: "M5" } })).toBe(0);
    expect(await prisma.trainingCycle.count({ where: { userId, name: { startsWith: "M5" } } })).toBe(0);
  });
});

// v3.9 AT9 · Plan en JSON por el mismo camino: vista previa con kg de la RM actual, versión y diff por día.
describe.skipIf(!HAS_DB)("plan JSON versionado (BD real, AT9)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./service");
  let files: typeof import("./files");
  let userId: string;
  const bytes = (v: 1 | 2) => new Uint8Array(readFileSync(join(__dirname, "__fixtures__", `plan-sintetico-v${v}.json`)));
  const parse = (v: 1 | 2) => files.parsePlanUpload([{ name: `plan-v${v}.json`, bytes: bytes(v) }]);

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./service");
    files = await import("./files");
    userId = (await prisma.user.create({ data: { email: `plan-json-${Date.now()}@test.dev` } })).id;
    const rm = await import("@/lib/training/rm-service");
    await rm.addRm(userId, { name: "Sentadilla", kg: 100 });
    await rm.addRm(userId, { name: "Press banca", kg: 80 });
  });
  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
  });

  it("un JSON no válido no se importa y dice el campo", async () => {
    const bad = JSON.parse(new TextDecoder().decode(bytes(1)));
    bad.semanas[0].dias[0].fecha = "2027-13-01";
    const up = await files.parsePlanUpload([{ name: "malo.json", bytes: new TextEncoder().encode(JSON.stringify(bad)) }]);
    expect(up.mesos).toEqual([]);
    expect(up.skipped[0].errors).toContain("semanas[0].dias[0].fecha: esa fecha no existe");
  });

  it("v1: vista previa con los kg calculados con la RM actual; importar crea lo planificado", async () => {
    const up = await parse(1);
    const p = await svc.previewPlanImport(userId, up);
    const m = p.mesos[0];
    expect(m).toMatchObject({ code: "J1", version: "1", previousVersion: null, versionChanged: false, diff: { created: 3, changed: 0, unchanged: 0, removed: 0, keptDone: 0 } });
    expect(m.missingRm).toEqual([]);
    const mon = m.dayDiff.find((d) => d.date === "2027-01-04")!;
    expect(mon.status).toBe("new");
    expect(mon.rows!.map((r) => [r.exercise, r.load, r.kg])).toEqual([
      ["Sentadilla", "50 %", "50 kg"],
      ["Sentadilla", "75 %", "75 kg"],
      ["Press banca", "70 %", "55 kg"],
      ["Plancha", "", null],
    ]);
    expect(m.dayDiff.find((d) => d.date === "2027-01-11")!.rows!.map((r) => r.kg)).toEqual(["80 kg", "40 kg"]);

    const r = await svc.commitPlanImport(userId, up);
    expect(r).toMatchObject({ days: 3, sessionsCreated: 3 });
    const meso = await prisma.planMeso.findUniqueOrThrow({ where: { userId_code: { userId, code: "J1" } } });
    expect([meso.version, meso.source]).toEqual(["1", "IMPORT"]);
  });

  it("reimportar la misma versión no cambia nada", async () => {
    const up = await parse(1);
    const p = await svc.previewPlanImport(userId, up);
    expect(p.mesos[0]).toMatchObject({ versionChanged: false, diff: { created: 0, changed: 0, unchanged: 3, removed: 0, keptDone: 0 } });
    expect(p.mesos[0].dayDiff.every((d) => d.status === "unchanged")).toBe(true);
    const before = await prisma.trainingSession.findMany({ where: { userId }, orderBy: { date: "asc" }, select: { id: true, updatedAt: true } });
    const days = await prisma.planDay.findMany({ where: { userId }, orderBy: { key: "asc" }, select: { id: true, updatedAt: true } });
    await svc.commitPlanImport(userId, up);
    expect(await prisma.planDay.findMany({ where: { userId }, orderBy: { key: "asc" }, select: { id: true, updatedAt: true } })).toEqual(days);
    expect((await prisma.trainingSession.findMany({ where: { userId }, orderBy: { date: "asc" }, select: { id: true } })).map((s) => s.id)).toEqual(before.map((s) => s.id));
  });

  it("v2: dice qué días cambian y qué kg suben o bajan; al aceptar solo toca lo planificado", async () => {
    // La sesión de la semana 2 ya está hecha: no se toca.
    const done = (await prisma.trainingSession.findMany({ where: { userId, date: new Date("2027-01-11") } }))[0];
    await prisma.trainingSession.update({ where: { id: done.id }, data: { status: "COMPLETED", title: "Fuerza B (hecha)", sessionRpe: 7 } });

    const up = await parse(2);
    const p = await svc.previewPlanImport(userId, up);
    const m = p.mesos[0];
    expect(m).toMatchObject({ version: "2", previousVersion: "1", versionChanged: true, diff: { created: 0, changed: 2, unchanged: 0, removed: 0, keptDone: 1 } });
    const byDate = new Map(m.dayDiff.map((d) => [d.date, d]));
    expect(byDate.get("2027-01-04")!.kgChanges).toEqual([
      { exercise: "Sentadilla", before: "75 kg", after: "70 kg", direction: "down" },
      { exercise: "Press banca", before: "55 kg", after: "60 kg", direction: "up" },
    ]);
    expect(byDate.get("2027-01-04")!.throwCap).toBeUndefined();
    // Solo cambia el tope de lanzamientos
    expect(byDate.get("2027-01-06")).toMatchObject({ status: "changed", kgChanges: [], throwCap: { before: 30, after: 25 } });
    expect(byDate.get("2027-01-11")!.status).toBe("done");

    const r = await svc.commitPlanImport(userId, up);
    expect(r).toMatchObject({ keptDone: 1, sessionsUpdated: 2, sessionsCreated: 0 });
    const after = await prisma.trainingSession.findUniqueOrThrow({ where: { id: done.id } });
    expect([after.status, after.title, after.sessionRpe]).toEqual(["COMPLETED", "Fuerza B (hecha)", 7]);
    expect((await prisma.planMeso.findUniqueOrThrow({ where: { userId_code: { userId, code: "J1" } } })).version).toBe("2");

    // Y reimportar la v2 ya no cambia nada.
    const again = await svc.previewPlanImport(userId, await parse(2));
    expect(again.mesos[0]).toMatchObject({ versionChanged: false, diff: { created: 0, changed: 0, removed: 0 } });
  });
});
