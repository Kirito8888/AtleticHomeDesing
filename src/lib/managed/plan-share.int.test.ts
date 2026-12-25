// Integración con BD real (v3.11 E5): PDF/impresión, enlace público de solo lectura y .ics del plan de una ficha.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" } = { id: "", role: "COACH" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));
const printed: string[] = [];
vi.mock("@/lib/study/pdf-render", () => ({ assertPdfCapacity: () => undefined, renderPdf: async (html: string) => (printed.push(html), new TextEncoder().encode("%PDF-falso")) }));

const HAS_DB = Boolean(process.env.DATABASE_URL);
const unfold = (s: string) => s.replace(/\r\n[ \t]/g, "");

describe.skipIf(!HAS_DB)("E5 · entrega a la atleta (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./plan-share-service");
  let dates: typeof import("@/lib/dates");
  let links: typeof import("@/app/api/coach/athletes/[id]/plan-links/route");
  let link: typeof import("@/app/api/coach/athletes/[id]/plan-links/[linkId]/route");
  let page: typeof import("@/app/api/shared/plan/[token]/route");
  let ics: typeof import("@/app/api/shared/plan/[token]/ics/route");
  let pdf: typeof import("@/app/api/coach/athletes/[id]/plan/pdf/route");
  const t = testStamp();
  const U: Record<string, string> = {};
  let ficha: string;
  let ipN = 1;
  const req = (p: string, method = "GET", body?: unknown, ip?: string) =>
    new NextRequest(new URL(p, "http://localhost:3000"), { method, headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": ip ?? `203.0.113.${ipN++}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;
  const as = (k: string, role: "ATHLETE" | "COACH" = "COACH") => void (current = { id: U[k], role });
  const create = async (body: unknown = {}) => {
    const res = await links.POST(req("/x", "POST", body), ctx({ id: ficha }));
    return { status: res.status, body: (await res.json()) as { id: string; url: string; icsUrl: string; expiresAt: string } };
  };
  const tokenOf = (url: string) => url.split("/").pop()!;
  const open = async (token: string) => [(await page.GET(req("/x"), ctx({ token }))).status, (await ics.GET(req("/x"), ctx({ token }))).status];

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./plan-share-service");
    dates = await import("@/lib/dates");
    links = await import("@/app/api/coach/athletes/[id]/plan-links/route");
    link = await import("@/app/api/coach/athletes/[id]/plan-links/[linkId]/route");
    page = await import("@/app/api/shared/plan/[token]/route");
    ics = await import("@/app/api/shared/plan/[token]/ics/route");
    pdf = await import("@/app/api/coach/athletes/[id]/plan/pdf/route");
    for (const [k, role] of [["owner", "COACH"], ["other", "COACH"], ["ath", "ATHLETE"]] as const) U[k] = (await prisma.user.create({ data: { email: `e5-${k}-${t}@test.dev`, role, passwordHash: "x" } })).id;
    ficha = (await (await import("./service")).createManagedAthlete({ id: U.owner, role: "COACH" }, { alias: "E5 <b>Alias</b>", category: "CATEGORIA-PRIVADA", notes: "NOTA-FICHA-PRIVADA", consent: true })).userId;
    const now = dates.today();
    const meso = (code: string, name: string, from: number, to: number, status: "ACTIVE" | "DRAFT") =>
      prisma.planMeso.create({ data: { userId: ficha, code, name, startDate: dates.addDays(now, from), endDate: dates.addDays(now, to), intro: [{ title: "Cómo leer", text: "E5-INTRO" }], annexes: [], weeks: [{ variant: null, number: 1, title: "Carga", start: null, end: null, text: "" }], variants: [], source: "MANUAL", status } });
    const [live, draft, old] = [await meso("P1", "E5-VIGENTE", 0, 13, "ACTIVE"), await meso("P2", "E5-BORRADOR", 0, 13, "DRAFT"), await meso("P3", "E5-TERMINADO", -30, -10, "ACTIVE")];
    const s = await prisma.trainingSession.create({ data: { userId: ficha, date: dates.addDays(now, 1), type: "STRENGTH", status: "PLANNED", title: "E5-FUERZA (versión suave)", notes: "NOTA-SESION-PRIVADA", feelings: [{ area: "KNEE", pain: 7 }] } });
    await prisma.trainingSession.create({ data: { userId: ficha, date: dates.addDays(now, 2), type: "TRACK", status: "SKIPPED", title: "E5-SALTADA" } });
    const table = [{ kind: "table", rows: [{ exercise: "<script>alert(1)</script> Sentadilla", sets: "3 × 5", load: "80 %", rir: "2", rest: "2′", how: "", ramp: false }] }, { kind: "why", text: "E5-PORQUE" }];
    await prisma.oneRepMax.create({ data: { userId: ficha, name: "Peso muerto", nameKey: "peso muerto", kg: 100, effectiveFrom: dates.addDays(now, -5) } });
    for (const [m, title] of [[live, "E5-DIA"], [draft, "E5-DIA-BORRADOR"], [old, "E5-DIA-VIEJO"]] as const) await prisma.planDay.create({ data: { userId: ficha, mesoId: m.id, key: `${m.code}|1`, code: "S1", week: 1, date: dates.addDays(now, 1), title, type: "STRENGTH", content: table, ...(m === live ? { sessionId: s.id } : {}) } });
    await prisma.calendarEvent.create({ data: { userId: ficha, type: "COMPETITION", title: "E5-COMPE", description: "DESCRIPCION-PRIVADA", startAt: dates.addDays(now, 5), location: "Pista" } });
    await prisma.calendarEvent.create({ data: { userId: ficha, type: "OTHER", title: "E5-OTRO-EVENTO", startAt: dates.addDays(now, 5) } });
  });
  afterAll(async () => {
    const ids = Object.values(U);
    await prisma.user.deleteMany({ where: { managedById: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  });
  const PRIVATE = /PRIVADA|BORRADOR|VIEJO|TERMINADO|PORQUE|<script>|<b>Alias|versión suave/i;

  it("crear: 30 días por defecto y 90 como mucho; la BD solo guarda el hash; el listado no trae token", async () => {
    as("owner");
    const a = await create();
    expect(a.status).toBe(201);
    const token = tokenOf(a.body.url);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Math.round((Date.parse(a.body.expiresAt) - Date.now()) / 864e5)).toBe(30);
    expect(a.body.icsUrl).toBe(`${a.body.url}/ics`);
    const row = await prisma.planShare.findUniqueOrThrow({ where: { id: a.body.id } });
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    const list = await (await links.GET(req("/x"), ctx({ id: ficha }))).json();
    expect(Object.keys(list.links[0]).sort()).toEqual(["createdAt", "expiresAt", "id"]);
    for (const days of [0, 91, 1.5, "7"]) expect((await create({ days })).status).toBe(400);
    expect((await create({ days: 90 })).status).toBe(201);
    expect(JSON.stringify(await prisma.securityEvent.findMany({ where: { userId: U.owner } }))).not.toMatch(new RegExp(`${token}|Alias`));
  });

  it("página pública: el plan activo y vigente con el alias escapado; ni borradores, ni notas, ni salud; sin scripts y con CSP", async () => {
    as("owner");
    const token = tokenOf((await create()).body.url);
    current = { id: "", role: "ATHLETE" }; // sin sesión: no se consulta
    const res = await page.GET(req("/x"), ctx({ token }));
    expect(res.status).toBe(200);
    const html = await res.text();
    for (const need of ["E5-VIGENTE", "E5-DIA", "E5-INTRO", "E5-COMPE", "E5 &lt;b&gt;Alias", "&lt;script&gt;", "Semana 1 · Carga", AUTHORSHIP_NOTICE, `${token}/ics`]) expect(html).toContain(need);
    expect(html).not.toMatch(PRIVATE);
    expect(html).not.toContain(ficha);
    expect(html).not.toContain(U.owner);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    // solo lectura: ningún otro método
    expect(Object.keys(page).filter((k) => /^(POST|PUT|PATCH|DELETE)$/.test(k))).toEqual([]);
  });

  it(".ics: solo títulos, fechas y lugar; sin alias, sin salud y con el pie de autoría", async () => {
    as("owner");
    const token = tokenOf((await create()).body.url);
    const res = await ics.GET(req("/x"), ctx({ token }));
    expect(res.headers.get("content-type")).toContain("text/calendar");
    const text = unfold(await res.text());
    expect(text).toContain("SUMMARY:E5-FUERZA\r\n");
    expect(text).toContain("SUMMARY:E5-COMPE");
    expect(text).toContain("LOCATION:Pista");
    expect(text).toContain(`X-WR-CALDESC:${AUTHORSHIP_NOTICE.replace(/,/g, "\\,")}`);
    expect(text).not.toMatch(/PRIVADA|Alias|suave|SALTADA|OTRO-EVENTO|DESCRIPTION|KNEE|pain/i);
  });

  it("revocar, caducar, archivar, limitar y borrar: el mismo 404 en la página y en el .ics", async () => {
    as("owner");
    await prisma.planShare.deleteMany({ where: { userId: ficha } });
    const a = (await create()).body;
    const b = (await create()).body;
    const [ta, tb] = [tokenOf(a.url), tokenOf(b.url)];
    expect(await open(ta)).toEqual([200, 200]);
    expect((await link.DELETE(req("/x", "DELETE"), ctx({ id: ficha, linkId: a.id }))).status).toBe(200);
    expect(await open(ta)).toEqual([404, 404]);
    expect(await open(tb)).toEqual([200, 200]); // el otro sigue
    expect((await link.DELETE(req("/x", "DELETE"), ctx({ id: ficha, linkId: a.id }))).status).toBe(404);
    // caducado (al segundo justo)
    const exp = new Date(b.expiresAt);
    expect(await svc.sharedPlanHtml(tb, new Date(exp.getTime() - 1000))).not.toBeNull();
    expect(await svc.sharedPlanHtml(tb, exp)).toBeNull();
    expect(await svc.sharedPlanIcs(tb, exp)).toBeNull();
    await prisma.managedAthlete.update({ where: { userId: ficha }, data: { archivedAt: new Date() } });
    expect(await open(tb)).toEqual([404, 404]);
    expect((await create()).status).toBe(403);
    await prisma.managedAthlete.update({ where: { userId: ficha }, data: { archivedAt: null } });
    await prisma.user.update({ where: { id: ficha }, data: { processingRestrictedAt: new Date() } });
    expect(await open(tb)).toEqual([404, 404]);
    expect((await pdf.GET(req("/x?format=html"), ctx({ id: ficha }))).status).toBe(403);
    expect((await link.DELETE(req("/x", "DELETE"), ctx({ id: ficha, linkId: b.id }))).status).toBe(200); // cerrar se puede siempre
    await prisma.user.update({ where: { id: ficha }, data: { processingRestrictedAt: null } });
    // inventados y basura: mismo cuerpo que uno revocado
    const body = async (token: string) => (await page.GET(req("/x"), ctx({ token }))).text();
    expect(await body("A".repeat(43))).toBe(await body(ta));
    expect(await body("' OR 1=1 --")).toBe(await body(ta));
  });

  it("tope de 5 enlaces activos y límite por IP", async () => {
    as("owner");
    await prisma.planShare.deleteMany({ where: { userId: ficha } });
    for (let i = 0; i < 5; i++) expect((await create({ days: 1 })).status).toBe(201);
    expect((await create({ days: 1 })).status).toBe(409);
    const { LIMITS } = await import("@/lib/rate-limit");
    const ip = `2001:db8::${(Date.now() % 65535).toString(16)}`;
    let last = 0;
    for (let i = 0; i <= LIMITS.planShare.limit && last !== 429; i++) last = (await page.GET(req("/x", "GET", undefined, ip), ctx({ token: "A".repeat(43) }))).status;
    expect(last).toBe(429);
    expect((await ics.GET(req("/x", "GET", undefined, ip), ctx({ token: "A".repeat(43) }))).status).toBe(429); // el cubo es común
  });

  it("PDF e impresión: misma hoja, todo desplegado, con alias; el nombre del fichero no lo lleva", async () => {
    as("owner");
    const res = await pdf.GET(req("/x"), ctx({ id: ficha }));
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).not.toMatch(/Alias/);
    const html = await (await pdf.GET(req("/x?format=html"), ctx({ id: ficha }))).text();
    expect(printed.at(-1)).toBe(html);
    expect(html).toContain("E5-DIA");
    expect(html).toContain("E5 &lt;b&gt;Alias");
    expect(html).not.toMatch(/<details>/); // ninguno cerrado
    expect(html).not.toMatch(PRIVATE);
  });

  it("otra entrenadora 404 y una atleta 403/404 en crear, listar, revocar y PDF; una cuenta normal no es una ficha", async () => {
    const id = (await prisma.planShare.findFirstOrThrow({ where: { userId: ficha } })).id;
    for (const [who, role] of [["other", "COACH"], ["ath", "ATHLETE"]] as const) {
      as(who, role);
      const r = [await links.GET(req("/x"), ctx({ id: ficha })), await links.POST(req("/x", "POST", {}), ctx({ id: ficha })), await link.DELETE(req("/x", "DELETE"), ctx({ id: ficha, linkId: id })), await pdf.GET(req("/x?format=html"), ctx({ id: ficha }))];
      expect(r.map((x) => x.status)).toEqual([404, 404, 404, 404]);
    }
    expect(await prisma.planShare.count({ where: { id } })).toBe(1);
    as("owner");
    for (const uid of [U.ath, U.owner]) expect((await links.POST(req("/x", "POST", {}), ctx({ id: uid }))).status).toBe(404);
    // enlace de otra ficha con el id de la mía
    const f2 = (await (await import("./service")).createManagedAthlete({ id: U.other, role: "COACH" }, { alias: "Otra", category: "S", consent: true })).userId;
    const foreign = await prisma.planShare.create({ data: { userId: f2, tokenHash: `e5-${t}`, expiresAt: new Date(Date.now() + 864e5) } });
    expect((await link.DELETE(req("/x", "DELETE"), ctx({ id: ficha, linkId: foreign.id }))).status).toBe(404);
  });
});
