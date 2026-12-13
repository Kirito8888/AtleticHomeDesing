// AT3 · Conteo real de lanzamientos a 390 px: anotar una sesión con calentamiento (recuento rápido), aproximaciones y
// completos; sin «qué cuenta» todo suma y no hay tope; con «el calentamiento no cuenta» el total semanal no lo suma y al
// cambiarlo sí; el aviso de tope sale en la sesión que lo supera; otra cuenta → 404; axe, 44 px y sin desbordes en claro,
// oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:lanzamientos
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
let ip = 170;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("lanme");
const other = mkUser("lanoth");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me, other]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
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
const text = async (p: Page, testId: string) => ((await p.getByTestId(testId).count()) ? ((await p.getByTestId(testId).first().textContent()) ?? "") : "");

const p = await mk(me);

// 1) Anotar: 6 de calentamiento (recuento rápido), 4 aproximaciones y 6 completos
await p.goto(B + "/training/new?type=TECHNICAL", { waitUntil: "load" });
await p.waitForTimeout(800);
await p.getByRole("tab", { name: /Técnica/ }).click();
await p.getByText("Recuento rápido por tipo").click();
await p.fill("#quick-WARMUP", "6");
const add = () => p.getByRole("button", { name: "Añadir intento" }).click();
await add();
await p.getByLabel("Tipo intento 1").selectOption("APPROACH");
for (let i = 0; i < 3; i++) await add(); // heredan «Aproximación»
await add();
await p.getByLabel("Tipo intento 5").selectOption("FULL");
for (let i = 0; i < 5; i++) await add();
need((await p.getByLabel("Tipo intento 4").inputValue()) === "APPROACH", "el intento nuevo no hereda el tipo del anterior");
need((await p.getByLabel("Tipo intento 10").inputValue()) === "FULL", "el intento 10 debería ser completo");
await Promise.all([p.waitForURL(/\/training\/c[^/]*$/), p.getByRole("button", { name: /^Guardar sesión$/ }).click()]);
const sessionUrl = p.url();
const sid = sessionUrl.split("/").pop()!;
const kinds = psql(`select string_agg(coalesce(a.kind::text,'-'), ',' order by a."order") from "TechnicalAttempt" a join "TechnicalSession" t on t.id=a."technicalSessionId" where t."sessionId"='${sid}'`);
need(kinds === "APPROACH,APPROACH,APPROACH,APPROACH,FULL,FULL,FULL,FULL,FULL,FULL", `tipos guardados: ${kinds}`);
need(psql(`select "quickCounts"::text from "TechnicalSession" where "sessionId"='${sid}'`) === '{"WARMUP": 6}', "recuento rápido no guardado");
await p.getByTestId("session-throws").waitFor();
const s1 = await text(p, "session-throws");
need(/Lanzamientos: 16/.test(s1) && /Completo 6/.test(s1) && /Aproximación 4/.test(s1) && /Calentamiento 6/.test(s1), `desglose de la sesión: ${s1}`);
log("sesión anotada: calentamiento, aproximaciones y completos");

// 2) Sin «qué cuenta»: todo suma y, aunque haya regla de tope, no hay aviso (Puerta 0.7)
need((await p.request.post(B + "/api/settings/rules", { data: { key: "tope-sesion", kind: "throw-cap-session", enabled: true, params: { max: 11 } } })).status() === 201, "no se creó la regla");
await p.reload({ waitUntil: "load" });
need((await p.getByTestId("throw-cap-alert").count()) === 0, "aviso de tope sin «qué cuenta» configurado");
await p.goto(B + "/training", { waitUntil: "load" });
need((await p.getByText("Lanzamientos esta semana: 16").count()) === 1, "total semanal sin configurar ≠ 16");
log("sin configurar: suma todo y no evalúa topes");

// 3) «El calentamiento no cuenta»: total 10; el aviso de tope (> 9) sale en la sesión
await p.goto(B + "/settings/reglas", { waitUntil: "load" });
await p.waitForTimeout(600);
await p.getByLabel("Completo").check();
await p.getByLabel("Aproximación").check();
await p.getByRole("button", { name: "Guardar qué cuenta" }).click();
await p.waitForTimeout(1200);
need(psql(`select prefs::jsonb->'throwCount'->>'kinds' from "AthleteProfile" a join "User" u on u.id=a."userId" where u.email='${me.email}'`) === '["FULL", "APPROACH"]', "«qué cuenta» no guardado");
await p.goto(B + "/training", { waitUntil: "load" });
need((await p.getByText("Lanzamientos esta semana: 10").count()) === 1, "con el calentamiento fuera el total semanal debería ser 10");
const wk = await text(p, "throw-weeks");
need(/Calentamiento 6 \(no cuenta\)/.test(wk), `desglose semanal: ${wk}`);
await p.goto(sessionUrl, { waitUntil: "load" });
need(/10 cuentan de 16/.test(await text(p, "session-throws")), "la sesión debería decir 10 de 16");
need((await p.getByTestId("throw-cap-alert").count()) === 0, "10 no pasa de 11: no debería avisar");
await p.request.patch(B + "/api/settings/rules/tope-sesion", { data: { params: { max: 9 } } });
await p.reload({ waitUntil: "load" });
need(/pasa tu tope por sesión: 10 de 9/.test(await text(p, "throw-cap-alert")), "falta el aviso de tope en la sesión que lo supera");
log("calentamiento fuera: 10 de 16 y aviso en la sesión");

// 4) Cambiarlo: el calentamiento cuenta → 16
await p.goto(B + "/settings/reglas", { waitUntil: "load" });
await p.waitForTimeout(600);
await p.getByLabel("Calentamiento").check();
await p.getByRole("button", { name: "Guardar qué cuenta" }).click();
await p.waitForTimeout(1200);
await p.goto(B + "/training", { waitUntil: "load" });
need((await p.getByText("Lanzamientos esta semana: 16").count()) === 1, "con el calentamiento dentro el total semanal debería ser 16");
log("calentamiento dentro: 16");

// 5) Otra cuenta: la sesión es 404 y su semana no ve nada
const o = await mk(other);
need((await o.request.get(sessionUrl)).status() === 404, "otra cuenta ve la sesión");
await o.goto(B + "/training", { waitUntil: "load" });
need((await o.getByText(/Lanzamientos esta semana: 16/).count()) === 0, "otra cuenta ve los lanzamientos ajenos");
log("otra cuenta: 404");

// 6) axe, 44 px y sin desbordes
const check = async (page: Page, tag: string) => {
  for (const path of [new URL(sessionUrl).pathname, "/training", "/settings/reglas"]) {
    await page.goto(B + path, { waitUntil: "load" });
    await page.waitForTimeout(700);
    if (path === "/training" && (await page.getByTestId("throw-weeks").count())) await page.getByTestId("throw-weeks").locator("summary").click();
    errors.push(...(await a11y(page, `${path} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${path} (${tag})`);
    const small = await smallTargets(page);
    need(!small.length, `controles < 44 px ${path} (${tag}): ${small.join(", ")}`);
  }
};
await check(p, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await p.context().close();
await o.context().close();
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
console.log("OK lanzamientos");
