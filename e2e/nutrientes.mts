// E2E del Bloque NC1 de v3.4 (nutrientes ampliados, netos y azúcar) en un móvil de 390 px (build de producción y DATABASE_URL).
//   BASE_URL=http://localhost:3000 npm run e2e:nutrientes
// 1) un producto de OFF con vitaminas y otro sin ellas, anotados desde la búsqueda · 2) el día enseña «Hidratos (netos)»,
// azúcar y fibra (con en cuántas tomas hay dato) · 3) la toma con vitaminas las muestra; la otra dice «sin datos» ·
// 4) /nutrition/micros enseña la vitamina C con su media y la D como «sin datos» (nunca 0) · 5) la foto queda en la BD.
import { execFileSync } from "node:child_process";

import { chromium } from "playwright-core";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.184" } });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
const noOverflow = async (where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};
const minH = async (loc: ReturnType<typeof page.locator>, what: string) => {
  const h = (await loc.boundingBox())?.height ?? 0;
  if (h < 44) errors.push(`${what} mide ${h}px (< 44)`);
};

const stamp = Date.now();
const email = `nutrientes${stamp}@test.dev`;
const out1 = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "Nutrientes", "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
const pw = out1.match(/Contraseña: (\S+)/)?.[1];
if (!pw) throw new Error("no se pudo crear la cuenta");
await page.goto(B + "/login");
await page.fill("#email", email);
await page.fill("#password", pw);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);

const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = psql(`select id from "User" where email='${email}'`);

// Catálogo sintético como lo deja la sincronización con OFF (≥ 8 resultados: la búsqueda no sale a la red)
const tok = `nctok${stamp}`;
const code = (i: number) => `97${String(stamp).slice(-9)}${i}`;
const vit = `Zumo vitaminado ${tok}`;
const bare = `Galleta simple ${tok}`;
psql(`insert into "FoodProduct" (id, barcode, name, brand, "kcalPer100g", "proteinPer100g", "carbsPer100g", "sugarsPer100g", "fatPer100g", "fiberPer100g", source, nutrients, "fetchedAt", "syncedAt")
  values ('nc1v${stamp}', '${code(0)}', '${vit}', 'Marca', 45, 0.5, 10, 9, 0, 0.4, 'openfoodfacts', '{"vitaminC": 40, "sugars": 9, "fiber": 0.4, "vitaminB12": 0.8}', now(), now()),
         ('nc1b${stamp}', '${code(1)}', '${bare}', 'Marca', 450, 6, 70, null, 16, null, 'openfoodfacts', null, now(), now())`);
for (let i = 2; i < 9; i++) psql(`insert into "FoodProduct" (id, barcode, name, "kcalPer100g", source, "fetchedAt") values ('nc1f${stamp}${i}', '${code(i)}', 'Relleno ${tok} ${i}', 100, 'openfoodfacts', now())`);

// 1 · Anotar los dos desde la búsqueda
await page.goto(B + "/nutrition");
for (const name of [vit, bare]) {
  await page.getByTestId("add-menu").click();
  await page.getByRole("button", { name: "Alimento" }).click();
  await page.getByRole("tab", { name: "Buscar" }).click();
  await page.getByLabel("Buscar alimento").fill(tok);
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: "Añadir", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByText(name).first().waitFor();
}
log("dos productos anotados desde la búsqueda");

// 2 · El día: hidratos netos, azúcar y fibra con cuántas tomas traen el dato
await page.getByText("Hidratos (netos)").waitFor({ timeout: 8000 }).catch(() => errors.push("día: no dice «Hidratos (netos)»"));
const sugars = (await page.getByTestId("day-sugars").innerText()).replace(/\s+/g, " ");
if (!/Azúcar 9 g \(en 1 de 2\)/.test(sugars)) errors.push(`día: azúcar «${sugars}» (se esperaba 9 g en 1 de 2)`);
const fiber = (await page.getByTestId("day-fiber").innerText()).replace(/\s+/g, " ");
if (!/Fibra 0,4 g/.test(fiber)) errors.push(`día: fibra «${fiber}» (se esperaba 0,4 g)`);
await noOverflow("día");
log("azúcar y fibra en el día");

// 3 · Nutrientes de cada toma
const vitToggle = page.locator("summary", { hasText: vit });
await minH(vitToggle, "la toma (abrir nutrientes)");
await vitToggle.click();
const vitDetails = page.getByTestId("entry-nutrients").filter({ hasText: vit });
await vitDetails.getByText("Vitamina C").waitFor({ timeout: 5000 }).catch(() => errors.push("toma: no muestra la vitamina C"));
if (!(await vitDetails.getByText("40 mg").count())) errors.push("toma: la vitamina C no es 40 mg (100 g)");
if (!(await vitDetails.getByText("0,8 µg").count())) errors.push("toma: falta la B12 (0,8 µg)");
await page.locator("summary", { hasText: bare }).click();
const bareDetails = page.getByTestId("entry-nutrients").filter({ hasText: bare });
await bareDetails.getByText(/sin datos/).waitFor({ timeout: 5000 }).catch(() => errors.push("toma sin vitaminas: no dice «sin datos»"));
if (await bareDetails.getByText(/ 0 (mg|µg)/).count()) errors.push("toma sin vitaminas: enseña un 0");
await noOverflow("tomas abiertas");
errors.push(...(await a11y(page, "nutrición con nutrientes")));
log("la toma enseña sus vitaminas; la otra, «sin datos»");

// 4 · Micronutrientes de la semana
await page.goto(B + "/nutrition/micros");
const vc = (await page.getByTestId("nutrient-vitaminC").innerText()).replace(/\s+/g, " ");
if (!/Vitamina C 40 mg · mín\. 95 mg/.test(vc)) errors.push(`micros: vitamina C «${vc}» (se esperaba 40 mg · mín. 95 mg)`);
const vd = (await page.getByTestId("nutrient-vitaminD").innerText()).replace(/\s+/g, " ");
if (!/Vitamina D sin datos/.test(vd)) errors.push(`micros: vitamina D «${vd}» (se esperaba «sin datos»)`);
const missing = page.getByTestId("nutrients-missing");
await minH(missing.locator("summary"), "«Sin datos esta semana»");
await missing.locator("summary").click();
if (!(await missing.getByText(/Vitamina K/).count())) errors.push("micros: la vitamina K no figura entre los «sin datos»");
await noOverflow("micros");
errors.push(...(await a11y(page, "micronutrientes")));
log("micros: vitamina C con dato y D «sin datos»");

// 5 · La foto de la toma en la BD (lo que falta no es 0)
const snap = psql(`select (nutrients->>'vitaminC') || '|' || coalesce("sugarsG"::text, 'null') from "Macros" where "userId"='${uid}' and "foodProductId"='nc1v${stamp}'`);
if (snap !== "40|9") errors.push(`BD: foto de la toma «${snap}» (se esperaba 40|9)`);
const bareSnap = psql(`select coalesce(nutrients::text, 'null') || '|' || coalesce("sugarsG"::text, 'null') || '|' || coalesce("vitDUg"::text, 'null') from "Macros" where "userId"='${uid}' and "foodProductId"='nc1b${stamp}'`);
if (bareSnap !== "{}|null|null") errors.push(`BD: toma sin datos «${bareSnap}» (se esperaba {}|null|null)`);
log("foto en la BD sin ceros inventados");

psql(`delete from "Macros" where "userId"='${uid}'`);
psql(`delete from "FoodProduct" where id like 'nc1_${stamp}%'`);
await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK nutrientes");
