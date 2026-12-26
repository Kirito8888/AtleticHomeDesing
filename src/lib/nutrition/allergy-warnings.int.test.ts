// v3.10.3 · NC14 en comidas favoritas, recurrentes y foto del plato (BD real; IA simulada).
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { testStamp } from "@/test/stamp";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("v3.10.3 · aviso de alérgenos en favoritas, recurrentes y foto (BD real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  const t = testStamp();
  const DAY = "2030-03-04";
  let owner = "";
  let other = "";
  const F: Record<string, string> = {};
  const fakeBefore = process.env.LIFEOS_FAKE_AI;

  const food = async (key: string, name: string, allergens?: object) => {
    F[key] = (await prisma.foodProduct.create({ data: { name, source: "manual", ownerId: owner, kcalPer100g: 100, proteinPer100g: 5, carbsPer100g: 10, fatPer100g: 2, ...(allergens ? { allergens } : {}) } })).id;
  };
  const template = (name: string, ids: (string | null)[], userId = owner) =>
    prisma.mealTemplate.create({ data: { userId, name, mealType: "LUNCH", items: { create: ids.map((id) => ({ foodProductId: id, customName: id ? null : "a mano", quantityG: 100, kcal: 100, proteinG: 5, carbsG: 10, fatG: 2 })) } } });

  beforeAll(async () => {
    process.env.LIFEOS_FAKE_AI = "1";
    prisma = (await import("@/lib/prisma")).prisma;
    const mk = async (k: string) => (await prisma.user.create({ data: { email: `aw-${k}-${t}@test.dev`, name: `AW ${k}`, passwordHash: "x" } })).id;
    owner = await mk("owner");
    other = await mk("other");
    await food("milk", `Yogur ${t}`, { tags: ["en:milk"], traces: ["en:nuts"], known: true });
    await food("clean", `Manzana ${t}`, { tags: [], traces: [], known: true });
    await food("none", `Misterio ${t}`);
    await food("rice", "arroz blanco cocido", { tags: ["en:milk"], traces: [], known: true });
    await food("chicken", "pechuga de pollo");
    const { saveAllergyProfile } = await import("./allergy-service");
    await saveAllergyProfile(owner, { items: [{ tag: "en:milk", kind: "ALLERGY" }, { tag: "en:nuts", kind: "INTOLERANCE" }], other: [] });
  });
  afterAll(async () => {
    process.env.LIFEOS_FAKE_AI = fakeBefore;
    await prisma.user.deleteMany({ where: { id: { in: [owner, other] } } });
  });

  it("comidas favoritas: contiene, sin datos (también lo anotado a mano) y limpia sin aviso; aplicar no se bloquea", async () => {
    const { listMealTemplates, applyMealTemplate } = await import("./meal-templates");
    const withMilk = await template("con leche", [F.milk, F.clean]);
    await template("limpia", [F.clean]);
    await template("sin datos", [F.none]);
    await template("a mano", [F.clean, null]);
    const byName = new Map((await listMealTemplates(owner)).map((m) => [m.name, m.warning]));
    expect(byName.get("con leche")).toBe("Contiene: Leche. Puede contener trazas de: Frutos de cáscara");
    expect(byName.get("limpia")).toBeNull();
    expect(byName.get("sin datos")).toMatch(/Sin datos de alérgenos/);
    expect(byName.get("a mano")).toMatch(/Sin datos de alérgenos/);
    for (const w of byName.values()) expect(w ?? "").not.toMatch(/sin alérgenos/i);
    await expect(applyMealTemplate(owner, withMilk.id, DAY)).resolves.toMatchObject({ added: 2 });
  });

  it("sin lista propia no hay aviso: la lista de una usuaria no alcanza a otra cuenta", async () => {
    const { listMealTemplates } = await import("./meal-templates");
    await template("ajena", [F.none], other);
    expect((await listMealTemplates(other)).map((m) => m.warning)).toEqual([null]);
  });

  it("recurrentes: el borrador avisa (alimento, comida y receta) y «Anotar» funciona igual", async () => {
    const { createRecurring, draftsFor, listRecurring, resolveDraft } = await import("./recurring-service");
    const tpl = await prisma.mealTemplate.findFirstOrThrow({ where: { userId: owner, name: "sin datos" } });
    const recipe = await prisma.recipe.create({ data: { userId: owner, name: "Batido", servings: 1, items: [{ name: "Yogur", quantityG: 100, kcal: 100, proteinG: 5, carbsG: 10, fatG: 2, foodId: F.milk }] } });
    const base = { mealType: "BREAKFAST" as const, repeat: "DAILY" as const, weekdays: [], startDate: DAY };
    const a = await createRecurring(owner, { ...base, kind: "FOOD", foodProductId: F.milk, quantityG: 100 });
    expect(a.warning).toContain("Contiene: Leche");
    await createRecurring(owner, { ...base, kind: "MEAL", mealTemplateId: tpl.id });
    await createRecurring(owner, { ...base, kind: "RECIPE", recipeId: recipe.id, servings: 1 });
    await createRecurring(owner, { ...base, kind: "FOOD", foodProductId: F.clean, quantityG: 100 });
    const drafts = await draftsFor(owner, DAY);
    const w = new Map(drafts.map((d) => [d.name, d.warning]));
    expect(w.get(`Yogur ${t}`)).toContain("Contiene: Leche");
    expect(w.get("sin datos")).toMatch(/Sin datos de alérgenos/);
    expect(w.get("Batido")).toContain("Contiene: Leche");
    expect(w.get(`Manzana ${t}`)).toBeNull();
    expect((await listRecurring(owner)).filter((r) => r.warning)).toHaveLength(3);
    await expect(resolveDraft(owner, a.id, DAY, "log")).resolves.toMatchObject({ ok: true, already: false });
  });

  it("v3.13.1 · repetir de ayer, copiar tomas y recientes avisan; sin lista, nada; la vista de la profesional no las lleva", async () => {
    const { nutritionDayView } = await import("./day-view");
    const { recentFoods } = await import("./recent-foods");
    const { getDay } = await import("./service");
    const { toIsoDay, today, addDays, dateOnly } = await import("@/lib/dates");
    const now = toIsoDay(today());
    const m = { quantityG: 100, kcal: 100, proteinG: 5, carbsG: 10, fatG: 2, date: dateOnly(now) };
    const add = async (userId: string, mealType: "LUNCH" | "SNACK" | "DINNER", foodProductId: string | null) => (await prisma.macros.create({ data: { ...m, userId, mealType, foodProductId, customName: foodProductId ? null : "a mano" } })).id;
    const ids = { milk: await add(owner, "LUNCH", F.milk), clean: await add(owner, "SNACK", F.clean), hand: await add(owner, "DINNER", null) };
    const day = await nutritionDayView(owner, now);
    expect(day.allergens[ids.milk]).toEqual({ contains: ["en:milk"], traces: ["en:nuts"], unknown: false });
    expect(day.allergens[ids.clean]).toEqual({ contains: [], traces: [], unknown: false });
    expect(day.allergens[ids.hand].unknown).toBe(true);
    const next = await nutritionDayView(owner, toIsoDay(addDays(today(), 1)));
    const w = new Map(next.yesterday.meals.map((x) => [x.mealType, x]));
    expect(w.get("LUNCH")).toMatchObject({ items: 1, kcal: 100, warning: "Contiene: Leche. Puede contener trazas de: Frutos de cáscara" });
    expect(w.get("SNACK")?.warning).toBeNull();
    expect(w.get("DINNER")?.warning).toMatch(/Sin datos de alérgenos/);
    // un reciente con datos no puede salir como «sin datos»
    expect((await recentFoods(owner)).find((r) => r.product?.id === F.milk)?.product?.allergens).toMatchObject({ tags: ["en:milk"], known: true });
    await add(other, "LUNCH", null);
    expect((await nutritionDayView(other, now)).allergens).toEqual({});
    expect((await nutritionDayView(other, toIsoDay(addDays(today(), 1)))).yesterday.meals[0].warning).toBeNull();
    expect(JSON.stringify(await getDay(owner, now, { viewer: "pro" }))).not.toMatch(/"allergens"|en:milk/);
  });

  it("foto del plato: aviso por ingrediente reconocido y también en lo que no se ve", async () => {
    const { photoToDraft } = await import("./food-ai");
    const r = await photoToDraft(owner, { mime: "image/jpeg", base64: "AA==" });
    const [rice, chicken] = r.items;
    expect(rice.match?.id).toBe(F.rice);
    expect(rice.warning).toBe("Contiene: Leche");
    expect(chicken.warning).toMatch(/Sin datos de alérgenos/);
    // el aceite simulado no está en sus alimentos propios: sin datos (nunca «sin alérgenos»)
    for (const h of r.hidden) expect(h.warning).toBeTruthy();
    const none = await photoToDraft(other, { mime: "image/jpeg", base64: "AA==" });
    expect([...none.items, ...none.hidden].every((i) => i.warning === null)).toBe(true);
  });
});
