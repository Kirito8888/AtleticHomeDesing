// NE3 · Disponibilidad energética, «lo que te queda hoy» y desplazamientos a 390 px (build de producción y DATABASE_URL).
//   BASE_URL=http://localhost:3000 npm run e2e:disponibilidad
// 1) sin datos: dice qué falta · 2) con báscula (aproximada) y 7 días: media y estado · 3) umbral editable y persistido
// 4) otra cuenta no ve nada · 5) «lo que te queda hoy» quita hidratos por la grasa de más y avisa al topar el mínimo
// 6) desplazamiento en bici sube el gasto del día · 7) sin doble conteo con las kcal del reloj · 8) axe en claro, oscuro y .hc.
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => { if (!ok) errors.push(msg); };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 150;
const mkUser = (tag: string) => {
  const email = `${tag}-${Date.now()}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "Atleta NE3", "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const login = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(4000);
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const madrid = (back: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(Date.now() - back * 86_400_000));
const noOverflow = async (p: Page, where: string) => need(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal (${where})`);

const u = mkUser("ne3");
const uid = psql(`select id from "User" where email='${u.email}'`);
const p = await login(u);

// 1 · Sin datos: dice qué falta y no inventa un número
await p.goto(B + "/nutrition/disponibilidad", { waitUntil: "load" });
await p.getByTestId("ea-reason").waitFor({ timeout: 8000 }).catch(() => errors.push("sin datos: no explica qué falta"));
need(/masa libre de grasa/i.test(await p.getByTestId("ea-reason").innerText().catch(() => "")), "sin MLG: el motivo no la nombra");
need((await p.getByTestId("ea-mean").count()) === 0, "sin MLG: enseña un número inventado");
log("sin datos: dice qué falta");

// Datos: varón 70 kg, báscula 20 % grasa → MLG 56 kg; 6 días de 2800 kcal; sesión de 700 kcal (reloj) 60 min hoy y ayer
psql(`insert into "AthleteProfile"(id,"userId","birthDate",sex,"heightCm","bodyWeightKg","updatedAt") values ('p${Date.now()}','${uid}','1990-01-01','MALE',175,70,now()) on conflict ("userId") do update set "birthDate"='1990-01-01', sex='MALE', "heightCm"=175, "bodyWeightKg"=70`);
psql(`insert into "RecoveryMetrics"(id,"userId",date,"bodyWeightKg","bodyFatPct","bodyCompSource","updatedAt") values ('r${Date.now()}','${uid}','${madrid(0)}',70,20,'APPLE_BIA',now())`);
for (let i = 0; i < 6; i++) psql(`insert into "Macros"(id,"userId",date,"mealType","quantityG",kcal,"proteinG","carbsG","fatG") values ('m${Date.now()}${i}','${uid}','${madrid(i)}','LUNCH',500,2800,120,300,80)`);
for (const i of [0, 1]) psql(`insert into "TrainingSession"(id,"userId",date,type,status,title,"durationSec",kcal,"updatedAt") values ('s${Date.now()}${i}','${uid}','${madrid(i)}','STRENGTH','COMPLETED','Fuerza ${i}',3600,700,now())`);

// 2 · Media y estado: días con sesión (2800−700)/56 = 37,5; sin sesión 2800/56 = 50 → media (2×37,5 + 4×50)/6 = 45,8
await p.goto(B + "/nutrition/disponibilidad", { waitUntil: "load" });
await p.getByTestId("ea-mean").waitFor({ timeout: 8000 });
const mean = Number((await p.getByTestId("ea-mean").innerText()).match(/[\d.,]+/)?.[0].replace(",", "."));
need(Math.abs(mean - 45.8) < 0.3, `media ${mean} (se esperaba ≈ 45,8)`);
need(/En el objetivo/.test(await p.getByTestId("ea-status").innerText()), "estado: con 45,8 y objetivo 40 debería estar en el objetivo");
need(/aproximada \(bioimpedancia\)/.test(await p.getByTestId("ea-ffm").innerText()), "no marca la MLG como aproximada (bioimpedancia)");
need(/sin registro/.test(await p.getByTestId("ea-table").innerText()) || (await p.getByTestId("ea-missing").count()) > 0, "no nombra el día sin registro");
await noOverflow(p, "disponibilidad");
log(`media ${mean} kcal/kg, MLG aproximada y día sin registro nombrado`);

// 3 · Umbral editable y persistido: objetivo 50 → «Reducida»; baja 46 con objetivo 50 → «Baja» no (45,8 < 46 sí)
await p.getByTestId("ea-targetMale").fill("50");
await p.getByTestId("ea-targetFemale").fill("50");
await p.getByTestId("ea-save").click();
await p.waitForFunction(() => /Reducida/.test(document.querySelector('[data-testid="ea-status"]')?.textContent ?? ""), null, { timeout: 8000 }).catch(() => errors.push("umbral 50: no pasa a «Reducida»"));
await p.getByTestId("ea-low").fill("46");
await p.getByTestId("ea-save").click();
await p.waitForFunction(() => /Baja/.test(document.querySelector('[data-testid="ea-status"]')?.textContent ?? ""), null, { timeout: 8000 }).catch(() => errors.push("umbral 46: no pasa a «Baja»"));
await p.reload({ waitUntil: "load" });
need((await p.getByTestId("ea-targetMale").inputValue()) === "50", "el umbral no se guarda");
log("umbrales configurables y guardados");

// 4 · Otra cuenta no ve nada de esto
const u2 = mkUser("ne3b");
const p2 = await login(u2);
await p2.goto(B + "/nutrition/disponibilidad", { waitUntil: "load" });
need((await p2.getByTestId("ea-mean").count()) === 0 && (await p2.getByTestId("ea-reason").count()) === 1, "otra cuenta ve datos ajenos");
log("otra cuenta: sin datos ajenos");

// 5 · «Lo que te queda hoy»: objetivo del día fijado a mano y grasa de más
const today = madrid(0);
psql(`delete from "Macros" where "userId"='${uid}' and date='${today}'`);
psql(`insert into "Macros"(id,"userId",date,"mealType","quantityG",kcal,"proteinG","carbsG","fatG") values ('mx${Date.now()}','${uid}','${today}','LUNCH',400,1500,60,100,80)`);
await p.goto(B + "/nutrition", { waitUntil: "load" });
await p.getByTestId("day-target-edit").click();
const sheet = p.getByTestId("day-fields");
await sheet.waitFor({ timeout: 8000 });
await sheet.getByRole("radiogroup", { name: "Reparto day" }).getByRole("radio", { name: "Todo en %" }).click();
for (const [name, v] of [["Proteína", "20"], ["Hidratos", "50"], ["Grasa", "30"]] as const) await p.locator(`input[aria-label="${name} day"]`).fill(v);
await p.getByTestId("day-target-save").click();
await p.getByTestId("remaining-today").waitFor({ timeout: 8000 }).catch(() => errors.push("no aparece «Lo que te queda hoy»"));
// Objetivo auto (≈ 2200 kcal en reglas) con 30 % grasa = ~73 g; comido 80 g → grasa de más y menos hidratos
// 5a · Con 50 % de hidratos (275 g) por debajo del mínimo del día (4 g/kg tras fuerza = 280 g): avisa y no recorta
const warn = await p.getByTestId("remaining-warning").first().innerText().catch(() => "");
need(/No cabe compensar/.test(warn), `esperaba «No cabe compensar…» y salió «${warn}»`);
need((await p.getByTestId("remaining-trim").count()) === 0, "recorta hidratos pese a estar en el mínimo");
need((await p.getByTestId("remaining-fat").innerText()).includes("0 g"), "grasa restante debería ser 0");
// 5b · Con 60 % de hidratos (330 g) sí hay margen: quita 16 g por los 7 g de grasa de más (22,5 g por cada 10 g)
await p.getByTestId("day-target-edit").click();
await p.getByTestId("day-fields").waitFor({ timeout: 8000 });
for (const [name, v] of [["Proteína", "10"], ["Hidratos", "60"], ["Grasa", "30"]] as const) await p.locator(`input[aria-label="${name} day"]`).fill(v);
await p.getByTestId("day-target-save").click();
await p.getByTestId("remaining-trim").waitFor({ timeout: 8000 }).catch(() => errors.push("con margen no quita hidratos"));
need(/16 g de hidratos/.test(await p.getByTestId("remaining-trim").innerText().catch(() => "")), "debería quitar 16 g de hidratos (7,3 g de grasa × 2,25)");
await noOverflow(p, "lo que te queda hoy");
errors.push(...(await a11y(p, "/nutrition con «lo que te queda hoy»", WCAG22)));
log("lo que te queda hoy: quita hidratos por la grasa de más");

// 6 · Desplazamiento en bici: sube el gasto del día sin añadir sesión
await p.goto(B + "/nutrition/gasto", { waitUntil: "load" });
await p.getByTestId("energy-enabled").click();
await p.waitForFunction(() => document.querySelector('[data-testid="energy-enabled"]')?.getAttribute("data-state") === "checked", null, { timeout: 8000 }).catch(() => errors.push("no activa el cálculo"));
const baseOf = async () => {
  await p.goto(B + "/nutrition", { waitUntil: "load" });
  await p.getByTestId("energy-breakdown").locator("summary").click();
  return Number((await p.getByTestId("energy-base").innerText()).match(/([\d.]+) kcal/)?.[1].replace(".", "") ?? NaN);
};
const baseBefore = await baseOf();
await p.goto(B + "/nutrition/gasto", { waitUntil: "load" });
await p.getByTestId("commute-date").fill(today);
await p.getByRole("radiogroup", { name: "Desplazamiento de esa fecha" }).getByRole("radio", { name: "Bici" }).click();
await p.getByTestId("commute-exceptions").waitFor({ timeout: 8000 }).catch(() => errors.push("la excepción de fecha no se guarda"));
need(/bici/.test(await p.getByTestId("commute-exceptions").innerText().catch(() => "")), "la excepción no dice «bici»");
await noOverflow(p, "desplazamientos");
errors.push(...(await a11y(p, "/nutrition/gasto con desplazamientos", WCAG22)));
const baseAfter = await baseOf();
need(baseAfter > baseBefore, `bici: la actividad del día no sube (${baseBefore} → ${baseAfter})`);
need(/hoy en bici/.test(await p.getByTestId("energy-base").innerText()), "no dice que hoy es en bici");
log(`desplazamiento en bici por fecha: actividad ${baseBefore} → ${baseAfter} kcal, sin sesión nueva`);

// 6b · Sin doble conteo: la sesión de 700 kcal del reloj (60 min) resta la parte del factor de actividad de esa hora
await p.goto(B + "/nutrition", { waitUntil: "load" });
await p.getByTestId("energy-breakdown").locator("summary").click();
const sessLine = await p.getByTestId("energy-breakdown").getByText(/Fuerza 0/).locator("xpath=..").innerText();
const net = Number(sessLine.match(/\+(\d+) kcal/)?.[1]);
need(net > 0 && net < 700, `doble conteo: la sesión de 700 kcal debería quedar por debajo de 700 (${net})`);
log(`sin doble conteo: 700 kcal del reloj → ${net} netas`);

// 7 · axe, 44 px y sin desbordes de la página en claro, oscuro y .hc
const check = async (page: Page, tag: string) => {
  await page.goto(B + "/nutrition/disponibilidad", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.getByTestId("ea-summary").waitFor();
  errors.push(...(await a11y(page, `/nutrition/disponibilidad (${tag})`, WCAG22)));
  await noOverflow(page, `disponibilidad ${tag}`);
  const bad = await smallTargets(page);
  need(!bad.length, `controles < 44 px (${tag}): ${bad.join(", ")}`);
};
await check(p, "claro");
await p.evaluate(() => document.documentElement.classList.add("hc"));
await check(p, ".hc");
const pd = await login(u, "dark");
await check(pd, "oscuro");
log("axe en claro, oscuro y .hc a 390 px");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK disponibilidad");
