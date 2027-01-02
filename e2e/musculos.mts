// E2E de v3.29 F2 (músculos por ejercicio) a 390 px:
// 1) ficha: principales y secundarios con leyenda, lista y figura pintada; tocar dice el papel · 2) sin grupo, se dice
// · 3) registro SIN red y sin la figura guardada: silueta pintada y el formulario sigue vivo · 4) ver un ejercicio suelto
// · 5) al volver la red, la ficha de la sesión junta todos los músculos · 6) axe, 44 px y sin desbordes, claro y oscuro.
//   BASE_URL=http://localhost:3000 npm run e2e:musculos
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--enable-unsafe-swiftshader"] });
const stamp = Date.now();
let ip = 60;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("musc");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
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
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/musculos-${n}.png`, fullPage: true });

const ready = (q: Page) => q.locator('[data-testid="body-figure"][data-status="ready"]').first().waitFor({ timeout: 30_000 });
const worked = (q: Page) => q.getByTestId("worked-muscles").first().innerText().then((t) => t.replace(/\s+/g, " "));
const bench = psql(`select id from "Exercise" where "userId" is null and name='Press banca'`);
const uid = psql(`select id from "User" where email='${me.email}'`);
psql(`insert into "Exercise" (id,"userId",name,pattern,"loadType","bodyweightFactor","updatedAt") select 'musc${stamp}','${uid}','Invento ${stamp}',pattern,'DUMBBELL',0,now() from "Exercise" where id='${bench}'`);

// 1 · Ficha
const p = await mk(me);
await p.goto(`${B}/training/exercises/${bench}`, { waitUntil: "networkidle" });
await ready(p);
need((await worked(p)) === "Principales Pecho Secundarios Hombros, Tríceps", `ficha: «${await worked(p)}»`);
await p.getByTestId("figure-canvas").scrollIntoViewIfNeeded();
const b = (await p.getByTestId("figure-canvas").boundingBox())!;
await p.touchscreen.tap(b.x + b.width * 0.58, b.y + b.height * 0.255);
const said = await p.getByTestId("figure-name").innerText();
need(/Pectoral.* · principal$/.test(said), `tocar el pecho: «${said}»`);
await p.waitForTimeout(150);
await shot(p, "ficha");
await check(p, "ficha");

// 2 · Sin grupo muscular
await p.goto(`${B}/training/exercises/musc${stamp}`, { waitUntil: "networkidle" });
await p.getByText("Sin grupo muscular: pónselo arriba").waitFor();
log("la ficha pinta principales y secundarios, y dice cuándo no hay grupo");

// 3 · Registro sin red: la figura no está guardada y el formulario no puede caerse
const title = `Músculos ${stamp}`;
const r = await mk(me, "dark");
await r.goto(`${B}/training/new?type=STRENGTH`, { waitUntil: "networkidle" });
await r.evaluate(() => caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
await r.context().setOffline(true);
await r.fill("#title", title);
for (const [q, name] of [["press ban", "Press banca"], ["sentadilla tr", "Sentadilla trasera"], ["invento", `Invento ${stamp}`]] as const) {
  await r.getByLabel("Buscar ejercicio").fill(q);
  await r.getByRole("button", { name }).first().click();
}
const box = r.getByTestId("session-muscles");
need(/^Principales Pecho, Cuádriceps Secundarios /.test(await worked(r)), `registro: «${await worked(r)}»`);
await box.getByText(`Sin grupo muscular: Invento ${stamp}`).waitFor();
await box.locator("summary").first().click();
await r.locator('[data-testid="body-figure"][data-status="failed"]').waitFor({ timeout: 30_000 });
need((await box.locator('[data-muscle="CHEST"]').getAttribute("style"))?.includes("214") === true, "sin red, la silueta no pinta el pecho");
await shot(r, "registro-sin-red");
// 4 · Un ejercicio suelto
await box.getByLabel("Qué se pinta").selectOption({ label: "Sentadilla trasera" });
need(!(await box.locator('[data-muscle="CHEST"]').getAttribute("style")), "al elegir la sentadilla sigue pintado el pecho");
for (const name of ["Press banca", "Sentadilla trasera", `Invento ${stamp}`]) {
  const block = r.getByRole("region", { name, exact: true });
  await block.getByRole("button", { name: "Repetir serie" }).click(); // la primera es de calentamiento y no cuenta
  for (const n of [1, 2]) await block.getByRole("textbox", { name: `Peso serie ${n}`, exact: true }).fill("40");
}
need((await r.locator("#title").inputValue()) === title, "el formulario se ha perdido");
await r.getByRole("button", { name: /^Guardar/ }).first().click();
await r.getByText(/sin conexión|Pendiente/i).first().waitFor();
log("sin red y sin la figura guardada, silueta pintada y el registro sigue");

// 5 · Resumen de la sesión
await r.context().setOffline(false);
let sid = "";
for (let i = 0; i < 40 && !sid; i++) {
  sid = psql(`select id from "TrainingSession" where "userId"='${uid}' and title='${title}'`);
  if (!sid) await r.waitForTimeout(500);
}
need(Boolean(sid), "la sesión no se ha guardado al volver la red");
await r.goto(`${B}/training/${sid}`, { waitUntil: "networkidle" });
need(/^Principales Pecho, Cuádriceps Secundarios /.test(await worked(r)), `sesión: «${await worked(r)}»`);
need((await r.locator("canvas").count()) === 0, "la figura se carga sin abrirla");
await r.getByTestId("session-muscles").locator("summary").first().click();
await ready(r);
await r.waitForTimeout(200);
await shot(r, "sesion-oscuro");
await check(r, "sesión, oscuro");
log("la ficha de la sesión junta todos los músculos");

await browser.close();
if (errors.length) {
  console.error("✘ " + errors.join("\n✘ "));
  process.exit(1);
}
console.log("E2E músculos OK");
