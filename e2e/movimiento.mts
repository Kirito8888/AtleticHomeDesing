// E2E de v3.29 F7 (movimiento de la figura) a 390 px: 1) el botón solo sale en el ejercicio que es ese mismo movimiento, y no
// baja nada hasta pulsarlo · 2) se mueve, y al parar vuelve a no dibujar · 3) fuera de la vista se detiene · 4) cambiar de cuerpo
// y ampliar lo mantienen con un solo contexto · 5) si no se puede bajar, lo dice y la figura sigue · 6) con movimiento reducido
// tampoco empieza solo · 7) axe, 44 px, sin desbordes y sin avisos de la CSP, claro y oscuro.
//   BASE_URL=http://localhost:3000 npm run e2e:movimiento
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { MOTION_BY_KEY } from "../src/lib/figure/motions";
import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--enable-unsafe-swiftshader"] });
const stamp = Date.now();
let ip = 20;
const email = `movimiento${stamp}@e2e.test`;
const pw = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `Movimiento ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" }).match(/Contraseña: (\S+)/)?.[1];
if (!pw) throw new Error("no se pudo crear el usuario");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
psql(`update "User" set "onboardedAt"=now() where email='${email}'`);
const exercise = (key: string) => `${B}/training/exercises/${psql(`select id from "Exercise" where "userId" is null and "catalogKey"='${key}'`)}`;

const mk = async (opts: { colorScheme: "light" | "dark"; reducedMotion?: "reduce" }) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-ES", hasTouch: true, isMobile: true, serviceWorkers: "block", extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` }, ...opts });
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
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "networkidle" });
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const ready = (p: Page) => p.locator('[data-testid="body-figure"][data-status="ready"]').first().waitFor({ timeout: 30_000 });
const canvas = (p: Page) => p.locator("canvas").first();
const frames = (p: Page) => canvas(p).evaluate((c) => Number((c as HTMLCanvasElement).dataset.frames));
const drawn = async (p: Page, ms: number) => {
  const a = await frames(p);
  await p.waitForTimeout(ms);
  return (await frames(p)) - a;
};
const moving = (p: Page, id: string) => p.locator(`canvas[data-motion="${id}"]`).waitFor({ timeout: 15_000 });
const play = (p: Page) => p.getByRole("button", { name: "Ver el movimiento" });
const stop = (p: Page) => p.getByRole("button", { name: "Parar el movimiento" });
const shot = (p: Page, n: string) => p.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/movimiento-${n}.png` });
const check = async (p: Page, where: string) => {
  errors.push(...(await a11y(p, where, WCAG22)));
  need(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal: ${where}`);
  const small = await smallTargets(p);
  need(!small.length, `controles < 44 px, ${where}: ${small.join(", ")}`);
  const w = await p.evaluate(() => ({ csp: (window as unknown as { __csp: string[] }).__csp, gl: (window as unknown as { __gl: WebGL2RenderingContext[] }).__gl.filter((g) => !g.isContextLost()).length }));
  need(!w.csp.length, `CSP, ${where}: ${w.csp.join(" | ")}`);
  need(w.gl === 1, `${where}: ${w.gl} contextos WebGL vivos`);
};

// 1 · Solo donde toca
const p = await mk({ colorScheme: "light" });
const fetched: string[] = [];
p.on("request", (r) => r.url().includes("-move-") && fetched.push(r.url()));
await p.goto(`${B}/training/exercises/${psql(`select id from "Exercise" where "userId" is null and name='Sentadilla trasera'`)}`, { waitUntil: "networkidle" });
await ready(p);
need((await play(p).count()) === 0, "la sentadilla trasera ofrece el movimiento sin barra");
await p.goto(exercise("mk:198"), { waitUntil: "networkidle" });
await ready(p);
await play(p).waitFor();
await p.waitForTimeout(300);
need(!fetched.length && (await drawn(p, 600)) === 0, "el movimiento se baja o empieza sin pulsar");

// 2 · Se mueve y se para
await play(p).click();
await moving(p, "push_up");
need((await drawn(p, 1000)) >= 3, "no se mueve");
await p.getByTestId("figure-canvas").scrollIntoViewIfNeeded();
await check(p, "en marcha");

// 3 · Fuera de la vista no gasta
await p.evaluate(() => {
  const el = document.querySelector<HTMLElement>('[data-testid="body-figure"]')!;
  el.style.marginTop = "2000px";
  window.scrollTo(0, 0);
});
await p.waitForTimeout(300);
need((await drawn(p, 800)) === 0, "sigue dibujando fuera de la vista");
await p.evaluate(() => (document.querySelector<HTMLElement>('[data-testid="body-figure"]')!.style.marginTop = ""));
await p.getByTestId("figure-canvas").scrollIntoViewIfNeeded();
await p.waitForTimeout(300);
need((await drawn(p, 800)) >= 2, "al volver a la vista no sigue");
await stop(p).click();
await p.waitForTimeout(300);
need((await drawn(p, 800)) === 0, "parado, sigue dibujando");
need((await p.locator("canvas[data-motion]").count()) === 0, "parado, sigue el movimiento");
log("botón solo donde toca; se mueve, se para y fuera de la vista no gasta");

// Todos los movimientos, mirados uno a uno
for (const [key, id] of Object.entries(MOTION_BY_KEY)) {
  await p.goto(exercise(key), { waitUntil: "networkidle" });
  await ready(p);
  await play(p).click();
  await moving(p, id);
  await p.getByTestId("figure-canvas").scrollIntoViewIfNeeded();
  await p.waitForTimeout(1300);
  await shot(p, id);
}
log("los seis movimientos se reproducen");

// 4 · Cuerpo y ampliada, sin perder el movimiento
await p.getByText("Más opciones de la figura").click();
await p.getByRole("button", { name: "Mujer" }).click();
await p.waitForResponse((r) => r.url().includes("/figure/female-move-"));
await moving(p, "crunch");
await p.getByRole("button", { name: "Ampliar" }).click();
const dialog = p.getByRole("dialog");
await dialog.locator('[data-testid="body-figure"][data-status="ready"]').waitFor({ timeout: 30_000 });
await dialog.locator('canvas[data-motion="crunch"]').waitFor({ timeout: 15_000 });
await shot(p, "ampliada");
await check(p, "ampliada");
await dialog.getByRole("button", { name: "Parar el movimiento" }).click();
await dialog.getByRole("button", { name: "Cerrar" }).click();
await ready(p);
await play(p).waitFor();
log("sigue al cambiar de cuerpo y al ampliar, con un solo contexto");

// 5 · Sin poder bajarlo
await p.route("**/figure/*-move-*", (r) => r.abort());
await play(p).click();
await p.getByText("No se ha podido cargar el movimiento.").waitFor();
await play(p).waitFor();
need((await p.locator('[data-testid="body-figure"][data-status="ready"]').count()) === 1, "sin el movimiento, la figura se cae");
log("si no se puede bajar, lo dice y la figura sigue");

// 6 y 7 · Movimiento reducido y oscuro
const d = await mk({ colorScheme: "dark", reducedMotion: "reduce" });
await d.goto(exercise("mk:56"), { waitUntil: "networkidle" });
await ready(d);
need((await drawn(d, 600)) === 0, "con movimiento reducido se mueve solo");
await play(d).click();
await moving(d, "squat");
await d.getByTestId("figure-canvas").scrollIntoViewIfNeeded();
await d.waitForTimeout(1300);
await shot(d, "oscuro");
await check(d, "oscuro");
log("con movimiento reducido solo se mueve si se pide");

await browser.close();
if (errors.length) {
  console.error("✘ " + errors.join("\n✘ "));
  process.exit(1);
}
console.log("E2E movimiento OK");
