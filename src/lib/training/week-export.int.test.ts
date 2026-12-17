// v3.9 AT10 · exportar la semana con BD real (datos sintéticos): el JSON se reimporta como plan sin pérdidas en lo
// planificado (misma versión = nada que importar, sin retirar días de otras semanas); una versión nueva de la semana
// solo toca esa semana; lanzamientos por tipo y sRPE; sin sensitive=1 no sale salud; otra cuenta no ve nada.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { testStamp } from "@/test/stamp";

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => null }));

const HAS_DB = Boolean(process.env.DATABASE_URL) && Boolean(process.env.TOTP_ENCRYPTION_KEY || process.env.DATA_ENCRYPTION_KEY);

describe.skipIf(!HAS_DB)("exportar la semana (BD real, AT10)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let files: typeof import("@/lib/planning/plan-import/files");
  let plan: typeof import("@/lib/planning/plan-import/service");
  let svc: typeof import("./week-export-service");
  let pure: typeof import("./week-export");
  const t = testStamp();
  const u: Record<string, string> = {};
  const fixture = readFileSync(join(__dirname, "../planning/plan-import/__fixtures__/plan-sintetico-v1.json"));
  const upload = (json: unknown) => files.parsePlanUpload([{ name: "semana.json", bytes: new TextEncoder().encode(JSON.stringify(json)) }]);
  const exportJson = async (user: string, sensitive = false) => pure.buildWeekJson(await svc.weekExportData(user, { week: "2027-01-06", sensitive, notice: AUTHORSHIP_NOTICE }));

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "secreto-auth-de-prueba";
    // El fixture es de enero de 2027: «hoy» es el martes siguiente a la semana exportada
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-12T10:00:00Z"));
    prisma = (await import("@/lib/prisma")).prisma;
    files = await import("@/lib/planning/plan-import/files");
    plan = await import("@/lib/planning/plan-import/service");
    svc = await import("./week-export-service");
    pure = await import("./week-export");
    for (const k of ["a", "b"]) u[k] = (await prisma.user.create({ data: { email: `wk-${k}-${t}@test.dev`, athleteProfile: { create: { prefs: { throwCount: { kinds: ["FULL"] } } } } } })).id;
    const rm = await import("@/lib/training/rm-service");
    await rm.addRm(u.a, { name: "Sentadilla", kg: 100 });
    await plan.commitPlanImport(u.a, await files.parsePlanUpload([{ name: "plan.json", bytes: new Uint8Array(fixture) }]));
    // La técnica del miércoles, hecha: 20 completos + 6 de calentamiento, sRPE 6 en 70 min
    const tech = await prisma.trainingSession.findFirstOrThrow({ where: { userId: u.a, date: new Date("2027-01-06") } });
    await prisma.trainingSession.update({ where: { id: tech.id }, data: { status: "COMPLETED", sessionRpe: 6, durationSec: 70 * 60, technical: { create: { event: "JAVELIN", quickCounts: { FULL: 20, WARMUP: 6 } } } } });
    // Salud de la semana (cifrada): zona propia, dolor de la sesión, control de la mañana y medidas del domingo
    const morning = await import("@/lib/recovery/morning-service");
    const zone = await morning.createZone(u.a, { name: "Zona sintética", side: "none", days: [1, 2, 3, 4, 5, 6, 7] });
    await (await import("@/lib/recovery/session-pain-service")).savePain(u.a, { sessionId: tech.id, moment: "DURING", zones: { [zone.id]: 4 }, savedAt: 1000 });
    await morning.saveMorning(u.a, { date: "2027-01-07", zones: { [zone.id]: 3 }, savedAt: 1000 });
    await (await import("@/lib/recovery/body-measures-service")).createMeasure(u.a, { date: "2027-01-10", girths: { cintura: 71.5 } });
    // Strava no sale
    await prisma.trainingSession.create({ data: { userId: u.a, date: new Date("2027-01-08"), type: "TRACK", status: "COMPLETED", title: "Rodaje importado", source: "STRAVA", externalId: `wk-${t}` } });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma.user.deleteMany({ where: { email: { contains: `-${t}@test.dev` } } });
  });

  it("JSON: plan de AT9 parcial + registro con lanzamientos por tipo, sRPE y carga; Strava fuera", async () => {
    const j = await exportJson(u.a);
    expect(j).toMatchObject({ format: "atlenza-plan", version: 1, notice: AUTHORSHIP_NOTICE, parcial: { desde: "2027-01-04", hasta: "2027-01-10" } });
    const reg = j.registro as { sesiones: Array<Record<string, unknown>>; lanzamientos: Record<string, unknown>; plan: Record<string, unknown>; sesionesImportadasOmitidas: number };
    expect(reg.plan).toMatchObject({ incluido: true, perdidas: [], sustituyeDias: false });
    const tech = reg.sesiones.find((s) => s.fecha === "2027-01-06")!;
    expect(tech).toMatchObject({ estado: "COMPLETED", srpe: 6, duracionMin: 70, carga: 420, lanzamientos: { cuentan: 20, todos: 26 } });
    expect(reg.lanzamientos).toMatchObject({ cuentan: 20, todos: 26, porTipo: { FULL: 20, WARMUP: 6 }, queCuentaConfigurado: true });
    expect(reg.sesionesImportadasOmitidas).toBe(1);
    expect(JSON.stringify(j)).not.toContain("Rodaje importado");
  });

  it("sin sensitive=1 no sale salud; con sensitive=1 sí (dolor, zonas y medidas)", async () => {
    const off = JSON.stringify(await exportJson(u.a));
    expect(off).not.toMatch(/Zona sintética|cintura|Cintura|71\.5|"salud"/);
    const md = pure.renderWeekMarkdown(await svc.weekExportData(u.a, { week: "2027-01-06", sensitive: false, notice: AUTHORSHIP_NOTICE }));
    expect(md).not.toMatch(/Zona sintética|Cintura/);
    const on = (await exportJson(u.a, true)) as { registro: { salud: Record<string, Array<Record<string, unknown>>> } };
    expect(on.registro.salud.dolorSesion[0]).toMatchObject({ fecha: "2027-01-06", momento: "Durante", zonas: { "Zona sintética": 4 } });
    expect(on.registro.salud.controlManana[0]).toMatchObject({ fecha: "2027-01-07", zonas: { "Zona sintética": 3 } });
    expect(on.registro.salud.medidas[0]).toMatchObject({ fecha: "2027-01-10", perimetros: { Cintura: 71.5 } });
  });

  it("ida y vuelta: reimportar el JSON de la semana no cambia nada ni retira la otra semana", async () => {
    const up = await upload(await exportJson(u.a));
    expect(up.skipped).toEqual([]);
    const p = await plan.previewPlanImport(u.a, up);
    expect(p.mesos[0]).toMatchObject({ code: "J1", version: "1", versionChanged: false, diff: { created: 0, changed: 0, unchanged: 2, removed: 0, keptDone: 0 } });
    const before = await prisma.planDay.findMany({ where: { userId: u.a }, orderBy: { key: "asc" }, select: { id: true, updatedAt: true, content: true } });
    const meso = await prisma.planMeso.findFirstOrThrow({ where: { userId: u.a } });
    await plan.commitPlanImport(u.a, up);
    expect(await prisma.planDay.findMany({ where: { userId: u.a }, orderBy: { key: "asc" }, select: { id: true, updatedAt: true, content: true } })).toEqual(before);
    const after = await prisma.planMeso.findFirstOrThrow({ where: { userId: u.a } });
    expect([after.weeks, after.intro, after.annexes, after.version]).toEqual([meso.weeks, meso.intro, meso.annexes, meso.version]);
  });

  it("una versión nueva de la semana solo toca esa semana", async () => {
    const j = (await exportJson(u.a)) as { mesociclo: { version: string }; semanas: Array<{ dias: Array<{ bloques: Array<{ tipo: string; filas?: Array<Record<string, unknown>> }> }> }> };
    j.mesociclo.version = "1b";
    j.semanas[0].dias[0].bloques.find((b) => b.tipo === "tabla")!.filas![1].pctRm = 77.5;
    const up = await upload(j);
    const p = await plan.previewPlanImport(u.a, up);
    expect(p.mesos[0]).toMatchObject({ versionChanged: true, diff: { created: 0, changed: 1, removed: 0 } });
    const week2 = await prisma.planDay.findFirstOrThrow({ where: { userId: u.a, date: new Date("2027-01-11") } });
    await plan.commitPlanImport(u.a, up);
    expect(await prisma.planDay.findFirstOrThrow({ where: { id: week2.id } })).toEqual(week2);
    const mon = await prisma.planDay.findFirstOrThrow({ where: { userId: u.a, date: new Date("2027-01-04") } });
    expect(JSON.stringify(mon.content)).toContain("77,5 %");
    expect(((await prisma.planMeso.findFirstOrThrow({ where: { userId: u.a } })).weeks as unknown[]).length).toBe(2);
  });

  it("otra cuenta: la misma semana no trae nada de la dueña", async () => {
    const j = await exportJson(u.b, true);
    expect(j.format).toBe("atlenza-semana");
    expect(JSON.stringify(j)).not.toMatch(/Fuerza A|Técnica de lanzamiento|Zona sintética|J1/);
  });

  it("semana no válida → 400", () => {
    expect(() => svc.weekRange("2027-02-30")).toThrow(/Semana no válida/);
    expect(svc.weekRange("2027-01-10")).toEqual({ monday: "2027-01-04", sunday: "2027-01-10" });
  });
});
