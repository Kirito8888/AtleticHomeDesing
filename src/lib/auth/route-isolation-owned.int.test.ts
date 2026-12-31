// v3.10.2 · Aislamiento entre cuentas de las rutas con id que seguían PENDIENTES en `route-isolation.int.test.ts`
// (filas propias del tipo `where: { id, userId }`). Mismo método que la matriz de v3.0 R, con dos añadidos:
//   1) Dos actores ajenos por ruta: otra atleta (B) y una entrenadora sin vínculo, cada uno con y sin `?athleteId=A`.
//   2) Control positivo: la dueña, con la misma URL y el mismo cuerpo, pasa la puerta de propiedad (ni 403 ni 404).
//      Sin él, un 404 por un dato de prueba mal montado daría la ruta por segura sin probar nada.
// Lo de A se fotografía antes y se compara después de la batería: ningún campo cambia y B no recibe copias.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { CONSENT_TEXT } from "@/lib/privacy/service";
import { OWNED_ROUTES } from "@/test/isolation-owned-routes";
import { testStamp } from "@/test/stamp";

let current: { id: string; role: "ATHLETE" | "COACH" | "ADMIN" } = { id: "", role: "ATHLETE" };
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), requireUser: async () => current }));
// Sin red: OpenFoodFacts responde «no existe» y la cola de ingesta no se toca
vi.mock("@/lib/nutrition/openfoodfacts", async (orig) => {
  const m = await orig<typeof import("@/lib/nutrition/openfoodfacts")>();
  const notFound = async () => {
    throw new m.OffError("no existe (test)", 404);
  };
  return { ...m, createOffClient: () => ({ product: notFound, search: notFound }) as unknown as ReturnType<typeof m.createOffClient> };
});
vi.mock("@/lib/jobs/queue", async (orig) => ({ ...(await orig<typeof import("@/lib/jobs/queue")>()), enqueueIngest: async () => undefined }));

type Handler = (r: NextRequest, x: never) => Promise<Response>;
type Mod = Partial<Record<"GET" | "POST" | "PUT" | "PATCH" | "DELETE", Handler>>;

const LOAD: Record<(typeof OWNED_ROUTES)[number], () => Promise<unknown>> = {
  "ai/documents/[id]": () => import("@/app/api/ai/documents/[id]/route"),
  "ai/documents/[id]/retry": () => import("@/app/api/ai/documents/[id]/retry/route"),
  "ai/study/threads/[id]": () => import("@/app/api/ai/study/threads/[id]/route"),
  "coach/athletes/[id]/export": () => import("@/app/api/coach/athletes/[id]/export/route"),
  "coach/athletes/[id]/claim": () => import("@/app/api/coach/athletes/[id]/claim/route"),
  "coach/athletes/[id]/plan-links": () => import("@/app/api/coach/athletes/[id]/plan-links/route"),
  "coach/athletes/[id]/plan-links/[linkId]": () => import("@/app/api/coach/athletes/[id]/plan-links/[linkId]/route"),
  "coach/athletes/[id]/plan/pdf": () => import("@/app/api/coach/athletes/[id]/plan/pdf/route"),
  "coach/athletes/[id]/restriction": () => import("@/app/api/coach/athletes/[id]/restriction/route"),
  "coach/athletes/[id]/sessions/[sessionId]": () => import("@/app/api/coach/athletes/[id]/sessions/[sessionId]/route"),
  "coach/athletes/[id]/marks": () => import("@/app/api/coach/athletes/[id]/marks/route"),
  "coach/athletes/[id]/marks/[markId]": () => import("@/app/api/coach/athletes/[id]/marks/[markId]/route"),
  "coach/athletes/[id]/tests": () => import("@/app/api/coach/athletes/[id]/tests/route"),
  "coach/athletes/[id]/tests/[testId]": () => import("@/app/api/coach/athletes/[id]/tests/[testId]/route"),
  "coach/athletes/[id]/fees": () => import("@/app/api/coach/athletes/[id]/fees/route"),
  "coach/athletes/[id]/fees/[feeId]": () => import("@/app/api/coach/athletes/[id]/fees/[feeId]/route"),
  "coach/athletes/[id]/fees/[feeId]/income": () => import("@/app/api/coach/athletes/[id]/fees/[feeId]/income/route"),
  "coach/links/[id]": () => import("@/app/api/coach/links/[id]/route"),
  "finance/budgets/[id]": () => import("@/app/api/finance/budgets/[id]/route"),
  "finance/category-rules/[id]": () => import("@/app/api/finance/category-rules/[id]/route"),
  "finance/deadlines/[id]": () => import("@/app/api/finance/deadlines/[id]/route"),
  "finance/price-changes/[id]": () => import("@/app/api/finance/price-changes/[id]/route"),
  "finance/subscriptions/[id]": () => import("@/app/api/finance/subscriptions/[id]/route"),
  "training/run-ups/[id]": () => import("@/app/api/training/run-ups/[id]/route"),
  "training/run-ups/[id]/checks": () => import("@/app/api/training/run-ups/[id]/checks/route"),
  "training/run-ups/[id]/checks/[checkId]": () => import("@/app/api/training/run-ups/[id]/checks/[checkId]/route"),
  "finance/savings/[id]": () => import("@/app/api/finance/savings/[id]/route"),
  "finance/savings/[id]/entries": () => import("@/app/api/finance/savings/[id]/entries/route"),
  "finance/savings/[id]/entries/[entryId]": () => import("@/app/api/finance/savings/[id]/entries/[entryId]/route"),
  "finance/shared/[id]": () => import("@/app/api/finance/shared/[id]/route"),
  "finance/shared/[id]/movements": () => import("@/app/api/finance/shared/[id]/movements/route"),
  "finance/shared/[id]/movements/[movementId]": () => import("@/app/api/finance/shared/[id]/movements/[movementId]/route"),
  "study/card-images/[id]": () => import("@/app/api/study/card-images/[id]/route"),
  "study/card-notes/[id]": () => import("@/app/api/study/card-notes/[id]/route"),
  "study/decks/[id]/anki": () => import("@/app/api/study/decks/[id]/anki/route"),
  "habits/[id]/toggle": () => import("@/app/api/habits/[id]/toggle/route"),
  "health/reports/[id]": () => import("@/app/api/health/reports/[id]/route"),
  "nutrition/entries/[id]": () => import("@/app/api/nutrition/entries/[id]/route"),
  "nutrition/foods/[id]": () => import("@/app/api/nutrition/foods/[id]/route"),
  "nutrition/meal-templates/[id]": () => import("@/app/api/nutrition/meal-templates/[id]/route"),
  "nutrition/meal-templates/[id]/apply": () => import("@/app/api/nutrition/meal-templates/[id]/apply/route"),
  "nutrition/plan/[id]": () => import("@/app/api/nutrition/plan/[id]/route"),
  "nutrition/products/[barcode]": () => import("@/app/api/nutrition/products/[barcode]/route"),
  "nutrition/recipes/[id]": () => import("@/app/api/nutrition/recipes/[id]/route"),
  "nutrition/recipes/[id]/use": () => import("@/app/api/nutrition/recipes/[id]/use/route"),
  "nutrition/pantry/[id]": () => import("@/app/api/nutrition/pantry/[id]/route"),
  "nutrition/shopping/[id]": () => import("@/app/api/nutrition/shopping/[id]/route"),
  "nutrition/sweat/[id]": () => import("@/app/api/nutrition/sweat/[id]/route"),
  "planning/manual/[code]/duplicate": () => import("@/app/api/planning/manual/[code]/duplicate/route"),
  "planning/manual/[code]/week-template": () => import("@/app/api/planning/manual/[code]/week-template/route"),
  "planning/plan/[code]": () => import("@/app/api/planning/plan/[code]/route"),
  "recovery/appointments/[id]": () => import("@/app/api/recovery/appointments/[id]/route"),
  "recovery/injuries/[id]/protocol": () => import("@/app/api/recovery/injuries/[id]/protocol/route"),
  "recovery/injuries/[id]/protocol/step": () => import("@/app/api/recovery/injuries/[id]/protocol/step/route"),
  "recovery/supplements/[id]": () => import("@/app/api/recovery/supplements/[id]/route"),
  "recovery/supplements/[id]/log": () => import("@/app/api/recovery/supplements/[id]/log/route"),
  "recovery/wellbeing/[id]": () => import("@/app/api/recovery/wellbeing/[id]/route"),
  "reports/[id]": () => import("@/app/api/reports/[id]/route"),
  "routine/[id]/tests": () => import("@/app/api/routine/[id]/tests/route"),
  "study/assignments/[id]": () => import("@/app/api/study/assignments/[id]/route"),
  "study/classes/[id]": () => import("@/app/api/study/classes/[id]/route"),
  "study/exam-plan/[id]": () => import("@/app/api/study/exam-plan/[id]/route"),
  "study/grades/[id]": () => import("@/app/api/study/grades/[id]/route"),
  "study/modules/[id]/exam-format": () => import("@/app/api/study/modules/[id]/exam-format/route"),
  "study/modules/[id]/plan": () => import("@/app/api/study/modules/[id]/plan/route"),
  "study/modules/[id]/topics": () => import("@/app/api/study/modules/[id]/topics/route"),
  "study/sessions/[id]": () => import("@/app/api/study/sessions/[id]/route"),
  "training/equipment/[id]": () => import("@/app/api/training/equipment/[id]/route"),
  "training/minimums/[id]": () => import("@/app/api/training/minimums/[id]/route"),
  "training/prehab/[id]": () => import("@/app/api/training/prehab/[id]/route"),
  "training/prehab/[id]/toggle": () => import("@/app/api/training/prehab/[id]/toggle/route"),
  "training/rm/[id]": () => import("@/app/api/training/rm/[id]/route"),
  "training/sessions/[id]/move": () => import("@/app/api/training/sessions/[id]/move/route"),
  "training/sessions/[id]/reschedule": () => import("@/app/api/training/sessions/[id]/reschedule/route"),
  "training/templates/[id]": () => import("@/app/api/training/templates/[id]/route"),
  "training/templates/[id]/copy": () => import("@/app/api/training/templates/[id]/copy/route"),
  "training/tests/[id]": () => import("@/app/api/training/tests/[id]/route"),
  "training/throw-videos/[id]": () => import("@/app/api/training/throw-videos/[id]/route"),
  "training/throw-videos/[id]/shares": () => import("@/app/api/training/throw-videos/[id]/shares/route"),
  "training/throw-videos/[id]/comments/[commentId]": () => import("@/app/api/training/throw-videos/[id]/comments/[commentId]/route"),
  "training/tests/fv/[id]": () => import("@/app/api/training/tests/fv/[id]/route"),
};

const HAS_DB = Boolean(process.env.DATABASE_URL);
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

describe("inventario de la batería de rutas propias", () => {
  it("cada ruta de la lista tiene cargador y caso (y no hay de más)", () => {
    expect(Object.keys(LOAD).sort()).toEqual([...OWNED_ROUTES].sort());
  });
});

describe.skipIf(!HAS_DB)("rutas propias: otra cuenta no lee ni cambia lo de A (BD real)", () => {
  type Prisma = typeof import("@/lib/prisma").prisma;
  let prisma: Prisma;
  const t = testStamp();
  const day = new Date(Date.UTC(2026, 9, 5));
  const U: Record<string, string> = {};
  const R: Record<string, string> = {};
  const CODE = `RIO${t}`.slice(0, 20);
  const BARCODE = `99${t}`.slice(0, 13);
  /** [delegado de Prisma, id] de cada fila de A que la batería no debe tocar. */
  const SNAP: Array<[string, string]> = [];

  const req = (path: string, method: string, body?: unknown) =>
    new NextRequest(new URL(path, "http://localhost:3000"), { method, headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as never;
  const as = (k: string, role: "ATHLETE" | "COACH" | "ADMIN" = "ATHLETE") => void (current = { id: U[k], role });

  type Case = {
    route: (typeof OWNED_ROUTES)[number];
    url: () => string;
    params: () => Record<string, string>;
    /** Cuerpo por método; función si depende de ids creados en `beforeAll`. */
    bodies?: Partial<Record<(typeof METHODS)[number], unknown>> | (() => Partial<Record<(typeof METHODS)[number], unknown>>);
    /** Quién es la dueña en el control positivo (por defecto A, atleta). */
    owner?: [string, "ATHLETE" | "COACH"];
    /** Método del control positivo (por defecto el primero que no es DELETE). */
    ownerMethod?: (typeof METHODS)[number];
    /** Estados que el control positivo NO puede dar (por defecto 403 y 404: la puerta de propiedad). */
    ownerNot?: number[];
  };

  beforeAll(async () => {
    process.env.AUTH_URL = "http://localhost:3000";
    prisma = (await import("@/lib/prisma")).prisma;
    const mk = async (k: string, role: "ATHLETE" | "COACH" = "ATHLETE") => void (U[k] = (await prisma.user.create({ data: { email: `rio-${k}-${t}@test.dev`, name: `RIO ${k}`, role, passwordHash: "x" } })).id);
    await mk("a");
    await mk("b");
    await mk("coachNone", "COACH");
    await mk("coachLinked", "COACH");
    const a = U.a;
    const snap = <T extends { id: string }>(delegate: string, row: T) => (SNAP.push([delegate, row.id]), row.id);

    // estudio e IA
    R.doc = snap("studyDocument", await prisma.studyDocument.create({ data: { userId: a, title: "RIO-DOC", mimeType: "text/plain", storagePath: `/nonexistent/rio-${t}.txt`, sizeBytes: 1, status: "FAILED" } }));
    R.thread = snap("chatThread", await prisma.chatThread.create({ data: { userId: a, kind: "STUDY", title: "RIO-HILO" } }));
    R.module = snap("studyModule", await prisma.studyModule.create({ data: { userId: a, name: "RIO-ASIGNATURA" } }));
    R.topic = snap("studyTopic", await prisma.studyTopic.create({ data: { userId: a, moduleId: R.module, name: "RIO-TEMA" } }));
    R.assignment = snap("assignment", await prisma.assignment.create({ data: { userId: a, subject: "RIO", title: "RIO-TRABAJO", dueOn: day } }));
    R.slot = snap("classSlot", await prisma.classSlot.create({ data: { userId: a, subject: "RIO", kind: "CLASS", weekday: 0, startMin: 600, endMin: 660 } }));
    R.block = snap("studyPlanBlock", await prisma.studyPlanBlock.create({ data: { userId: a, subject: "RIO", date: day, minutes: 30 } }));
    R.grade = snap("grade", await prisma.grade.create({ data: { userId: a, subject: "RIO-NOTA", grade: 7 } }));
    R.studySession = snap("studySession", await prisma.studySession.create({ data: { userId: a, subject: "RIO", date: day, minutes: 25 } }));
    // vínculo con una entrenadora (solo las partes lo tocan) y su plantilla compartida
    R.link = snap("coachAthlete", await prisma.coachAthlete.create({ data: { coachId: U.coachLinked, athleteId: a, status: "ACTIVE", scopes: ["SESSIONS"], canPlan: true } }));
    R.template = snap("sessionTemplate", await prisma.sessionTemplate.create({ data: { userId: U.coachLinked, name: "RIO-PLANTILLA", type: "STRENGTH", payload: { blocks: [] }, shared: true } }));
    // v3.11 · ficha sin cuenta de coachLinked (su dueña); ni otra atleta ni otra entrenadora la tocan
    R.ficha = snap("user", await prisma.user.create({ data: { email: `ficha-rio-${t}@fichas.invalid`, name: "RIO-FICHA", role: "ATHLETE", managedById: U.coachLinked, managedProfile: { create: { coachId: U.coachLinked, alias: "RIO-FICHA", category: "Sub-18", consentAt: day } } } }));
    R.planShare = snap("planShare", await prisma.planShare.create({ data: { userId: R.ficha, tokenHash: `rio-ps-${t}`, expiresAt: new Date(Date.now() + 864e5) } }));
    R.fichaSession = snap("trainingSession", await prisma.trainingSession.create({ data: { userId: R.ficha, date: day, type: "STRENGTH", status: "PLANNED", title: "RIO-SESION-FICHA" } }));
    R.fichaMark = snap("personalRecord", await prisma.personalRecord.create({ data: { userId: R.ficha, kind: "TRACK_TIME", trackDistanceM: 100, value: 12.5, achievedOn: day } }));
    R.fichaTest = snap("testResult", await prisma.testResult.create({ data: { userId: R.ficha, testKey: "cmj", name: "RIO-TEST-FICHA", unit: "cm", higherIsBetter: true, value: 40, date: day } }));
    R.fichaFee = snap("managedFee", await prisma.managedFee.create({ data: { coachId: U.coachLinked, userId: R.ficha, concept: "RIO-CUOTA", amountCents: 1000, dueDate: day, status: "PAID", paidAt: day } }));
    // finanzas
    R.account = snap("financialAccount", await prisma.financialAccount.create({ data: { userId: a, name: "RIO-CUENTA", type: "ASSET" } }));
    R.category = snap("financialCategory", await prisma.financialCategory.create({ data: { userId: a, name: "RIO-CATEGORIA", kind: "EXPENSE" } }));
    R.budget = snap("budget", await prisma.budget.create({ data: { userId: a, categoryId: R.category, amountCents: 1000, startDate: day, period: "MONTHLY" } }));
    R.rule = snap("categoryRule", await prisma.categoryRule.create({ data: { userId: a, pattern: "RIO", categoryId: R.category } }));
    R.deadline = snap("deadline", await prisma.deadline.create({ data: { userId: a, title: "RIO-PLAZO", kind: "OTHER", dueOn: day } }));
    R.subscription = snap("subscription", await prisma.subscription.create({ data: { userId: a, name: "RIO-SUSCRIPCION", amountCents: 999, nextChargeDate: day, accountId: R.account } }));
    R.priceChange = snap("subscriptionPriceChange", await prisma.subscriptionPriceChange.create({ data: { subscriptionId: R.subscription, fromCents: 899, toCents: 999, on: day } }));
    const px = await (await import("sharp")).default({ create: { width: 8, height: 8, channels: 3, background: "#f00" } }).png().toBuffer();
    R.cardImage = snap("flashcardImage", { id: await (await import("@/lib/study/cards/image-service")).storeCardImage(a, px) });
    const deck = await prisma.flashcardDeck.create({ data: { userId: a, name: "RIO-MAZO", cards: { create: { front: "RIO-P", back: "RIO-R", frontImageId: R.cardImage } }, notes: { create: { kind: "CLOZE", text: "{{c1::RIO}} x" } } }, include: { notes: true } });
    R.deck = snap("flashcardDeck", deck);
    R.cardNote = snap("flashcardNote", deck.notes[0]);
    R.runUp = snap("runUp", await prisma.runUp.create({ data: { userId: a, event: "JAVELIN", name: "RIO-TALON", marks: [{ label: "RIO-SALIDA", distanceM: 30 }] } }));
    R.runUpCheck = snap("runUpCheck", await prisma.runUpCheck.create({ data: { runUpId: R.runUp, date: day, distanceM: 30, place: "RIO-PISTA" } }));
    R.savings = snap("savingsGoal", await prisma.savingsGoal.create({ data: { userId: a, name: "RIO-META", targetCents: 100_000, dueOn: new Date(Date.UTC(2099, 0, 1)) } }));
    R.savingsEntry = snap("savingsEntry", await prisma.savingsEntry.create({ data: { goalId: R.savings, date: day, amountCents: 500 } }));
    R.split = snap("splitGroup", await prisma.splitGroup.create({ data: { userId: a, name: "RIO-GRUPO" } }));
    R.splitMe = snap("splitMember", await prisma.splitMember.create({ data: { groupId: R.split, name: "RIO-YO", isMe: true } }));
    R.splitAna = snap("splitMember", await prisma.splitMember.create({ data: { groupId: R.split, name: "RIO-ANA", order: 1 } }));
    R.splitExpense = snap("splitExpense", await prisma.splitExpense.create({ data: { groupId: R.split, paidById: R.splitMe, date: day, description: "RIO-CENA", amountCents: 1000, shares: { create: [{ memberId: R.splitAna, amountCents: 1000 }] } } }));
    // hábitos, informes y salud
    R.habit = snap("habit", await prisma.habit.create({ data: { userId: a, name: "RIO-HABITO" } }));
    R.healthReport = snap("healthReport", await prisma.healthReport.create({ data: { userId: a, kind: "PHYSIO", tokenHash: `rio-h-${t}`, expiresAt: new Date(Date.now() + 864e5) } }));
    R.report = snap("sharedReport", await prisma.sharedReport.create({ data: { userId: a, tokenHash: `rio-r-${t}`, from: day, to: day, expiresAt: new Date(Date.now() + 864e5) } }));
    R.appointment = snap("appointment", await prisma.appointment.create({ data: { userId: a, kind: "PHYSIO", at: day } }));
    R.injury = snap("injury", await prisma.injury.create({ data: { userId: a, area: "KNEE", pain: 2, startedOn: day } }));
    R.protocol = snap("returnProtocol", await prisma.returnProtocol.create({ data: { userId: a, injuryId: R.injury, phases: [{ name: "Fase 1", criteria: [{ text: "RIO", done: false }], maxPain: 3 }, { name: "Fase 2", criteria: [], maxPain: 3 }] } }));
    R.supplement = snap("supplement", await prisma.supplement.create({ data: { userId: a, name: "RIO-SUPLEMENTO" } }));
    R.wellbeing = snap("wellbeingLog", await prisma.wellbeingLog.create({ data: { userId: a, date: day, data: "sellado-de-prueba" } }));
    // nutrición
    R.entry = snap("macros", await prisma.macros.create({ data: { userId: a, date: day, mealType: "LUNCH", customName: "RIO-COMIDA", quantityG: 100, kcal: 200, proteinG: 10, carbsG: 20, fatG: 5 } }));
    R.food = snap("foodProduct", await prisma.foodProduct.create({ data: { name: "RIO-ALIMENTO", ownerId: a, source: "own", raw: { barcode: BARCODE }, kcalPer100g: 100, proteinPer100g: 1, carbsPer100g: 1, fatPer100g: 1 } }));
    R.mealTemplate = snap("mealTemplate", await prisma.mealTemplate.create({ data: { userId: a, name: "RIO-FAVORITA", items: { create: [{ customName: "RIO-ITEM", quantityG: 50, kcal: 80, proteinG: 2, carbsG: 10, fatG: 3 }] } } }));
    const items = [{ name: "RIO-INGREDIENTE", grams: 100, kcal100: 100, protein100: 5, carbs100: 10, fat100: 2 }];
    R.recipe = snap("recipe", await prisma.recipe.create({ data: { userId: a, name: "RIO-RECETA", servings: 2, items } }));
    R.plan = snap("mealPlanEntry", await prisma.mealPlanEntry.create({ data: { userId: a, date: day, mealType: "DINNER", recipeId: R.recipe } }));
    R.pantry = snap("pantryItem", await prisma.pantryItem.create({ data: { userId: a, name: "RIO-DESPENSA", key: "rio-despensa", grams: 500 } }));
    R.shopping = snap("shoppingItem", await prisma.shoppingItem.create({ data: { userId: a, name: "RIO-COMPRA" } }));
    R.sweat = snap("sweatTest", await prisma.sweatTest.create({ data: { userId: a, date: day, minutes: 60, preKg: 70, postKg: 69.5 } }));
    // planificación (plan propio con un día fechado en la semana 1)
    R.meso = snap("planMeso", await prisma.planMeso.create({ data: { userId: a, code: CODE, name: "RIO-PLAN", source: "MANUAL", startDate: day, endDate: new Date(Date.UTC(2026, 10, 1)), intro: [], weeks: [], variants: [] } }));
    R.planDay = snap("planDay", await prisma.planDay.create({ data: { userId: a, mesoId: R.meso, key: `${CODE}-1-1`, code: CODE, title: "RIO-DIA", type: "STRENGTH", content: {}, week: 1, date: day } }));
    R.weekTpl = snap("weekTemplate", await prisma.weekTemplate.create({ data: { userId: a, name: "RIO-SEMANA", days: [] } }));
    // entreno
    R.routine = snap("routineProfile", await prisma.routineProfile.create({ data: { userId: a, mesoCode: CODE, answers: {}, profile: {} } }));
    R.equipment = snap("equipment", await prisma.equipment.create({ data: { userId: a, name: "RIO-MATERIAL", kind: "OTHER" } }));
    R.minimum = snap("minimum", await prisma.minimum.create({ data: { userId: a, name: "RIO-MINIMA", markM: 50 } }));
    R.prehab = snap("prehabRoutine", await prisma.prehabRoutine.create({ data: { userId: a, name: "RIO-PREHAB", exercises: [{ name: "RIO", reps: "10" }] } }));
    R.rm = snap("oneRepMax", await prisma.oneRepMax.create({ data: { userId: a, name: "RIO-RM", nameKey: `rio-${t}`, kg: 100, effectiveFrom: day } }));
    R.planned = snap("trainingSession", await prisma.trainingSession.create({ data: { userId: a, date: day, type: "STRENGTH", status: "PLANNED", durationSec: 3600, title: "RIO-PLANIFICADA" } }));
    R.test = snap("testResult", await prisma.testResult.create({ data: { userId: a, testKey: "cmj", name: "RIO-TEST", unit: "cm", higherIsBetter: true, value: 40, date: day } }));
    const thrown = await prisma.trainingSession.create({ data: { userId: a, date: day, type: "TECHNICAL", status: "COMPLETED", title: "RIO-LANZAMIENTOS", technical: { create: { event: "JAVELIN", attempts: { create: [{ order: 1 }] } } } }, include: { technical: { include: { attempts: true } } } });
    R.attempt = snap("technicalAttempt", thrown.technical!.attempts[0]);
    R.throwVideo = snap("throwVideo", await prisma.throwVideo.create({ data: { userId: a, sessionId: thrown.id, path: "throws/RIO-VIDEO.enc", mime: "video/mp4", bytes: 10, durationMs: 10, readyAt: day } }));
    R.videoShare = snap("throwVideoShare", await prisma.throwVideoShare.create({ data: { videoId: R.throwVideo, coachId: U.coachLinked } }));
    R.videoComment = snap("throwVideoComment", await prisma.throwVideoComment.create({ data: { videoId: R.throwVideo, authorId: U.coachLinked, body: "RIO-COMENTARIO" } }));
    R.fv = snap("fvSeries", await prisma.fvSeries.create({ data: { userId: a, date: day, bodyMassKg: 70, hpoCm: 40, loads: [] } }));
  });

  afterAll(async () => {
    await (await import("@/lib/account/service")).purgeUserFiles(U.a);
    await prisma.user.deleteMany({ where: { managedById: { in: Object.values(U) } } }); // antes que su entrenadora (FK Restrict)
    await prisma.user.deleteMany({ where: { id: { in: Object.values(U) } } });
  });

  const id = (k: string) => () => ({ id: R[k] });
  const bodyOf = (c: Case, m: (typeof METHODS)[number]) => {
    const b = typeof c.bodies === "function" ? c.bodies() : c.bodies;
    return b?.[m] ?? (m === "GET" || m === "DELETE" ? undefined : {});
  };
  const CASES: Case[] = [
    { route: "ai/documents/[id]", url: () => `/api/ai/documents/${R.doc}`, params: id("doc") },
    // la dueña puede chocar con el consentimiento de IA (403) después de encontrar el documento: solo importa que no sea 404
    { route: "ai/documents/[id]/retry", url: () => `/api/ai/documents/${R.doc}/retry`, params: id("doc"), ownerNot: [404] },
    { route: "ai/study/threads/[id]", url: () => `/api/ai/study/threads/${R.thread}`, params: id("thread") },
    { route: "coach/athletes/[id]/export", url: () => `/api/coach/athletes/${R.ficha}/export`, params: id("ficha"), owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/claim", url: () => `/api/coach/athletes/${R.ficha}/claim`, params: id("ficha"), bodies: { POST: { days: 7 } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/plan-links", url: () => `/api/coach/athletes/${R.ficha}/plan-links`, params: id("ficha"), bodies: { POST: { days: 7 } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/plan-links/[linkId]", url: () => `/api/coach/athletes/${R.ficha}/plan-links/${R.planShare}`, params: () => ({ id: R.ficha, linkId: R.planShare }), owner: ["coachLinked", "COACH"] },
    // `format=html`: misma puerta de propiedad, sin Chromium
    { route: "coach/athletes/[id]/plan/pdf", url: () => `/api/coach/athletes/${R.ficha}/plan/pdf?format=html`, params: id("ficha"), owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/restriction", url: () => `/api/coach/athletes/${R.ficha}/restriction`, params: id("ficha"), bodies: { PUT: { on: false } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/sessions/[sessionId]", url: () => `/api/coach/athletes/${R.ficha}/sessions/${R.fichaSession}`, params: () => ({ id: R.ficha, sessionId: R.fichaSession }), bodies: { PATCH: { status: "COMPLETED", rpe: 6 } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/marks", url: () => `/api/coach/athletes/${R.ficha}/marks`, params: id("ficha"), bodies: { POST: { kind: "TRACK_TIME", distanceM: 100, value: 12, date: "2026-10-05" } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/marks/[markId]", url: () => `/api/coach/athletes/${R.ficha}/marks/${R.fichaMark}`, params: () => ({ id: R.ficha, markId: R.fichaMark }), owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/tests", url: () => `/api/coach/athletes/${R.ficha}/tests`, params: id("ficha"), bodies: { POST: { test: "cmj", value: 41, date: "2026-10-05" } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/tests/[testId]", url: () => `/api/coach/athletes/${R.ficha}/tests/${R.fichaTest}`, params: () => ({ id: R.ficha, testId: R.fichaTest }), owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/fees", url: () => `/api/coach/athletes/${R.ficha}/fees`, params: id("ficha"), bodies: { POST: { concept: "X", amount: "10", dueDate: "2026-10-05" } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/fees/[feeId]", url: () => `/api/coach/athletes/${R.ficha}/fees/${R.fichaFee}`, params: () => ({ id: R.ficha, feeId: R.fichaFee }), bodies: { PATCH: { status: "PAID", paidAt: "2026-10-05" } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/athletes/[id]/fees/[feeId]/income", url: () => `/api/coach/athletes/${R.ficha}/fees/${R.fichaFee}/income`, params: () => ({ id: R.ficha, feeId: R.fichaFee }), bodies: { POST: { accountId: "x", date: "2026-10-05", description: "Cuota" } }, owner: ["coachLinked", "COACH"] },
    { route: "coach/links/[id]", url: () => `/api/coach/links/${R.link}`, params: id("link"), bodies: { PATCH: { canPlan: false } } },
    { route: "finance/budgets/[id]", url: () => `/api/finance/budgets/${R.budget}?month=2026-11`, params: id("budget") },
    { route: "finance/category-rules/[id]", url: () => `/api/finance/category-rules/${R.rule}`, params: id("rule") },
    { route: "finance/deadlines/[id]", url: () => `/api/finance/deadlines/${R.deadline}`, params: id("deadline"), bodies: { PATCH: { done: true } } },
    { route: "finance/price-changes/[id]", url: () => `/api/finance/price-changes/${R.priceChange}`, params: id("priceChange") },
    { route: "finance/subscriptions/[id]", url: () => `/api/finance/subscriptions/${R.subscription}`, params: id("subscription"), bodies: { PATCH: { amountCents: 1 } } },
    { route: "study/card-images/[id]", url: () => `/api/study/card-images/${R.cardImage}`, params: id("cardImage") },
    { route: "study/card-notes/[id]", url: () => `/api/study/card-notes/${R.cardNote}`, params: id("cardNote"), bodies: { PATCH: { text: "{{c1::HACKEADA}} x" } } },
    { route: "study/decks/[id]/anki", url: () => `/api/study/decks/${R.deck}/anki`, params: id("deck") },
    { route: "training/run-ups/[id]", url: () => `/api/training/run-ups/${R.runUp}`, params: id("runUp"), bodies: { PATCH: { event: "JAVELIN", name: "Otro", marks: [{ label: "Salida", distanceM: 20 }] } } },
    { route: "training/run-ups/[id]/checks", url: () => `/api/training/run-ups/${R.runUp}/checks`, params: id("runUp"), bodies: { POST: { date: "2026-10-05", distanceM: 30 } } },
    { route: "training/run-ups/[id]/checks/[checkId]", url: () => `/api/training/run-ups/${R.runUp}/checks/${R.runUpCheck}`, params: () => ({ id: R.runUp, checkId: R.runUpCheck }) },
    { route: "finance/savings/[id]", url: () => `/api/finance/savings/${R.savings}`, params: id("savings"), bodies: { PATCH: { name: "Otra" } } },
    { route: "finance/savings/[id]/entries", url: () => `/api/finance/savings/${R.savings}/entries`, params: id("savings"), bodies: { POST: { amountCents: 100, date: "2026-10-05" } } },
    { route: "finance/savings/[id]/entries/[entryId]", url: () => `/api/finance/savings/${R.savings}/entries/${R.savingsEntry}`, params: () => ({ id: R.savings, entryId: R.savingsEntry }) },
    { route: "finance/shared/[id]", url: () => `/api/finance/shared/${R.split}`, params: id("split"), bodies: { PATCH: { name: "Otro" } } },
    { route: "finance/shared/[id]/movements", url: () => `/api/finance/shared/${R.split}/movements`, params: id("split"), bodies: () => ({ POST: { kind: "EXPENSE", date: "2026-10-05", description: "Cena", amountCents: 100, paidById: R.splitMe, memberIds: [R.splitMe] } }) },
    { route: "finance/shared/[id]/movements/[movementId]", url: () => `/api/finance/shared/${R.split}/movements/${R.splitExpense}`, params: () => ({ id: R.split, movementId: R.splitExpense }) },
    { route: "habits/[id]/toggle", url: () => `/api/habits/${R.habit}/toggle`, params: id("habit"), bodies: { POST: { date: "2026-10-05" } } },
    { route: "health/reports/[id]", url: () => `/api/health/reports/${R.healthReport}`, params: id("healthReport") },
    { route: "nutrition/entries/[id]", url: () => `/api/nutrition/entries/${R.entry}`, params: id("entry"), bodies: { PATCH: { time: "10:00" } } },
    { route: "nutrition/foods/[id]", url: () => `/api/nutrition/foods/${R.food}`, params: id("food") },
    { route: "nutrition/meal-templates/[id]", url: () => `/api/nutrition/meal-templates/${R.mealTemplate}`, params: id("mealTemplate") },
    { route: "nutrition/meal-templates/[id]/apply", url: () => `/api/nutrition/meal-templates/${R.mealTemplate}/apply`, params: id("mealTemplate"), bodies: { POST: { date: "2026-10-06" } } },
    { route: "nutrition/plan/[id]", url: () => `/api/nutrition/plan/${R.plan}`, params: id("plan") },
    // el código de barras de un alimento propio no es secreto, pero el alimento sí: otra cuenta no lo recibe
    { route: "nutrition/products/[barcode]", url: () => `/api/nutrition/products/${BARCODE}`, params: () => ({ barcode: BARCODE }) },
    { route: "nutrition/recipes/[id]", url: () => `/api/nutrition/recipes/${R.recipe}`, params: id("recipe") },
    { route: "nutrition/recipes/[id]/use", url: () => `/api/nutrition/recipes/${R.recipe}/use`, params: id("recipe"), bodies: { POST: { as: "favorite" } } },
    { route: "nutrition/pantry/[id]", url: () => `/api/nutrition/pantry/${R.pantry}`, params: id("pantry"), bodies: { PATCH: { grams: 1 } } },
    { route: "nutrition/shopping/[id]", url: () => `/api/nutrition/shopping/${R.shopping}`, params: id("shopping"), bodies: { PATCH: { done: true } } },
    { route: "nutrition/sweat/[id]", url: () => `/api/nutrition/sweat/${R.sweat}`, params: id("sweat") },
    // por código: el mismo código en otra cuenta no es el plan de A
    { route: "planning/manual/[code]/duplicate", url: () => `/api/planning/manual/${CODE}/duplicate`, params: () => ({ code: CODE }), bodies: { POST: { from: 1 } } },
    { route: "planning/manual/[code]/week-template", url: () => `/api/planning/manual/${CODE}/week-template`, params: () => ({ code: CODE }), bodies: () => ({ POST: { name: "HACK", week: 1 }, PUT: { week: 1, templateId: R.weekTpl } }) },
    { route: "planning/plan/[code]", url: () => `/api/planning/plan/${CODE}`, params: () => ({ code: CODE }) },
    { route: "recovery/appointments/[id]", url: () => `/api/recovery/appointments/${R.appointment}`, params: id("appointment") },
    { route: "recovery/injuries/[id]/protocol", url: () => `/api/recovery/injuries/${R.injury}/protocol`, params: id("injury"), bodies: { POST: {}, PUT: { phases: [{ name: "HACK", criteria: [], maxPain: 9 }] } }, ownerMethod: "GET" },
    // la propuesta puede haber cambiado (409): lo que importa es que la dueña pasa la puerta
    { route: "recovery/injuries/[id]/protocol/step", url: () => `/api/recovery/injuries/${R.injury}/protocol/step`, params: id("injury"), bodies: { POST: { from: 0, to: 1 } } },
    { route: "recovery/supplements/[id]", url: () => `/api/recovery/supplements/${R.supplement}`, params: id("supplement"), bodies: { PATCH: { notes: "HACKEADA" } } },
    { route: "recovery/supplements/[id]/log", url: () => `/api/recovery/supplements/${R.supplement}/log`, params: id("supplement"), bodies: { POST: { date: "2026-10-05", taken: true } } },
    { route: "recovery/wellbeing/[id]", url: () => `/api/recovery/wellbeing/${R.wellbeing}`, params: id("wellbeing") },
    { route: "reports/[id]", url: () => `/api/reports/${R.report}`, params: id("report") },
    { route: "routine/[id]/tests", url: () => `/api/routine/${R.routine}/tests`, params: id("routine"), bodies: { POST: { metric: "pushups", value: 10, date: "2026-10-05" } } },
    { route: "study/assignments/[id]", url: () => `/api/study/assignments/${R.assignment}`, params: id("assignment"), bodies: { PATCH: { title: "HACKEADA" } } },
    { route: "study/classes/[id]", url: () => `/api/study/classes/${R.slot}`, params: id("slot") },
    { route: "study/exam-plan/[id]", url: () => `/api/study/exam-plan/${R.block}`, params: id("block"), bodies: { PATCH: { done: true } } },
    { route: "study/grades/[id]", url: () => `/api/study/grades/${R.grade}`, params: id("grade"), bodies: { PATCH: { subject: "HACKEADA" } } },
    { route: "study/modules/[id]/exam-format", url: () => `/api/study/modules/${R.module}/exam-format`, params: id("module"), bodies: { PUT: { theory: true, practical: false, test: true, essay: false } } },
    { route: "study/modules/[id]/plan", url: () => `/api/study/modules/${R.module}/plan`, params: id("module"), bodies: () => ({ POST: { blocks: [{ topicId: R.topic, date: "2026-10-05", minutes: 30 }] } }) },
    { route: "study/modules/[id]/topics", url: () => `/api/study/modules/${R.module}/topics`, params: id("module"), bodies: { POST: { name: "HACK" } } },
    { route: "study/sessions/[id]", url: () => `/api/study/sessions/${R.studySession}`, params: id("studySession") },
    { route: "training/equipment/[id]", url: () => `/api/training/equipment/${R.equipment}`, params: id("equipment"), bodies: { PATCH: { retired: true } } },
    { route: "training/minimums/[id]", url: () => `/api/training/minimums/${R.minimum}`, params: id("minimum") },
    { route: "training/prehab/[id]", url: () => `/api/training/prehab/${R.prehab}`, params: id("prehab"), bodies: { PATCH: { name: "HACKEADA" } } },
    { route: "training/prehab/[id]/toggle", url: () => `/api/training/prehab/${R.prehab}/toggle`, params: id("prehab"), bodies: { POST: { date: "2026-10-05" } } },
    { route: "training/rm/[id]", url: () => `/api/training/rm/${R.rm}`, params: id("rm") },
    { route: "training/sessions/[id]/move", url: () => `/api/training/sessions/${R.planned}/move`, params: id("planned"), bodies: { POST: { date: "2026-10-07", copy: true } } },
    { route: "training/sessions/[id]/reschedule", url: () => `/api/training/sessions/${R.planned}/reschedule`, params: id("planned") },
    // plantilla de la entrenadora con vínculo: la borra o la comparte solo ella
    { route: "training/templates/[id]", url: () => `/api/training/templates/${R.template}`, params: id("template"), bodies: { PATCH: { shared: true } }, owner: ["coachLinked", "COACH"] },
    // copiar una plantilla compartida solo vale para atletas de esa entrenadora (A sí; B y otra entrenadora no)
    { route: "training/templates/[id]/copy", url: () => `/api/training/templates/${R.template}/copy`, params: id("template") },
    { route: "training/tests/[id]", url: () => `/api/training/tests/${R.test}`, params: id("test") },
    // sin fichero en disco: el GET de la dueña es 404 «no disponible»; el control positivo va por PATCH
    { route: "training/throw-videos/[id]", url: () => `/api/training/throw-videos/${R.throwVideo}`, params: id("throwVideo"), bodies: () => ({ PATCH: { attemptId: R.attempt } }), ownerMethod: "PATCH" },
    { route: "training/throw-videos/[id]/shares", url: () => `/api/training/throw-videos/${R.throwVideo}/shares?coachId=${U.coachLinked}`, params: id("throwVideo"), bodies: () => ({ POST: { coachId: U.coachLinked, consent: true, version: CONSENT_TEXT.COACH_VIDEO.version } }) },
    { route: "training/throw-videos/[id]/comments/[commentId]", url: () => `/api/training/throw-videos/${R.throwVideo}/comments/${R.videoComment}`, params: () => ({ id: R.throwVideo, commentId: R.videoComment }) },
    { route: "training/tests/fv/[id]", url: () => `/api/training/tests/fv/${R.fv}`, params: id("fv") },
  ];

  it("hay un caso por ruta de la lista", () => {
    expect(CASES.map((c) => c.route).sort()).toEqual([...OWNED_ROUTES].sort());
  });

  const snapshot = async () =>
    Promise.all(SNAP.map(async ([d, rid]) => [d, rid, JSON.stringify(await (prisma as unknown as Record<string, { findUnique: (a: unknown) => Promise<unknown> }>)[d].findUnique({ where: { id: rid } }))] as const));
  let before: Awaited<ReturnType<typeof snapshot>> = [];

  /** Lo que B podría recibir por una fuga: copias de A en su cuenta. */
  const leakCounts = async (uid: string) => ({
    macros: await prisma.macros.count({ where: { userId: uid } }),
    mealTemplate: await prisma.mealTemplate.count({ where: { userId: uid } }),
    routineTest: await prisma.routineTest.count({ where: { userId: uid } }),
    studyTopic: await prisma.studyTopic.count({ where: { userId: uid } }),
    studyPlanBlock: await prisma.studyPlanBlock.count({ where: { userId: uid } }),
    weekTemplate: await prisma.weekTemplate.count({ where: { userId: uid } }),
    trainingSession: await prisma.trainingSession.count({ where: { userId: uid } }),
    sessionTemplate: await prisma.sessionTemplate.count({ where: { userId: uid } }),
    habitLog: await prisma.habitLog.count({ where: { habit: { userId: uid } } }),
    supplementLog: await prisma.supplementLog.count({ where: { userId: uid } }),
    prehabLog: await prisma.prehabLog.count({ where: { userId: uid } }),
    trashItem: await prisma.trashItem.count({ where: { userId: uid } }),
  });

  it("foto de lo de A antes de la batería", async () => {
    before = await snapshot();
    expect(before.every(([, , row]) => row !== "null")).toBe(true);
  });

  const ACTORS: Array<[string, "ATHLETE" | "COACH"]> = [["b", "ATHLETE"], ["coachNone", "COACH"]];
  for (const c of CASES) {
    it(`${c.route}: otra atleta y una entrenadora sin vínculo → 403/404 (con y sin ?athleteId=A), sin datos de A en la respuesta`, async () => {
      const mod = (await LOAD[c.route]()) as Mod;
      const methods = METHODS.filter((m) => typeof mod[m] === "function");
      expect(methods.length, c.route).toBeGreaterThan(0);
      for (const [actor, role] of ACTORS) {
        as(actor, role);
        for (const m of methods) {
          for (const withAthlete of [false, true]) {
            const sep = c.url().includes("?") ? "&" : "?";
            const url = withAthlete ? `${c.url()}${sep}athleteId=${U.a}` : c.url();
            const res = await mod[m]!(req(url, m, bodyOf(c, m)), ctx(c.params()));
            const text = await res.text();
            expect([403, 404], `${actor} ${m} ${c.route}${withAthlete ? " con athleteId" : ""} → ${res.status} ${text.slice(0, 200)}`).toContain(res.status);
            expect(text, `${actor} ${m} ${c.route}`).not.toMatch(/RIO-/);
          }
        }
      }
    });
  }

  it("lo de A sigue intacto y nadie ha recibido copias", async () => {
    const after = await snapshot();
    for (let i = 0; i < before.length; i++) expect(after[i][2], `${before[i][0]} ${before[i][1]}`).toBe(before[i][2]);
    const zero = { macros: 0, mealTemplate: 0, routineTest: 0, studyTopic: 0, studyPlanBlock: 0, weekTemplate: 0, trainingSession: 0, sessionTemplate: 0, habitLog: 0, supplementLog: 0, prehabLog: 0, trashItem: 0 };
    expect(await leakCounts(U.b)).toEqual(zero);
    expect(await leakCounts(U.coachNone)).toEqual(zero);
  });

  it("plazos (v3.10.2): la dueña marca un plazo como hecho con solo `{ done }`, como la interfaz (antes 400)", async () => {
    const mod = await import("@/app/api/finance/deadlines/[id]/route");
    as("a");
    const res = await mod.PATCH(req(`/api/finance/deadlines/${R.deadline}`, "PATCH", { done: true }), ctx({ id: R.deadline }));
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await prisma.deadline.findUnique({ where: { id: R.deadline } })).toMatchObject({ done: true, title: "RIO-PLAZO" });
  });

  it("control: la dueña, con la misma ruta y el mismo cuerpo, pasa la puerta de propiedad (los datos de prueba son válidos)", async () => {
    // primero lo que no borra; los DELETE al final para que no se pisen entre sí
    const runs: Array<{ c: Case; m: (typeof METHODS)[number] }> = [];
    for (const c of CASES) {
      const mod = (await LOAD[c.route]()) as Mod;
      const methods = METHODS.filter((m) => typeof mod[m] === "function");
      const m = c.ownerMethod ?? methods.find((x) => x !== "DELETE") ?? "DELETE";
      runs.push({ c, m });
    }
    runs.sort((x, y) => Number(x.m === "DELETE") - Number(y.m === "DELETE"));
    for (const { c, m } of runs) {
      const mod = (await LOAD[c.route]()) as Mod;
      const [owner, role] = c.owner ?? ["a", "ATHLETE"];
      as(owner, role);
      const res = await mod[m]!(req(c.url(), m, bodyOf(c, m)), ctx(c.params()));
      expect(c.ownerNot ?? [403, 404], `dueña ${m} ${c.route} → ${res.status} ${(await res.text()).slice(0, 200)}`).not.toContain(res.status);
    }
  });
});
