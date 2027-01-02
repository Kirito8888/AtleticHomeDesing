// E2E de v3.29 F5 (buscador de ejercicios) a 390 px:
// 1) la página no lleva el catálogo y pesa poco · 2) se busca sin tildes y por alias · 3) filtros: músculo (lista y figura), equipo y
// movimiento · 4) sin red se sigue buscando y registrando · 5) recientes y propios primero · 6) RM y plan con texto libre o elegido
// · 7) Biblioteca · 8) axe, 44 px y sin desbordes, claro y oscuro.
//   BASE_URL=http://localhost:3000 npm run e2e:buscador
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
let ip = 140;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("busca");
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
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/buscador-${n}.png`, fullPage: true });

const sheet = (q: Page) => q.getByRole("dialog");
const count = async (q: Page) => Number((await q.getByTestId("exercise-count").innerText()).match(/\d+/)?.[0] ?? 0);
const waitCount = async (q: Page, ok: (n: number) => boolean) => {
  for (let i = 0; i < 50 && !ok(await count(q)); i++) await q.waitForTimeout(100);
  return count(q);
};

const p = await mk(me);
const userId = psql(`select id from "User" where email='${me.email}'`);
psql(`insert into "Exercise" (id,"userId",name,"primaryMuscle","loadType") values ('busca${stamp}','${userId}','Jalón casero','BACK','BAND')`);

// 1 · El catálogo no viaja en la página
const loaded = p.waitForResponse((r) => r.url().endsWith("/api/training/exercises/catalog"));
const res = await p.goto(`${B}/training/new?type=STRENGTH`, { waitUntil: "networkidle" });
const html = (await res!.body()).length;
need(!(await res!.text()).includes("Jalón al pecho") && html < 180_000, `la página nueva lleva el catálogo o pesa demasiado: ${Math.round(html / 1024)} KB`);
await loaded;
// 2 · Sin tildes y por alias; sin texto, los propios
const box = p.getByLabel("Buscar ejercicio", { exact: true });
await box.focus();
await p.getByRole("button", { name: "Jalón casero", exact: true }).waitFor();
await box.fill("lat pulldown");
await p.getByRole("button", { name: "Jalón al pecho", exact: true }).waitFor();
await box.fill("JALON");
need((await p.getByTestId("exercise-matches").getByRole("listitem").first().innerText()).startsWith("Jalón casero"), "el propio no va primero");
await p.getByTestId("exercise-matches").scrollIntoViewIfNeeded();
await shot(p, "registro");
await check(p, "registro con resultados");
log(`la página pesa ${Math.round(html / 1024)} KB sin el catálogo; se busca sin tildes, por alias y con lo propio primero`);

// 3 · Filtros
await box.fill("");
await p.getByRole("button", { name: "Filtros", exact: true }).click();
const s = sheet(p);
const all = await waitCount(p, (n) => n > 800);
need(all >= 862, `faltan ejercicios: ${all}`);
await s.getByLabel("Músculo principal").selectOption("ADDUCTORS");
const adductors = await waitCount(p, (n) => n < 100);
need(adductors > 3 && adductors < 60, `aductores: ${adductors}`);
await s.getByRole("button", { name: "Quitar filtros" }).click();
await s.getByText("Elegir el músculo en la figura").click();
const fig = s.locator('[data-testid="body-figure"]');
await fig.and(p.locator('[data-status="ready"]')).waitFor({ timeout: 30_000 });
const canvas = fig.locator("canvas");
await canvas.scrollIntoViewIfNeeded();
const r = (await canvas.boundingBox())!;
await p.mouse.click(r.x + r.width * 0.46, r.y + r.height * 0.24);
await p.waitForTimeout(300);
need((await s.getByLabel("Músculo principal").inputValue()) === "CHEST", `tocar el pecho no filtra: «${await s.getByLabel("Músculo principal").inputValue()}»`);
await shot(p, "figura");
await s.getByLabel("Equipo").selectOption("DUMBBELL");
await s.getByLabel("Movimiento").selectOption("HORIZONTAL_PUSH");
const few = await waitCount(p, (n) => n < 60);
need(few > 3 && few < 60, `pecho con mancuernas, empuje: ${few}`);
await check(p, "filtros");
const first = s.getByRole("listitem").first().getByRole("button");
const chosen = (await first.innerText()).trim();
await first.click();
await p.getByRole("region", { name: chosen, exact: true }).waitFor();
log("filtros por músculo (lista y figura), equipo y movimiento; lo elegido entra en la sesión");

// Un nombre largo del catálogo no ensancha la página
await box.fill("Extensión de tríceps por encima de la cabeza en posición sentada con mancuerna");
await p.getByRole("button", { name: "Extensión de tríceps por encima de la cabeza en posición sentada con mancuerna", exact: true }).click();
await p.getByRole("region", { name: "Extensión de tríceps por encima de la cabeza en posición sentada con mancuerna", exact: true }).waitFor();
await shot(p, "nombre-largo");
await check(p, "registro con el nombre más largo");

// 4 · Sin red
await p.context().setOffline(true);
await box.fill("peso muerto rumano");
await p.getByRole("button", { name: "Peso muerto rumano", exact: true }).click();
await p.getByRole("region", { name: "Peso muerto rumano", exact: true }).getByRole("button", { name: "Repetir serie" }).click();
await p.fill("#title", `Busca ${stamp}`);
await p.getByRole("button", { name: "Guardar sesión" }).click();
await p.waitForTimeout(800);
await p.context().setOffline(false);
await p.evaluate(() => window.dispatchEvent(new Event("online")));
const saved = () => psql(`select count(*) from "StrengthSet" s join "Exercise" e on e.id=s."exerciseId" join "StrengthSession" t on t.id=s."strengthSessionId" join "TrainingSession" x on x.id=t."sessionId" where x."userId"='${userId}' and e.name='Peso muerto rumano'`);
for (let i = 0; i < 40 && saved() === "0"; i++) await p.waitForTimeout(250);
need(Number(saved()) >= 1, "la sesión hecha sin red no llega al volver");
log("sin red se busca en el catálogo, se registra y se envía al volver");

// 5 · Recientes primero, y el catálogo no se vuelve a bajar
const d = await p.context().newPage();
await d.emulateMedia({ colorScheme: "dark" });
let again = 0;
d.on("request", (q) => q.url().endsWith("/api/training/exercises/catalog") && again++);
await d.goto(`${B}/training/new?type=STRENGTH`, { waitUntil: "networkidle" });
await d.getByLabel("Buscar ejercicio", { exact: true }).focus();
await d.getByTestId("exercise-matches").waitFor();
const order = await d.getByTestId("exercise-matches").getByRole("listitem").allInnerTexts();
need(order.at(-1)!.startsWith("Jalón casero") && order.length >= 2 && order[0].includes("Reciente"), `orden sin texto: ${order.join(" | ").replace(/\n/g, " ")}`);
need(again === 0, "el catálogo se vuelve a bajar con la misma versión");
// 6 · RM y plan
await d.goto(`${B}/training/rm`, { waitUntil: "networkidle" });
await d.fill("#rm-name", "sentadilla fr");
await shot(d, "rm-oscuro");
await d.getByRole("button", { name: "Sentadilla frontal", exact: true }).click();
need((await d.inputValue("#rm-name")) === "Sentadilla frontal" && !(await d.getByTestId("exercise-matches").count()), "elegir en la RM no rellena el nombre o deja la lista abierta");
await d.fill("#rm-name", "Ejercicio que no existe");
await d.fill("#rm-kg", "100");
await d.getByRole("button", { name: "Añadir", exact: true }).click();
await d.getByText("Ejercicio que no existe").first().waitFor();
await check(d, "RM, oscuro");
// 7 · Biblioteca
const lib = await d.goto(`${B}/training/exercises`, { waitUntil: "networkidle" });
need((await lib!.body()).length < 180_000, `la Biblioteca pesa ${Math.round((await lib!.body()).length / 1024)} KB`);
await d.getByLabel("Buscar en el catálogo").fill("copenhague");
await shot(d, "biblioteca-oscuro");
await check(d, "Biblioteca, oscuro");
await d.getByRole("link", { name: "Plancha Copenhague", exact: true }).click();
await d.waitForURL(/\/training\/exercises\/c/);
log("recientes primero, sin volver a bajar el catálogo; RM con nombre elegido o libre; Biblioteca ligera");

await browser.close();
if (errors.length) {
  console.error("✘ " + errors.join("\n✘ "));
  process.exit(1);
}
console.log("E2E buscador OK");
