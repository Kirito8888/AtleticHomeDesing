// v3.6 NC13 · Menús de la profesional a clientas (BD real): acceso, borrador hasta aceptar, aceptar por días, copias y fichas.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" | "ADMIN" } = { id: "", role: "ATHLETE" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("NC13 · menús (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let svc: typeof import("./menu-service");
  const t = testStamp();
  const U: Record<string, string> = {};
  const as = (k: string, role: "ATHLETE" | "COACH" | "ADMIN" = "COACH") => ({ id: U[k], role }) as never;
  const ids: { recipe: string; ownFood: string; commonFood: string; ficha: string; otherFicha: string } = {} as never;
  let draft: import("./menu").MenuDraft;

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma;
    svc = await import("./menu-service");
    const { createManagedAthlete } = await import("@/lib/managed/service");
    const mk = async (k: string, role: "ATHLETE" | "COACH" = "ATHLETE") => void (U[k] = (await prisma.user.create({ data: { email: `nc13-${k}-${t}@test.dev`, name: `NC13 ${k}`, role, passwordHash: "x" } })).id);
    for (const k of ["client", "stranger"]) await mk(k);
    for (const k of ["pro", "otherPro"]) await mk(k, "COACH");
    await prisma.coachAthlete.create({ data: { coachId: U.pro, athleteId: U.client, status: "ACTIVE", scopes: ["LOAD", "NUTRITION"] } });
    ids.ficha = (await createManagedAthlete({ id: U.pro, role: "COACH" }, { alias: `NC13-F-${t}`, birthYear: 2000, consent: true })).userId;
    ids.otherFicha = (await createManagedAthlete({ id: U.otherPro, role: "COACH" }, { alias: `NC13-G-${t}`, birthYear: 2000, consent: true })).userId;
    ids.recipe = (await prisma.recipe.create({ data: { userId: U.pro, name: `NC13-Tortilla-${t}`, servings: 2, items: [{ name: "Huevo", grams: 200, kcal100: 150, protein100: 12, carbs100: 1, fat100: 10 }] } })).id;
    ids.ownFood = (await prisma.foodProduct.create({ data: { name: `NC13-Arroz-${t}`, ownerId: U.pro, source: "own", kcalPer100g: 350, proteinPer100g: 7, carbsPer100g: 78, fatPer100g: 1, raw: { barcode: "8400000000000" } } })).id;
    ids.commonFood = (await prisma.foodProduct.create({ data: { name: `NC13-Pollo-${t}`, source: "off", barcode: `nc13${t}`, kcalPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatPer100g: 3.6 } })).id;
    draft = {
      name: `Menú ${t}`,
      note: "Prueba",
      days: [
        { meals: { LUNCH: [{ kind: "RECIPE", recipeId: ids.recipe, servings: 1 }, { kind: "FOOD", foodId: ids.ownFood, grams: 100 }] } },
        { meals: { DINNER: [{ kind: "FOOD", foodId: ids.commonFood, grams: 150 }, { kind: "RECIPE", recipeId: ids.recipe, servings: 1 }] } },
        { meals: { BREAKFAST: [{ kind: "FOOD", foodId: ids.ownFood, grams: 40 }] } },
      ],
    };
  });
  afterAll(async () => {
    await prisma.foodProduct.deleteMany({ where: { OR: [{ id: { in: [ids.commonFood].filter(Boolean) } }, { ownerId: { in: Object.values(U) } }] } });
    await prisma.managedAthlete.deleteMany({ where: { coachId: { in: Object.values(U).filter(Boolean) } } });
    await prisma.user.deleteMany({ where: { OR: [{ id: { in: [...Object.values(U), ids.ficha, ids.otherFicha].filter(Boolean) } }, { managedById: { in: Object.values(U) } }] } });
  });

  it("sin consentimiento COACH_NUTRITION: 403 (vínculo sin el permiso efectivo); sin vínculo: 404", async () => {
    await expect(svc.createMenu(as("pro"), U.client, draft)).rejects.toMatchObject({ status: 403 });
    await expect(svc.listMenusFor(as("otherPro"), U.client)).rejects.toMatchObject({ status: 404 });
    await expect(svc.listMenusFor(as("pro"), U.stranger)).rejects.toMatchObject({ status: 404 });
    await expect(svc.listMenusFor(as("pro", "ATHLETE"), U.client)).rejects.toMatchObject({ status: 404 });
  });

  let menuId: string;
  it("con consentimiento se crea el borrador; la clienta no lo ve hasta que se envía y no hay MealPlanEntry", async () => {
    await prisma.consent.create({ data: { userId: U.client, purpose: "COACH_NUTRITION", version: "t", granted: true } });
    menuId = (await svc.createMenu(as("pro"), U.client, draft)).id;
    expect(await svc.menuInbox(as("client", "ATHLETE"))).toEqual([]);
    await expect(svc.menuDetail(as("client", "ATHLETE"), menuId)).rejects.toMatchObject({ status: 404 });
    await expect(svc.getMenuForAuthor(as("otherPro"), menuId)).rejects.toMatchObject({ status: 404 });
    await svc.sendMenu(as("pro"), menuId);
    expect(await prisma.mealPlanEntry.count({ where: { userId: U.client } })).toBe(0);
    await expect(svc.sendMenu(as("pro"), menuId)).rejects.toMatchObject({ status: 409 });
    await expect(svc.updateMenu(as("pro"), menuId, draft)).rejects.toMatchObject({ status: 409 });
    const inbox = await svc.menuInbox(as("client", "ATHLETE"));
    expect(inbox).toHaveLength(1);
    expect(JSON.stringify(inbox)).not.toContain(U.pro);
  });

  it("la foto enviada no lleva código de barras ni dueña", async () => {
    const m = await prisma.mealMenu.findUniqueOrThrow({ where: { id: menuId } });
    const s = JSON.stringify(m.payload);
    expect(s).not.toContain("8400000000000");
    expect(s).not.toContain(U.pro);
  });

  it("aceptar el día 2 crea solo sus entradas; copia la receta y enlaza el alimento común; el propio se copia", async () => {
    const r = await svc.acceptMenu(as("client", "ATHLETE"), menuId, { startDate: "2026-12-07", days: [1] });
    expect(r).toMatchObject({ applied: 1, entries: 2, status: "PARTIAL" });
    const rows = await prisma.mealPlanEntry.findMany({ where: { userId: U.client }, include: { recipe: true, food: true } });
    expect(rows.map((x) => x.date.toISOString().slice(0, 10))).toEqual(["2026-12-08", "2026-12-08"]);
    const food = rows.find((x) => x.foodId)!;
    expect(food.foodId).toBe(ids.commonFood);
    expect(food.grams).toBe(150);
    const rec = rows.find((x) => x.recipeId)!;
    expect(rec.recipe?.userId).toBe(U.client);
    expect(rec.recipeId).not.toBe(ids.recipe);
  });

  it("repetir el mismo día es 409; el resto se acepta y la receta no se duplica; el alimento propio se copia como suyo", async () => {
    await expect(svc.acceptMenu(as("client", "ATHLETE"), menuId, { startDate: "2026-12-07", days: [1] })).rejects.toMatchObject({ status: 409 });
    const r = await svc.acceptMenu(as("client", "ATHLETE"), menuId, { startDate: "2026-12-07" });
    expect(r).toMatchObject({ applied: 2, status: "ACCEPTED" });
    expect(await prisma.recipe.count({ where: { userId: U.client, name: { startsWith: "NC13-Tortilla" } } })).toBe(1);
    const own = await prisma.foodProduct.findMany({ where: { ownerId: U.client, name: { startsWith: "NC13-Arroz" } } });
    expect(own).toHaveLength(1);
    expect(own[0].raw).toBeNull();
    expect(own[0].id).not.toBe(ids.ownFood);
    expect(await prisma.mealPlanEntry.count({ where: { userId: U.client } })).toBe(2 + 3 + 0 + 0 - 0 + 0); // día 2 (2) + día 1 (2) + día 3 (1)
  });

  it("dos aceptaciones simultáneas del mismo día no duplican entradas", async () => {
    const id2 = (await svc.createMenu(as("pro"), U.client, { ...draft, name: `Doble ${t}` })).id;
    await svc.sendMenu(as("pro"), id2);
    const before = await prisma.mealPlanEntry.count({ where: { userId: U.client } });
    const res = await Promise.allSettled([0, 1].map(() => svc.acceptMenu(as("client", "ATHLETE"), id2, { startDate: "2026-12-14", days: [0] })));
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.mealPlanEntry.count({ where: { userId: U.client } })).toBe(before + 2);
  });

  it("rechazar y retirar; el menú de otra cuenta es 404", async () => {
    const id3 = (await svc.createMenu(as("pro"), U.client, { ...draft, name: `Rechazo ${t}` })).id;
    await svc.sendMenu(as("pro"), id3);
    await expect(svc.rejectMenu(as("stranger", "ATHLETE"), id3)).rejects.toMatchObject({ status: 404 });
    await expect(svc.acceptMenu(as("stranger", "ATHLETE"), id3, { startDate: "2026-12-07" })).rejects.toMatchObject({ status: 404 });
    await svc.rejectMenu(as("client", "ATHLETE"), id3);
    await expect(svc.acceptMenu(as("client", "ATHLETE"), id3, { startDate: "2026-12-07" })).rejects.toMatchObject({ status: 409 });
    const id4 = (await svc.createMenu(as("pro"), U.client, { ...draft, name: `Retiro ${t}` })).id;
    await svc.sendMenu(as("pro"), id4);
    await svc.withdrawMenu(as("pro"), id4);
    await expect(svc.acceptMenu(as("client", "ATHLETE"), id4, { startDate: "2026-12-07" })).rejects.toMatchObject({ status: 409 });
  });

  it("recetas y alimentos ajenos no entran en un menú (404)", async () => {
    const foreign = await prisma.recipe.create({ data: { userId: U.otherPro, name: `NC13-Ajena-${t}`, servings: 1, items: [{ name: "x", grams: 10, kcal100: 1, protein100: 1, carbs100: 1, fat100: 1 }] } });
    await expect(svc.createMenu(as("pro"), U.client, { name: "x", days: [{ meals: { LUNCH: [{ kind: "RECIPE", recipeId: foreign.id, servings: 1 }] } }] })).rejects.toMatchObject({ status: 404 });
  });

  it("ficha propia: sin consentimiento, se aplica al plan de la ficha; la de otra entrenadora es 404; archivada no escribe", async () => {
    const id = (await svc.createMenu(as("pro"), ids.ficha, { ...draft, name: `Ficha ${t}` })).id;
    await expect(svc.sendMenu(as("pro"), id)).rejects.toMatchObject({ status: 409 });
    const r = await svc.applyMenuToManaged(as("pro"), id, { startDate: "2026-12-07" });
    expect(r).toMatchObject({ applied: 3, status: "ACCEPTED" });
    expect(await prisma.mealPlanEntry.count({ where: { userId: ids.ficha } })).toBe(5);
    expect(await prisma.mealPlanEntry.count({ where: { userId: ids.ficha, menuId: id } })).toBe(5);
    await expect(svc.listMenusFor(as("otherPro"), ids.ficha)).rejects.toMatchObject({ status: 404 });
    await expect(svc.createMenu(as("otherPro"), ids.ficha, draft)).rejects.toMatchObject({ status: 404 });
    await expect(svc.applyMenuToManaged(as("otherPro"), id, { startDate: "2026-12-07" })).rejects.toMatchObject({ status: 404 });
    // una cuenta con login no se puede «aplicar» por ella
    const m2 = (await svc.createMenu(as("pro"), U.client, { ...draft, name: `NoFicha ${t}` })).id;
    await expect(svc.applyMenuToManaged(as("pro"), m2, { startDate: "2026-12-07" })).rejects.toMatchObject({ status: 409 });
    await prisma.managedAthlete.update({ where: { userId: ids.ficha }, data: { archivedAt: new Date() } });
    await expect(svc.createMenu(as("pro"), ids.ficha, draft)).rejects.toMatchObject({ status: 403 });
    expect((await svc.listMenusFor(as("pro"), ids.ficha)).archived).toBe(true);
  });

  it("revocar el consentimiento cierra el acceso de la profesional pero la clienta conserva su menú y su plan", async () => {
    await prisma.consent.create({ data: { userId: U.client, purpose: "COACH_NUTRITION", version: "t", granted: false } });
    await expect(svc.listMenusFor(as("pro"), U.client)).rejects.toMatchObject({ status: 403 });
    expect((await svc.menuInbox(as("client", "ATHLETE"))).length).toBeGreaterThan(0);
    expect(await prisma.mealPlanEntry.count({ where: { userId: U.client } })).toBeGreaterThan(0);
  });

  it("el plan semanal muestra el alimento suelto con sus macros y la compra lo incluye", async () => {
    const { mealPlanWeek } = await import("./planning-service");
    const w = await mealPlanWeek(U.client, "2026-12-07");
    expect(w.entries.some((e) => e.grams === 150 && e.menuName)).toBe(true);
    expect(w.macros["2026-12-08"]?.kcal).toBeGreaterThan(0);
  });

  it("a nivel de ruta: ajeno 404, sin consentimiento 403, métodos y cuerpos", async () => {
    const req = (path: string, method: string, body?: unknown) =>
      new NextRequest(new URL(path, "http://localhost:3000"), { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;
    process.env.AUTH_URL = "http://localhost:3000";
    const mine = await prisma.mealMenu.create({ data: { authorId: U.pro, clientId: U.client, name: "RUTA", days: 1, draft: draft as never, status: "SENT", payload: (await prisma.mealMenu.findUniqueOrThrow({ where: { id: menuId } })).payload as never, sentAt: new Date() } });
    const detail = await import("@/app/api/nutrition/menus/[id]/route");
    const accept = await import("@/app/api/nutrition/menus/[id]/accept/route");
    const reject = await import("@/app/api/nutrition/menus/[id]/reject/route");
    current = { id: U.stranger, role: "ATHLETE" };
    expect((await detail.GET(req(`/api/nutrition/menus/${mine.id}`, "GET"), ctx({ id: mine.id }))).status).toBe(404);
    expect((await accept.POST(req(`/api/nutrition/menus/${mine.id}/accept`, "POST", { startDate: "2026-12-07" }), ctx({ id: mine.id }))).status).toBe(404);
    expect((await reject.POST(req(`/api/nutrition/menus/${mine.id}/reject`, "POST", {}), ctx({ id: mine.id }))).status).toBe(404);
    current = { id: U.client, role: "ATHLETE" };
    expect((await detail.GET(req(`/api/nutrition/menus/${mine.id}`, "GET"), ctx({ id: mine.id }))).status).toBe(200);
    expect((await accept.POST(req(`/api/nutrition/menus/${mine.id}/accept`, "POST", { startDate: "no-es-fecha" }), ctx({ id: mine.id }))).status).toBe(400);
    const authorRoute = await import("@/app/api/coach/menus/[menuId]/route");
    const list = await import("@/app/api/coach/athletes/[id]/menus/route");
    const send = await import("@/app/api/coach/menus/[menuId]/send/route");
    current = { id: U.otherPro, role: "COACH" };
    expect((await authorRoute.GET(req(`/api/coach/menus/${mine.id}`, "GET"), ctx({ menuId: mine.id }))).status).toBe(404);
    expect((await authorRoute.DELETE(req(`/api/coach/menus/${mine.id}`, "DELETE"), ctx({ menuId: mine.id }))).status).toBe(404);
    expect((await send.POST(req(`/api/coach/menus/${mine.id}/send`, "POST", {}), ctx({ menuId: mine.id }))).status).toBe(404);
    expect((await list.GET(req(`/api/coach/athletes/${U.client}/menus`, "GET"), ctx({ id: U.client }))).status).toBe(404);
    // la autora sin consentimiento vigente (revocado en un test anterior) recibe 403, nunca el menú
    current = { id: U.pro, role: "COACH" };
    expect((await list.GET(req(`/api/coach/athletes/${U.client}/menus`, "GET"), ctx({ id: U.client }))).status).toBe(403);
    expect((await authorRoute.GET(req(`/api/coach/menus/${mine.id}`, "GET"), ctx({ menuId: mine.id }))).status).toBe(403);
    // una clienta no es profesional
    current = { id: U.client, role: "ATHLETE" };
    expect((await list.GET(req(`/api/coach/athletes/${U.client}/menus`, "GET"), ctx({ id: U.client }))).status).toBe(404);
  });
});
