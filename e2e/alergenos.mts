// NC14 · Alergias cifradas, avisos y notas privadas de la profesional a 390 px: la clienta marca alergias (cifradas en BD) y
// recibe aviso al anotar un alimento, en el plan y en un menú de la profesional; la profesional solo las ve si la clienta las
// comparte (además del permiso de nutrición); sus notas privadas no las ve la clienta, otra profesional ni ninguna exportación;
// otra cuenta → 404; axe, 44 px y sin desbordes en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:alergenos
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 190;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const client = mkUser("alecli");
const pro = mkUser("alepro", "COACH");
const other = mkUser("aleoth", "COACH");
const stranger = mkUser("aleext");
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = (e: string) => psql(`select id from "User" where email='${e}'`);
const cid = uid(client.email);
const send = (pg: Page, path: string, data: unknown, method: "post" | "patch" | "put" | "delete" = "post") => pg.request[method](B + path, { data });
const iso = (n: number) => new Date(Date.UTC(2030, 0, 7 + n)).toISOString().slice(0, 10);
const NOTE = `Nota privada ${stamp}`;
const YOG = `Alergyog${stamp}`;

// Alimentos del catálogo común: uno con leche (y trazas de frutos secos), otro sin datos de alérgenos
const withMilk = `alemilk${stamp}`;
const noData = `alenone${stamp}`;
psql(`insert into "FoodProduct"(id,name,source,"kcalPer100g","proteinPer100g","carbsPer100g","fatPer100g",allergens) values ('${withMilk}','${YOG} lácteo','openfoodfacts',60,4,5,3,'{"tags":["en:milk"],"traces":["en:nuts"],"known":true}')`);
psql(`insert into "FoodProduct"(id,name,source,"kcalPer100g","proteinPer100g","carbsPer100g","fatPer100g") values ('${noData}','${YOG} misterio','openfoodfacts',100,1,20,1)`);

const p = await mk(pro);
const c = await mk(client);

// 1) La clienta marca sus alergias en la interfaz; en la BD no hay texto en claro
await c.goto(B + "/nutrition/alergias", { waitUntil: "load" });
await c.waitForTimeout(600);
await c.selectOption("#al-en\\:milk", "ALLERGY");
await c.selectOption("#al-en\\:gluten", "INTOLERANCE");
await c.getByRole("button", { name: "Guardar" }).click();
await c.waitForTimeout(1200);
const stored = psql(`select data from "AllergyProfile" where "userId"='${cid}'`);
need(Boolean(stored) && !/milk|gluten/i.test(stored), "la lista no está cifrada en la BD");
log("alergias guardadas y cifradas");

// 2) Aviso al anotar: leche (contiene), alimento sin datos; se puede anotar igualmente
await c.goto(B + "/nutrition", { waitUntil: "load" });
await c.getByTestId("add-menu").click();
await c.getByRole("dialog").getByRole("button", { name: "Alimento" }).click();
await c.waitForTimeout(400);
await c.getByRole("tab", { name: "Buscar" }).click();
await c.getByLabel("Buscar alimento").fill(YOG);
await c.getByRole("button", { name: new RegExp(`${YOG} lácteo`) }).click({ timeout: 10_000 });
await c.waitForTimeout(700);
const w1 = await c.getByTestId("allergen-warning").innerText();
need(w1.includes("Contiene: Leche"), `aviso al anotar: «${w1}»`);
need(await c.getByRole("button", { name: "Añadir", exact: true }).isEnabled(), "el aviso bloquea el alta (no debe)");
await c.getByRole("button", { name: "Volver" }).click();
await c.getByRole("button", { name: new RegExp(`${YOG} misterio`) }).click();
await c.waitForTimeout(500);
need((await c.getByTestId("allergen-warning").innerText()).includes("Sin datos de alérgenos"), "un alimento sin datos debe decir «sin datos», no «seguro»");
log("aviso al anotar: contiene / sin datos, sin bloquear");
await c.keyboard.press("Escape");

// 3) Plan semanal con un alimento aceptado de un menú de la profesional
need((await send(p, "/api/coach/links", { athleteEmail: client.email })).ok(), "invitación fallida");
const linkId = psql(`select id from "CoachAthlete" where "athleteId"='${cid}'`);
need((await send(c, `/api/coach/links/${linkId}`, { status: "ACTIVE" }, "patch")).ok(), "la clienta no aceptó el vínculo");
need((await send(c, `/api/coach/links/${linkId}`, { scopes: ["LOAD", "SESSIONS", "NUTRITION"] }, "patch")).ok(), "no se pudo activar Nutrición");

// 4) La profesional sin consentimiento de alergias: aviso «no las comparte»; la API da 403
need((await p.request.get(B + `/api/coach/athletes/${cid}/allergies`)).status() === 403, "sin COACH_ALLERGIES debería dar 403");
await p.goto(B + `/coach/athletes/${cid}/nutricion`, { waitUntil: "load" });
need(await p.getByTestId("allergies-hidden").isVisible(), "falta el aviso «no las comparte»");
const mu = await (await send(p, `/api/coach/athletes/${cid}/menus`, { name: `Menú alérgenos ${stamp}`, days: [{ meals: { BREAKFAST: [{ kind: "FOOD", foodId: withMilk, grams: 100 }] } }] })).json();
need(Boolean(mu.id), "no se pudo crear el menú");
need((await send(p, `/api/coach/menus/${mu.id}/send`, {})).ok(), "no se pudo enviar el menú");
await p.goto(B + `/coach/athletes/${cid}/menus/${mu.id}`, { waitUntil: "load" });
need((await p.getByTestId("allergen-warning").count()) === 0, "la profesional ve avisos sin el consentimiento");
log("sin consentimiento de alergias: 403, «no las comparte» y sin avisos");

// 5) La clienta lo comparte: la profesional ve la lista y el editor avisa
await c.goto(B + "/nutrition/alergias", { waitUntil: "load" });
await c.waitForTimeout(500);
await c.getByLabel("Dejar que mi profesional las vea", { exact: false }).check();
await c.getByRole("button", { name: "Guardar" }).click();
await c.waitForTimeout(1200);
need(psql(`select granted from "Consent" where "userId"='${cid}' and purpose='COACH_ALLERGIES' order by "createdAt" desc limit 1`) === "t", "falta el consentimiento COACH_ALLERGIES");
await p.goto(B + `/coach/athletes/${cid}/nutricion`, { waitUntil: "load" });
need((await p.getByTestId("allergies-shown").innerText()).includes("Leche"), "la profesional no ve la lista compartida");
await p.goto(B + `/coach/athletes/${cid}/menus/${mu.id}`, { waitUntil: "load" });
need((await p.getByTestId("allergen-warning").first().innerText()).includes("Contiene: Leche"), "el editor de la profesional no avisa");
log("compartidas: la profesional las ve y el editor avisa");

// 6) La clienta ve el aviso en el menú recibido y en el plan tras aceptar
await c.goto(B + "/nutrition/menus", { waitUntil: "load" });
await c.waitForTimeout(600);
need((await c.getByTestId("allergen-warning").first().innerText()).includes("Contiene: Leche"), "el menú recibido no avisa");
need(await c.getByTestId("allergen-day-warning").first().isVisible(), "falta el aviso del día");
need((await send(c, `/api/nutrition/menus/${mu.id}/accept`, { startDate: iso(0) })).ok(), "no se pudo aceptar el menú");
await c.goto(B + `/nutrition/plan?week=${iso(0)}`, { waitUntil: "load" });
need((await c.getByTestId("allergen-warning").first().innerText()).includes("Contiene: Leche"), "el plan semanal no avisa");
log("aviso en el menú recibido y en el plan");

// 7) Notas privadas: la profesional escribe y edita; la clienta, otra profesional y las exportaciones no las ven
await p.goto(B + `/coach/athletes/${cid}/nutricion`, { waitUntil: "load" });
await p.fill("#pro-note-text", NOTE);
await p.getByRole("button", { name: "Añadir nota" }).click();
await p.waitForTimeout(1200);
need((await p.getByTestId("pro-note").first().innerText()).includes(NOTE), "no aparece la nota");
need(!psql(`select data from "ProClientNote" where "authorId"='${uid(pro.email)}'`).includes(NOTE), "la nota está en claro en la BD");
const o = await mk(other);
const s = await mk(stranger);
need((await o.request.get(B + `/api/coach/athletes/${cid}/notes`)).status() === 404, "otra profesional sin vínculo: 404");
need((await s.request.get(B + `/api/coach/athletes/${cid}/notes`)).status() === 404, "otra atleta: 404");
need((await c.request.get(B + `/api/coach/athletes/${cid}/notes`)).status() === 404, "la clienta no debe poder leer las notas");
need((await o.request.get(B + `/api/coach/athletes/${cid}/allergies`)).status() === 404, "otra profesional ve las alergias");
const exp = await (await c.request.get(B + "/api/account/export?sensitive=1")).text();
need(!exp.includes(NOTE), "la nota privada aparece en la exportación de la clienta");
need(exp.includes("INTOLERANCE"), "la exportación con lo cifrado debería llevar las alergias");
need(!(await (await c.request.get(B + "/api/account/export")).text()).includes("INTOLERANCE"), "las alergias salen sin sensitive=1");
need(!(await (await p.request.get(B + "/api/account/export?sensitive=1")).text()).includes(NOTE), "la nota aparece en la exportación de la autora");
log("notas: solo su autora; fuera de ambas exportaciones; otra cuenta 404");

// 8) Retirar el acceso de nutrición retira el consentimiento de alergias
need((await send(c, `/api/coach/links/${linkId}`, { scopes: ["LOAD", "SESSIONS"] }, "patch")).ok(), "no se pudo quitar Nutrición");
need(psql(`select granted from "Consent" where "userId"='${cid}' and purpose='COACH_ALLERGIES' order by "createdAt" desc limit 1`) === "f", "quitar Nutrición no retiró las alergias");
need((await p.request.get(B + `/api/coach/athletes/${cid}/allergies`)).status() === 403, "tras quitar Nutrición debería dar 403");
need((await send(c, `/api/coach/links/${linkId}`, { scopes: ["LOAD", "SESSIONS", "NUTRITION"] }, "patch")).ok(), "no se pudo reactivar Nutrición");
need((await p.request.get(B + `/api/coach/athletes/${cid}/allergies`)).status() === 403, "al reactivar Nutrición las alergias no deben reabrirse solas");
log("quitar Nutrición retira las alergias y no se reabren solas");

// 9) v3.10.3 · aviso en comidas favoritas, recurrentes (borrador y «Anotar») y foto del plato
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
psql(`insert into "FoodProduct"(id,"ownerId",name,source,"kcalPer100g","proteinPer100g","carbsPer100g","fatPer100g",allergens) values ('alerice${stamp}','${cid}','arroz blanco cocido','manual',130,3,28,0,'{"tags":["en:milk"],"traces":[],"known":true}')`);
need((await send(c, "/api/nutrition/entries", { date: today, mealType: "DINNER", foodProductId: withMilk, quantityG: 100 })).ok(), "no se pudo anotar el lácteo");
const tpl = await (await send(c, "/api/nutrition/meal-templates", { name: `Fav ${stamp}`, date: today, mealType: "DINNER" })).json();
need(Boolean(tpl.id), "no se pudo guardar la comida favorita");
const rule = { mealType: "BREAKFAST", repeat: "DAILY", weekdays: [], startDate: today };
need((await send(c, "/api/nutrition/recurring", { ...rule, kind: "MEAL", mealTemplateId: tpl.id })).ok(), "no se pudo crear el recurrente de comida");
need((await send(c, "/api/nutrition/recurring", { ...rule, kind: "FOOD", foodProductId: noData, quantityG: 50 })).ok(), "no se pudo crear el recurrente de alimento");

await c.goto(B + "/nutrition", { waitUntil: "load" });
await c.waitForTimeout(800);
const drafts = c.getByTestId("recurring-draft");
const dMeal = drafts.filter({ hasText: `Fav ${stamp}` });
need((await dMeal.getByTestId("allergen-warning").innerText()).includes("Contiene: Leche"), "el borrador recurrente de comida no avisa");
need((await drafts.filter({ hasText: `${YOG} misterio` }).getByTestId("allergen-warning").innerText()).includes("Sin datos de alérgenos"), "el borrador sin datos debe decirlo");
await dMeal.getByRole("button", { name: "Anotar" }).click();
await c.waitForTimeout(1500);
need((await c.locator("[data-sonner-toast]", { hasText: "Contiene: Leche" }).count()) > 0, "«Anotar» no avisa");
need(psql(`select count(*) from "Macros" where "userId"='${cid}' and date='${today}' and "mealType"='BREAKFAST'`) === "1", "«Anotar» debe anotar aunque avise");
log("recurrentes: aviso en el borrador y al anotar, sin bloquear");

await c.getByTestId("add-menu").click();
await c.getByRole("dialog").getByRole("button", { name: "Menús guardados" }).click();
await c.waitForTimeout(600);
// v3.13.1 · hay recientes, y aun así tiene que abrirse en lo que se ha pedido
need((await c.getByRole("tab", { name: "Menús" }).getAttribute("aria-selected")) === "true", "«Menús guardados» no abre la pestaña de menús");
need((await c.getByRole("dialog").getByTestId("allergen-warning").innerText()).includes("Contiene: Leche"), "la comida favorita no avisa");
await c.keyboard.press("Escape");
await c.waitForTimeout(400);
log("comidas favoritas: aviso antes de cargarlas");

await c.getByTestId("add-menu").click();
await c.getByRole("dialog").getByRole("button", { name: "Foto del plato" }).click();
await c.getByRole("dialog").locator('input[type="file"]').setInputFiles({ name: "plato.png", mimeType: "image/png", buffer: await c.screenshot({ clip: { x: 0, y: 0, width: 40, height: 40 } }) });
const photo = c.getByRole("group", { name: "Alimentos de la foto" });
await photo.waitFor({ timeout: 15_000 });
const notes = await photo.getByTestId("allergen-warning").allInnerTexts();
need(notes.length === 3 && notes[0].includes("Contiene: Leche") && notes[1].includes("Sin datos de alérgenos"), `avisos de la foto: ${JSON.stringify(notes)}`);
need(await photo.getByRole("button", { name: /^Anotar/ }).isEnabled(), "el aviso de la foto bloquea (no debe)");
await c.keyboard.press("Escape");
log("foto del plato: aviso por ingrediente");

// 9b) v3.13.1 · recientes, repetir de ayer y copiar tomas
await c.getByTestId("add-menu").click();
await c.getByRole("dialog").getByRole("button", { name: "Alimento", exact: true }).click();
await c.getByRole("dialog").getByRole("button", { name: new RegExp(`${YOG} lácteo`) }).click();
await c.getByRole("dialog").getByTestId("allergen-warning").getByText(/Contiene: Leche/).waitFor({ timeout: 10_000 }).catch(() => errors.push("un reciente con leche no avisa (o sale «sin datos»)"));
await c.keyboard.press("Escape");
const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
await c.goto(B + `/nutrition?date=${day(1)}`, { waitUntil: "load" });
await c.waitForTimeout(800);
const repeat = c.getByRole("region", { name: "Repetir de ayer" });
need((await repeat.getByTestId("allergen-warning").allInnerTexts()).some((x) => /Cena: Contiene: Leche/.test(x)), "«Repetir de ayer» no avisa");
await repeat.getByRole("button", { name: /^Cena/ }).click();
await c.locator("[data-sonner-toast]", { hasText: "Contiene: Leche" }).first().waitFor({ timeout: 10_000 }).catch(() => errors.push("al repetir no sale el aviso"));
await c.getByTestId("meal-menu-DINNER").waitFor();
need(psql(`select count(*) from "Macros" where "userId"='${cid}' and date='${day(1)}' and "mealType"='DINNER'`) === "1", "repetir debe anotar aunque avise");
await c.getByTestId("meal-menu-DINNER").click();
need((await c.getByRole("dialog").getByTestId("allergen-warning").innerText()).includes("Contiene: Leche"), "«Copiar a hoy» no avisa");
await c.getByRole("dialog").getByRole("button", { name: /Copiar o mover a otro día/ }).click();
need((await c.getByRole("dialog").getByTestId("allergen-warning").count()) === 1, "copiar a otro día no avisa");
errors.push(...(await a11y(c, "copiar tomas con aviso", WCAG22)));
await c.getByRole("dialog").getByRole("button", { name: "Mover", exact: true }).click();
need((await c.getByRole("dialog").getByTestId("allergen-warning").count()) === 0, "mover no añade alimento: no debe avisar");
await c.keyboard.press("Escape");
log("recientes, repetir de ayer y copiar tomas: aviso sin bloquear");

// 10) axe, 44 px y sin desbordes en claro, oscuro y .hc
const check = async (page: Page, pages: string[], tag: string) => {
  for (const path of pages) {
    await page.goto(B + path, { waitUntil: "load" });
    await page.waitForTimeout(800);
    errors.push(...(await a11y(page, `${path} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${path} (${tag})`);
    const bad = await smallTargets(page);
    need(!bad.length, `controles < 44 px ${path} (${tag}): ${bad.join(", ")}`);
  }
};
const proPages = [`/coach/athletes/${cid}/nutricion`];
const cliPages = ["/nutrition", `/nutrition?date=${day(1)}`, "/nutrition/recurrentes", "/nutrition/alergias", `/nutrition/plan?week=${iso(0)}`, "/nutrition/recipes"];
await check(c, cliPages, "claro");
await check(p, proPages, "claro");
await c.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(c, cliPages, "hc claro");
await c.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
for (const pg of [p, c, s, o]) await pg.context().close();
const d = await mk(client, "dark");
await check(d, cliPages, "oscuro");
await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(d, cliPages, "hc oscuro");
const dp = await mk(pro, "dark");
await check(dp, proPages, "oscuro");
log("axe WCAG 2.2 AA en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK alergenos");
