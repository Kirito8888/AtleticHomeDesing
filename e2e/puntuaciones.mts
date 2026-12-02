// NC6 · «Puntuaciones» y «Alimentos ricos en…» a 390 px: puntuaciones con su fórmula y los nutrientes sin datos nombrados
// (nunca 0), la de salud femenina y la masculina según el sexo del perfil, sin absorción de calcio, buscador por 100 g y por
// ración (propios sí, ajenos no), sugerencias de hoy con lo reciente primero, otra cuenta aislada; axe, 44 px y sin desbordes
// en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:puntuaciones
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
let ip = 160;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("puntos");
const other = mkUser("puntosb");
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
const rid = () => `nc6${Math.random().toString(36).slice(2, 12)}`;
const madridToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const day = (back: number) => new Date(Date.parse(`${madridToday}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);

// Alimentos: tres comunes (JSON, ración distinta), uno común sin ración, uno propio y uno propio de la otra cuenta
const food = (name: string, nutrients: string, serving: number | null, owner: string | null = null) => {
  const id = rid();
  psql(`insert into "FoodProduct" (id, name, "kcalPer100g", "servingSizeG", nutrients, source, "ownerId", "fetchedAt") values ('${id}', '${name}${stamp}', 120, ${serving ?? "null"}, '${nutrients}', '${owner ? "own" : "openfoodfacts"}', ${owner ? `'${owner}'` : "null"}, now())`);
  return id;
};
const lentejas = food("Lentejas", '{"iron": 3.3}', 150);
food("Higado", '{"iron": 18}', 100);
food("Pistachos", '{"iron": 4}', 30);
food("SinRacion", '{"iron": 10}', null);
food("MiBatido", '{"iron": 6}', 50, mine);
food("AjenoHierro", '{"iron": 99}', 50, theirs);

// Tomas de los últimos 7 días (hoy incluido, con lentejas: es lo «reciente»); mujer = sin sexo en el perfil
// Hierro muy por debajo del objetivo (mujer: 16 mg) y lo demás cerca: así el hierro es la mayor falta de hoy
const N = '{"iron": 6, "calcium": 900, "magnesium": 280, "vitaminC": 100, "vitaminD": 14, "vitaminB12": 3.8, "fiber": 20, "saturatedFat": 20, "linoleic": 10}';
for (const back of [0, 1, 2, 3, 4, 5, 6]) {
  psql(`insert into "Macros" (id, "userId", date, "mealType", "customName", "quantityG", kcal, "proteinG", "carbsG", "fatG", nutrients, "foodProductId") values ('${rid()}', '${mine}', '${day(back)}', 'LUNCH', 'Lentejas', 150, 2000, 80, 250, 67, '${N}', ${back === 0 ? `'${lentejas}'` : "null"})`);
}
psql(`insert into "Macros" (id, "userId", date, "mealType", "customName", "quantityG", kcal, "proteinG", "carbsG", "fatG", nutrients) values ('${rid()}', '${theirs}', '${day(0)}', 'LUNCH', 'Ajena', 100, 3000, 10, 10, 10, '{"iron": 99}')`);

const p = await mk(me);
const txt = async (pg: Page, id: string) => (await pg.getByTestId(id).innerText()).replace(/\s+/g, " ");

// 1) Puntuaciones: valor, base, nutrientes sin datos nombrados, fórmula y nota de calcio
await p.goto(B + "/nutrition/puntuaciones", { waitUntil: "load" });
need(/7 de 7/.test(await txt(p, "scores-days")), "no dice «7 de 7» días con registro");
need((await txt(p, "score-minerals-value")) === "75", `minerales: «${await txt(p, "score-minerals-value")}» (se esperaba 75 = media de 0,38 · 0,95 · 0,93)`);
need((await txt(p, "score-vitamins-value")) === "96", `vitaminas: «${await txt(p, "score-vitamins-value")}» (se esperaba 96)`);
need((await txt(p, "score-fats-value")) === "100", `grasas: «${await txt(p, "score-fats-value")}» (se esperaba 100)`);
const basis = await txt(p, "score-minerals-basis");
need(/Calculada con 3 de \d+ nutrientes/.test(basis) && /Sin datos \(no cuentan\):.*Zinc/.test(basis), `minerales: base «${basis}»`);
need(!(await p.getByTestId("score-minerals").getByText(/\b0 mg/).count()), "minerales enseña un 0 mg");
await p.getByTestId("score-minerals-formula").locator("summary").click();
const formula = await txt(p, "score-minerals-formula");
need(/media diaria ÷ mínimo/.test(formula) && /No se estima la absorción del calcio/.test(formula), "la fórmula de minerales no explica el cálculo ni la absorción de calcio");
need(/Hierro/.test(formula) && /sin datos/.test(formula), "la tabla de la fórmula no lista hierro y «sin datos»");
need((await p.getByTestId("score-female").count()) === 1 && (await p.getByTestId("score-male").count()) === 0, "mujer/sin sexo: debe verse la de salud femenina y no la masculina");
await p.getByTestId("score-female-formula").locator("summary").click();
need(/nunca el ciclo/.test(await txt(p, "score-female-formula")), "la salud femenina no aclara que no usa el ciclo");
log("puntuaciones con base, «sin datos» nombrados, fórmula y sin absorción de calcio");

// 2) Sugerencias de hoy: lo reciente (lentejas) antes que el catálogo (hígado)
const sug = await p.getByTestId("sug-iron-item").allInnerTexts();
need(sug.length >= 2, `sugerencias de hierro: ${sug.length}`);
need(/Reciente/.test(sug[0] ?? "") && /Lentejas/.test(sug[0] ?? ""), `la primera sugerencia no es el alimento reciente: «${sug[0]}»`);
need(sug.some((s) => /Catálogo/.test(s) && /Higado/.test(s)), "falta el catálogo (hígado) entre las sugerencias");
need(/No hay ningún alimento con este dato/.test(await txt(p, "sug-fiber")), "la fibra, sin ningún alimento con el dato, debería decirlo");
need(/Hierro: te faltan 10 mg/.test(await txt(p, "sug-iron")), `hierro hoy: «${await txt(p, "sug-iron")}»`);
need(await p.getByRole("link", { name: /ricos en hierro/i }).isVisible(), "falta el enlace «Ver alimentos ricos en hierro»");
log("sugerencias: lo reciente primero");

// 3) Sexo del perfil → salud masculina
psql(`update "AthleteProfile" set sex = 'MALE' where "userId" = '${mine}'`);
await p.goto(B + "/nutrition/puntuaciones?dias=30", { waitUntil: "load" });
need((await p.getByTestId("score-male").count()) === 1 && (await p.getByTestId("score-female").count()) === 0, "con sexo MALE debe verse solo la masculina");
log("salud masculina con el sexo del perfil");

// 4) Buscador «ricos en hierro»
await p.goto(B + "/nutrition/puntuaciones", { waitUntil: "load" });
await p.getByRole("link", { name: /ricos en hierro/i }).click();
await p.waitForURL(/ricos-en\?n=iron/);
const names = async () => (await p.getByTestId("rich-row").allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
let rows = await names();
const idx = (s: string) => rows.findIndex((r) => r.includes(s));
need(idx("Higado") === 0 && idx("MiBatido") > idx("SinRacion") - 1 && idx("Lentejas") > -1, `orden por 100 g: ${rows.map((r) => r.slice(0, 14)).join(" | ")}`);
need(idx("MiBatido") > -1 && /Tuyo/.test(rows[idx("MiBatido")] ?? ""), "el alimento propio no sale marcado «Tuyo»");
need(idx("AjenoHierro") === -1, "sale un alimento propio de otra cuenta");
await p.selectOption("#rich-por", "racion");
await p.getByRole("button", { name: "Buscar" }).click();
await p.waitForURL(/por=racion/);
rows = await names();
need(idx("SinRacion") === -1, "por ración no debe salir un alimento sin tamaño de ración");
need(idx("Higado") === 0 && /18/.test(rows[0] ?? ""), `por ración: ${rows[0]}`);
need(idx("Pistachos") > -1 && /1,2 mg/.test(rows[idx("Pistachos")] ?? ""), "pistachos por ración (30 g × 4 mg/100 g = 1,2 mg)");
await p.goto(B + "/nutrition/ricos-en?n=vitaminD", { waitUntil: "load" });
need(await p.getByTestId("rich-empty").isVisible().catch(() => false), "un nutriente que ningún alimento trae debería decir que no hay datos, no listar ceros");
log("buscador por 100 g y por ración; propios sí, ajenos no");

// 5) Otra cuenta aislada
const o = await mk(other);
await o.goto(B + "/nutrition/puntuaciones", { waitUntil: "load" });
need(/1 de 7/.test(await txt(o, "scores-days")), "otra cuenta: días con registro ajenos");
need(!(await o.getByTestId("suggestions").innerText()).includes("Lentejas"), "otra cuenta ve alimentos recientes ajenos");
await o.goto(B + "/nutrition/ricos-en?n=iron", { waitUntil: "load" });
const ot = await o.getByTestId("rich-table").innerText();
need(/AjenoHierro/.test(ot) && !/MiBatido/.test(ot), "otra cuenta: ve lo suyo y no lo de la primera");
await o.context().close();
log("aislamiento entre cuentas");

// 6) axe, 44 px y sin desbordes en claro, oscuro y .hc
const pages = ["/nutrition/puntuaciones", "/nutrition/ricos-en?n=iron"];
const check = async (page: Page, tag: string) => {
  for (const path of pages) {
    await page.goto(B + path, { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => ((d as HTMLDetailsElement).open = true)));
    errors.push(...(await a11y(page, `${path} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${path} (${tag})`);
    const bad = await smallTargets(page);
    need(!bad.length, `controles < 44 px ${path} (${tag}): ${bad.join(", ")}`);
  }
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

psql(`delete from "Macros" where "userId" in ('${mine}','${theirs}')`);
psql(`delete from "FoodProduct" where name like '%${stamp}'`);
await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK puntuaciones");
