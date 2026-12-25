// Integración con BD real (v3.11 E11): derechos RGPD de una ficha sin cuenta y ninguna ruta de salud sobre ella.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" | "ADMIN" } = { id: "", role: "COACH" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

const HAS_DB = Boolean(process.env.DATABASE_URL);
/** Todas las rutas de salud (`/api/health` a secas es el estado del servidor), descubiertas del árbol: una nueva entra sola en la batería. */
const MODS = import.meta.glob(["/src/app/api/recovery/**/route.ts", "/src/app/api/health/**/route.ts"]);
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type Handler = (r: NextRequest, x: never) => Promise<Response>;

describe.skipIf(!HAS_DB)("E11 · RGPD de las fichas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./service");
  let account: typeof import("@/lib/account/service");
  let one: typeof import("@/app/api/coach/athletes/[id]/route");
  let exp: typeof import("@/app/api/coach/athletes/[id]/export/route");
  let restr: typeof import("@/app/api/coach/athletes/[id]/restriction/route");
  let csv: typeof import("@/app/api/export/[kind]/route");
  const t = testStamp();
  const U: Record<string, string> = {};
  const day = new Date(Date.UTC(2030, 0, 7));
  const PASSWORD = "contraseña-larga-de-prueba";

  const req = (p: string, method = "GET", body?: unknown) =>
    new NextRequest(new URL(p, "http://localhost:3000"), { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;
  const as = (k: string, role: "ATHLETE" | "COACH" | "ADMIN" = "COACH") => void (current = { id: U[k], role });
  /** Ficha con plan, sesión, competición, papelera, menú, nota privada y fichero. */
  const full = async (alias: string) => {
    const id = (await svc.createManagedAthlete({ id: U.owner, role: "COACH" }, { alias, category: "Sub-18", notes: "Nota de la ficha", consent: true })).userId;
    const s = await prisma.trainingSession.create({ data: { userId: id, date: day, type: "STRENGTH", status: "COMPLETED", durationSec: 3600, sessionRpe: 6, title: "E11-SESION" } });
    const m = await prisma.planMeso.create({ data: { userId: id, code: "P1", name: "E11-PLAN", startDate: day, endDate: day, intro: [], weeks: [], variants: [], source: "MANUAL", status: "ACTIVE" } });
    await prisma.planDay.create({ data: { userId: id, mesoId: m.id, key: "P1|-|2030-01-07|1", code: "S1", date: day, title: "E11-DIA", type: "STRENGTH", sessionId: s.id, content: [{ kind: "table", rows: [{ exercise: "=E11-SENTADILLA", sets: "3 × 5", load: "60 kg", rir: "2", rest: "2′", how: "", ramp: false }] }] } });
    await prisma.calendarEvent.create({ data: { userId: id, type: "COMPETITION", title: "E11-COMPE", startAt: day } });
    await prisma.trashItem.create({ data: { userId: id, kind: "SESSION", label: "E11-PAPELERA", data: {} } });
    await prisma.mealMenu.create({ data: { authorId: U.owner, clientId: id, name: "E11-MENU", days: 1, draft: {} } });
    await prisma.managedFee.create({ data: { coachId: U.owner, userId: id, concept: "E11-CUOTA", amountCents: 1000, dueDate: day } });
    await prisma.personalRecord.create({ data: { userId: id, kind: "TRACK_TIME", trackDistanceM: 100, value: 12.3, achievedOn: day } });
    await prisma.proClientNote.create({ data: { authorId: U.owner, clientId: id, data: "sellado" } });
    return id;
  };

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./service");
    account = await import("@/lib/account/service");
    one = await import("@/app/api/coach/athletes/[id]/route");
    exp = await import("@/app/api/coach/athletes/[id]/export/route");
    restr = await import("@/app/api/coach/athletes/[id]/restriction/route");
    csv = await import("@/app/api/export/[kind]/route");
    const passwordHash = await (await import("@/lib/auth/password")).hashPassword(PASSWORD);
    for (const k of ["owner", "other"]) U[k] = (await prisma.user.create({ data: { email: `e11-${k}-${t}@test.dev`, role: "COACH", passwordHash } })).id;
    U.ath = (await prisma.user.create({ data: { email: `e11-ath-${t}@test.dev`, role: "ATHLETE", passwordHash } })).id;
  });

  afterAll(async () => {
    const ids = Object.values(U);
    await prisma.user.deleteMany({ where: { managedById: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  });

  it("exporta la ficha entera en JSON (con pie de autoría) y en CSV; el fichero no lleva el alias en el nombre", async () => {
    const id = await full("E11 Exporta");
    as("owner");
    const res = await exp.GET(req(`/api/coach/athletes/${id}/export`), ctx({ id }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).not.toMatch(/E11/);
    const j = await res.json();
    expect(j.notice).toBe(AUTHORSHIP_NOTICE);
    expect(j.ficha).toMatchObject({ alias: "E11 Exporta", category: "Sub-18", notes: "Nota de la ficha" });
    const text = JSON.stringify(j);
    for (const need of ["E11-SESION", "E11-PLAN", "E11-DIA", "E11-COMPE", "E11-PAPELERA", "E11-CUOTA"]) expect(text).toContain(need);
    expect(text).not.toContain("sellado"); // la nota privada de la profesional queda fuera de toda exportación (NC14)
    expect(text).not.toContain(U.owner);
    const tr = await csv.GET(req(`/api/export/training?fichaId=${id}`), ctx({ kind: "training" }));
    expect(await tr.text()).toContain("E11-SESION");
    const pl = await (await csv.GET(req(`/api/export/plan?fichaId=${id}`), ctx({ kind: "plan" }))).text();
    expect(pl).toContain("E11-DIA");
    expect(pl).toContain("'=E11-SENTADILLA"); // sin inyección de fórmulas
    // solo plan y entrenos: el resto de tipos no aceptan ficha
    expect((await csv.GET(req(`/api/export/recovery?fichaId=${id}`), ctx({ kind: "recovery" }))).status).toBe(404);
    // en la actividad de la entrenadora queda el hecho, sin alias
    const ev = await prisma.securityEvent.findMany({ where: { userId: U.owner, type: "DATA_EXPORTED" } });
    expect(ev.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(ev)).not.toContain("E11 Exporta");
  });

  it("otra entrenadora → 404 y una atleta → 403/404 en exportar, limitar y borrar; nada cambia", async () => {
    const id = await full("E11 Ajena");
    for (const [who, role] of [["other", "COACH"], ["ath", "ATHLETE"]] as const) {
      as(who, role);
      const all = [
        await exp.GET(req("/x"), ctx({ id })),
        await csv.GET(req(`/api/export/training?fichaId=${id}`), ctx({ kind: "training" })),
        await csv.GET(req(`/api/export/plan?fichaId=${id}`), ctx({ kind: "plan" })),
        await restr.PUT(req("/x", "PUT", { on: true }), ctx({ id })),
        await one.DELETE(req("/x", "DELETE", { confirm: "E11 Ajena" }), ctx({ id })),
      ];
      for (const r of all) {
        if (role === "COACH") expect(r.status).toBe(404);
        else expect([403, 404]).toContain(r.status);
        expect(await r.text()).not.toMatch(/E11-|E11 Ajena/);
      }
    }
    // una cuenta normal no es una ficha
    as("owner");
    expect((await one.DELETE(req("/x", "DELETE", { confirm: "" }), ctx({ id: U.ath }))).status).toBe(404);
    // `fichaId` vacío no cae en los datos propios
    expect((await csv.GET(req("/api/export/plan?fichaId="), ctx({ kind: "plan" }))).status).toBe(404);
    expect(await prisma.user.findUnique({ where: { id } })).toMatchObject({ processingRestrictedAt: null });
  });

  it("borrar exige el alias exacto y borra TODO: ninguna tabla conserva el id de la ficha, ni sus ficheros", async () => {
    const id = await full("E11 Borra");
    const dir = path.resolve(process.env.UPLOAD_DIR ?? (await import("@/lib/env")).env().UPLOAD_DIR, id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "x.bin"), "x");
    as("owner");
    for (const confirm of ["", "E11", "e11 borra", "ELIMINAR"]) expect((await one.DELETE(req("/x", "DELETE", { confirm }), ctx({ id }))).status).toBe(400);
    expect((await one.DELETE(req("/x", "DELETE"), ctx({ id }))).status).toBe(400);
    expect(await prisma.user.count({ where: { id } })).toBe(1);
    expect((await one.DELETE(req("/x", "DELETE", { confirm: "E11 Borra" }), ctx({ id }))).status).toBe(200);
    // todas las columnas de texto de todas las tablas de la app: el id no aparece en ninguna parte
    const cols = await prisma.$queryRaw<Array<{ t: string; c: string }>>`select table_name t, column_name c from information_schema.columns where table_schema = 'public' and data_type in ('text', 'jsonb') and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')`;
    expect(cols.length).toBeGreaterThan(500);
    const left: string[] = [];
    for (const tb of new Set(cols.map((c) => c.t))) {
      const where = cols.filter((c) => c.t === tb).map((c) => `position($1 in "${c.c}"::text) > 0`).join(" or ");
      const [{ n }] = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(`select count(*) n from "${tb}" where ${where}`, id);
      if (n) left.push(tb);
    }
    expect(left).toEqual([]);
    expect(existsSync(dir)).toBe(false);
    const ev = await prisma.securityEvent.findFirst({ where: { userId: U.owner, type: "PRIVACY_REQUEST" }, orderBy: { createdAt: "desc" } });
    expect(ev?.detail).toMatch(/art\. 17/);
    expect(ev?.detail).not.toContain("E11 Borra");
  }, 60_000);

  it("art. 18: limitar bloquea planificar, ver el plan, menús y sesiones, pero no exportar ni borrar; levantarla lo devuelve", async () => {
    const id = await full("E11 Limita");
    as("owner");
    const session = await import("@/lib/auth/session");
    const { portfolio } = await import("./portfolio");
    const { resolveMenuClient } = await import("@/lib/nutrition/menu-service");
    const { applyAssignment } = await import("@/lib/coach/multi-plan");
    await prisma.weekTemplate.create({ data: { userId: U.owner, name: `tpl-${t}`, days: [{ weekday: 0, title: "D", durationMin: 60, type: "STRENGTH", content: [] }] } });
    const tpl = await prisma.weekTemplate.findFirstOrThrow({ where: { userId: U.owner } });
    expect((await restr.PUT(req("/x", "PUT", { on: true }), ctx({ id }))).status).toBe(200);
    await expect(session.resolveAthleteId(current as never, id, "PLANNING", "write")).rejects.toMatchObject({ status: 403 });
    await expect(session.resolveAthleteId(current as never, id, "SESSIONS")).rejects.toMatchObject({ status: 403 });
    await expect(resolveMenuClient(current as never, id, "read")).rejects.toMatchObject({ status: 403 });
    const r = await applyAssignment(current as never, { source: { kind: "template", id: tpl.id }, start: "2030-01-07", athleteIds: [id], rpe: 6, confirm: true });
    expect(r.created).toEqual([]);
    expect(r.rejected).toHaveLength(1);
    expect((await portfolio(current)).find((x) => x.id === id)).toMatchObject({ restricted: true, planEnd: null, lastSession: null });
    const j = await (await exp.GET(req("/x"), ctx({ id }))).json();
    expect(JSON.stringify(j.privacy)).toMatch(/RESTRICTION/); // la propia ficha lo lleva anotado
    expect((await restr.PUT(req("/x", "PUT", { on: false }), ctx({ id }))).status).toBe(200);
    await expect(session.resolveAthleteId(current as never, id, "PLANNING", "write")).resolves.toBe(id);
    expect((await restr.PUT(req("/x", "PUT", { on: true }), ctx({ id }))).status).toBe(200);
    expect((await one.DELETE(req("/x", "DELETE", { confirm: "E11 Limita" }), ctx({ id }))).status).toBe(200);
  });

  it("retención: solo con los meses configurados por la entrenadora", async () => {
    const id = await full("E11 Retiene");
    const { portfolio } = await import("./portfolio");
    const { updatePrefs, getPrefs } = await import("@/lib/rules/prefs-service");
    as("owner");
    await prisma.managedAthlete.update({ where: { userId: id }, data: { archivedAt: new Date(Date.now() - 400 * 864e5) } });
    expect((await getPrefs(U.owner)).fichaRetentionMonths).toBeNull();
    expect((await portfolio(current)).find((x) => x.id === id)?.retentionDue).toBe(false);
    await updatePrefs(U.owner, { fichaRetentionMonths: 12 });
    expect((await portfolio(current)).find((x) => x.id === id)?.retentionDue).toBe(true);
    await updatePrefs(U.owner, { fichaRetentionMonths: 24 });
    expect((await portfolio(current)).find((x) => x.id === id)?.retentionDue).toBe(false);
    expect(await prisma.user.count({ where: { id } })).toBe(1); // avisar no borra
  });

  it("ninguna ruta de salud acepta una ficha: leer da 403/404 y ninguna escritura deja nada en ella", async () => {
    const id = await full("E11 Salud");
    as("owner");
    const routes = Object.keys(MODS).map((f) => f.slice("/src/app/api/".length, -"/route.ts".length)).filter((r) => r !== "health" && !/apple-health$|import/.test(r));
    expect(routes.length).toBeGreaterThan(30);
    // las que aceptan `athleteId` (de otra persona) tienen que rechazar la ficha
    for (const r of ["recovery", "recovery/morning", "recovery/injuries", "recovery/injuries/[id]/protocol", "recovery/body", "recovery/progress-photos"]) {
      const mod = (await MODS[`/src/app/api/${r}/route.ts`]()) as { GET: Handler };
      const res = await mod.GET(req(`/api/${r}?athleteId=${id}`), ctx({ id: "x" }));
      expect([403, 404], r).toContain(res.status);
    }
    const physio = await prisma.physioProtocol.create({ data: { ownerId: U.owner, title: "P", phases: [] } });
    const shares = (await import("@/app/api/recovery/physio/[id]/shares/route")) as unknown as { POST: Handler };
    expect((await shares.POST(req("/x", "POST", { athleteId: id }), ctx({ id: physio.id }))).status).toBe(403);
    // el resto (solo de la dueña) ignora `athleteId`: se llama a todo con la ficha en la URL y en el cuerpo
    const owned = await prisma.$queryRaw<Array<{ t: string }>>`select table_name t from information_schema.columns where table_schema = 'public' and column_name = 'userId'`;
    const count = async () => {
      const out: Record<string, number> = {};
      for (const { t: tb } of owned) out[tb] = Number((await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(`select count(*) n from "${tb}" where "userId" = $1`, id))[0].n);
      return out;
    };
    const before = await count();
    const body = { athleteId: id, userId: id, date: "2030-01-07", sleepHours: 8, area: "KNEE", pain: 3, startedOn: "2030-01-07", name: "x", enabled: true };
    for (const r of routes) {
      const mod = (await MODS[`/src/app/api/${r}/route.ts`]()) as Partial<Record<(typeof METHODS)[number], Handler>>;
      for (const m of METHODS) if (mod[m]) await mod[m]!(req(`/api/${r}?athleteId=${id}`, m, m === "GET" ? undefined : body), ctx({ id: "x", shareId: "x" }));
    }
    expect(await count()).toEqual(before);
    // sensaciones (molestias) de una sesión: también son salud
    const sessions = await import("@/app/api/training/sessions/route");
    const sBody = { date: "2030-01-08", type: "MIXED", status: "COMPLETED", durationSec: 600, sessionRpe: 3, title: "S" };
    expect((await sessions.POST(req(`/api/training/sessions?athleteId=${id}`, "POST", { ...sBody, feelings: [{ area: "KNEE", side: "LEFT", pain: 4 }] }), undefined)).status).toBe(403);
    expect((await sessions.POST(req(`/api/training/sessions?athleteId=${id}`, "POST", sBody), undefined)).status).toBe(201);
  }, 60_000);

  it("una entrenadora con fichas no puede borrar su cuenta (409 con el número); sin fichas, sí", async () => {
    const u = await prisma.user.create({ data: { email: `e11-baja-${t}@test.dev`, role: "COACH", passwordHash: (await prisma.user.findUniqueOrThrow({ where: { id: U.owner } })).passwordHash } });
    U.baja = u.id;
    const f = await svc.createManagedAthlete({ id: u.id, role: "COACH" }, { alias: "E11 Baja", category: "Sub-18", consent: true });
    await prisma.managedAthlete.update({ where: { userId: f.userId }, data: { archivedAt: new Date() } });
    await expect(account.deleteAccount(u.id, PASSWORD)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("1 ficha") });
    expect(await prisma.user.count({ where: { id: { in: [u.id, f.userId] } } })).toBe(2);
    current = { id: u.id, role: "COACH" };
    expect((await one.DELETE(req("/x", "DELETE", { confirm: "E11 Baja" }), ctx({ id: f.userId }))).status).toBe(200);
    await account.deleteAccount(u.id, PASSWORD);
    expect(await prisma.user.count({ where: { id: u.id } })).toBe(0);
  });
});
