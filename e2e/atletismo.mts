// v3.27 · Talonamiento (carrera, marcas, viento) y plan de cambio de huso de un viaje, a 390 px. Se comprueba lo que llega
// a la BD, la mediana por viento, los horarios, que otra cuenta y la entrenadora no lo ven, y axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:atletismo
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
let ip = 150;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("atl");
const other = mkUser("atlb");
const coach = mkUser("atlc", "COACH");
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(2000);
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = (e: string) => psql(`select id from "User" where email='${e}'`);
const mine = uid(me.email);
const axe = async (page: Page, what: string) => errors.push(...[...(await a11y(page, what, WCAG22)), ...(await smallTargets(page))].map((x: unknown) => `a11y ${what}: ${JSON.stringify(x)}`));
const noOverflow = async (page: Page, what: string) => need((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, `${what}: se desborda a 390 px`);

const p = await mk(me);

// 1) Talonamiento: crear con dos marcas
await p.goto(`${B}/training/talonamiento`, { waitUntil: "load" });
await p.waitForTimeout(1000);
await p.getByLabel("Nombre", { exact: true }).fill("Larga E2E");
await p.getByLabel("Apoyos de la carrera").fill("12");
await p.getByLabel("Metros de la marca 1").fill("32,5");
await p.getByRole("button", { name: "Añadir marca" }).click();
await p.getByLabel("Nombre de la marca 2").fill("Cruzados");
await p.getByLabel("Metros de la marca 2").fill("9,8");
await p.getByRole("button", { name: "Crear" }).click();
const card = p.getByTestId("run-up");
await card.waitFor();
need((await card.innerText()).includes("32,5"), "la marca de salida no se ve");
need(psql(`select name||'/'||steps||'/'||jsonb_array_length(marks) from "RunUp" where "userId"='${mine}'`) === "Larga E2E/12/2", "el talonamiento no se ha guardado");
log("talonamiento creado con sus marcas");

// 2) Tres apuntes con viento: la mediana a favor sale de los dos con viento ≥ 1
await card.getByText("Apuntar de hoy").click();
const check = async (dist: string, wind: string, off: string) => {
  await card.getByLabel("Salida (m)").fill(dist);
  await card.getByLabel("Viento (m/s)").fill(wind);
  await card.getByLabel("A la línea (cm)").fill(off);
  const res = p.waitForResponse((r) => r.url().includes("/checks") && r.request().method() === "POST");
  await card.getByRole("button", { name: "Apuntar", exact: true }).click();
  need((await res).status() === 201, "apunte rechazado");
  await p.waitForTimeout(600);
};
await check("32,5", "+1,5", "10");
await check("33,5", "2", "-4");
await check("31", "-1,8", "");
const summary = await card.getByRole("list", { name: "Salida según el viento" }).innerText();
need(/a favor[\s\S]*33 m[\s\S]*mediana de 2[\s\S]*\+3 cm[\s\S]*1 pisada/.test(summary), `resumen a favor: ${summary}`);
need(/en contra[\s\S]*31 m[\s\S]*mediana de 1/.test(summary), `resumen en contra: ${summary}`);
need(psql(`select count(*) from "RunUpCheck" c join "RunUp" r on r.id=c."runUpId" where r."userId"='${mine}'`) === "3", "no hay 3 apuntes");
await card.getByText("Historial (3)").click();
await noOverflow(p, "talonamiento");
await axe(p, "talonamiento");
log("apuntes con viento: mediana por tramo y pisadas");

// 3) Viaje con cambio de huso
const res = await p.request.post(`${B}/api/finance/trips`, { data: { name: "Mundial", startsOn: "2027-07-01", budget: {}, reimbursableCents: 0 }, headers: { origin: B } });
need(res.ok(), `alta del viaje: ${res.status()}`);
await p.goto(`${B}/finance/trips`, { waitUntil: "load" });
await p.waitForTimeout(1000);
const trip = p.getByLabel("Viaje Mundial", { exact: true });
await trip.getByText("Cambio de huso").click();
await trip.getByLabel("Zona de destino").fill("Asia/Tokyo");
await trip.getByLabel("Día de llegada").fill("2027-07-02");
await trip.getByLabel("Suelo acostarme").fill("23:00");
await trip.getByLabel("Suelo levantarme").fill("07:00");
await trip.getByRole("button", { name: "Guardar plan" }).click();
await trip.getByRole("list", { name: "Horarios del viaje" }).waitFor();
const rows = await trip.getByRole("list", { name: "Horarios del viaje" }).innerText();
need(rows.includes("22:00 – 06:00") && rows.includes("en destino") && rows.includes("03:00 – 11:00"), `horarios: ${rows}`);
need((await trip.getByText(/7 h al este/).count()) > 0, "no dice 7 h al este");
need(psql(`select travel->>'toTz' from "Trip" where "userId"='${mine}'`) === "Asia/Tokyo", "el plan no se ha guardado");
await noOverflow(p, "viaje");
await axe(p, "cambio de huso");
log("plan de huso: 7 h al este, horarios antes de salir y al llegar");

// 4) Oscuro y .hc
const d = await mk(me, "dark");
await d.goto(`${B}/training/talonamiento`, { waitUntil: "load" });
await d.waitForTimeout(1000);
await axe(d, "oscuro");
await d.evaluate(() => document.documentElement.classList.add("hc"));
await axe(d, "hc");
await d.context().close();

// 5) Solo la dueña
const runUp = psql(`select id from "RunUp" where "userId"='${mine}'`);
const tripId = psql(`select id from "Trip" where "userId"='${mine}'`);
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('ta${stamp}','${uid(coach.email)}','${mine}','ACTIVE',true,'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}',now())`);
for (const who of [other, coach]) {
  const o = await mk(who);
  need((await o.request.delete(`${B}/api/training/run-ups/${runUp}?athleteId=${mine}`, { headers: { origin: B } })).status() === 404, `${who.email} puede borrar mi talonamiento`);
  need((await o.request.patch(`${B}/api/finance/trips/${tripId}`, { data: { travel: null }, headers: { origin: B } })).status() === 404, `${who.email} puede quitar mi plan de viaje`);
  const page = await (await o.request.get(`${B}/training/talonamiento?athleteId=${mine}`)).text();
  need(!page.includes("Larga E2E"), `${who.email} ve mi talonamiento`);
  await o.context().close();
}
need(psql(`select count(*) from "RunUp" where id='${runUp}'`) === "1", "otra cuenta ha borrado el talonamiento");
log("otra atleta y su entrenadora: 404 y página vacía");

await browser.close();
if (errors.length) {
  console.error("✖ Fallos:\n" + errors.map((e) => " - " + e).join("\n"));
  process.exit(1);
}
console.log("✔ e2e:atletismo");
