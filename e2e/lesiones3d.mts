// E2E de v3.29 F3 (carga y molestias sobre la figura) a 390 px:
// 1) mapa de carga de 7 y 28 días: relativo sin pauta y por pauta al elegirla, con lo que no cuenta dicho · 2) molestia:
// tocar la rodilla en la figura pone zona y lado en el formulario y se guarda · 3) marcador y nombre accesible · 4) silueta
// con teclado · 5) molestia al registrar una sesión · 6) otra cuenta no la ve · 7) axe, 44 px, sin desbordes, claro y oscuro.
//   BASE_URL=http://localhost:3000 npm run e2e:lesiones3d
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";
import { giveHealthConsent } from "./health-consent.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--enable-unsafe-swiftshader"] });
const stamp = Date.now();
let ip = 90;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("les");
const other = mkUser("lesotra");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me, other]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "networkidle" });
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const check = async (page: Page, where: string) => {
  errors.push(...(await a11y(page, where, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal: ${where}`);
  const small = await smallTargets(page);
  need(!small.length, `controles < 44 px, ${where}: ${small.join(", ")}`);
};
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/lesiones3d-${n}.png`, fullPage: true });

const ready = (q: Page) => q.locator('[data-testid="body-figure"][data-status="ready"]').first().waitFor({ timeout: 30_000 });
const tap = async (q: Page, fx: number, fy: number) => {
  const c = q.getByTestId("figure-canvas").first();
  await c.scrollIntoViewIfNeeded();
  const b = (await c.boundingBox())!;
  await q.touchscreen.tap(b.x + b.width * fx, b.y + b.height * fy);
  await q.waitForTimeout(200);
};
const ex = (name: string) => psql(`select id from "Exercise" where "userId" is null and name='${name}'`);
const day = (n: number) => new Date(Date.now() + 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

const p = await mk(me);
await giveHealthConsent(p, B);
// Hace 2 días: 4 de banca y 2 de sentadilla; hace 12: 8 de sentadilla; hace 40: no cuenta
for (const [ago, sets] of [[2, [["Press banca", 4], ["Sentadilla trasera", 2]]], [12, [["Sentadilla trasera", 8]]], [40, [["Press banca", 10]]]] as Array<[number, Array<[string, number]>]>) {
  const r = await p.request.post(`${B}/api/training/sessions`, { data: { date: day(ago), type: "STRENGTH", status: "COMPLETED", title: `S${ago}`, strength: { sets: sets.flatMap(([n, k]) => Array.from({ length: k }, () => ({ exerciseId: ex(n), reps: 5, weightKg: 60, isWarmup: false }))) } } });
  need(r.ok(), `sesión de prueba: ${r.status()} ${(await r.text()).slice(0, 200)}`);
}

// 1 · Mapa de carga
await p.goto(`${B}/training/performance`, { waitUntil: "networkidle" });
const load = p.getByTestId("muscle-load");
const rows = () => load.getByRole("list", { name: /^Series por músculo/ }).innerText().then((t) => t.replace(/\s+/g, " "));
await load.scrollIntoViewIfNeeded();
await ready(p);
need(/^Pecho 4 /.test(await rows()) && /Cuádriceps 2/.test(await rows()), `7 días: «${await rows()}»`);
await load.getByText(/Sin pauta elegida: escala relativa al músculo con más series \(pecho\)/).waitFor();
await load.getByText(/la carrera y los lanzamientos no cuentan/).waitFor();
await load.getByRole("button", { name: "28 días" }).click();
need(/^Cuádriceps 2,5 /.test(await rows()) && /Pecho 1( |$)/.test(await rows()), `28 días: «${await rows()}»`);
const week = p.getByTestId("weekly-sets");
await week.getByRole("button", { name: "Elegir pauta" }).click();
await week.getByLabel("Objetivo").selectOption("hipertrofia");
await week.getByLabel("Nivel").selectOption("intermedio");
await week.getByRole("button", { name: "Guardar pauta" }).click();
await load.getByText("frente a tu pauta semanal").waitFor();
need(/Pecho 1 por debajo de/.test(await rows()), `con pauta: «${await rows()}»`);
await load.getByRole("button", { name: "7 días" }).click();
await p.waitForTimeout(300);
await shot(p, "carga");
await check(p, "mapa de carga");
log("mapa de 7 y 28 días: relativo sin pauta y frente a la pauta al elegirla");

// 2 · Molestia tocando la rodilla izquierda (a la derecha de quien mira)
await p.goto(`${B}/recovery`, { waitUntil: "networkidle" });
await p.getByRole("button", { name: "Añadir molestia" }).click();
await p.getByTestId("pain-figure").scrollIntoViewIfNeeded();
await ready(p);
await p.locator("#inj-area").selectOption("CHEST");
await tap(p, 0.553, 0.715);
const picked = async () => `${await p.locator("#inj-area").inputValue()} ${await p.locator("#inj-side").inputValue()}`;
need((await picked()) === "KNEE LEFT", `tocar la rodilla: ${await picked()} «${await p.getByTestId("figure-name").innerText()}»`);
await tap(p, 0.58, 0.255);
need((await picked()) === "CHEST LEFT", `tocar el pecho: ${await picked()}`);
await tap(p, 0.553, 0.715);
await p.getByRole("radiogroup", { name: "Dolor", exact: true }).getByText("8", { exact: true }).click();
await p.getByRole("button", { name: "Guardar", exact: true }).last().click();
await p.getByText("Rodilla (izquierda)").first().waitFor();
need(psql(`select i.area::text||i.side::text||i.pain::text from "Injury" i join "User" u on u.id=i."userId" where u.email='${me.email}'`) === "KNEELEFT8", "la molestia no se guarda con su lado");
// 3 · Queda señalada y dicha
need(/Rodilla \(izquierda\), dolor 8 de 10/.test((await p.getByTestId("figure-canvas").getAttribute("aria-label")) ?? ""), "la figura no dice la molestia");
await p.waitForTimeout(300);
await shot(p, "molestia");
await check(p, "molestias");
log("tocar la rodilla pone zona y lado, y queda señalada con su dolor");

// 4 · Silueta con teclado
await p.getByRole("button", { name: "Silueta" }).click();
const calf = p.getByRole("group", { name: /Molestias activas/ }).getByRole("button", { name: "Gemelo" });
await calf.focus();
await p.keyboard.press("Enter");
need((await p.locator("#inj-area").inputValue()) === "CALF", "la silueta con teclado no marca la zona");
log("la silueta sigue funcionando con teclado");

// 5 · Al registrar una sesión
const d = await mk(me, "dark");
await d.goto(`${B}/training/new?type=STRENGTH`, { waitUntil: "networkidle" });
await d.locator("details", { has: d.getByTestId("pain-figure") }).last().locator("summary").first().click();
await d.getByTestId("pain-figure").getByRole("button", { name: "Figura 3D" }).click();
await ready(d);
await tap(d, 0.553, 0.715);
await d.getByRole("button", { name: "Quitar molestia en Rodilla" }).waitFor();
need((await d.getByLabel("Lado Rodilla").locator('[aria-checked="true"],[aria-pressed="true"]').innerText()) === "Izq.", "la molestia de la sesión no lleva su lado");
await d.getByTestId("pain-figure").scrollIntoViewIfNeeded();
await shot(d, "sesion-oscuro");
await check(d, "molestia en la sesión, oscuro");
await d.goto(`${B}/recovery`, { waitUntil: "networkidle" });
await d.getByTestId("pain-figure").scrollIntoViewIfNeeded();
await ready(d);
await d.waitForTimeout(300);
await shot(d, "molestia-oscuro");
await check(d, "molestias, oscuro");
log("en el registro de la sesión, zona y lado desde la figura");

// 6 · Otra cuenta
const o = await mk(other);
await giveHealthConsent(o, B);
await o.goto(`${B}/recovery`, { waitUntil: "networkidle" });
need((await o.getByTestId("pain-figure").count()) === 0 && !(await o.locator("main").innerText()).includes("Rodilla"), "otra cuenta ve la molestia");

await browser.close();
if (errors.length) {
  console.error("✘ " + errors.join("\n✘ "));
  process.exit(1);
}
console.log("E2E carga y lesiones OK");
