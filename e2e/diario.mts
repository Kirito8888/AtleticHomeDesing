// E2E del Bloque NC2 de v3.4 (diario: copiar, mover, borrar con deshacer, hora y menú «Añadir») en un móvil de 390 px.
//   BASE_URL=http://localhost:3000 npm run e2e:diario
// 1) la cena de ayer a hoy en ≤ 3 toques (aquí 2) con su hora · 2) seleccionar todo el día, borrar y «Deshacer» (mismos ids) ·
// 3) mover a otra comida y día · 4) hora de una toma (08:30 de Madrid) · 5) menú «Añadir» con todas las entradas (≥ 44 px) y agua ·
// 6) sin red: copiar queda en la bandeja y se envía UNA vez al volver; borrar avisa y no quita nada.
import { execFileSync } from "node:child_process";

import { chromium } from "playwright-core";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.185" } });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
const noOverflow = async (where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};
const minH = async (loc: ReturnType<typeof page.locator>, what: string) => {
  const h = (await loc.boundingBox())?.height ?? 0;
  // Tolerancia de 0,01 px: el redondeo subpíxel da 43,99997 con min-h-11 (= 44 px).
  if (h < 43.99) errors.push(`${what} mide ${h}px (< 44)`);
};

const stamp = Date.now();
const email = `diario${stamp}@test.dev`;
const out1 = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "Diario", "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
const pw = out1.match(/Contraseña: (\S+)/)?.[1];
if (!pw) throw new Error("no se pudo crear la cuenta");
await page.goto(B + "/login");
await page.fill("#email", email);
await page.fill("#password", pw);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);

const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = psql(`select id from "User" where email='${email}'`);
const madridDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(Date.now() + offset * 86_400_000));
const [yest, tod, tom] = [madridDay(-1), madridDay(0), madridDay(1)];
const count = (day: string, meal?: string) => Number(psql(`select count(*) from "Macros" where "userId"='${uid}' and date='${day}'${meal ? ` and "mealType"='${meal}'` : ""}`));
const toast = (t: string | RegExp) => page.getByText(t).first().waitFor({ timeout: 8000 });

// Ayer: una cena de dos tomas (una con hora, 21:15 de Madrid) y una comida
const seed = (id: string, meal: string, name: string, at: string | null) =>
  psql(`insert into "Macros" (id, "userId", date, "mealType", "customName", "quantityG", kcal, "proteinG", "carbsG", "fatG", "eatenAt", "createdAt")
    values ('${id}${stamp}', '${uid}', '${yest}', '${meal}', '${name}', 100, 300, 20, 30, 10, ${at ? `('${yest} ${at}'::timestamp at time zone 'Europe/Madrid')` : "null"}, now())`);
seed("dg1", "DINNER", "Tortilla", "21:15");
seed("dg2", "DINNER", "Ensalada", null);
seed("dg3", "LUNCH", "Lentejas", null);

// 1 · La cena de ayer a hoy: ⋯ de Cena → «Copiar a hoy»
await page.goto(`${B}/nutrition?date=${yest}`);
let taps = 0;
const menu = page.getByTestId("meal-menu-DINNER");
await minH(menu, "«⋯» de la cena");
await menu.click();
taps++;
await page.getByRole("button", { name: "Copiar a hoy" }).click();
taps++;
await toast("Copiado a hoy");
if (taps > 3) errors.push(`copiar la cena tardó ${taps} toques (> 3)`);
if (count(tod, "DINNER") !== 2) errors.push(`hoy tiene ${count(tod, "DINNER")} tomas de cena (se esperaban 2)`);
const copied = psql(`select to_char(("eatenAt" at time zone 'UTC') at time zone 'Europe/Madrid', 'HH24:MI') from "Macros" where "userId"='${uid}' and date='${tod}' and "customName"='Tortilla'`);
if (copied !== "21:15") errors.push(`la hora copiada es «${copied}» (se esperaba 21:15)`);
if (count(yest, "DINNER") !== 2) errors.push("la cena de ayer cambió al copiar");
log(`cena de ayer a hoy en ${taps} toques, con su hora`);

// 2 · Seleccionar el día entero, borrar y deshacer
await page.goto(`${B}/nutrition?date=${tod}`);
const idsBefore = psql(`select string_agg(id, ',' order by id) from "Macros" where "userId"='${uid}' and date='${tod}'`);
await page.getByTestId("day-menu").click();
await page.getByRole("button", { name: "Seleccionar…" }).click();
await page.getByTestId("bulk-bar").waitFor();
await minH(page.getByTestId("bulk-bar").getByRole("button", { name: "Borrar" }), "«Borrar»");
await noOverflow("selección");
errors.push(...(await a11y(page, "diario en selección")));
await page.getByTestId("bulk-bar").getByRole("button", { name: "Borrar" }).click();
await toast(/2 tomas quitadas/);
if (count(tod) !== 0) errors.push("el borrado múltiple no quitó las tomas");
await page.getByRole("region", { name: /Avisos/ }).getByRole("button", { name: "Deshacer" }).click();
await toast("Recuperado");
await page.getByText("Tortilla").first().waitFor();
const idsAfter = psql(`select string_agg(id, ',' order by id) from "Macros" where "userId"='${uid}' and date='${tod}'`);
if (idsAfter !== idsBefore) errors.push(`deshacer no devolvió las mismas tomas (${idsBefore} ≠ ${idsAfter})`);
log("borrado múltiple deshecho con los mismos ids");

// 3 · Mover la cena de hoy a «Merienda» de mañana
await page.getByTestId("meal-menu-DINNER").click();
await page.getByRole("button", { name: /Copiar o mover a otro día/ }).click();
await page.getByRole("button", { name: "Mover", exact: true }).click();
await page.getByLabel("Comida").selectOption("SNACK");
await page.getByRole("button", { name: "Mover 2 tomas" }).click();
await toast(/Movido a/);
if (count(tom, "SNACK") !== 2 || count(tod) !== 0) errors.push(`mover: mañana/merienda ${count(tom, "SNACK")}, hoy ${count(tod)}`);
log("mover a otra comida y otro día");

// 4 · Hora de una toma
await page.goto(`${B}/nutrition?date=${yest}`);
await page.locator("summary", { hasText: "Lentejas" }).click();
const time = page.getByLabel("Hora de Lentejas");
await minH(time, "campo de hora");
await time.fill("08:30");
await time.blur();
await page.getByText("08:30 ·").first().waitFor({ timeout: 8000 });
const t830 = psql(`select to_char(("eatenAt" at time zone 'UTC') at time zone 'Europe/Madrid', 'HH24:MI') from "Macros" where id='dg3${stamp}'`);
if (t830 !== "08:30") errors.push(`hora guardada «${t830}» (se esperaba 08:30)`);
log("hora de la toma (Madrid)");

// 5 · Menú «Añadir»
await page.goto(`${B}/nutrition?date=${tod}`);
await page.getByTestId("add-menu").click();
for (const n of ["Alimento", "Escanear código", "Foto del plato", "Menús guardados", "Receta", "Crear alimento", "Agua +250 ml", "Ejercicio", "Medidas y composición"]) {
  const it = page.getByRole("dialog").getByRole("button", { name: n }).or(page.getByRole("dialog").getByRole("link", { name: n }));
  if (!(await it.count())) errors.push(`menú «Añadir»: falta «${n}»`);
  else await minH(it.first(), `menú «${n}»`);
}
await noOverflow("menú Añadir");
errors.push(...(await a11y(page, "menú Añadir")));
await page.getByRole("button", { name: "Agua +250 ml" }).click();
await toast("+250 ml de agua");
await page.waitForTimeout(500);
if (psql(`select coalesce(sum(ml),0) from "HydrationLog" where "userId"='${uid}' and date='${tod}'`) !== "250") errors.push("el agua del menú no se guardó");
log("menú «Añadir» con todas las entradas");

// 6 · Sin red
await page.goto(`${B}/nutrition?date=${yest}`);
await page.getByTestId("meal-menu-LUNCH").waitFor();
await ctx.setOffline(true);
await page.getByTestId("meal-menu-LUNCH").click();
await page.getByRole("button", { name: "Copiar a hoy" }).click();
await toast(/Sin conexión/);
if (count(tod, "LUNCH") !== 0) errors.push("sin red: se copió igualmente");
// borrar sin red avisa y no quita nada
await page.getByTestId("day-menu").click();
await page.getByRole("button", { name: "Seleccionar…" }).click();
await page.getByTestId("bulk-bar").getByRole("button", { name: "Borrar" }).click();
await toast(/Sin conexión: bórralas/);
if (count(yest) !== 3) errors.push("sin red: el borrado quitó tomas");
await page.getByTestId("bulk-bar").getByRole("button", { name: "Cancelar" }).click();
await ctx.setOffline(false);
await page.evaluate(() => window.dispatchEvent(new Event("online")));
for (let i = 0; i < 30 && count(tod, "LUNCH") === 0; i++) await page.waitForTimeout(500);
await page.waitForTimeout(2500);
if (count(tod, "LUNCH") !== 1) errors.push(`al volver la red hay ${count(tod, "LUNCH")} lentejas hoy (se esperaba 1, sin duplicados)`);
log("sin red: la copia se envía una vez; borrar avisa");

psql(`delete from "Macros" where "userId"='${uid}'`);
await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK e2e:diario");
