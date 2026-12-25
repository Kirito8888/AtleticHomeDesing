// E2E del bloque «respuesta inmediata, errores en español y uso sin red» en un móvil de 390 px (necesita build de producción y DATABASE_URL).
//   BASE_URL=http://localhost:3000 npm run e2e:v25d
import { execFileSync } from "node:child_process";

import { chromium } from "playwright-core";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.175" } });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
const noOverflow = async (where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};
const minH = async (loc: ReturnType<typeof page.locator>, what: string) => {
  const h = (await loc.boundingBox())?.height ?? 0;
  if (h < 44) errors.push(`${what} mide ${h}px (< 44)`);
};

const email = `v25d${Date.now()}@test.dev`;
const out1 = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "Amiga", "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
const pw = out1.match(/Contraseña: (\S+)/)?.[1];
if (!pw) throw new Error("no se pudo crear la cuenta");
await page.goto(B + "/login");
await page.fill("#email", email);
await page.fill("#password", pw);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);

// 1 · Esqueleto al instante: la petición RSC de la sección tarda 2 s y aun así se ve algo en < 400 ms.
await page.route("**/*", async (route) => {
  const r = route.request();
  if (r.headers()["rsc"] === "1" && !r.headers()["next-router-prefetch"] && /\/(training|planning)(\?|$)/.test(r.url())) await new Promise((res) => setTimeout(res, 2000));
  await route.continue();
});
await page.goto(B + "/");
await page.waitForLoadState("networkidle");
for (const [href, name] of [["/training", "Entreno"], ["/planning", "Plan"]] as const) {
  const link = page.locator(`nav[aria-label="Navegación principal"] a[href="${href}"]`).first();
  if (!(await link.count())) continue;
  await link.tap();
  await page.locator('[data-slot="skeleton"]').first().waitFor({ state: "visible", timeout: 400 }).catch(() => errors.push(`${name}: no hay esqueleto en 400 ms`));
  await noOverflow(`esqueleto ${name}`);
  await page.waitForURL(`**${href}`);
  await page.locator('[data-slot="skeleton"]').first().waitFor({ state: "detached", timeout: 8000 }).catch(() => errors.push(`${name}: el esqueleto no desaparece`));
  log(`esqueleto inmediato en ${name}`);
}
await page.unrouteAll({ behavior: "ignoreErrors" });

// 2 · Ruta inexistente en español
await page.goto(B + "/esta-ruta-no-existe");
await page.getByRole("heading", { name: "Página no encontrada" }).waitFor();
if (await page.getByText(/could not be found|404/i).count()) errors.push("404 con texto en inglés");
await minH(page.getByRole("link", { name: "Ir al inicio" }), "«Ir al inicio»");
await noOverflow("404");
errors.push(...(await a11y(page, "404")));
log("404 en español");

// 2b · Los detalles inexistentes siguen devolviendo 404 real (un loading.tsx encima lo dejaría en 200)
for (const p of ["/clubs/inexistente", "/training/inexistente"]) {
  const r = await page.request.get(B + p);
  if (r.status() !== 404) errors.push(`${p} → ${r.status()} (se esperaba 404)`);
}
log("detalles inexistentes: 404");

// 3 · La caché del service worker no guarda salud ni finanzas
await page.goto(B + "/");
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
for (const p of ["/recovery/health", "/finance", "/recovery", "/training/diary", "/training/new"]) {
  await page.goto(B + p);
  await page.waitForLoadState("networkidle");
}
await page.waitForTimeout(800);
const cached = await page.evaluate(async () => {
  const urls: string[] = [];
  for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) urls.push(new URL(r.url).pathname);
  return urls;
});
for (const p of ["/recovery/health", "/finance", "/recovery", "/training/diary", "/training/new", "/"]) if (cached.includes(p)) errors.push(`el SW ha guardado ${p}`);
if (!cached.includes("/offline")) errors.push("el SW no tiene /offline");
log("caché del SW sin páginas privadas:", cached.join(", "));

// 4 · Sin red: aviso y reintento
await ctx.setOffline(true);
await page.waitForSelector("text=Sin conexión", { timeout: 5000 }).catch(() => errors.push("sin banner «Sin conexión»"));
await page.getByRole("button", { name: "Más secciones" }).tap();
await page.locator('a[href="/nutrition"]:visible').first().tap();
// Botón en la pantalla de error de la ruta; enlace en /offline (funciona sin JavaScript)
const retry = page.getByRole("button", { name: "Reintentar" }).or(page.getByRole("link", { name: "Reintentar" })).first();
await retry.waitFor({ timeout: 10000 }).catch(() => errors.push("sin red: no sale «Reintentar»"));
if (!(await page.getByText("Sin conexión").count())) errors.push("sin red: no sale «Sin conexión»");
if (await page.getByText(/This page|Application error|Something went wrong/i).count()) errors.push("sin red: error en inglés");
if (await retry.count()) await minH(retry, "«Reintentar»");
await noOverflow("sin red");
log("sin red: aviso y reintento");
// /offline servida por el SW en otra página de la misma sesión: «Reintentar» navega de verdad también sin red y, al volver, se recupera
const p2 = await ctx.newPage();
await p2.goto(B + "/nutrition").catch(() => undefined);
const offLink = p2.getByRole("link", { name: "Reintentar" });
await offLink.waitFor({ timeout: 8000 }).catch(() => errors.push("/offline: no sale «Reintentar»"));
const again = p2.waitForEvent("framenavigated", { timeout: 5000 }).then(() => true, () => false);
await offLink.tap().catch(() => undefined);
if (!(await again)) errors.push("/offline: «Reintentar» no hace nada sin red");
await ctx.setOffline(false);
// El SW puede seguir sirviendo /offline unos instantes: se espera a que la red responda de verdad antes de reintentar
await page.waitForFunction(() => navigator.onLine, null, { timeout: 5000 });
await page.waitForFunction(async () => (await fetch("/api/health", { cache: "no-store" }).catch(() => null))?.ok === true, null, { timeout: 10000, polling: 250 });
await page.waitForTimeout(500);
const back = page.waitForEvent("framenavigated", { timeout: 10000 }).catch(() => errors.push("«Reintentar» no recarga"));
await retry.tap().catch(() => undefined);
await back;
await page.waitForLoadState("load");
await page.waitForFunction(() => !document.body.innerText.includes("Reintentar"), null, { timeout: 15000 }).catch(async () => {
  // Diagnóstico (AT14): ¿sigue en /offline, es la pantalla de error de la ruta (también dice «Reintentar») o es otra cosa?
  const text = (await page.evaluate(() => document.body.innerText).catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
  errors.push(`al volver la red «Reintentar» no recupera la página (url ${new URL(page.url()).pathname} · texto: ${text})`);
});

await p2.waitForLoadState("load").catch(() => undefined);
if (await offLink.count()) await offLink.tap().catch(() => undefined);
await offLink.waitFor({ state: "detached", timeout: 15000 }).catch(() => errors.push("/offline: no se recupera al volver la red"));
await p2.close();

// 5 · v3.0 S (V3-S06): TTL de 24 h y purga ante 401 en las copias privadas del SW
const privateCopies = () =>
  page.evaluate(async () => {
    const out: string[] = [];
    for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) if (new URL(r.url).pathname !== "/offline") out.push(new URL(r.url).pathname);
    return out;
  });
const madridDay = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const sess = (await (await page.request.post(B + "/api/training/sessions", { data: { date: madridDay, type: "STRENGTH", status: "PLANNED", title: "Copia con caducidad", strength: { sets: [] } } })).json()) as { id: string };
const sessPath = `/training/${sess.id}`;
await page.goto(B + sessPath);
await page.waitForLoadState("networkidle");
await page.waitForFunction(async (p) => Boolean(await caches.match(p)), sessPath, { timeout: 10000 }).catch(() => errors.push("la sesión no se guardó en la caché"));
const stampOk = await page.evaluate(async (p) => Number((await caches.match(p))?.headers.get("x-atlenza-cached-at")) > 0, sessPath);
if (!stampOk) errors.push("la copia no lleva sello de caducidad");
log("copia privada con sello");

// 5a · TTL: copia de hace 25 h + sin red → /offline y la copia desaparece
await page.evaluate(async (p) => {
  const cache = await caches.open("lifeos-v4-pages");
  const res = (await cache.match(p))!;
  const headers = new Headers(res.headers);
  headers.set("x-atlenza-cached-at", String(Date.now() - 25 * 3600 * 1000));
  await cache.put(p, new Response(await res.text(), { status: 200, headers }));
}, sessPath);
await ctx.setOffline(true);
await page.goto(B + sessPath).catch(() => undefined);
await page.waitForSelector("text=Sin conexión", { timeout: 8000 }).catch(() => errors.push("copia caducada: no sale /offline"));
await ctx.setOffline(false);
await page.waitForFunction(async () => (await fetch("/api/health", { cache: "no-store" }).catch(() => null))?.ok === true, null, { timeout: 10000, polling: 250 });
if ((await privateCopies()).includes(sessPath)) errors.push("la copia caducada sigue en la caché");
log("TTL: copia de 25 h no legible");

// 5b · 401: copia fresca, sesión caducada (sin cookies) y una acción que usa api() → sin copias privadas, sin pasar por /login
await page.goto(B + sessPath);
await page.waitForLoadState("networkidle");
await page.waitForFunction(async (p) => Boolean(await caches.match(p)), sessPath, { timeout: 10000 }).catch(() => errors.push("5b: sin copia fresca"));
await ctx.clearCookies();
await page.getByRole("button", { name: "Borrar" }).first().click();
await page.getByRole("button", { name: "Borrar", exact: true }).last().click().catch(() => undefined);
await page.waitForFunction(async () => {
  let n = 0;
  for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (new URL(r.url).pathname !== "/offline") n++;
  return n === 0;
}, null, { timeout: 8000 }).catch(() => errors.push("401: quedan copias privadas en la caché"));
if (new URL(page.url()).pathname.startsWith("/login")) errors.push("401: la purga la ha hecho /login, no la detección del 401");
log("401: copias privadas purgadas");

// 5c · aviso «dispositivo compartido» en Privacidad
await page.goto(B + "/login");
await page.fill("#email", email);
await page.fill("#password", pw);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);
await page.goto(B + "/settings/privacy");
await page.waitForLoadState("networkidle");
const notice = page.getByTestId("shared-device-notice");
if (!(await notice.isVisible())) errors.push("falta el aviso de dispositivo compartido");
else if (!/24 horas/.test(await notice.innerText())) errors.push("el aviso no menciona las 24 horas");
await noOverflow("privacidad");
errors.push(...(await a11y(page, "privacidad")));
log("aviso de dispositivo compartido");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK v25d");
