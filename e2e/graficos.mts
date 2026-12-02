// NC5 · «Gráficos» a 390 px: eliges series y rango (se guardan en prefs y sobreviven a recargar), cada serie con su tabla
// equivalente; un nutriente sin datos no se ofrece; la báscula (APPLE_BIA) y el ISAK van en series y columnas separadas con la
// leyenda «bioimpedancia (báscula)» y banda ±2; otra cuenta no ve lo tuyo; axe, 44 px y sin desbordes en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:graficos
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => { if (!ok) errors.push(msg); };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 140;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("graficos");
const other = mkUser("graficosb");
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
const mine = uid(me.email);
const theirs = uid(other.email);
const madridToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
const day = (back: number) => new Date(Date.parse(`${madridToday}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);
const rid = () => `g${Math.random().toString(36).slice(2, 14)}`;

// Datos sintéticos: tomas con hierro (sin zinc), peso y sueño, y grasa de báscula (APPLE_BIA) + una anotada a mano
for (const back of [0, 1, 2, 4]) {
  psql(`insert into "Macros" (id, "userId", date, "mealType", "customName", "quantityG", kcal, "proteinG", "carbsG", "fatG", nutrients) values ('${rid()}', '${mine}', '${day(back)}', 'LUNCH', 'Comida de prueba', 100, 2000, 100, 200, 60, '{"iron": 8}')`);
}
const rm = (userId: string, back: number, cols: string, vals: string) =>
  psql(`insert into "RecoveryMetrics" (id, "userId", date, ${cols}, "updatedAt") values ('${rid()}', '${userId}', '${day(back)}', ${vals}, now())`);
for (const [i, back] of [6, 5, 4, 3, 2, 1, 0].entries()) rm(mine, back, `"bodyWeightKg", "sleepHours", "bodyFatPct", "bodyCompSource"`, `${70 - i * 0.1}, 7.${i}, ${20 + i * 0.2}, 'APPLE_BIA'`);
rm(mine, 8, `"bodyFatPct", "bodyCompSource"`, `29, 'MANUAL'`);
rm(theirs, 0, `"bodyWeightKg"`, `99`);

const p: Page = await mk(me);
const isak = { date: day(2), sex: "M", weightKg: 75, heightCm: 178, triceps: 10, subscapular: 9, biceps: 5, iliacCrest: 12, supraspinale: 7, abdominal: 12, frontThigh: 11, medialCalf: 6, armFlexedGirth: 33.5, calfGirth: 37, humerusBreadth: 7, femurBreadth: 9.8, wristBreadth: 5.7 };
const sv = await p.request.post(B + "/api/health/body-composition", { data: isak });
need(sv.ok(), `guardar ISAK: ${sv.status()}`);

// 1) Por defecto: macros, peso y sueño, cada uno con su panel y su tabla
await p.goto(B + "/nutrition/graficos", { waitUntil: "load" });
await p.getByTestId("panel-macros").waitFor();
for (const id of ["macros", "weight", "sleep"]) need((await p.getByTestId(`panel-${id}`).count()) === 1, `falta el panel ${id}`);
need((await p.getByTestId("panel-bodyFat").count()) === 0, "bodyFat no debería salir por defecto");
const wt = p.getByTestId("panel-weight");
await wt.locator("summary").click();
const wRows = await wt.locator("tbody tr").count();
need(wRows === 7, `tabla de peso con ${wRows} filas (se esperaban 7)`);
need(/69[,.]4/.test(await wt.locator("tbody").innerText()), "la tabla de peso no trae 69,4");
log("paneles por defecto con su tabla equivalente");

// 2) Un nutriente sin datos no se ofrece; el que tiene datos, sí
await p.getByTestId("grupo-nutrientes").locator("summary").click();
need((await p.getByTestId("serie-n:iron").count()) === 1, "hierro (con datos) debe ofrecerse");
need((await p.getByTestId("serie-n:zinc").count()) === 0, "zinc (sin datos) no debe ofrecerse");

// 3) Elegir series y guardarlas: hierro y % de grasa; sobreviven a recargar
await p.getByTestId("serie-n:iron").check();
await p.getByTestId("serie-bodyFat").check();
await p.getByText("Guardado").waitFor();
await p.reload({ waitUntil: "load" });
await p.getByTestId("panel-bodyFat").waitFor();
need(await p.getByTestId("serie-bodyFat").isChecked(), "la selección no se guardó en prefs");
need((await p.getByTestId("panel-n:iron").count()) === 1, "falta el panel de hierro tras recargar");
const iron = p.getByTestId("panel-n:iron");
await iron.locator("summary").click();
need((await iron.locator("tbody tr").count()) === 4, "hierro: solo los 4 días con tomas");
log("selección guardada en prefs; nutriente sin datos fuera; sin ceros inventados");

// 4) Grasa: báscula e ISAK en series y columnas separadas, leyenda y banda ±2
const fat = p.getByTestId("panel-bodyFat");
const legend = await fat.getByTestId("panel-legend").innerText();
need(/bioimpedancia \(báscula\)/.test(legend), `leyenda sin «bioimpedancia (báscula)»: ${legend}`);
need(/Banda ±2 puntos/.test(legend), "leyenda sin la banda ±2");
need(/ISAK/.test(legend), "leyenda sin ISAK");
await fat.locator("summary").click();
const head = (await fat.locator("thead").innerText()).replace(/\s+/g, " ");
need(/bioimpedancia \(báscula\)/.test(head) && /ISAK \(grasa %\)/.test(head) && /Grasa anotada a mano/.test(head) && /Banda ±2/.test(head), `columnas: ${head}`);
const col = async (n: number) => (await fat.locator(`tbody tr td:nth-child(${n})`).allInnerTexts()).filter((c) => c !== "—").length;
need((await col(2)) === 7, "báscula: 7 días con media");
need((await col(3)) === 1, "ISAK: un único punto, sin mezclarse con la báscula");
need((await col(4)) === 1, "lo anotado a mano es una serie aparte (1 punto) y no entra en la media de la báscula");
need(!(await p.locator("main").innerText()).includes("APPLE_BIA"), "el origen interno no debe verse");
log("báscula (línea ±2) e ISAK (puntos) separados, con leyenda y columnas propias");

// 5) Rango: 90 días se guarda y marca; el rango propio va por URL
await p.getByTestId("rango-90").click();
await p.waitForURL(/\/nutrition\/graficos$/);
await p.getByText("Guardado").waitFor();
await p.reload({ waitUntil: "load" });
need((await p.getByTestId("rango-90").getAttribute("aria-pressed")) === "true", "el rango de 90 días no se guardó");
await p.goto(`${B}/nutrition/graficos?desde=${day(3)}&hasta=${day(0)}`, { waitUntil: "load" });
need((await p.getByTestId("rango-90").getAttribute("aria-pressed")) !== "true", "con rango propio no debe marcarse un preajuste");
log("rango guardado y rango propio");

// 6) Otra cuenta: ve lo suyo y nada tuyo
const o = await mk(other);
await o.request.patch(B + "/api/settings/prefs", { data: { chartSeries: ["weight", "bodyFat"] } });
await o.goto(B + "/nutrition/graficos", { waitUntil: "load" });
await o.getByTestId("panel-weight").waitFor();
const ot = await o.getByTestId("panel-weight").innerText();
need(/99/.test(ot) && !/6[89][,.]|70/.test(ot), `otra cuenta ve datos ajenos o no los suyos: ${ot.slice(0, 160)}`);
need(/Sin datos/.test(await o.getByTestId("panel-bodyFat").innerText()), "otra cuenta no debe ver tu grasa ni tu ISAK");
await o.context().close();
log("aislamiento entre cuentas");

// 7) axe, 44 px y sin desbordes en claro, oscuro y .hc
const check = async (page: Page, tag: string) => {
  await page.goto(B + "/nutrition/graficos", { waitUntil: "load" });
  await page.getByTestId("panel-bodyFat").waitFor();
  await page.waitForTimeout(2000);
  errors.push(...(await a11y(page, `/nutrition/graficos (${tag})`, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal (${tag})`);
  const bad = await smallTargets(page);
  need(!bad.length, `controles < 44 px (${tag}): ${bad.join(", ")}`);
};
await check(p, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await p.context().close();
const d = await mk(me, "dark");
await check(d, "oscuro");
await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(d, "hc oscuro");
log("axe WCAG 2.2 AA en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("e2e:graficos OK");
