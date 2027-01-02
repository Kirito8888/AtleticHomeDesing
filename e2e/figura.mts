// E2E de v3.29 F1 (figura 3D) a 390 px, con la CSP real:
// 1) el GLB sale sin sesión, comprimido y con caché larga · 2) se pinta, gira y dice el músculo tocado · 3) en reposo no dibuja
// · 4) ampliar carga el modelo completo con un solo contexto WebGL vivo · 5) hombre/mujer se guarda · 6) al salir se libera
// · 7) queda copia en el móvil · 8) sin WebGL, silueta · 9) axe, 44 px y sin desbordes, claro y oscuro.
//   BASE_URL=http://localhost:3000 npm run e2e:figura
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
// Sin tarjeta gráfica (CI): WebGL por software
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--enable-unsafe-swiftshader"] });
const stamp = Date.now();
let ip = 20;
const email = `figura${stamp}@e2e.test`;
const pw = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `Figura ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" }).match(/Contraseña: (\S+)/)?.[1];
if (!pw) throw new Error("no se pudo crear el usuario");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
psql(`update "User" set "onboardedAt"=now() where email='${email}'`);

const mk = async (colorScheme: "light" | "dark", init?: () => void) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  // Cuenta contextos WebGL creados y perdidos, y las violaciones de la CSP
  await c.addInitScript(() => {
    const w = window as unknown as { __gl: WebGL2RenderingContext[]; __csp: string[] };
    w.__gl = [];
    w.__csp = [];
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
      const ctx = (get as (...x: unknown[]) => unknown).apply(this, a);
      if (String(a[0]).startsWith("webgl") && ctx && !w.__gl.includes(ctx as WebGL2RenderingContext)) w.__gl.push(ctx as WebGL2RenderingContext);
      return ctx;
    } as typeof get;
    document.addEventListener("securitypolicyviolation", (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  if (init) await c.addInitScript(init);
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "networkidle" });
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const live = (p: Page) => p.evaluate(() => (window as unknown as { __gl: WebGL2RenderingContext[] }).__gl.filter((g) => !g.isContextLost()).length);
const check = async (page: Page, where: string) => {
  errors.push(...(await a11y(page, where, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal: ${where}`);
  const small = await smallTargets(page);
  need(!small.length, `controles < 44 px, ${where}: ${small.join(", ")}`);
  const csp = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
  need(!csp.length, `CSP, ${where}: ${csp.join(" | ")}`);
};
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/figura-${n}.png`, fullPage: !n.startsWith("ampliada") });

// 1 · El fichero: sin sesión, comprimido y con caché larga
for (const f of readdirSync("public/figure")) {
  const r = await fetch(`${B}/figure/${f}`, { redirect: "manual", headers: { "accept-encoding": "gzip" } });
  need(r.status === 200, `/figure/${f} sin sesión: ${r.status}`);
  need(r.headers.get("content-encoding") === "gzip", `/figure/${f} no viaja comprimido`);
  need(/immutable/.test(r.headers.get("cache-control") ?? ""), `/figure/${f} sin caché larga: ${r.headers.get("cache-control")}`);
  need(new TextDecoder().decode((await r.arrayBuffer()).slice(0, 4)) === "glTF", `/figure/${f} no es un GLB`);
}
log("el GLB sale sin sesión, con gzip y caché larga");

const exId = psql(`select id from "Exercise" where "userId" is null and name='Sentadilla trasera'`);
const url = `${B}/training/exercises/${exId}`;
const p = await mk("light");
await p.goto(url, { waitUntil: "networkidle" });
const fig = p.getByTestId("body-figure").first();
const ready = (q: Page = p) => q.locator('[data-testid="body-figure"][data-status="ready"]').first().waitFor({ timeout: 30_000 });
await ready();
const box = async (q: Page = p) => (await q.getByTestId("figure-canvas").first().boundingBox())!;
/** Punto del cuerpo en fracciones del lienzo. */
const tap = async (fx: number, fy: number, q: Page = p) => {
  const b = await box(q);
  await q.touchscreen.tap(b.x + b.width * fx, b.y + b.height * fy);
};
const name = (q: Page = p) => q.getByTestId("figure-name").first().innerText();
const frames = (q: Page = p) => q.locator("canvas").first().evaluate((c) => Number((c as HTMLCanvasElement).dataset.frames));

// 2 · Girar y nombrar
await p.getByTestId("figure-canvas").scrollIntoViewIfNeeded();
await tap(0.58, 0.255);
need(/Pectoral mayor/.test(await name()), `tocar el pecho: «${await name()}»`);
await p.waitForTimeout(150);
await shot(p, "claro");
await fig.getByRole("button", { name: "Detrás" }).click();
await p.waitForTimeout(600);
await tap(0.5, 0.25);
need(/Trapecio|Vértebras/.test(await name()), `tocar la espalda: «${await name()}»`);
await tap(0.03, 0.5);
need(/Gira con el dedo/.test(await name()), "tocar fuera no quita la selección");
const before = await frames();
const b0 = await box();
await p.mouse.move(b0.x + 60, b0.y + 200);
await p.mouse.down();
await p.mouse.move(b0.x + 260, b0.y + 204, { steps: 8 });
await p.mouse.up();
await p.waitForTimeout(200);
need((await frames()) > before, "arrastrar no gira la figura");
need(/Gira con el dedo/.test(await name()), "arrastrar cuenta como toque");
log("gira con el dedo, tres vistas y nombre del músculo tocado");

// 3 · En reposo no dibuja
const rest = await frames();
await p.waitForTimeout(1200);
need((await frames()) === rest, `dibuja en reposo: ${rest} → ${await frames()}`);
need((await live(p)) === 1, `contextos WebGL vivos: ${await live(p)}`);
await fig.getByText("Más opciones de la figura").click();
await fig.getByLabel("Señalar un grupo en la figura").selectOption("glutes");
need(/^Glúteos: Glúteo mayor/.test(await name()), `grupo desde la lista: «${await name()}»`);
await check(p, "ficha");
log("en reposo no dibuja y hay un solo contexto");

// 5 · Mujer, guardado
await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/settings/prefs") && r.request().method() === "PATCH"), fig.getByRole("button", { name: "Mujer" }).click()]);
await p.locator('[data-testid="figure-canvas"][data-body="female"]').waitFor();
await p.reload({ waitUntil: "networkidle" });
await ready();
need((await p.getByTestId("figure-canvas").first().getAttribute("data-body")) === "female", "el cuerpo elegido no se guarda");
log("hombre o mujer queda guardado");

// 4 · Ampliada: modelo completo, el mismo contexto
await p.getByRole("button", { name: "Ampliar" }).click();
const dialog = p.getByRole("dialog");
await dialog.locator('[data-testid="body-figure"][data-status="ready"]').waitFor({ timeout: 30_000 });
need((await dialog.getByTestId("figure-canvas").getAttribute("data-model")) === "full", "ampliada no usa el modelo completo");
need((await live(p)) === 1, `ampliada: ${await live(p)} contextos vivos`);
await dialog.getByRole("button", { name: "Acercar" }).click();
await p.waitForTimeout(400);
await shot(p, "ampliada");
await check(p, "ampliada");
await dialog.getByRole("button", { name: "Cerrar" }).click();
await ready();
need((await live(p)) === 1, `al cerrar: ${await live(p)} contextos vivos`);
log("ampliar usa el modelo completo sin abrir otro contexto");

// 7 · Copia en el móvil: con el service worker activo, la figura queda guardada
const cached = await p.evaluate(async () => {
  await navigator.serviceWorker.ready;
  const url = performance.getEntriesByType("resource").map((e) => e.name).find((n) => /\/figure\/female-lite/.test(n))!;
  await fetch(url);
  for (let i = 0; i < 20; i++) {
    if (await caches.match(url)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
});
need(cached, "la figura no queda guardada para verla sin red");

// 6 · Al salir de la página se libera
await p.getByRole("link", { name: "← Biblioteca" }).click();
await p.waitForURL(/\/training\/exercises$/);
await p.waitForTimeout(600);
need((await live(p)) === 0, `al salir quedan ${await live(p)} contextos vivos`);
log("copia guardada, y al salir se libera el contexto");

// 9 · Oscuro
const d = await mk("dark");
await d.goto(url, { waitUntil: "networkidle" });
await ready(d);
await d.waitForTimeout(200);
await shot(d, "oscuro");
await check(d, "ficha, oscuro");

// 8 · Sin WebGL: silueta con los mismos músculos pintados
const n = await mk("light", () => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
    return String(a[0]).startsWith("webgl") ? null : (get as (...x: unknown[]) => unknown).apply(this, a);
  } as typeof get;
});
await n.goto(url, { waitUntil: "networkidle" });
await n.locator('[data-testid="body-figure"][data-status="failed"]').waitFor();
need((await n.getByTestId("body-figure").getByRole("img").locator('[data-muscle="QUADS"]').getAttribute("style"))?.includes("214") === true, "sin WebGL, la silueta no pinta el cuádriceps");
await n.getByText("No se ha podido abrir la figura 3D.").waitFor();
await shot(n, "sin-webgl");
await check(n, "sin WebGL");
log("sin WebGL queda la silueta");

await browser.close();
if (errors.length) {
  console.error("✘ " + errors.join("\n✘ "));
  process.exit(1);
}
console.log("E2E figura OK");
