// v3.8 AT8 · «Hoy» del atleta a 390 px (datos sintéticos): por estado, primero el dolor o cierre pendiente, luego el
// control de la mañana, luego la sesión del día con su tope y semana; un único botón relleno; kcal y avisos de reglas;
// todo «Ahora» dentro de la primera pantalla; 0 objetivos < 44 px; otra cuenta y entrenadora sin consentimiento no ven
// nada de salud; axe WCAG 2.2 AA en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:hoy-atleta
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, filledActions, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 170;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("hoyat");
const other = mkUser("hoyatb");
const coach = mkUser("hoyatc", "COACH");
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = (e: string) => psql(`select id from "User" where email='${e}'`);
const mine = uid(me.email);
const madridToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const ALL = [1, 2, 3, 4, 5, 6, 7];
const ZA = `Zona A ${stamp}`;

const p = await mk(me);
const send = (pg: Page, path: string, data: unknown, method: "post" | "patch" | "put" | "delete" = "post") => pg.request[method](B + path, { data });
const home = async (pg: Page = p) => {
  await pg.goto(B + "/", { waitUntil: "load" });
  await pg.waitForLoadState("networkidle").catch(() => {});
  await pg.getByLabel("Ahora").waitFor();
};
/** Qué muestra «Ahora»: su título y el destino del botón principal. */
const now = async (pg: Page = p) => {
  const sec = pg.getByLabel("Ahora");
  return { text: await sec.innerText(), href: (await sec.locator("a.bg-primary, a[data-slot=button]").first().getAttribute("href")) ?? "" };
};
/** Cada estado: un solo botón relleno, 0 objetivos < 44 px y «Ahora» dentro de la primera pantalla. */
const shape = async (tag: string, pg: Page = p) => {
  need((await filledActions(pg)) === 1, `${tag}: ${await filledActions(pg)} acciones rellenas (esperada 1)`);
  const bad = await smallTargets(pg);
  need(!bad.length, `${tag}: controles < 44 px: ${bad.join(", ")}`);
  const box = await pg.getByLabel("Ahora").boundingBox();
  need(!!box && box.y + box.height <= 844, `${tag}: «Ahora» no cabe en una pantalla (${box ? Math.round(box.y + box.height) : "?"} px)`);
};

// 0) Cuenta con una zona de la mañana todos los días: lo primero es el control
const zA = (await (await send(p, "/api/recovery/morning/zones", { name: ZA, side: "none", days: ALL })).json()).id as string;
need(Boolean(zA), "alta de la zona");
await home();
let n = await now();
need(n.href === "/recovery/manana" && /Control de la mañana/.test(n.text), `sin control hecho, lo primero debía ser el control: ${JSON.stringify(n)}`);
need(/Kcal de hoy/.test(await p.getByTestId("now-summary").innerText()), "falta «Kcal de hoy» en Ahora");
await shape("control de la mañana");
log("por la mañana, lo primero es el control");

// 1) Control hecho + sesión planificada con tope: la sesión del día, con su tope y su semana
need((await send(p, "/api/recovery/morning", { date: madridToday, zones: { [zA]: 1 } })).ok(), "guardar el control");
need((await send(p, "/api/settings/prefs", { throwCount: { kinds: ["FULL"] } }, "patch")).ok(), "qué cuenta");
need((await send(p, "/api/settings/rules", { key: "tope-sesion", kind: "throw-cap-session", enabled: true, params: { max: 25 } })).ok(), "regla de tope por sesión");
need((await send(p, "/api/settings/rules", { key: "tope-semana", kind: "throw-cap-week", enabled: true, params: { max: 90 } })).ok(), "regla de tope semanal");
const r = await send(p, "/api/training/sessions", { date: madridToday, status: "PLANNED", type: "TECHNICAL", discipline: "THROWS", title: "Lanzamientos H", tags: [], technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: [], quickCounts: { FULL: 10 } } });
need(r.ok(), `planificar: ${r.status()}`);
const sid = (await r.json()).id as string;
await home();
n = await now();
need(n.href === `/training/${sid}` && /Lanzamientos H/.test(n.text) && /tope 25 por sesión/.test(n.text) && /semana \d+\/90/.test(n.text), `la sesión del día sin su tope: ${JSON.stringify(n)}`);
await shape("sesión del día");
log("sin nada pendiente, la sesión del día con su tope por sesión y su semana");

// 2) Sesión ya empezada y pasada: cierre pendiente
psql(`update "TrainingSession" set "startedAt" = now() - interval '3 hours', "durationSec" = 3600 where id='${sid}'`);
await home();
n = await now();
need(n.href === `/training/${sid}/cerrar` && /Cierra tu sesión/.test(n.text), `cierre pendiente: ${JSON.stringify(n)}`);
await shape("cierre pendiente");
log("tras entrenar, el cierre pendiente");

// 3) Cerrada sin dolor: anotar el dolor (hoja de 1 toque); luego queda libre
psql(`update "TrainingSession" set status='COMPLETED', "closedAt"=now() where id='${sid}'`); // el cierre por pantalla ya lo prueba e2e:cierre
await home();
n = await now();
need(n.href === `/training/${sid}/dolor?m=durante`, `dolor pendiente: ${JSON.stringify(n)}`);
need(!/\d\s*\/\s*10/.test(n.text), "«Ahora» enseña un valor de dolor");
await shape("dolor durante");
await p.getByLabel("Ahora").getByRole("link", { name: /Anotar dolor/ }).tap({ timeout: 5000 });
await p.getByTestId("pain-sheet").waitFor();
need((await send(p, `/api/training/sessions/${sid}/pain`, { moment: "DURING", zones: { [zA]: 0 } })).ok(), "anotar el dolor durante");
await home();
n = await now();
need(!/dolor|cerrar/.test(n.href), `con el dolor anotado seguía pendiente: ${JSON.stringify(n)}`);
log("dolor durante: hoja de 1 toque y, anotado, ya no estorba");

// 4) A la hora: solo con el aviso activado (null = nada)
psql(`update "TrainingSession" set "closedAt" = now() - interval '2 hours' where id='${sid}'`);
await home();
need(!/m=hora/.test((await now()).href), "sin activar el aviso, «Hoy» ofrece el dolor a la hora");
need((await send(p, "/api/settings/prefs", { painFollowUp: { hour: true, nextDay: false } }, "patch")).ok(), "activar el aviso");
await home();
n = await now();
need(n.href === `/training/${sid}/dolor?m=hora`, `dolor a la hora: ${JSON.stringify(n)}`);
await shape("dolor a la hora");
need((await send(p, `/api/training/sessions/${sid}/pain`, { moment: "HOUR", zones: { [zA]: 2 } })).ok(), "anotar el dolor a la hora");
await home();
need(!/dolor/.test((await now()).href), "anotado a la hora, seguía pendiente");
log("dolor a la hora: solo con el aviso activado");

// 5) Avisos de reglas: el resumen los cuenta y enlaza a «Avisos»
need((await send(p, "/api/settings/rules", { key: "zona-a", kind: "zone-pain", enabled: true, params: { zone: zA, max: 0, repeat: false } })).ok(), "regla zone-pain");
await home();
const sum = await p.getByTestId("now-summary").innerText();
need(/Kcal de hoy/.test(sum) && /1 aviso de tus reglas/.test(sum), `resumen: ${sum}`);
need((await p.locator('a[href="#avisos"]').count()) === 1 && (await p.locator("#avisos").count()) === 1, "falta el enlace o el ancla de avisos");
await shape("con avisos");
log("kcal del día y avisos de reglas en el resumen");

// 6) Aislamiento: otra cuenta no ve nada de esto; entrenadora sin consentimiento 403
const o = await mk(other);
await home(o);
need(!/Control de la mañana|Cierra tu sesión|dolor|tope/i.test(await o.getByLabel("Ahora").innerText()), "otra cuenta ve control, cierre, dolor o tope");
await o.context().close();
const coachId = uid(coach.email);
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('ha${stamp}','${coachId}','${mine}','ACTIVE',true,'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}',now())`);
const c = await mk(coach);
need((await c.request.get(B + `/api/recovery/morning?athleteId=${mine}`)).status() === 403, "la entrenadora sin COACH_RECOVERY lee el control");
await home(c);
need(!/Control de la mañana|dolor/i.test(await c.getByLabel("Ahora").innerText()), "«Hoy» de la entrenadora enseña datos de salud");
await c.context().close();
log("aislamiento: otra cuenta sin nada, entrenadora sin consentimiento 403");

// 7) axe en claro, oscuro y .hc (estado con tope, cierre y resumen)
psql(`update "TrainingSession" set status='PLANNED', "closedAt"=null where id='${sid}'`);
const check = async (page: Page, tag: string) => {
  await home(page);
  errors.push(...(await a11y(page, `/ (${tag})`, WCAG22)));
  need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal (${tag})`);
  need((await filledActions(page)) === 1, `${tag}: acciones rellenas ≠ 1`);
  const bad = await smallTargets(page);
  need(!bad.length, `controles < 44 px (${tag}): ${bad.join(", ")}`);
};
await check(p, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await p.context().close();
const d = await mk(me, "dark");
await check(d, "oscuro");
await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(d, "hc oscuro");
log("axe WCAG 2.2 AA en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.filter(Boolean).join("\n"));
  process.exit(1);
}
console.log("OK hoy-atleta");
