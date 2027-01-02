// NC10 · Series de Apple Salud a 390 px: Atajo (dryRun y real) con pasos, FC, temperatura, SpO2, glucosa con unidad explícita y energía,
// glucosa sin unidad rechazada, sueño y gráfica de glucosa en el diario y en «Hoy», contraste de energía en el gasto, diagnóstico solo con
// recuentos, otra cuenta sin acceso y axe en claro, oscuro y .hc. Datos sintéticos.
//   BASE_URL=http://localhost:3000 npm run e2e:series
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => { if (!ok) errors.push(msg); };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 150 + (Date.now() % 90);
const create = (tag: string) => {
  const email = `${tag}-${Date.now()}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `Atleta ${tag}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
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
const owner = create("series");
const p: Page = await login(owner);
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());

// 1) Token
await p.goto(B + "/settings#apple-fitness", { waitUntil: "load" });
await p.waitForTimeout(1500);
await p.getByTestId("apple-token-create").click();
await p.getByTestId("apple-token-fresh").waitFor();
const token = (await p.getByTestId("apple-token-value").innerText()).trim();
const send = (body: unknown, q = "") => p.context().request.post(`${B}/api/recovery/apple-health${q}`, { data: body, headers: { authorization: `Bearer ${token}` } });
const dayView = async (pg: Page) => (await (await pg.request.get(`${B}/api/nutrition/day-view?date=${day}`)).json()) as { sleepHours: number | null; glucose: { count: number; min: number; max: number } | null };

// 2) Glucosa sin unidad: rechazada (400/422), nada se guarda; con unidad, dryRun no guarda
const bare = await send({ date: day, steps: 5000, glucose: 98 });
need(bare.status() === 400 || bare.status() === 422, `glucosa sin unidad debe rechazarse: ${bare.status()}`);
const body = {
  date: day,
  sleepHours: "7 h 30 min",
  steps: "10.234",
  hrAvg: 71, hrMin: 48, hrMax: 162,
  tempC: "98,6 °F",
  respRate: 14,
  spo2: 0.97,
  activeKcal: "620 kcal",
  basalKcal: "1.700 kcal",
  glucoseSamples: [
    { at: `${day}T07:30:00`, value: "92 mg/dL" },
    { at: `${day}T09:00:00`, value: "7,2 mmol/L" },
    { at: `${day}T12:30:00`, value: "5,0 mmol/L" },
    { at: `${day}T15:00:00`, value: "104 mg/dL" },
  ],
};
const dry = await send(body, "?dryRun=1");
need(dry.status() === 200, `dryRun: ${dry.status()}`);
need((await dayView(p)).glucose == null, "dryRun no debe guardar glucosa");
log("glucosa sin unidad rechazada; dryRun no guarda");

// 3) Envío real e idempotencia
const real = (await (await send(body)).json()) as { series: number; glucoseSamples: number };
need(real.glucoseSamples === 4 && real.series === 1, `envío real: ${JSON.stringify(real)}`);
const again = (await (await send(body)).json()) as { glucoseSamples: number };
need(again.glucoseSamples === 0, `reenviar no debe duplicar muestras: ${JSON.stringify(again)}`);
const v = await dayView(p);
need(v.glucose?.count === 4 && v.glucose.min === 90.1 && Math.round(v.glucose.max) === 130, `glucosa del día: ${JSON.stringify(v.glucose)}`);
need(v.sleepHours === 7.5, `sueño del día: ${v.sleepHours}`);
log("envío real e idempotencia");

// 4) Diario: sueño y gráfica de glucosa con resumen en texto y tabla; mmol/L se lee desde prefs
await p.goto(`${B}/nutrition?date=${day}`, { waitUntil: "load" });
await p.waitForTimeout(1500);
need((await p.getByTestId("day-sleep").innerText()).includes("7,5 h"), "falta el sueño en el diario");
need(await p.getByTestId("glucose-chart").isVisible(), "falta la gráfica de glucosa");
need(/4 muestras/.test(await p.getByTestId("glucose-summary").innerText()), "falta el resumen de glucosa");
await p.getByTestId("glucose-chart").getByText("Ver como tabla").click();
need((await p.getByTestId("glucose-chart").locator("tbody tr").count()) === 4, "la tabla debe tener 4 muestras");
// La unidad y el rango se eligen en Ajustes (el rango escrito en mg/dL se convierte al cambiar de unidad)
await p.goto(B + "/settings#apple-fitness", { waitUntil: "load" });
await p.waitForTimeout(1500);
await p.getByText("Glucosa: unidad y rango").click();
const form = p.getByTestId("glucose-settings");
await form.getByLabel("Mínimo del rango").fill("70");
await form.getByLabel("Máximo del rango").fill("140");
await form.getByLabel("Unidad de glucosa").selectOption("mmol");
need((await form.getByLabel("Mínimo del rango").inputValue()) === "3,9", "el rango no se convierte a mmol/L");
errors.push(...(await a11y(p, "/settings (glucosa)", WCAG22)));
await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/settings/prefs") && r.request().method() === "PATCH"), form.getByRole("button", { name: "Guardar glucosa" }).click()]);
await p.goto(`${B}/nutrition?date=${day}`, { waitUntil: "load" });
await p.waitForTimeout(1500);
const gs = await p.getByTestId("glucose-summary").innerText();
need(/mmol\/L/.test(gs) && /dentro de tu rango/.test(gs), `unidad y rango propios: ${gs}`);
need(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), "scroll horizontal en el diario");
log("diario con sueño y glucosa");

// Los gráficos usan la misma unidad
await p.request.patch(B + "/api/settings/prefs", { data: { chartSeries: ["glucose"] } });
await p.goto(B + "/nutrition/graficos", { waitUntil: "load" });
await p.waitForTimeout(1500);
need(await p.getByText("Glucosa del día (mmol/L)").first().isVisible(), "el gráfico de glucosa no usa la unidad elegida");

// 5) «Hoy»
await p.goto(B + "/", { waitUntil: "load" });
await p.waitForTimeout(1500);
need(await p.getByTestId("sleep-glucose").first().isVisible(), "«Hoy» debe mostrar sueño y glucosa");

// 6) Contraste de energía junto al factor del modelo (sin cambiarlo)
const before = JSON.stringify((await (await p.request.get(B + "/api/settings/prefs")).json()));
await p.goto(B + "/nutrition/gasto", { waitUntil: "load" });
await p.waitForTimeout(1500);
const panel = p.getByTestId("apple-energy-panel");
if (await panel.count()) need(/Factor implícito medio/.test(await p.getByTestId("apple-energy-summary").innerText()) || /Aún no hay días/.test(await p.getByTestId("apple-energy-summary").innerText()), "resumen del contraste");
else errors.push("falta el panel «Contraste con Apple Salud» en el gasto");
need(JSON.stringify(await (await p.request.get(B + "/api/settings/prefs")).json()) === before, "el contraste no debe cambiar las preferencias");
log("contraste de energía");

// 7) Diagnóstico: solo recuentos
await p.goto(B + "/settings#apple-fitness", { waitUntil: "load" });
await p.waitForTimeout(1500);
const h = await p.getByTestId("apple-diag-health").innerText();
need(/4 muestras de glucosa/.test(h) && /1 días con series/.test(h), `diagnóstico: ${h}`);
need(!/92|7,2|10\.?234|98/.test(h.replace(/\d+ muestras|\d+ días/g, "")), "el diagnóstico no debe mostrar valores");
log("diagnóstico solo con recuentos");

// 8) Otra cuenta no ve nada
const other = await login(create("serieso"));
const ov = await dayView(other);
need(ov.glucose == null && ov.sleepHours == null, "otra cuenta no debe ver las series");
await other.context().close();

// 9) axe, 44 px y sin desbordes en claro, oscuro y .hc
const check = async (page: Page, tag: string) => {
  await page.goto(`${B}/nutrition?date=${day}`, { waitUntil: "load" });
  await page.waitForTimeout(2000);
  await page.getByTestId("glucose-chart").waitFor();
  errors.push(...(await a11y(page, `/nutrition (${tag})`, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal (${tag})`);
  const bad = await smallTargets(page);
  need(!bad.length, `controles < 44 px (${tag}): ${bad.join(", ")}`);
};
await check(p, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await p.context().close();
const d = await login(owner, "dark");
await check(d, "oscuro");
await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(d, "hc oscuro");
log("axe WCAG 2.2 AA en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("e2e:series OK");
