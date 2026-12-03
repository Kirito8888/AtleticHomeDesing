// NC8 · «Dietas y peso objetivo» a 390 px: el borrador de una plantilla no cambia nada hasta «Aceptar» (entonces macroMode=plan),
// IMC objetivo < 18,5 y ritmo > 1 %/semana bloqueados con explicación (en pantalla y en el servidor), objetivo válido con semanas
// estimadas, menores y sin fecha de nacimiento solo mantener y sin cetogénica, otra cuenta sin acceso; axe, 44 px y sin desbordes.
//   BASE_URL=http://localhost:3000 npm run e2e:dietas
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
let ip = 120;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("dieta");
const other = mkUser("dietab");
const kid = mkUser("dietam");
const anon = mkUser("dietan");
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
const rid = () => `nc8${Math.random().toString(36).slice(2, 12)}`;
const year = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric" }).format(new Date()));
const profile = (userId: string, birth: string | null) =>
  psql(`insert into "AthleteProfile" (id, "userId", "birthDate", "heightCm", "bodyWeightKg", "updatedAt") values ('${rid()}', '${userId}', ${birth ? `'${birth}'` : "null"}, 170, 70, now()) on conflict ("userId") do update set "birthDate" = excluded."birthDate", "heightCm" = 170, "bodyWeightKg" = 70`);
profile(uid(me.email), `${year - 30}-05-05`);
profile(uid(other.email), `${year - 30}-05-05`);
profile(uid(kid.email), `${year - 15}-05-05`);
profile(uid(anon.email), null);
// Objetivo general de kcal para que el borrador tenga kcal «auto»
psql(`insert into "NutritionGoal" (id, "userId", "effectiveFrom", kcal, "proteinG", "carbsG", "fatG", "trainingDayKcalFactor") values ('${rid()}', '${uid(me.email)}', '2020-01-01', 2400, 120, 300, 70, 1)`);

const p = await mk(me);
const prefs = async (pg: Page) => (await pg.request.get(B + "/api/settings/prefs")).json();
const put = (pg: Page, path: string, data: unknown) => pg.request.put(B + path, { data });

// 1) Borrador de una plantilla: no cambia nada hasta «Aceptar»
await p.goto(B + "/nutrition/dietas", { waitUntil: "load" });
await p.getByTestId("diet-mediterranean").getByRole("button", { name: "Ver borrador" }).click();
need(await p.getByTestId("diet-mediterranean-draft").isVisible(), "no sale el borrador");
need((await prefs(p)).macroMode !== "plan", "el borrador cambió el modo antes de aceptar");
await p.getByTestId("diet-mediterranean-accept").click();
await p.waitForTimeout(1200);
const after = await prefs(p);
need(after.macroMode === "plan" && Object.keys(after.macroPlan.byWeekday).length === 7, "«Aceptar» no rellenó el plan semanal");
log("plantilla: borrador → Aceptar → macroPlan");

// 2) Barreras en pantalla y en el servidor
await p.goto(B + "/nutrition/dietas", { waitUntil: "load" });
await p.fill("#wg-target", "53,4");
await p.fill("#wg-rate", "0.2");
need(await p.getByTestId("weight-goal-blocked").isVisible(), "IMC < 18,5 no se bloquea");
need((await p.getByTestId("weight-goal-blocked").getAttribute("data-code")) === "bmi_too_low", "código de IMC");
need(await p.getByTestId("weight-goal-save").isDisabled(), "se puede guardar un IMC bajo");
await p.fill("#wg-target", "65");
await p.fill("#wg-rate", "0.9");
need((await p.getByTestId("weight-goal-blocked").getAttribute("data-code")) === "rate_too_fast", "ritmo > 1 % no se bloquea");
need((await put(p, "/api/nutrition/weight-goal", { targetKg: 50, weeklyRateKg: 0.3 })).status() === 422, "el servidor aceptó un IMC bajo");
need((await put(p, "/api/nutrition/weight-goal", { targetKg: 65, weeklyRateKg: 0.9 })).status() === 422, "el servidor aceptó un ritmo > 1 %");
log("IMC bajo y ritmo > 1 % bloqueados (pantalla y API)");

// 3) Objetivo válido: semanas estimadas y guardado
await p.fill("#wg-rate", "0.3");
need(await p.getByTestId("weight-goal-eta").isVisible(), "no sale la estimación de semanas");
await p.getByTestId("weight-goal-save").click();
await p.waitForTimeout(1200);
need((await prefs(p)).energyGoal === "lose", "energyGoal no se alineó con el objetivo");
log("objetivo válido guardado");

// 4) Otra cuenta: no ve mi objetivo
const o = await mk(other);
need(((await (await o.request.get(B + "/api/nutrition/weight-goal")).json()).goal) === null, "otra cuenta ve mi objetivo");
await o.context().close();

// 5) Menor y sin fecha de nacimiento
for (const [name, u] of [["menor", kid], ["sin fecha", anon]] as const) {
  const k = await mk(u);
  await k.goto(B + "/nutrition/dietas", { waitUntil: "load" });
  need(await k.getByTestId("diet-keto-unavailable").isVisible(), `${name}: la cetogénica no debería ofrecerse`);
  need((await k.request.post(B + "/api/nutrition/diet-templates/apply", { data: { id: "keto" } })).status() === 403, `${name}: cetogénica debería dar 403`);
  need((await put(k, "/api/nutrition/weight-goal", { targetKg: 60, weeklyRateKg: 0.3 })).status() === 403, `${name}: cambiar de peso debería dar 403`);
  need((await put(k, "/api/nutrition/weight-goal", { targetKg: 70, weeklyRateKg: 0 })).ok(), `${name}: mantener debería poder`);
  await k.context().close();
}
log("menores y sin fecha: solo mantener y sin cetogénica");

// 6) axe, 44 px y sin desbordes en claro, oscuro y .hc
const check = async (page: Page, tag: string) => {
  await page.goto(B + "/nutrition/dietas", { waitUntil: "load" });
  await page.waitForTimeout(800);
  await page.getByTestId("diet-keto").getByRole("button", { name: "Ver borrador" }).click();
  errors.push(...(await a11y(page, `/nutrition/dietas (${tag})`, WCAG22)));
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
console.log("OK dietas");
