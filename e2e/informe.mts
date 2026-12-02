// E2E del Bloque NC4 de v3.4 (objetivos por nutriente, informe de 7 días e historial) en un móvil de 390 px.
//   BASE_URL=http://localhost:3000 npm run e2e:informe
// 1) 5 de los últimos 7 días con tomas: «5 de 7» y los 2 días sin registro nombrados · 2) hierro «Por debajo» (mujer: 16 mg)
// y sodio «Por encima» · 3) un objetivo propio de hierro desde /nutrition/micros se refleja en el informe · 4) rango de
// 40 días por día y de 100 por mes · 5) otra cuenta no ve nada ajeno · 6) axe, 44 px, sin desbordar.
import { execFileSync } from "node:child_process";

import { chromium } from "playwright-core";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const newCtx = () => browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.185" } });
const ctx = await newCtx();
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
const text = async (id: string) => (await page.getByTestId(id).innerText()).replace(/\s+/g, " ");

const stamp = Date.now();
const mk = (n: string) => {
  const email = `${n}${stamp}@test.dev`;
  const out = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = out.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear la cuenta");
  return { email, pw };
};
const login = async (p: typeof page, u: { email: string; pw: string }) => {
  await p.goto(B + "/login");
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
};
const me = mk("informe");
const other = mk("informeb");
await login(page, me);

const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = (e: string) => psql(`select id from "User" where email='${e}'`);
const mine = uid(me.email);
const theirs = uid(other.email);

const madridToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const day = (back: number) => new Date(Date.parse(`${madridToday}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);
// Mujer (sin sexo en el perfil = referencia de mujer): hierro 16 mg, sodio máx. 2000 mg
const ins = (userId: string, date: string, kcal: number, nutrients: string) =>
  psql(`insert into "Macros" (id, "userId", date, "mealType", "customName", "quantityG", kcal, "proteinG", "carbsG", "fatG", nutrients) values ('nc4${Math.random().toString(36).slice(2, 12)}', '${userId}', '${date}', 'LUNCH', 'Comida de prueba', 100, ${kcal}, 20, 50, 10, '${nutrients}')`);
// Hoy y 3 días atrás… los días 2 y 5 hacia atrás quedan sin registro (5 de 7)
for (const back of [0, 1, 3, 4, 6]) ins(mine, day(back), 2000, '{"iron": 6, "sodium": 3000}');
ins(theirs, day(0), 9999, '{"iron": 99}');

// 1 · Informe de 7 días
await page.goto(B + "/nutrition/informe");
const days = await text("report-days");
if (!/5 de 7/.test(days)) errors.push(`informe: «${days}» (se esperaba 5 de 7)`);
const missing = await text("report-missing");
const dl = (back: number) => new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", weekday: "short", day: "numeric", month: "numeric" }).format(new Date(`${day(back)}T00:00:00Z`)).replace(".", "").replace(",", "");
for (const back of [2, 5]) if (!missing.includes(dl(back))) errors.push(`informe: no nombra el día sin registro ${dl(back)} («${missing}»)`);
const macros = await text("report-macros");
if (!/2\.?000 kcal/.test(macros)) errors.push(`informe: media «${macros}» (se esperaba 2000 kcal: los días vacíos no cuentan)`);
log("5 de 7 y los días sin registro nombrados; media sin dividir entre 7");

// 2 · Estado frente al objetivo
const iron = await text("rep-iron");
if (!/6 mg/.test(iron) || !/mín\. 16 mg/.test(iron)) errors.push(`informe: hierro «${iron}»`);
if (!/Por debajo/.test(await text("rep-status-iron"))) errors.push("informe: hierro no dice «Por debajo»");
if (!/Por encima/.test(await text("rep-status-sodium"))) errors.push("informe: sodio no dice «Por encima»");
const zinc = await text("rep-zinc").catch(() => "");
if (zinc && !/sin datos/.test(zinc)) errors.push(`informe: zinc «${zinc}» (se esperaba «sin datos»)`);
if (await page.getByTestId("rep-iron").getByText(/ 0 mg/).count()) errors.push("informe: enseña un 0");
await minH(page.getByRole("button", { name: "Ver periodo" }), "«Ver periodo»");
await minH(page.getByRole("link", { name: "30 días" }), "atajo «30 días»");
await noOverflow("informe 7 días");
errors.push(...(await a11y(page, "informe de nutrición")));
log("hierro por debajo, sodio por encima, zinc «sin datos»");

// 3 · Objetivo propio desde /nutrition/micros
await page.goto(B + "/nutrition/micros");
const openMinerals = () => page.getByTestId("goals-group-minerals").evaluate((d) => void ((d as HTMLDetailsElement).open = true));
await openMinerals();
await page.fill("#min-iron", "5");
await page.fill("#max-iron", "20");
await minH(page.locator("#min-iron"), "campo «Mín.»");
await page.getByRole("button", { name: "Guardar objetivos" }).click();
await page.getByText("Objetivos guardados").waitFor({ timeout: 8000 }).catch(() => errors.push("objetivos: no confirma el guardado"));
// mín. mayor que máx. se rechaza en el formulario
await openMinerals();
await page.fill("#min-iron", "30");
await page.getByRole("button", { name: "Guardar objetivos" }).click();
await page.getByTestId("goals-error").waitFor({ timeout: 5000 }).catch(() => errors.push("objetivos: no rechaza mín. > máx."));
await noOverflow("objetivos");
errors.push(...(await a11y(page, "objetivos por nutriente")));
await page.goto(B + "/nutrition/informe");
const iron2 = await text("rep-iron");
if (!/mín\. 5 mg/.test(iron2) || !/máx\. 20 mg/.test(iron2) || !/propio/.test(iron2)) errors.push(`informe: hierro propio «${iron2}»`);
if (!/En rango/.test(await text("rep-status-iron"))) errors.push("informe: con mín. 5 mg el hierro de 6 mg debería estar «En rango»");
log("objetivo propio de hierro 5–20 mg: en rango; mín. > máx. rechazado");

// 4 · Historial: 40 días por día y 100 por mes
for (let back = 10; back < 100; back += 7) ins(mine, day(back), 1800, '{"iron": 12}');
await page.goto(B + `/nutrition/informe?from=${day(39)}&to=${day(0)}`);
if (!(await page.getByTestId("report-table").locator("tbody tr").count().then((n) => n === 40))) errors.push("historial 40 días: la tabla no tiene 40 filas (por día)");
await noOverflow("historial 40 días");
await page.goto(B + `/nutrition/informe?from=${day(99)}&to=${day(0)}`);
const rows = await page.getByTestId("report-table").locator("tbody tr").count();
if (rows < 3 || rows > 5) errors.push(`historial 100 días: ${rows} filas (se esperaba una por mes)`);
if (!/Mes/.test(await text("report-table"))) errors.push("historial 100 días: la tabla no es por mes");
await noOverflow("historial 100 días");
errors.push(...(await a11y(page, "historial por meses")));
log("40 días por día, 100 días por mes");

// 5 · Otra cuenta no ve nada ajeno
const ctx2 = await newCtx();
const p2 = await ctx2.newPage();
await login(p2, other);
await p2.goto(B + "/nutrition/informe");
const macros2 = (await p2.getByTestId("report-macros").innerText()).replace(/\s+/g, " ");
if (!/9\.?999 kcal/.test(macros2) || /2\.?000 kcal/.test(macros2)) errors.push(`aislamiento: «${macros2}»`);
log("cada cuenta ve solo lo suyo");

psql(`delete from "Macros" where "userId" in ('${mine}','${theirs}')`);
await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK informe");
