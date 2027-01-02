// E2E de v3.29 F4 (catálogo de ejercicios) a 390 px:
// 1) los de siempre conservan nombre e id y ganan instrucciones · 2) uno nuevo: equipo, dificultad, alias, músculos del catálogo
// en la figura y crédito · 3) músculo sin grupo (aductores): se ve y no se suma a otro · 4) «Acerca de» cita a MoveKit
// · 5) registrar y guardar uno del catálogo · 6) axe, 44 px y sin desbordes, claro y oscuro.
//   BASE_URL=http://localhost:3000 npm run e2e:catalogo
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
let ip = 120;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("cat");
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
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/catalogo-${n}.png`, fullPage: true });

const ready = (q: Page) => q.locator('[data-testid="body-figure"][data-status="ready"]').first().waitFor({ timeout: 30_000 });
const text = (q: Page) => q.locator("main").innerText().then((t) => t.replace(/\s+/g, " "));
const id = (name: string) => psql(`select id from "Exercise" where "userId" is null and name='${name}'`);

// 1 · Los de siempre
const p = await mk(me);
need(psql(`select count(*) from "Exercise" where "userId" is null and name in ('Press banca','Press de banca con barra')`) === "1", "«Press banca» está duplicado");
await p.goto(`${B}/training/exercises/${id("Press banca")}`, { waitUntil: "networkidle" });
need(/Press banca .*Equipo Barra, Banco .*Dificultad .*También Press de banca con barra, .* 1\. /.test(await text(p)), `ficha de Press banca: «${(await text(p)).slice(0, 300)}»`);
// 2 · Uno nuevo
await p.goto(`${B}/training/exercises/${id("Jalón al pecho")}`, { waitUntil: "networkidle" });
await ready(p);
need(/Principales Dorsales/.test(await text(p)) && /© MoveKit, CC BY 4\.0/.test(await text(p)), `ficha del jalón: «${(await text(p)).slice(0, 300)}»`);
await shot(p, "ficha");
await check(p, "ficha del catálogo");
log("los de siempre no se duplican y ganan instrucciones; los nuevos llevan equipo, músculos y crédito");
// 3 · Aductores
const d = await mk(me, "dark");
await d.goto(`${B}/training/exercises/${id("Plancha Copenhague")}`, { waitUntil: "networkidle" });
await ready(d);
need(/Principales Aductores/.test(await text(d)) && !/Sin grupo muscular/.test(await text(d)), "los aductores no se ven en la figura");
await d.waitForTimeout(200);
await shot(d, "aductores-oscuro");
await check(d, "ficha, oscuro");
// 4 · Crédito
await d.goto(`${B}/about`, { waitUntil: "networkidle" });
await d.getByRole("link", { name: "MoveKit" }).waitFor();
log("músculos sin grupo a la vista y crédito en «Acerca de»");
// 5 · Registrar
await p.goto(`${B}/training/new?type=STRENGTH`, { waitUntil: "networkidle" });
await p.fill("#title", `Catálogo ${stamp}`);
await p.getByLabel("Buscar ejercicio").fill("hip thrust en máquina");
await p.getByRole("button", { name: "Hip thrust en máquina", exact: true }).first().click();
const block = p.getByRole("region", { name: "Hip thrust en máquina", exact: true });
await block.getByRole("button", { name: "Repetir serie" }).click();
for (const n of [1, 2]) await block.getByRole("textbox", { name: `Peso serie ${n}`, exact: true }).fill("80");
need((await block.getByTestId("plates-line").count()) === 0, "en máquina salen discos");
await p.getByRole("button", { name: "Guardar sesión" }).click();
await p.waitForURL(/\/training(\/(?!new)|$|\?)/);
need(psql(`select count(*) from "StrengthSet" s join "Exercise" e on e.id=s."exerciseId" join "StrengthSession" t on t.id=s."strengthSessionId" join "TrainingSession" x on x.id=t."sessionId" join "User" u on u.id=x."userId" where u.email='${me.email}' and e.name='Hip thrust en máquina'`) === "2", "no se guardan las series de un ejercicio del catálogo");
log("se registra y se guarda un ejercicio del catálogo");

await browser.close();
if (errors.length) {
  console.error("✘ " + errors.join("\n✘ "));
  process.exit(1);
}
console.log("E2E catálogo OK");
