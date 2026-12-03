// NC12 · Nutricionista y compartir a 390 px: el ámbito «Nutrición» nunca nace marcado (403 hasta que la atleta lo activa con
// confirmación expresa → consentimiento COACH_NUTRITION); la profesional ve diario, objetivo e informe en solo lectura, sin peso
// ni salud; otra cuenta y el staff de otro club → 404; quitarlo cierra el acceso. Compartir por copia: a la profesional con
// vínculo (aceptar en su bandeja) y con un enlace de un solo uso (el segundo intento falla; en BD solo el hash).
// axe, 44 px y sin desbordes en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:nutricionista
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
let ip = 140;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const client = mkUser("nutcli");
const pro = mkUser("nutpro", "COACH");
const otherStaff = mkUser("nutoy", "COACH");
const stranger = mkUser("nutext");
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
const madridToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const send = (pg: Page, path: string, data: unknown, method: "post" | "patch" | "put" | "delete" = "post") => pg.request[method](B + path, { data });
const consent = () => psql(`select granted from "Consent" where "userId"='${cid}' and purpose='COACH_NUTRITION' order by "createdAt" desc limit 1`);
const FOOD = `Bizcocho de la abuela ${stamp}`;

// 0) Datos de la clienta: una toma, un objetivo y un peso que la profesional nunca debe ver
const c = await mk(client);
need((await send(c, "/api/nutrition/entries", { date: madridToday, mealType: "BREAKFAST", customName: `Avena nc12 ${stamp}`, quantityG: 80, kcal: 300, proteinG: 10, carbsG: 50, fatG: 6, time: "07:45" })).ok(), "no se pudo anotar la toma");
psql(`insert into "AthleteProfile"(id,"userId","bodyWeightKg","heightCm","updatedAt") values ('nc12${stamp}','${cid}',61.37,168,now()) on conflict ("userId") do update set "bodyWeightKg"=61.37`);
const food = await (await send(c, "/api/nutrition/foods", { name: FOOD, kcalPer100g: 381, proteinPer100g: 6, carbsPer100g: 50, fatPer100g: 17, barcode: "8400000000017" })).json();
need(Boolean(food.id), "no se pudo crear el alimento propio");

// 1) Vínculo: nace sin «Nutrición» → 403 y aviso en la página
const p = await mk(pro);
need((await send(p, "/api/coach/links", { athleteEmail: client.email })).ok(), "invitación de la profesional fallida");
const linkId = psql(`select id from "CoachAthlete" where "athleteId"='${cid}'`);
need((await send(c, `/api/coach/links/${linkId}`, { status: "ACTIVE" }, "patch")).ok(), "la clienta no pudo aceptar");
need(!psql(`select scopes from "CoachAthlete" where id='${linkId}'`).includes("NUTRITION"), "NUTRITION nació marcado");
need((await p.request.get(B + `/api/coach/athletes/${cid}/nutrition`)).status() === 403, "sin el ámbito debería dar 403");
await p.goto(B + `/coach/athletes/${cid}/nutricion`, { waitUntil: "load" });
need(await p.getByTestId("pro-no-access").isVisible(), "falta el aviso «no te ha dado acceso»");
log("NUTRITION nace desmarcado: 403 y aviso");

// 2) La clienta lo activa en Ajustes con confirmación expresa → consentimiento
await c.goto(B + "/settings", { waitUntil: "load" });
await c.waitForTimeout(800);
const sw = c.getByRole("switch", { name: "Nutrición (diario, objetivos e informe)" });
await sw.scrollIntoViewIfNeeded();
await sw.click();
await c.getByRole("alertdialog").getByRole("button", { name: "Compartir" }).click();
await c.waitForTimeout(1200);
need(psql(`select scopes from "CoachAthlete" where id='${linkId}'`).includes("NUTRITION"), "el interruptor no guardó NUTRITION");
need(consent() === "t", "no quedó el consentimiento COACH_NUTRITION");
log("activar con confirmación → consentimiento expreso");

// 3) La profesional: lista en /coach, diario, objetivo e informe; sin peso ni salud
await p.goto(B + "/coach", { waitUntil: "load" });
await p.getByTestId("pro-nutrition-list").getByRole("link").first().click();
await p.waitForURL(/\/nutricion/);
await p.waitForTimeout(500);
const txt = await p.locator("main").innerText();
need(txt.includes(`Avena nc12 ${stamp}`) && txt.includes("07:45"), "la profesional no ve la toma con su hora");
need(/Días con registro: 1 de 7/.test(txt), `informe: ${txt.slice(0, 400).replace(/\n/g, " ")}`);
need(!/61[.,]37|peso:|Basal|ISAK|ciclo:/i.test(txt), "la vista de la profesional muestra peso o salud");
const api = await (await p.request.get(B + `/api/coach/athletes/${cid}/nutrition?date=${madridToday}`)).text();
need(!/61\.37|bmr|weightKg|remaining|planCtx|energy"/.test(api), "la API de la profesional trae datos fuera de la lista blanca");
log("profesional: diario, objetivo e informe en solo lectura, sin peso ni salud");

// 4) Otra cuenta y staff de otro club → 404
const s = await mk(stranger);
need((await s.request.get(B + `/api/coach/athletes/${cid}/nutrition`)).status() === 404, "otra atleta → debería ser 404");
const y = await mk(otherStaff);
need((await send(y, "/api/clubs", { name: `Club Y ${stamp}` })).ok(), "no se pudo crear el club Y");
need((await y.request.get(B + `/api/coach/athletes/${cid}/nutrition`)).status() === 404, "staff de otro club → debería ser 404");
await y.goto(B + `/coach/athletes/${cid}/nutricion`, { waitUntil: "load" });
need(!(await y.locator("body").innerText()).includes("Avena nc12"), "el staff de otro club ve la página");
log("otra cuenta y otro club: 404");

// 5) Compartir con vínculo desde la interfaz → la profesional acepta y recibe una copia (sin el código de barras)
await c.goto(B + "/nutrition/compartir", { waitUntil: "load" });
await c.selectOption("#share-item", { label: FOOD });
await c.selectOption("#share-to", { index: 0 });
await c.getByRole("button", { name: "Enviar copia" }).click();
await c.waitForSelector('[data-testid="share-sent-item"]');
need(psql(`select count(*) from "FoodProduct" where "ownerId"='${uid(pro.email)}'`) === "0", "se copió antes de aceptar");
await p.goto(B + "/nutrition/compartir", { waitUntil: "load" });
const item = p.getByTestId("share-received-item").filter({ hasText: FOOD });
await item.getByRole("button", { name: "Guardar copia" }).click();
await p.waitForTimeout(1200);
need(psql(`select count(*) from "FoodProduct" where "ownerId"='${uid(pro.email)}' and name='${FOOD}' and raw is null`) === "1", "la copia no llegó o trae el código de barras");
log("compartir con vínculo: copia al aceptar");

// 6) Enlace de un solo uso: la otra cuenta lo guarda; un segundo intento falla; en BD solo el hash
await c.goto(B + "/nutrition/compartir", { waitUntil: "load" });
await c.selectOption("#share-item", { label: FOOD });
await c.selectOption("#share-to", "link");
await c.getByRole("button", { name: "Crear enlace" }).click();
const url = (await c.getByTestId("share-link").locator("code").innerText()).trim();
const token = url.split("#")[1];
need(Boolean(token) && psql(`select count(*) from "FoodShare" where "tokenHash"='${token}'`) === "0", "el token se guarda en claro");
await s.goto(url, { waitUntil: "load" });
await s.getByTestId("claim-preview").waitFor();
need(!s.url().includes("#"), "el token sigue en la barra de direcciones");
await s.getByRole("button", { name: "Guardar una copia" }).click();
await s.getByTestId("claim-done").waitFor();
need(psql(`select count(*) from "FoodProduct" where "ownerId"='${uid(stranger.email)}' and name='${FOOD}'`) === "1", "el enlace no copió el alimento");
await y.goto(url, { waitUntil: "load" });
await y.getByTestId("claim-error").waitFor();
need(psql(`select count(*) from "FoodProduct" where "ownerId"='${uid(otherStaff.email)}'`) === "0", "el enlace sirvió dos veces");
log("enlace de un solo uso: una copia, el segundo falla");

// 7) Quitar «Nutrición» cierra el acceso y retira el consentimiento
need((await send(c, `/api/coach/links/${linkId}`, { scopes: ["LOAD", "SESSIONS"] }, "patch")).ok(), "no se pudo quitar el ámbito");
need((await p.request.get(B + `/api/coach/athletes/${cid}/nutrition`)).status() === 403, "tras quitarlo debería ser 403");
need(consent() === "f", "el consentimiento no se retiró");
await send(c, `/api/coach/links/${linkId}`, { scopes: ["LOAD", "SESSIONS", "NUTRITION"] }, "patch");
log("quitar el ámbito cierra el acceso");

// 8) axe, 44 px y sin desbordes en claro, oscuro y .hc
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
const proPages = [`/coach/athletes/${cid}/nutricion`, "/nutrition/compartir"];
const cliPages = ["/nutrition/compartir", "/nutrition/recibir"];
await check(p, proPages, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, proPages, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await check(c, cliPages, "claro");
for (const pg of [p, c, s, y]) await pg.context().close();
const d = await mk(pro, "dark");
await check(d, proPages, "oscuro");
await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(d, proPages, "hc oscuro");
log("axe WCAG 2.2 AA en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK nutricionista");
