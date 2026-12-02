// E2E del Bloque NE (energía y macros adaptativos) en un móvil de 390 px (build de producción y DATABASE_URL).
//   BASE_URL=http://localhost:3000 npm run e2e:energia
// 1) sin perfil: dice qué falta y no inventa el basal · 2) con perfil: basal y método · 3) activar: el objetivo del día
// sale del cálculo, con desglose · 4) una sesión con kcal lo sube · 5) macros en % (suma 100) y g/kg · 6) campo de kcal en la sesión.
import { execFileSync } from "node:child_process";

import { chromium } from "playwright-core";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.191" } });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
const noOverflow = async (where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};

const email = `energia${Date.now()}@test.dev`;
const out1 = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "Energia", "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
const pw = out1.match(/Contraseña: (\S+)/)?.[1];
if (!pw) throw new Error("no se pudo crear la cuenta");
await page.goto(B + "/login");
await page.fill("#email", email);
await page.fill("#password", pw);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);

const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = psql(`select id from "User" where email='${email}'`);
const madridToday = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const goalKcal = async () => {
  await page.goto(B + "/nutrition");
  await page.getByTestId("energy-breakdown").waitFor({ timeout: 8000 });
  const txt = await page.locator("main").innerText();
  return Number(txt.match(/Energía\s+[\d.,]+\s*\/\s*(\d+)\s*kcal/)?.[1] ?? NaN);
};

// 1 · Sin perfil: dice qué falta; el interruptor no se puede activar
await page.goto(B + "/nutrition/gasto");
const basal = page.getByTestId("energy-basal");
await basal.getByText(/Falta:/).waitFor({ timeout: 8000 }).catch(() => errors.push("sin perfil: no dice qué falta"));
if (await page.getByTestId("basal-kcal").count()) errors.push("sin perfil: enseña un basal inventado");
if (!(await page.getByTestId("energy-enabled").isDisabled())) errors.push("sin perfil: se puede activar el cálculo");
await noOverflow("sin perfil");
errors.push(...(await a11y(page, "energía sin perfil")));
log("sin perfil: dice qué falta y no inventa el basal");

// 2 · Con perfil: Mifflin-St Jeor (varón, 70 kg, 175 cm)
psql(`insert into "AthleteProfile"(id,"userId","birthDate",sex,"heightCm","bodyWeightKg","updatedAt") values ('p${Date.now()}','${uid}','1990-01-01','MALE',175,70,now()) on conflict ("userId") do update set "birthDate"='1990-01-01', sex='MALE', "heightCm"=175, "bodyWeightKg"=70`);
await page.reload();
const bmrN = Number((await page.getByTestId("basal-kcal").innerText()).replace(/\D/g, ""));
const age = Number(psql(`select extract(year from age('${madridToday}'::date, date '1990-01-01'))::int`));
const expected = Math.round(10 * 70 + 6.25 * 175 - 5 * age + 5);
if (Math.abs(bmrN - expected) > 2) errors.push(`basal ${bmrN} (se esperaba ≈ ${expected})`);
if (!/Mifflin/.test(await page.getByTestId("basal-method").innerText())) errors.push("no dice que usa Mifflin-St Jeor");
log(`basal ≈ ${bmrN} kcal (Mifflin-St Jeor)`);

// 2b · Sin objetivo general ni modelo activado: el editor del día ya ofrece unidades y «Todo en %»
await page.goto(B + "/nutrition");
await page.getByTestId("day-target-edit").click();
await page.getByTestId("day-fields").waitFor({ timeout: 8000 }).catch(() => errors.push("sin modelo: el editor del día no ofrece unidades"));
await page.getByRole("radiogroup", { name: "Reparto day" }).getByRole("radio", { name: "Todo en %" }).click();
for (const [name, v] of [["Proteína", "30"], ["Hidratos", "40"], ["Grasa", "30"]] as const) await page.locator(`input[aria-label="${name} day"]`).fill(v);
await page.getByTestId("day-target-save").click();
await page.waitForFunction(() => /Proteína\s+[\d.,]+\s*\/\s*165\s*g/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 8000 }).catch(() => errors.push("sin modelo: 30 % de 2200 kcal no da 165 g de proteína"));
await page.getByTestId("day-target-reset").click();
await page.waitForFunction(() => /Define tu objetivo diario/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 8000 }).catch(() => errors.push("sin modelo: «volver al automático» no limpia el día"));
log("sin modelo ni objetivo: el día admite tres porcentajes");

// 3 · Activar: el objetivo de hoy se calcula y se explica
await page.goto(B + "/nutrition/gasto");
await page.getByTestId("energy-enabled").click();
await page.waitForFunction(() => document.querySelector('[data-testid="energy-enabled"]')?.getAttribute("data-state") === "checked", null, { timeout: 8000 }).catch(() => errors.push("el interruptor no queda activado"));
await page.goto(B + "/nutrition");
await page.getByTestId("energy-breakdown").waitFor({ timeout: 8000 }).catch(() => errors.push("activado: falta el desglose del día"));
const label = await page.getByTestId("day-target-source").innerText().catch(() => "");
if (!/Calculado/.test(label)) errors.push(`etiqueta del objetivo «${label}»`);
await noOverflow("nutrición con energía");
log("objetivo del día calculado, con desglose");

// 4 · Una sesión hecha con kcal del reloj sube el objetivo ≈ esas kcal
const before = await goalKcal();
psql(`insert into "TrainingSession"(id,"userId",date,type,status,title,"durationSec",kcal,"updatedAt") values ('s${Date.now()}','${uid}','${madridToday}','STRENGTH','COMPLETED','Fuerza test',3600,500,now())`);
const after = await goalKcal();
// NE3: sin doble conteo, 500 kcal del reloj en 60 min suman ≈ 500 − 0,45 × basal/24 ≈ 470
if (Math.abs(after - before - 470) > 20) errors.push(`la sesión de 500 kcal (≈ 470 netas) cambia el objetivo de ${before} a ${after}`);
await page.getByTestId("energy-breakdown").locator("summary").click();
if (!(await page.getByTestId("energy-breakdown").getByText(/Fuerza test/).count())) errors.push("el desglose no lista la sesión");
log(`sesión con 500 kcal: objetivo ${before} → ${after}`);

// 5 · Macros en % (debe sumar 100) y en g/kg
await page.goto(B + "/nutrition/gasto");
await page.getByRole("radio", { name: "% semanal" }).click();
await page.getByTestId("macro-percent").waitFor({ timeout: 8000 });
await page.getByTestId("pct-proteinPct").fill("25");
if (!(await page.getByTestId("pct-save").isDisabled())) errors.push("% que no suman 100: se puede guardar");
await page.getByTestId("pct-carbsPct").fill("45");
await page.getByTestId("pct-save").click();
await page.getByText("Porcentajes guardados").waitFor({ timeout: 8000 }).catch(() => errors.push("no confirma los porcentajes"));
await page.waitForFunction(() => /proteína 25 %/.test(document.querySelector('[data-testid="week-pct"]')?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
const wp = await page.getByTestId("week-pct").innerText();
if (!/proteína 25 %/.test(wp) || !/hidratos 45 %/.test(wp)) errors.push(`reparto semanal «${wp}» (se esperaba 25/45/30)`);
await noOverflow("macros en %");
errors.push(...(await a11y(page, "energía % semanal")));
await page.getByRole("radio", { name: "g/kg" }).click();
await page.getByTestId("macro-gkg").waitFor({ timeout: 8000 });
await page.getByTestId("gkg-protein").fill("2");
await page.getByTestId("gkg-save").click();
await page.getByText("g/kg guardados").waitFor({ timeout: 8000 }).catch(() => errors.push("no confirma los g/kg"));
await page.goto(B + "/nutrition");
const prot = await page.getByText("Proteína").first().locator("xpath=..").innerText();
if (!/140/.test(prot)) errors.push(`proteína del día «${prot.replace(/\s+/g, " ")}» (2 g/kg × 70 kg = 140)`);
log("macros en % (suma 100) y en g/kg");

// 5b · NE2 · Plan por días: cada macro en su unidad, el resto de las kcal a hidratos, copiar a todos y plan de una fecha
const protToday = async () => {
  const txt = await page.locator("main").innerText();
  return Number(txt.match(/Proteína\s+[\d.,]+\s*\/\s*(\d+)\s*g/)?.[1] ?? NaN);
};
await page.goto(B + "/nutrition/gasto");
await page.getByRole("radio", { name: "Plan por días" }).click();
await page.getByTestId("week-plan").waitFor({ timeout: 8000 }).catch(() => errors.push("plan por días: no aparece el editor"));
const tue = page.getByTestId("plan-day-2");
await tue.locator("summary").click();
await tue.getByRole("radiogroup", { name: "Unidad de Proteína plan-2" }).getByRole("radio", { name: "g/kg" }).click();
await tue.locator('input[aria-label="Proteína plan-2"]').fill("2");
await tue.getByRole("radiogroup", { name: "Unidad de Grasa plan-2" }).getByRole("radio", { name: "%" }).click();
const res = await tue.getByTestId("plan-2-result").innerText();
const m = res.match(/([\d.]+) kcal · P (\d+) · H (\d+) · G (\d+)/);
if (!m) errors.push(`plan: resultado «${res}» no reconocido`);
else {
  const [kc, p, h, g] = [Number(m[1].replace(".", "")), Number(m[2]), Number(m[3]), Number(m[4])];
  if (p !== 140) errors.push(`plan: proteína ${p} (2 g/kg × 70 kg = 140)`);
  if (Math.abs(g - Math.round((kc * 0.25) / 9)) > 1) errors.push(`plan: grasa ${g} g (25 % de ${kc} kcal)`);
  if (Math.abs(p * 4 + h * 4 + g * 9 - kc) > 10) errors.push(`plan: macros no cuadran con ${kc} kcal`);
}
await tue.getByTestId("plan-copy-all").click();
await page.getByTestId("plan-save").click();
await page.getByText("Plan de la semana guardado").waitFor({ timeout: 8000 }).catch(() => errors.push("plan: no confirma el guardado"));
await noOverflow("plan por días");
errors.push(...(await a11y(page, "energía plan por días")));
await page.goto(B + "/nutrition");
await page.getByTestId("energy-breakdown").waitFor({ timeout: 8000 });
if ((await protToday()) !== 140) errors.push(`plan copiado a todos: proteína de hoy ${await protToday()} (se esperaba 140)`);
log("plan por días: g/kg, % y copiar a todos");

// «Todo en %»: tres porcentajes a la vez (30/40/30) sin «resto»; si no suman 100, dice cuánto falta
await page.goto(B + "/nutrition/gasto");
const wed = page.getByTestId("plan-day-3");
await wed.locator("summary").click();
await wed.getByRole("radiogroup", { name: "Reparto plan-3" }).getByRole("radio", { name: "Todo en %" }).click();
await wed.getByTestId("plan-3-allpct").waitFor({ timeout: 8000 }).catch(() => errors.push("todo en %: no aparecen los tres porcentajes"));
for (const [name, v] of [["Proteína", "30"], ["Hidratos", "40"], ["Grasa", "30"]] as const) await wed.locator(`input[aria-label="${name} plan-3"]`).fill(v);
await wed.locator('input[aria-label="Grasa plan-3"]').blur();
if (!/Suman 100 %/.test(await wed.getByTestId("plan-3-pctsum").innerText())) errors.push("todo en %: 30/40/30 no suma 100");
const r3 = (await wed.getByTestId("plan-3-result").innerText()).match(/([\d.]+) kcal · P (\d+) · H (\d+) · G (\d+)/);
if (!r3) errors.push("todo en %: sin resultado");
else {
  const [kc3, p3, h3, g3] = [Number(r3[1].replace(".", "")), Number(r3[2]), Number(r3[3]), Number(r3[4])];
  if (Math.abs(p3 - Math.round((kc3 * 0.3) / 4)) > 1 || Math.abs(h3 - Math.round((kc3 * 0.4) / 4)) > 1 || Math.abs(g3 - Math.round((kc3 * 0.3) / 9)) > 1) errors.push(`todo en %: ${p3}/${h3}/${g3} g no son 30/40/30 de ${kc3} kcal`);
}
await wed.locator('input[aria-label="Hidratos plan-3"]').fill("50");
await wed.locator('input[aria-label="Hidratos plan-3"]').blur();
if (!/sobran 10 %/.test(await wed.getByTestId("plan-3-pctsum").innerText())) errors.push("todo en %: no avisa de que sobran 10 %");
await noOverflow("todo en %");
log("todo en %: tres porcentajes a la vez y aviso de lo que falta o sobra");

// El resto va a la grasa: los hidratos quedan en su mínimo y la grasa absorbe
await page.goto(B + "/nutrition/gasto");
await page.getByRole("radiogroup", { name: "El resto de las kcal va a" }).getByRole("radio", { name: "Grasa" }).click();
await page.getByTestId("plan-save").click();
await page.getByText("Plan de la semana guardado").waitFor({ timeout: 8000 });
log("el resto de las kcal va a la grasa");

// Un día concreto, con su propia unidad (prevalece) y «volver al automático»
await page.goto(B + "/nutrition");
await page.getByTestId("day-target-edit").click();
const sheet = page.getByTestId("day-fields");
await sheet.waitFor({ timeout: 8000 }).catch(() => errors.push("día: el editor por unidades no aparece"));
await sheet.getByRole("radiogroup", { name: "Unidad de Proteína day" }).getByRole("radio", { name: "g", exact: true }).click();
await sheet.locator('input[aria-label="Proteína day"]').fill("180");
await page.getByTestId("day-target-save").click();
await page.waitForFunction(() => /Proteína\s+[\d.,]+\s*\/\s*180\s*g/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 8000 }).catch(() => errors.push("día: la proteína de hoy no pasa a 180 g"));
await page.getByTestId("day-target-reset").click();
await page.waitForFunction(() => /Proteína\s+[\d.,]+\s*\/\s*140\s*g/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 8000 }).catch(() => errors.push("día: «volver al automático» no recupera el plan"));
await noOverflow("día con plan");
log("día concreto con su unidad y vuelta al automático");

// 6 · Calibración: sin datos, no hay borrador
await page.goto(B + "/nutrition/gasto");
if (await page.getByTestId("calibration-draft").count()) errors.push("calibración sin datos: propone un cambio");
await page.getByTestId("energy-calibration").getByText(/Aún calibrando/).waitFor({ timeout: 8000 }).catch(() => errors.push("calibración: no dice «Aún calibrando»"));
log("calibración sin datos: aún calibrando");

// 7 · El formulario de sesión tiene el campo de kcal
await page.goto(B + "/training/new");
await page.getByTestId("session-more").locator("summary").click(); // el campo vive en «Más detalles»
await page.getByTestId("session-kcal").waitFor({ timeout: 8000 }).catch(() => errors.push("el formulario de sesión no tiene el campo de kcal"));
await noOverflow("sesión nueva");
log("campo de kcal en la sesión");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK energia");
