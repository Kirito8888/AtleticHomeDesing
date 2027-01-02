// E2E v3.26 · Clubes a 390 px: tablón sin respuestas, evento semanal con aforo y lista de espera, pasar lista con
// porcentaje y coche compartido entre mayores de edad con puntos de encuentro de una lista cerrada.
//   BASE_URL=http://localhost:3000 npm run e2e:clubes
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

import { chromium, type Page } from "playwright-core";

import { a11y, hScroll, setLargeHc, smallTargets, WCAG22 } from "./a11y.mjs";

const out = process.env.SHOTS_DIR ?? "e2e/screenshots";
mkdirSync(out, { recursive: true });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const fail = (m: string) => errors.push(m);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ipSeq = 100;
const newPage = async () => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ipSeq++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => fail(`pageerror ${p.url()}: ${e.message}`));
  p.on("console", (m) => {
    if (m.type() === "error" && !/40[0134]|409|422/.test(m.text())) fail(`console ${p.url()}: ${m.text()}`);
  });
  p.on("response", (r) => {
    if (r.url().includes("/api/") && r.status() >= 500) fail(`HTTP ${r.status()} ${r.url()}`);
  });
  return p;
};
const go = async (p: Page, u: string) => {
  await p.goto(B + u, { waitUntil: "load" });
  await p.waitForTimeout(300);
};
const user = (...a: string[]) => execFileSync("npm", ["run", "-s", "user", "--", ...a], { encoding: "utf8" });
const newUser = (email: string, name: string, role: string) => {
  const pw = user("create", email, "--name", name, "--role", role, "--accept-terms").match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error(`no se pudo crear ${email}`);
  return pw;
};
const login = async (p: Page, email: string, pw: string) => {
  await go(p, "/login");
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login")), p.click("button[type=submit]")]);
};
const status = (p: Page, url: string, method = "GET", body?: unknown) =>
  p.evaluate(async ([u, m, b]) => (await fetch(u as string, { method: m as string, headers: { "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).status, [url, method, body] as const);

const run = Date.now();
const mail = (k: string) => `c26-${k}-${run}@e2e.test`;
const who = { adm: "COACH", at1: "ATHLETE", at2: "ATHLETE", men: "ATHLETE" } as const;
type K = keyof typeof who;
const pw = {} as Record<K, string>;
const page = {} as Record<K, Page>;
for (const [k, role] of Object.entries(who) as Array<[K, string]>) {
  pw[k] = newUser(mail(k), `Persona ${k}`, role);
  page[k] = await newPage();
  await login(page[k], mail(k), pw[k]);
}
const { adm, at1, at2, men } = page;
const year = new Date().getFullYear();
for (const [p, birthDate] of [[at1, `${year - 25}-01-01`], [at2, `${year - 30}-01-01`], [men, `${year - 15}-01-01`]] as const) {
  const s = await status(p, "/api/profile", "PATCH", { birthDate });
  if (s >= 300) fail(`fecha de nacimiento: ${s}`);
}
const clubId: string = await adm.evaluate(async () => (await (await fetch("/api/clubs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Club 326 E2E" }) })).json()).id);
for (const k of ["at1", "at2", "men"] as const) {
  await status(adm, `/api/clubs/${clubId}/members`, "POST", { email: mail(k), role: "ATHLETE" });
  await go(page[k], "/clubs");
  await page[k].getByRole("button", { name: "Aceptar" }).click();
  await page[k].getByRole("link", { name: /Club 326 E2E/ }).waitFor();
}
const club = `/clubs/${clubId}`;
const check = async (p: Page, where: string) => {
  const bad = await smallTargets(p, "main", { includeInline: true });
  if (bad.length) fail(`${where}: objetivos < 44 px: ${bad.join(", ")}`);
  if (await hScroll(p)) fail(`${where}: scroll horizontal`);
  for (const v of await a11y(p, where, WCAG22)) fail(v);
};
const fold = (p: Page | ReturnType<Page["locator"]>, text: RegExp) => p.locator("summary", { hasText: text }).first().click();
const card = (p: Page) => p.locator("li[data-testid^=event-]", { hasText: "Series en pista" }).first();

// 1. Tablón: publica el staff; la atleta lee y no puede responder
await go(adm, club);
await fold(adm, /Publicar un aviso/);
await adm.getByLabel(/Aviso \(lo ve todo el club/).fill("Mañana entrenamos en la pista cubierta.");
await adm.getByRole("button", { name: "Publicar" }).click();
await adm.locator("#avisos li", { hasText: "pista cubierta" }).waitFor(); // en la lista: el cuadro donde se escribe también tiene el texto
await go(at1, club);
await at1.locator("#avisos").getByText("pista cubierta").waitFor();
if ((await at1.locator("#avisos").locator("textarea, input, button").count()) !== 0) fail("la atleta puede escribir en el tablón");
log("tablón sin respuestas");

// 2. Evento semanal con aforo 1, desde el formulario
const when = `${new Date(Date.now() + 2 * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" })}T19:30`;
await go(adm, club);
await fold(adm, /Crear un evento/);
await adm.getByLabel("Título").fill("Series en pista");
await adm.getByLabel("Fecha y hora (Madrid)").fill(when);
await adm.getByRole("button", { name: /Cada semana y aforo/ }).click();
await adm.getByLabel(/Semanas seguidas/).fill("7");
await adm.getByLabel(/Aforo de atletas/).fill("1");
await adm.getByRole("button", { name: "Crear evento" }).click();
await adm.getByText("Series en pista").first().waitFor();
await go(adm, club);
if ((await adm.locator("li[data-testid^=event-]", { hasText: "Series en pista" }).count()) !== 7) fail("no hay 7 eventos semanales");
await adm.locator("summary", { hasText: "Más adelante (2)" }).waitFor();
log("7 eventos semanales, los últimos plegados");

// 3. Aforo y lista de espera
await go(at1, club);
await card(at1).getByRole("button", { name: "Sí" }).tap();
await card(at1).getByText("Tienes plaza.").waitFor();
await go(at2, club);
await card(at2).getByText(/Completo/).waitFor();
await card(at2).getByRole("button", { name: "Sí" }).tap();
await card(at2).getByText("lista de espera (puesto 1)").waitFor();
if (/Persona at1|Aforo 1|En espera/.test(await at2.locator("#eventos").innerText())) fail("la atleta ve datos ajenos o recuentos");
await check(at2, "atleta en espera");
await card(at1).getByRole("button", { name: "No" }).tap();
await at1.waitForTimeout(600);
await go(at2, club);
await card(at2).getByText("Tienes plaza.").waitFor();
await go(at2, "/notifications");
await at2.getByText(/ya tienes plaza/).first().waitFor();
log("lista de espera: al liberarse, entra y recibe el aviso");

// 4. Coche compartido: adulto ofrece, otro se apunta; la menor no lo ve
await go(at1, club);
await fold(card(at1), /Coche compartido/);
await fold(card(at1), /Ofrecer mi coche/);
if ((await card(at1).locator("input[type=text], textarea").count()) !== 0) fail("el coche admite texto libre");
await card(at1).getByLabel("Punto de encuentro").selectOption("STATION");
await card(at1).getByRole("button", { name: "Guardar coche" }).click();
await card(at1).getByText("Tu coche").waitFor();
await go(at2, club);
await fold(card(at2), /Coche compartido/);
await card(at2).getByRole("button", { name: "Apuntarme" }).click();
await card(at2).getByRole("button", { name: "Bajarme" }).waitFor();
await check(at2, "coche compartido");
await at2.screenshot({ path: `${out}/clubes-coche.png`, fullPage: true });
await go(men, club);
await fold(card(men), /Coche compartido/);
await card(men).getByText(/solo para mayores de edad/).waitFor();
if (/Persona at1|Estación/.test(await men.locator("#eventos").innerText())) fail("la menor ve coches");
log("coche compartido solo entre mayores, sin direcciones");

// 5. Pasar lista en un evento de hoy y ver el porcentaje
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
await status(adm, `/api/clubs/${clubId}/events`, "POST", { title: "Entreno de hoy", startsAt: `${today}T23:59` });
await go(adm, club);
const hoy = adm.locator("li[data-testid^=event-]", { hasText: "Entreno de hoy" });
await fold(hoy, /Pasar lista/);
await hoy.getByRole("group", { name: /Asistencia de Persona at1/ }).getByRole("button", { name: "Vino" }).tap();
await hoy.getByRole("group", { name: /Asistencia de Persona at1/ }).getByRole("button", { name: "Vino", pressed: true }).waitFor();
await hoy.getByRole("group", { name: /Asistencia de Persona at2/ }).getByRole("button", { name: "Faltó" }).tap();
await hoy.locator("summary", { hasText: "Lista: vinieron 1 de 2" }).waitFor();
await check(adm, "staff pasando lista");
await adm.screenshot({ path: `${out}/clubes-lista.png`, fullPage: true });
await fold(adm, /Asistencia \(90 días\)/);
const rates = await adm.locator("#asistencia").innerText();
if (!/at1\s+100 %/.test(rates) || !/at2\s+0 %/.test(rates) || !/men\s+sin datos/.test(rates)) fail(`porcentajes: ${rates}`);
await go(at1, club);
if (!/100 % \(1 de 1\)/.test(await at1.getByTestId("my-attendance").innerText())) fail("la atleta no ve su porcentaje");
if (/Persona at2|Pasar lista/.test(await at1.locator("main").innerText())) fail("la atleta ve la lista");
await check(at1, "atleta con porcentaje");
log("pasar lista y porcentaje propio");

await setLargeHc(adm, true);
await go(adm, club);
await check(adm, "staff (letra 130 + hc)");
await setLargeHc(adm, false);

await browser.close();
if (errors.length) {
  console.error("✘ errores:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("OK clubes");
