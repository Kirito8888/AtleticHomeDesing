// v3.6 NC12 · Ámbito NUTRITION con consentimiento expreso, vista de la profesional (lista blanca) y compartir por copia (BD real).
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" | "ADMIN" } = { id: "", role: "ATHLETE" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("NC12 · nutricionista y compartir (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let pro: typeof import("./pro-view");
  let share: typeof import("./share-service");
  const t = testStamp();
  const U: Record<string, string> = {};
  let link: string;
  let orgX: string;
  const day = "2026-10-07";
  const req = (path: string, method: string, body?: unknown) =>
    new NextRequest(new URL(path, "http://localhost:3000"), { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;
  const lastConsent = async (userId: string) => (await prisma.consent.findFirst({ where: { userId, purpose: "COACH_NUTRITION" }, orderBy: { createdAt: "desc" } }))?.granted ?? null;

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    pro = await import("./pro-view");
    share = await import("./share-service");
    const mk = async (k: string, role: "ATHLETE" | "COACH" = "ATHLETE") => void (U[k] = (await prisma.user.create({ data: { email: `nc12-${k}-${t}@test.dev`, name: `NC12 ${k}`, role, passwordHash: "x" } })).id);
    for (const k of ["client", "otherAthlete", "stranger"]) await mk(k);
    for (const k of ["pro", "staffX", "staffY"]) await mk(k, "COACH");
    link = (await prisma.coachAthlete.create({ data: { coachId: U.pro, athleteId: U.client, status: "ACTIVE", scopes: ["LOAD", "SESSIONS", "PLANNING", "REPORTS"] } })).id;
    orgX = (await prisma.organization.create({ data: { name: `NC12-X-${t}` } })).id;
    const orgY = (await prisma.organization.create({ data: { name: `NC12-Y-${t}` } })).id;
    await prisma.orgMember.createMany({
      data: [
        { orgId: orgX, userId: U.staffX, role: "ADMIN", status: "ACTIVE" },
        { orgId: orgX, userId: U.client, role: "ATHLETE", status: "ACTIVE", scopes: ["LOAD"] },
        { orgId: orgX, userId: U.otherAthlete, role: "ATHLETE", status: "ACTIVE", scopes: ["LOAD"] },
        { orgId: orgY, userId: U.staffY, role: "ADMIN", status: "ACTIVE" },
      ],
    });
    await prisma.macros.create({ data: { userId: U.client, date: new Date(`${day}T00:00:00Z`), mealType: "BREAKFAST", customName: "NC12-AVENA", quantityG: 80, kcal: 300, proteinG: 10, carbsG: 50, fatG: 6, eatenAt: new Date(`${day}T06:30:00Z`) } });
    await prisma.nutritionGoal.create({ data: { userId: U.client, effectiveFrom: new Date("2026-01-01T00:00:00Z"), kcal: 2400, proteinG: 120, carbsG: 300, fatG: 70 } });
    await prisma.athleteProfile.create({ data: { userId: U.client, bodyWeightKg: 61.3, heightCm: 168 } });
  });
  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { name: { startsWith: "NC12-" }, members: { some: { userId: { in: Object.values(U) } } } } });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  it("NUTRITION nunca nace marcado: sin él, 403; activarlo en el vínculo deja el consentimiento expreso y abre el acceso", async () => {
    const pUser = { id: U.pro, role: "COACH" as const };
    await expect(pro.proNutritionDay(pUser, U.client, day)).rejects.toMatchObject({ status: 403 });
    expect(await lastConsent(U.client)).toBeNull();
    const links = await import("@/app/api/coach/links/[id]/route");
    // solo la atleta lo concede
    current = { id: U.pro, role: "COACH" };
    expect((await links.PATCH(req(`/api/coach/links/${link}`, "PATCH", { scopes: ["LOAD", "NUTRITION"] }), ctx({ id: link }))).status).toBe(403);
    current = { id: U.client, role: "ATHLETE" };
    expect((await links.PATCH(req(`/api/coach/links/${link}`, "PATCH", { scopes: ["LOAD", "SESSIONS", "NUTRITION"] }), ctx({ id: link }))).status).toBe(200);
    expect(await lastConsent(U.client)).toBe(true);
    const d = await pro.proNutritionDay(pUser, U.client, day);
    expect(d.entries.map((e) => [e.name, e.time])).toEqual([["NC12-AVENA", "08:30"]]);
    expect(d.goal).toMatchObject({ kcal: 2400 });
    expect(Object.keys(d).sort()).toEqual(["date", "entries", "extra", "goal", "goalHidden", "goalLabel", "totals"]);
    expect(JSON.stringify(d)).not.toMatch(/61\.3|weightKg|bmr|energy|remaining|planCtx/);
    const r = await pro.proNutritionReport(pUser, U.client, day, day);
    expect(r.logged).toEqual([day]);
    expect(JSON.stringify(r)).not.toMatch(/"sex"|custom|legacy/);
    expect((await pro.nutritionClients(pUser)).map((c) => c.id)).toEqual([U.client]);
  });

  it("con el modelo de energía activo, el objetivo del día no sale (lo calcula con peso o ISAK)", async () => {
    const { updatePrefs } = await import("@/lib/rules/prefs-service");
    await updatePrefs(U.client, { energyModel: { enabled: true } });
    const d = await pro.proNutritionDay({ id: U.pro, role: "COACH" }, U.client, day);
    expect(d.goal).toBeNull();
    expect(d.goalHidden).toBe(true);
    await updatePrefs(U.client, { energyModel: { enabled: false } });
  });

  it("quitar NUTRITION del último vínculo retira el consentimiento y cierra el acceso; volver a marcarlo en BD sin consentimiento no abre", async () => {
    current = { id: U.client, role: "ATHLETE" };
    const links = await import("@/app/api/coach/links/[id]/route");
    expect((await links.PATCH(req(`/api/coach/links/${link}`, "PATCH", { scopes: ["LOAD"] }), ctx({ id: link }))).status).toBe(200);
    expect(await lastConsent(U.client)).toBe(false);
    await prisma.coachAthlete.update({ where: { id: link }, data: { scopes: ["LOAD", "NUTRITION"] } });
    await expect(pro.proNutritionDay({ id: U.pro, role: "COACH" }, U.client, day)).rejects.toMatchObject({ status: 403 });
    await prisma.coachAthlete.update({ where: { id: link }, data: { scopes: ["LOAD"] } });
  });

  it("club: marcarlo al aceptar da acceso al staff de ese club; el de otro club, 404; salir del club lo retira", async () => {
    const { updateMember, removeMember } = await import("@/lib/clubs/service");
    const m = await prisma.orgMember.findFirstOrThrow({ where: { orgId: orgX, userId: U.client } });
    await updateMember({ id: U.client, role: "ATHLETE" }, orgX, m.id, { scopes: ["LOAD", "NUTRITION"] });
    expect(await lastConsent(U.client)).toBe(true);
    expect((await pro.proNutritionDay({ id: U.staffX, role: "COACH" }, U.client, day)).entries).toHaveLength(1);
    await expect(pro.proNutritionDay({ id: U.staffY, role: "COACH" }, U.client, day)).rejects.toMatchObject({ status: 404 });
    await expect(pro.proNutritionDay({ id: U.stranger, role: "ATHLETE" }, U.client, day)).rejects.toMatchObject({ status: 404 });
    await removeMember({ id: U.client, role: "ATHLETE" }, orgX, m.id);
    expect(await lastConsent(U.client)).toBe(false);
    await expect(pro.proNutritionDay({ id: U.staffX, role: "COACH" }, U.client, day)).rejects.toMatchObject({ status: 404 });
    // vuelve al club para las pruebas de compartir
    await prisma.orgMember.create({ data: { orgId: orgX, userId: U.client, role: "ATHLETE", status: "ACTIVE", scopes: ["LOAD"] } });
  });

  it("compartir por vínculo: solo con quien hay vínculo (nunca atleta con atleta ni otro club); copia al aceptar, sin barcode ni alimentos ajenos", async () => {
    const client = { id: U.client, role: "ATHLETE" as const };
    const own = await prisma.foodProduct.create({ data: { name: "NC12-PROPIO", ownerId: U.client, source: "own", kcalPer100g: 120, proteinPer100g: 3, carbsPer100g: 20, fatPer100g: 2, nutrients: { iron: 1 }, raw: { barcode: "8400000000017" } } });
    const common = await prisma.foodProduct.create({ data: { name: `NC12-COMUN-${t}`, kcalPer100g: 350, proteinPer100g: 7, carbsPer100g: 77, fatPer100g: 1 } });
    const recipe = await prisma.recipe.create({
      data: {
        userId: U.client,
        name: "NC12-RECETA",
        servings: 2,
        items: [
          { foodId: common.id, name: "Arroz", grams: 100, kcal100: 350, protein100: 7, carbs100: 77, fat100: 1 },
          { foodId: own.id, name: "Propio", grams: 50, kcal100: 120, protein100: 3, carbs100: 20, fat100: 2 },
        ],
      },
    });
    const ids = (await share.shareRecipients(client)).map((r) => r.id).sort();
    expect(ids).toEqual([U.pro, U.staffX].sort());
    for (const to of [U.otherAthlete, U.staffY, U.stranger]) await expect(share.createShare(client, { kind: "FOOD", itemId: own.id, toUserId: to })).rejects.toMatchObject({ status: 404 });
    // lo ajeno no se comparte
    await expect(share.createShare({ id: U.pro, role: "COACH" }, { kind: "FOOD", itemId: own.id, toUserId: U.client })).rejects.toMatchObject({ status: 404 });
    const sent = await share.createShare(client, { kind: "RECIPE", itemId: recipe.id, toUserId: U.pro });
    expect(sent.path).toBeNull();
    // nada entra hasta aceptar
    expect(await prisma.recipe.count({ where: { userId: U.pro } })).toBe(0);
    const inbox = await share.shareInbox({ id: U.pro, role: "COACH" });
    expect(inbox.received.map((r) => r.name)).toEqual(["NC12-RECETA"]);
    const res = await share.respondShare({ id: U.pro, role: "COACH" }, sent.id, "accept");
    const copy = await prisma.recipe.findUniqueOrThrow({ where: { id: res.copy!.id } });
    expect(copy.userId).toBe(U.pro);
    expect((copy.items as Array<{ foodId?: string }>).map((i) => i.foodId ?? null)).toEqual([common.id, null]);
    await expect(share.respondShare({ id: U.pro, role: "COACH" }, sent.id, "accept")).rejects.toMatchObject({ status: 404 });
    // segunda copia con el mismo nombre: «(2)»
    const again = await share.createShare(client, { kind: "RECIPE", itemId: recipe.id, toUserId: U.pro });
    expect((await share.respondShare({ id: U.pro, role: "COACH" }, again.id, "accept")).copy?.name).toBe("NC12-RECETA (2)");
    // alimento: copia sin el código de barras propio
    const f = await share.createShare(client, { kind: "FOOD", itemId: own.id, toUserId: U.staffX });
    const fc = await share.respondShare({ id: U.staffX, role: "COACH" }, f.id, "accept");
    const food = await prisma.foodProduct.findUniqueOrThrow({ where: { id: fc.copy!.id } });
    expect([food.ownerId, food.source, food.raw, food.kcalPer100g]).toEqual([U.staffX, "own", null, 120]);
    // rechazar y anular
    const r1 = await share.createShare(client, { kind: "FOOD", itemId: own.id, toUserId: U.pro });
    await share.respondShare({ id: U.pro, role: "COACH" }, r1.id, "reject");
    const r2 = await share.createShare(client, { kind: "FOOD", itemId: own.id, toUserId: U.pro });
    await expect(share.revokeShare({ id: U.pro, role: "COACH" }, r2.id)).rejects.toMatchObject({ status: 404 });
    await share.revokeShare(client, r2.id);
    await expect(share.respondShare({ id: U.pro, role: "COACH" }, r2.id, "accept")).rejects.toMatchObject({ status: 404 });
    await prisma.foodProduct.delete({ where: { id: common.id } });
  });

  it("enlace de un solo uso: la vista previa no lo gasta, el primero copia, el segundo y el caducado dan 404; el propio, 409", async () => {
    const client = { id: U.client, role: "ATHLETE" as const };
    const own = await prisma.foodProduct.findFirstOrThrow({ where: { ownerId: U.client, name: "NC12-PROPIO" } });
    const s = await share.createShare(client, { kind: "FOOD", itemId: own.id, hours: 1 });
    const token = s.path!.split("#")[1];
    expect(await prisma.foodShare.count({ where: { tokenHash: token } })).toBe(0);
    await expect(share.claimShare(client, token, true)).rejects.toMatchObject({ status: 409 });
    const stranger = { id: U.stranger, role: "ATHLETE" as const };
    expect((await share.claimShare(stranger, token, false)).copy).toBeNull();
    expect(await prisma.foodProduct.count({ where: { ownerId: U.stranger } })).toBe(0);
    expect((await share.claimShare(stranger, token, true)).copy?.name).toBe("NC12-PROPIO");
    await expect(share.claimShare({ id: U.otherAthlete, role: "ATHLETE" }, token, true)).rejects.toMatchObject({ status: 404 });
    await expect(share.claimShare(stranger, token, true)).rejects.toMatchObject({ status: 404 });
    expect(await prisma.foodProduct.count({ where: { ownerId: U.stranger } })).toBe(1);
    // caducado
    const late = await share.createShare(client, { kind: "FOOD", itemId: own.id, hours: 1 });
    await expect(share.claimShare(stranger, late.path!.split("#")[1], false, new Date(Date.now() + 2 * 3_600_000))).rejects.toMatchObject({ status: 404 });
    // basura
    await expect(share.claimShare(stranger, "x".repeat(43), false)).rejects.toMatchObject({ status: 404 });
  });
});
