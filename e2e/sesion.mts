// v3.10 AT13b · El proxy ya no consulta la base de datos (solo la firma del token); la revocación la comprueban el
// layout de (app), las páginas y las API. Esta suite prueba que eso no abre nada:
//  1. Sin cookie: una página privada lleva a /login con `callbackUrl`.
//  2. Con sesión: /login, /register y /reset redirigen a «Hoy».
//  3. «Cerrar sesión en todos los dispositivos» desde otro dispositivo: con el token viejo (bien firmado), una página
//     privada termina en /login sin bucle y sin mostrar datos, /login se ve (no rebota a «Hoy») y la API da 401.
//  4. Suspender la cuenta (versión de sesión + suspensión, como la administración): mismo resultado.
//  5. Volver a entrar funciona.
//  6. El prefetch de los enlaces de /training sigue funcionando (peticiones RSC 200, sin redirección a /login).
//   BASE_URL=http://localhost:3000 npm run e2e:sesion
import { execFileSync } from "node:child_process";

import { type BrowserContext, chromium, type Page } from "playwright-core";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*$/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-qAt", "-c", sql], { encoding: "utf8" });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 60;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const ctxOpts = () => ({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
const login = async (c: BrowserContext, u: { email: string; pw: string }): Promise<Page> => {
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
/** Navega y cuenta las redirecciones del documento (un bucle /login ↔ / daría muchas o un error). */
const go = async (p: Page, path: string) => {
  let redirects = 0;
  const onRes = (r: { request: () => { isNavigationRequest: () => boolean }; status: () => number }) => {
    if (r.request().isNavigationRequest() && r.status() >= 300 && r.status() < 400) redirects++;
  };
  p.on("response", onRes);
  const res = await p.goto(B + path, { waitUntil: "load" }).catch((e: Error) => (errors.push(`${path}: ${e.message.split("\n")[0]}`), null));
  await p.waitForLoadState("networkidle").catch(() => undefined);
  p.off("response", onRes);
  return { status: res?.status() ?? 0, redirects, path: new URL(p.url()).pathname };
};
/** Con un token revocado: página privada → /login sin bucle ni datos; /login visible; API 401. */
const expectRevoked = async (p: Page, what: string, secret: string) => {
  const r = await go(p, "/training");
  need(r.path === "/login", `${what}: /training no termina en /login (${r.path})`);
  need(r.redirects <= 3, `${what}: demasiadas redirecciones (${r.redirects}): ¿bucle?`);
  need(!(await p.content()).includes(secret), `${what}: se ve un dato de la cuenta tras revocar`);
  need((await p.locator("#email").count()) > 0, `${what}: no se ve el formulario de acceso`);
  const l = await go(p, "/login");
  need(l.path === "/login" && l.status === 200, `${what}: /login no se ve con el token revocado (${l.path}, ${l.status})`);
  const api = await p.request.get(B + "/api/training/sessions");
  need(api.status() === 401, `${what}: la API responde ${api.status()} con el token revocado`);
};

const u = mkUser("sesion");
const SECRET = `Sesión sintética ${stamp}`;

// 1 · Sin cookie
{
  const c = await browser.newContext(ctxOpts());
  const p = await c.newPage();
  const r = await go(p, "/training");
  need(r.path === "/login" && new URL(p.url()).searchParams.get("callbackUrl") === "/training", `sin sesión: /training → ${p.url()}`);
  await c.close();
  log("sin sesión: a /login con callbackUrl");
}

// 2 · Con sesión, las páginas de acceso redirigen a «Hoy»
const ctxA = await browser.newContext(ctxOpts());
const a = await login(ctxA, u);
const created = await a.request.post(B + "/api/training/sessions", {
  data: { date: new Date().toISOString().slice(0, 10), status: "COMPLETED", type: "TECHNICAL", discipline: "THROWS", title: SECRET, durationSec: 1800, sessionRpe: 5, tags: [], technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: [] } },
});
need(created.ok(), `no se pudo crear la sesión sintética (${created.status()} ${(await created.text()).slice(0, 160)})`);
for (const path of ["/login", "/register", "/reset"]) {
  const r = await go(a, path);
  need(r.path === "/", `con sesión, ${path} no redirige a «Hoy» (${r.path})`);
}
log("con sesión: /login, /register y /reset → «Hoy»");

// 6 · Prefetch con sesión válida: las peticiones RSC responden sin redirigir a /login
{
  const rsc: { status: number; url: string }[] = [];
  a.on("response", (r) => {
    if (r.request().headers()["next-router-prefetch"]) rsc.push({ status: r.status(), url: r.url() });
  });
  await go(a, "/training");
  await a.waitForTimeout(500);
  need(rsc.length > 0, "prefetch: /training no pide ningún enlace en segundo plano");
  need(rsc.every((x) => x.status === 200 && !/\/login/.test(x.url)), `prefetch: respuestas no válidas ${JSON.stringify(rsc.filter((x) => x.status !== 200).slice(0, 3))}`);
  const page = await go(a, "/training");
  need(page.path === "/training" && (await a.content()).includes(SECRET), "con sesión: /training no muestra la sesión sintética");
  log(`prefetch con sesión: ${rsc.length} peticiones 200`);
}

// 3 · «Cerrar sesión en todos los dispositivos» desde otro dispositivo
const ctxB = await browser.newContext(ctxOpts());
const bPage = await login(ctxB, u);
const del = await bPage.request.delete(B + "/api/account/sessions");
need(del.ok(), `cerrar todas las sesiones → ${del.status()}`);
await expectRevoked(a, "tras cerrar todas las sesiones", SECRET);
log("token revocado (cerrar todas las sesiones): /login sin bucle, sin datos, API 401");

// 5 · Volver a entrar
await ctxA.clearCookies();
const a2 = await login(ctxA, u);
const back = await go(a2, "/training");
need(back.path === "/training" && (await a2.content()).includes(SECRET), "tras volver a entrar no se ve /training");
log("volver a entrar funciona");

// 4 · Suspensión (lo que hace la administración: versión de sesión + suspendida)
psql(`UPDATE "User" SET "suspendedAt" = now(), "sessionVersion" = "sessionVersion" + 1 WHERE email = '${u.email}'`);
await expectRevoked(a2, "cuenta suspendida", SECRET);
psql(`UPDATE "User" SET "suspendedAt" = NULL WHERE email = '${u.email}'`);
log("cuenta suspendida: /login sin bucle, sin datos, API 401");

await browser.close();
if (errors.length) {
  console.error("✘ errores:\n" + errors.join("\n"));
  process.exit(1);
}
log("sesión y revocación OK");
