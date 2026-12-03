// NC13 · Menús de la profesional a clientas a 390 px: la profesional (ámbito NUTRITION con consentimiento) crea un menú
// con recetas, lo envía y a la clienta le llega como borrador (nada en su plan hasta aceptar); lo acepta por días y luego el
// resto; rechazar; otra cuenta y otro club → 404; una ficha sin cuenta recibe el menú aplicado por su entrenadora (otra
// entrenadora → 404); alimentos sueltos del catálogo común con sus gramos; axe, 44 px y sin desbordes en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:menus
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
let ip = 170;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const client = mkUser("mnucli");
const pro = mkUser("mnupro", "COACH");
const other = mkUser("mnuoth", "COACH");
const stranger = mkUser("mnuext");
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
const iso = (n: number) => new Date(Date.UTC(2030, 0, 7 + n)).toISOString().slice(0, 10); // lunes de 2030: lejos de cualquier dato
const RECIPE = `Tortilla menú ${stamp}`;
const OWN = `Arroz menú ${stamp}`;
const planCount = (userId: string, extra = "") => Number(psql(`select count(*) from "MealPlanEntry" where "userId"='${userId}' ${extra}`));

const p = await mk(pro);
const c = await mk(client);
const recipe = await (await send(p, "/api/nutrition/recipes", { name: RECIPE, servings: 2, items: [{ name: "Huevo", grams: 200, kcal100: 150, protein100: 12, carbs100: 1, fat100: 10 }] })).json();
need(Boolean(recipe.id), "no se pudo crear la receta de la profesional");
const own = await (await send(p, "/api/nutrition/foods", { name: OWN, kcalPer100g: 350, proteinPer100g: 7, carbsPer100g: 78, fatPer100g: 1, barcode: "8400000000024" })).json();
need(Boolean(own.id), "no se pudo crear el alimento propio de la profesional");
// Alimento del catálogo común (sin dueña), propio de esta suite
const common = `menucom${stamp}`;
psql(`insert into "FoodProduct"(id,name,source,"kcalPer100g","proteinPer100g","carbsPer100g","fatPer100g") values ('${common}','Pollo común menú ${stamp}','openfoodfacts',165,31,0,3.6)`);

// 1) Vínculo sin «Nutrición»: 403 al crear un menú; con el ámbito y el consentimiento, la profesional ya puede
need((await send(p, "/api/coach/links", { athleteEmail: client.email })).ok(), "invitación fallida");
const linkId = psql(`select id from "CoachAthlete" where "athleteId"='${cid}'`);
need((await send(c, `/api/coach/links/${linkId}`, { status: "ACTIVE" }, "patch")).ok(), "la clienta no aceptó el vínculo");
need((await p.request.get(B + `/api/coach/athletes/${cid}/menus`)).status() === 403, "sin el ámbito debería dar 403");
await p.goto(B + `/coach/athletes/${cid}/menus`, { waitUntil: "load" });
need(await p.getByTestId("pro-no-access").isVisible(), "falta el aviso de sin acceso");
need((await send(c, `/api/coach/links/${linkId}`, { scopes: ["LOAD", "SESSIONS", "NUTRITION"] }, "patch")).ok(), "no se pudo activar Nutrición");
need(psql(`select granted from "Consent" where "userId"='${cid}' and purpose='COACH_NUTRITION' order by "createdAt" desc limit 1`) === "t", "falta el consentimiento");
log("sin el ámbito: 403 y aviso; con consentimiento, abierto");

// 2) La profesional crea el menú en la interfaz (2 días con receta) y lo envía
await p.goto(B + `/coach/athletes/${cid}/menus/nuevo`, { waitUntil: "load" });
await p.waitForTimeout(800);
await p.fill("#mn-name", `Semana base ${stamp}`);
await p.getByRole("radio", { name: "Comida" }).click();
await p.selectOption("#mn-recipe", { label: RECIPE });
await p.getByRole("button", { name: "Añadir al día 1" }).click();
await p.getByRole("button", { name: "+ Día" }).click();
await p.getByRole("radio", { name: "Cena" }).click();
await p.getByRole("button", { name: "Añadir al día 2" }).click();
need((await p.getByTestId("editor-day").count()) === 2, "el editor no muestra los dos días");
await p.getByRole("button", { name: "Guardar y enviar" }).click();
await p.getByRole("alertdialog").getByRole("button", { name: "Enviar" }).click();
await p.waitForURL(/\/menus$/);
const menu1 = psql(`select id from "MealMenu" where "clientId"='${cid}' and name='Semana base ${stamp}'`);
need(psql(`select status from "MealMenu" where id='${menu1}'`) === "SENT", "el menú no quedó enviado");
need(planCount(cid) === 0, "se creó plan antes de aceptar");
log("menú creado y enviado: nada en el plan de la clienta");

// 3) La clienta lo ve como borrador y acepta el día 1; luego el resto
await c.goto(B + "/nutrition/menus", { waitUntil: "load" });
await c.waitForTimeout(600);
const card = c.getByTestId("menu-card").filter({ hasText: `Semana base ${stamp}` });
need(await card.isVisible(), "la clienta no ve el menú");
need((await card.innerText()).includes("borrador"), "no avisa de que es un borrador");
await card.locator('input[type="date"]').fill(iso(0));
await card.getByTestId("menu-day").first().getByRole("button", { name: "Aceptar este día" }).click();
await c.getByRole("alertdialog").getByRole("button", { name: "Aceptar" }).click();
await c.waitForTimeout(1500);
need(planCount(cid, `and "menuId"='${menu1}'`) === 1, "aceptar el día 1 debería crear 1 entrada");
need(psql(`select status from "MealMenu" where id='${menu1}'`) === "PARTIAL", "el menú debería estar aceptado en parte");
need(psql(`select count(*) from "Recipe" where "userId"='${cid}' and name like 'Tortilla menú%'`) === "1", "la receta no se copió a la clienta");
await c.reload({ waitUntil: "load" });
await c.waitForTimeout(600);
const card2 = c.getByTestId("menu-card").filter({ hasText: `Semana base ${stamp}` });
await card2.locator('input[type="date"]').fill(iso(0));
await card2.getByRole("button", { name: /Aceptar todo/ }).click();
await c.getByRole("alertdialog").getByRole("button", { name: "Aceptar" }).click();
await c.waitForTimeout(1500);
need(planCount(cid, `and "menuId"='${menu1}'`) === 2, "el resto del menú no llegó al plan");
need(psql(`select status from "MealMenu" where id='${menu1}'`) === "ACCEPTED", "el menú debería estar aceptado");
need(psql(`select count(*) from "Recipe" where "userId"='${cid}' and name like 'Tortilla menú%'`) === "1", "la receta se duplicó al aceptar por partes");
await c.goto(B + `/nutrition/plan?week=${iso(0)}`, { waitUntil: "load" });
need((await c.locator("main").innerText()).includes(`menú «Semana base ${stamp}»`), "el plan no indica de qué menú viene");
log("aceptar por días y luego el resto: una sola copia de la receta");

// 4) Menú con alimentos sueltos (propio y del catálogo común), aceptado entero
const m2 = await (await send(p, `/api/coach/athletes/${cid}/menus`, { name: `Alimentos ${stamp}`, days: [{ meals: { BREAKFAST: [{ kind: "FOOD", foodId: own.id, grams: 80 }, { kind: "FOOD", foodId: common, grams: 120 }] } }] })).json();
need(Boolean(m2.id), "no se pudo crear el menú con alimentos");
need((await send(p, `/api/coach/menus/${m2.id}/send`, {})).ok(), "no se pudo enviar el menú de alimentos");
need(!psql(`select payload::text from "MealMenu" where id='${m2.id}'`).includes("8400000000024"), "el código de barras viaja en el menú");
need((await send(c, `/api/nutrition/menus/${m2.id}/accept`, { startDate: iso(7) })).ok(), "no se pudo aceptar el menú de alimentos");
need(psql(`select count(*) from "MealPlanEntry" where "userId"='${cid}' and "menuId"='${m2.id}' and "foodId" is not null and "recipeId" is null and grams in (80,120)`) === "2", "los alimentos sueltos no llegaron con sus gramos");
need(psql(`select count(*) from "FoodProduct" where "ownerId"='${cid}' and name='${OWN}' and raw is null`) === "1", "el alimento propio no se copió");
need(psql(`select count(*) from "MealPlanEntry" where "userId"='${cid}' and "foodId"='${common}'`) === "1", "el alimento común debería enlazarse, no copiarse");
need((await send(c, `/api/nutrition/menus/${m2.id}/accept`, { startDate: iso(7) })).status() === 409, "aceptar dos veces debería dar 409");
log("alimentos sueltos: común enlazado, propio copiado sin código, repetir = 409");

// 5) Rechazar desde la interfaz
const m3 = await (await send(p, `/api/coach/athletes/${cid}/menus`, { name: `Rechazable ${stamp}`, days: [{ meals: { LUNCH: [{ kind: "RECIPE", recipeId: recipe.id, servings: 1 }] } }] })).json();
await send(p, `/api/coach/menus/${m3.id}/send`, {});
await c.goto(B + "/nutrition/menus", { waitUntil: "load" });
await c.waitForTimeout(600);
const rej = c.getByTestId("menu-card").filter({ hasText: `Rechazable ${stamp}` });
await rej.getByRole("button", { name: "Rechazar" }).click();
await c.getByRole("alertdialog").getByRole("button", { name: "Rechazar" }).click();
await c.waitForTimeout(1200);
need(psql(`select status from "MealMenu" where id='${m3.id}'`) === "REJECTED", "no se rechazó");
need(planCount(cid, `and "menuId"='${m3.id}'`) === 0, "un menú rechazado dejó plan");
log("rechazar: sin plan");

// 6) Aislamiento: otra atleta y staff de otro club → 404
const s = await mk(stranger);
const o = await mk(other);
for (const [who, pg] of [["otra atleta", s], ["otra profesional", o]] as const) {
  need((await pg.request.get(B + `/api/nutrition/menus/${menu1}`)).status() === 404, `${who}: el detalle debería ser 404`);
  need((await pg.request.get(B + `/api/coach/menus/${menu1}`)).status() === 404, `${who}: el menú de la autora debería ser 404`);
  need((await send(pg, `/api/nutrition/menus/${m2.id}/accept`, { startDate: iso(0) })).status() === 404, `${who}: aceptar ajeno debería ser 404`);
}
need((await o.request.get(B + `/api/coach/athletes/${cid}/menus`)).status() === 404, "otra profesional sin vínculo: 404");
need((await send(o, `/api/coach/menus/${menu1}/withdraw`, {})).status() === 404, "otra profesional no retira menús ajenos");
log("otra cuenta y otro club: 404");

// 7) Ficha sin cuenta: la entrenadora aplica el menú a su plan; otra entrenadora → 404
const ficha = await (await send(p, "/api/coach/athletes", { alias: `Ficha menú ${stamp}`, category: "Sub-18", consent: true })).json();
const fid: string = ficha.userId ?? ficha.id;
need(Boolean(fid), `no se creó la ficha: ${JSON.stringify(ficha)}`);
await p.goto(B + `/coach/athletes/${fid}`, { waitUntil: "load" });
await p.getByTestId("ficha-menus-link").click();
await p.waitForURL(/\/menus$/);
await p.getByTestId("menu-new").click();
await p.waitForURL(/\/menus\/nuevo$/);
await p.waitForTimeout(600);
await p.fill("#mn-name", `Menú de ficha ${stamp}`);
await p.getByRole("radio", { name: "Comida" }).click();
await p.selectOption("#mn-recipe", { label: RECIPE });
await p.getByRole("button", { name: "Añadir al día 1" }).click();
await p.locator("#mn-start").fill(iso(14));
await p.getByRole("button", { name: "Aplicar al plan de la ficha" }).click();
await p.getByRole("alertdialog").getByRole("button", { name: "Aplicar" }).click();
await p.waitForURL(/\/menus$/, { timeout: 15_000 });
need(planCount(fid) === 1, "el menú no llegó al plan de la ficha");
need(psql(`select count(*) from "Recipe" where "userId"='${fid}'`) === "1", "la receta no se copió a la ficha");
need((await o.request.get(B + `/api/coach/athletes/${fid}/menus`)).status() === 404, "otra entrenadora ve los menús de la ficha");
need(!(await o.goto(B + `/coach/athletes/${fid}/menus`))?.ok(), "otra entrenadora abre la página de menús de la ficha");
need((await send(c, `/api/coach/athletes/${fid}/menus`, { name: "x", days: [{ meals: {} }] })).status() === 404, "una atleta crea menús para una ficha");
log("ficha sin cuenta: aplicado a su plan; otra entrenadora 404");

// 8) Retirar un menú enviado
const m4 = await (await send(p, `/api/coach/athletes/${cid}/menus`, { name: `Retirable ${stamp}`, days: [{ meals: { DINNER: [{ kind: "RECIPE", recipeId: recipe.id, servings: 1 }] } }] })).json();
await send(p, `/api/coach/menus/${m4.id}/send`, {});
need((await send(p, `/api/coach/menus/${m4.id}/withdraw`, {})).ok(), "no se pudo retirar");
need((await send(c, `/api/nutrition/menus/${m4.id}/accept`, { startDate: iso(0) })).status() === 409, "un menú retirado no debería poder aceptarse");
log("retirar: ya no se acepta");

// 9) axe, 44 px y sin desbordes en claro, oscuro y .hc (con un menú pendiente visible)
const m5 = await (await send(p, `/api/coach/athletes/${cid}/menus`, { name: `Pendiente ${stamp}`, days: [{ meals: { LUNCH: [{ kind: "RECIPE", recipeId: recipe.id, servings: 1 }, { kind: "FOOD", foodId: own.id, grams: 60 }] } }, { meals: { DINNER: [{ kind: "RECIPE", recipeId: recipe.id, servings: 1 }] } }] })).json();
await send(p, `/api/coach/menus/${m5.id}/send`, {});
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
const proPages = [`/coach/athletes/${cid}/menus`, `/coach/athletes/${cid}/menus/nuevo`, `/coach/athletes/${cid}/menus/${m5.id}`];
const cliPages = ["/nutrition/menus", `/nutrition/plan?week=${iso(0)}`];
await check(p, proPages, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, proPages, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await check(c, cliPages, "claro");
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
console.log("OK menus");
