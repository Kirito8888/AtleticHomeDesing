// v3.6 NC14 · Alergias cifradas (consentimiento propio), avisos en menús y notas privadas de la profesional (BD real).
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" | "ADMIN" } = { id: "", role: "ATHLETE" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("NC14 · alergias y notas privadas (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  const t = testStamp();
  const U: Record<string, string> = {};
  const NOTE = `NOTA-PRIVADA-${t}`;
  const req = (path: string, method: string, body?: unknown) =>
    new NextRequest(new URL(path, "http://localhost:3000"), { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;
  const as = (k: string, role: "ATHLETE" | "COACH" = "COACH") => void (current = { id: U[k], role });

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    const mk = async (k: string, role: "ATHLETE" | "COACH" = "ATHLETE") => void (U[k] = (await prisma.user.create({ data: { email: `nc14-${k}-${t}@test.dev`, name: `NC14 ${k}`, role, passwordHash: "x" } })).id);
    await mk("client");
    for (const k of ["pro", "pro2", "stranger"]) await mk(k, "COACH");
    for (const k of ["pro", "pro2"]) await prisma.coachAthlete.create({ data: { coachId: U[k], athleteId: U.client, status: "ACTIVE", scopes: ["LOAD", "NUTRITION"] } });
    await prisma.consent.create({ data: { userId: U.client, purpose: "COACH_NUTRITION", version: "2026-12-06", granted: true } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  it("la lista va cifrada: en la BD no hay ni rastro de los nombres", async () => {
    const route = await import("@/app/api/nutrition/allergies/route");
    as("client", "ATHLETE");
    const res = await route.PUT(req("/api/nutrition/allergies", "PUT", { items: [{ tag: "en:milk", kind: "ALLERGY" }, { tag: "en:gluten", kind: "INTOLERANCE" }], other: ["kiwi"] }), ctx({}));
    expect(res.status).toBe(200);
    const raw = await prisma.$queryRaw<{ data: string }[]>`select data from "AllergyProfile" where "userId" = ${U.client}`;
    expect(raw[0].data).not.toMatch(/milk|gluten|kiwi/i);
    const got = await (await route.GET(req("/api/nutrition/allergies", "GET"), ctx({}))).json();
    expect(got.items).toHaveLength(2);
    expect(got.shared).toBe(false);
    await expect(route.PUT(req("/api/nutrition/allergies", "PUT", { items: [{ tag: "en:invented", kind: "ALLERGY" }], other: [] }), ctx({}))).resolves.toMatchObject({ status: 400 });
  });

  it("la profesional solo las ve con COACH_ALLERGIES; sin él, 403; retirar el acceso de nutrición lo retira", async () => {
    const route = await import("@/app/api/coach/athletes/[id]/allergies/route");
    const url = `/api/coach/athletes/${U.client}/allergies`;
    as("pro");
    expect((await route.GET(req(url, "GET"), ctx({ id: U.client }))).status).toBe(403);
    // otra cuenta sin vínculo → 404 (no se confirma nada)
    as("stranger");
    expect((await route.GET(req(url, "GET"), ctx({ id: U.client }))).status).toBe(404);
    // la clienta lo activa
    as("client", "ATHLETE");
    const mine = await import("@/app/api/nutrition/allergies/route");
    await mine.PUT(req("/api/nutrition/allergies", "PUT", { items: [{ tag: "en:milk", kind: "ALLERGY" }], other: ["kiwi"], share: true }), ctx({}));
    as("pro");
    const ok = await route.GET(req(url, "GET"), ctx({ id: U.client }));
    expect(ok.status).toBe(200);
    expect((await ok.json()).items).toEqual([{ tag: "en:milk", kind: "ALLERGY" }]);
    // quita NUTRITION de todos los vínculos y sincroniza: el consentimiento de alergias se retira solo
    await prisma.coachAthlete.updateMany({ where: { athleteId: U.client }, data: { scopes: ["LOAD"] } });
    const { syncNutritionConsent } = await import("@/lib/coach/nutrition-consent");
    await syncNutritionConsent(U.client, {}, false);
    const last = await prisma.consent.findFirst({ where: { userId: U.client, purpose: "COACH_ALLERGIES" }, orderBy: { createdAt: "desc" } });
    expect(last?.granted).toBe(false);
    await prisma.coachAthlete.updateMany({ where: { athleteId: U.client }, data: { scopes: ["LOAD", "NUTRITION"] } });
    await prisma.consent.create({ data: { userId: U.client, purpose: "COACH_NUTRITION", version: "2026-12-06", granted: true } });
    expect((await route.GET(req(url, "GET"), ctx({ id: U.client }))).status).toBe(403); // no se reabre sola
  });

  it("menú congelado: avisa por elemento y por día; un alimento sin datos queda «sin datos»", async () => {
    const { menuWarnings } = await import("./allergy-service");
    const payload = {
      recipes: {},
      foods: {
        a: { common: null, food: { name: "Yogur", brand: null, kcalPer100g: 60, proteinPer100g: 4, carbsPer100g: 5, fatPer100g: 3, nutrients: {}, allergenTags: ["en:milk"], allergenTraces: [] } },
        b: { common: null, food: { name: "Arroz", brand: null, kcalPer100g: 350, proteinPer100g: 7, carbsPer100g: 78, fatPer100g: 1, nutrients: {} } },
      },
      days: [{ meals: { BREAKFAST: [{ kind: "FOOD" as const, ref: "a", grams: 100 }], LUNCH: [{ kind: "FOOD" as const, ref: "b", grams: 100 }] } }],
    };
    const w = await menuWarnings(["en:milk"], payload as never);
    expect(w[0].items[0]).toBe("Contiene: Leche");
    expect(w[0].items[1]).toContain("Sin datos");
    expect(w[0].day).toContain("Contiene: Leche");
    expect((await menuWarnings([], payload as never))[0]).toEqual({ items: [null, null], day: null });
  });

  it("notas privadas: cifradas, solo su autora; ni la clienta, ni otra profesional, ni el export las ven", async () => {
    const list = await import("@/app/api/coach/athletes/[id]/notes/route");
    const one = await import("@/app/api/coach/athletes/[id]/notes/[noteId]/route");
    const url = `/api/coach/athletes/${U.client}/notes`;
    as("pro");
    const created = await (await list.POST(req(url, "POST", { text: NOTE }), ctx({ id: U.client }))).json();
    expect(created.text).toBe(NOTE);
    const raw = await prisma.$queryRaw<{ data: string }[]>`select data from "ProClientNote" where id = ${created.id}`;
    expect(raw[0].data).not.toContain(NOTE);
    expect((await (await list.GET(req(url, "GET"), ctx({ id: U.client }))).json()).notes).toHaveLength(1);
    // otra profesional con el mismo acceso: lista vacía y no puede tocar la ajena
    as("pro2");
    expect((await (await list.GET(req(url, "GET"), ctx({ id: U.client }))).json()).notes).toHaveLength(0);
    expect((await one.PATCH(req(`${url}/${created.id}`, "PATCH", { text: "x" }), ctx({ id: U.client, noteId: created.id }))).status).toBe(404);
    expect((await one.DELETE(req(`${url}/${created.id}`, "DELETE"), ctx({ id: U.client, noteId: created.id }))).status).toBe(404);
    // sin vínculo → 404; la clienta no tiene ninguna ruta de lectura (como atleta, 404)
    as("stranger");
    expect((await list.GET(req(url, "GET"), ctx({ id: U.client }))).status).toBe(404);
    as("client", "ATHLETE");
    expect((await list.GET(req(url, "GET"), ctx({ id: U.client }))).status).toBe(404);
    // exportación completa (con lo cifrado) de la clienta y de la autora: sin el texto
    const { exportAccount } = await import("@/lib/account/service");
    for (const id of [U.client, U.pro]) expect(JSON.stringify(await exportAccount(id, { sensitive: true }))).not.toContain(NOTE);
    // la autora edita y borra la suya
    as("pro");
    expect((await one.PATCH(req(`${url}/${created.id}`, "PATCH", { text: "otra" }), ctx({ id: U.client, noteId: created.id }))).status).toBe(200);
    expect((await one.DELETE(req(`${url}/${created.id}`, "DELETE"), ctx({ id: U.client, noteId: created.id }))).status).toBe(200);
    // sin el ámbito de nutrición, la autora tampoco puede (403) aunque la nota exista
    await prisma.coachAthlete.updateMany({ where: { athleteId: U.client, coachId: U.pro }, data: { scopes: ["LOAD"] } });
    expect((await list.GET(req(url, "GET"), ctx({ id: U.client }))).status).toBe(403);
  });

  it("exportación de la clienta: las alergias solo con sensitive=1", async () => {
    const { exportAccount } = await import("@/lib/account/service");
    const without = JSON.parse(JSON.stringify(await exportAccount(U.client, {})));
    expect(JSON.stringify(without)).not.toMatch(/allergies/);
    const full = JSON.parse(JSON.stringify(await exportAccount(U.client, { sensitive: true })));
    expect(full.recovery.allergies.items).toEqual([{ tag: "en:milk", kind: "ALLERGY" }]);
  });
});
