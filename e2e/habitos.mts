// E2E de v3.22 (recuperación y general) a 390 px:
// 1) hora de acostarse: sin configurar se pide; al guardarla sale en Recuperación y en «Hoy» · 2) hábitos asociados: con pocos
// días dice cuántos faltan; con suficientes, «se asocia», con sus medias · 3) número del icono: se pone con lo sin leer y se
// quita al abrir los avisos · 4) tarea semanal: al completarla nace la siguiente y se puede dejar de repetir · 5) otra cuenta
// no ve nada · 6) axe, 44 px y sin desbordes.
//   BASE_URL=http://localhost:3000 npm run e2e:habitos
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
const stamp = Date.now();
let ip = 210;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("hbme");
const other = mkUser("hboth");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me, other]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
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
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/habitos-${n}.png`, fullPage: true });

const uid = (u: { email: string }) => psql(`select id from "User" where email='${u.email}'`);
const myId = uid(me);
const madrid = (offset: number) => new Date(Date.now() + offset * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

// Siembra: un hábito creado hace 30 días, hecho uno de cada dos; la mañana siguiente se duerme 8 h (si no, 6,5 h).
psql(`insert into "Habit"(id,"userId",name,"createdAt") values ('hb${stamp}','${myId}','Estiramientos ${stamp}', now() - interval '30 days')`);
for (let i = 30; i >= 1; i--) {
  if (i % 2 === 0) psql(`insert into "HabitLog"(id,"userId","habitId",date) values ('hl${stamp}-${i}','${myId}','hb${stamp}','${madrid(-i)}')`);
  psql(`insert into "RecoveryMetrics"(id,"userId",date,"sleepHours","updatedAt") values ('rm${stamp}-${i}','${myId}','${madrid(-i + 1)}',${i % 2 === 0 ? 8 : 6.5}, now())`);
}
psql(`insert into "NotificationLog"(id,"userId",key,title,body) values ('nl${stamp}-1','${myId}','k1','Aviso uno','x'), ('nl${stamp}-2','${myId}','k2','Aviso dos','x')`);

const p = await mk(me);
// El navegador de pruebas no tiene icono de app: se anota lo que la página pediría.
// En texto: `tsx` añadiría ayudas propias a una función y en la página no existen.
await p.addInitScript(`window.badge = []; Object.assign(navigator, { setAppBadge: async (n) => void window.badge.push(n), clearAppBadge: async () => void window.badge.push(0) });`);
const badge = () => p.evaluate(() => (window as unknown as { badge: number[] }).badge.at(-1));

// 1 · Hora de acostarse
await p.goto(B + "/recovery", { waitUntil: "networkidle" });
const unread = Number(psql(`select count(*) from "NotificationLog" where "userId"='${myId}' and "readAt" is null and title is not null`));
need(unread >= 2 && (await badge()) === unread, `número del icono: ${await badge()} frente a ${unread} sin leer`);
const card = p.getByTestId("bedtime-card");
need(/sueles levantarte/.test(await card.innerText()), `sin hora no debe recomendar: ${await card.innerText()}`);
await card.getByLabel("Suelo levantarme a las").fill("07:00");
await card.getByRole("button", { name: "Guardar hora" }).click();
await card.getByText("Acuéstate hacia las").waitFor();
// Hay deuda de sueño (noches de 6,5 h): antes de las 22:45 de la base
const bed = (await card.innerText()).match(/Acuéstate hacia las\s*(\d\d:\d\d)/)?.[1] ?? "";
need(bed >= "21:00" && bed < "22:45", `hora recomendada: ${bed}`);
need(/recuperar deuda/.test(await card.innerText()), "no explica la deuda");
await check(p, "/recovery");
await shot(p, "recovery");
await p.goto(B + "/", { waitUntil: "networkidle" });
need((await p.getByTestId("today-bedtime").innerText()).includes(bed), "«Hoy» no enseña la hora");
await check(p, "/");
log("1 · hora de acostarse en Recuperación y en «Hoy»");

// 2 · Hábitos asociados
await p.goto(B + "/recovery/habits", { waitUntil: "networkidle" });
const assoc = p.getByTestId("habit-assoc");
const text = await assoc.innerText();
need(/Se asocia con un valor más alto/.test(text) && /8 h con/.test(text) && /6,5 h sin/.test(text), `asociación: ${text}`);
need(/Sin datos suficientes: 0 de 7/.test(text), `sin VFC debe decirlo: ${text}`);
need(!/caus/i.test(await p.locator("main").innerText()), "habla de causa");
await p.getByText("Mínimo de días para comparar").click();
await p.getByLabel("Días con y sin el hábito (5 a 60)").fill("20");
await p.getByRole("button", { name: "Guardar mínimo" }).click();
await p.getByText(/de 20 días con el hábito/).first().waitFor();
await check(p, "/recovery/habits");
await shot(p, "asociacion");
log("2 · asociación con mínimo de días configurable");

// 3 · Número del icono
await p.goto(B + "/notifications", { waitUntil: "networkidle" });
await p.waitForFunction(() => (window as unknown as { badge: number[] }).badge.at(-1) === 0);
log("3 · número del icono: los sin leer, se quita al abrirlos");

// 4 · Tarea que se repite
const title = `Riego ${stamp}`;
await p.goto(B + "/planning", { waitUntil: "networkidle" });
await p.getByRole("textbox", { name: "Nueva tarea" }).fill(title);
await p.getByLabel("Repetición").selectOption("WEEK:1");
await p.getByRole("button", { name: "Añadir tarea" }).click();
await p.getByRole("button", { name: `Dejar de repetir ${title}` }).waitFor();
await p.getByRole("checkbox", { name: `Completar ${title}` }).click();
const rows = () => psql(`select status, "dueDate", coalesce("repeatUnit"::text,'-') from "Task" where "userId"='${myId}' order by "dueDate"`);
for (let i = 0; i < 40 && rows().split("\n").length < 2; i++) await p.waitForTimeout(250);
need(rows() === `DONE|${madrid(0)}|WEEK\nTODO|${madrid(7)}|WEEK`, `tareas: ${rows()}`);
await p.reload({ waitUntil: "networkidle" });
await p.getByRole("button", { name: `Dejar de repetir ${title}` }).click();
await p.getByRole("button", { name: `Dejar de repetir ${title}` }).waitFor({ state: "detached" });
need(rows().endsWith(`TODO|${madrid(7)}|-`), `no dejó de repetir: ${rows()}`);
await check(p, "/planning (tareas)");
log("4 · tarea semanal: nace la siguiente y se puede parar");

// 5 · Otra cuenta
const q = await mk(other, "dark");
await q.goto(B + "/recovery/habits", { waitUntil: "networkidle" });
need(!(await q.locator("main").innerText()).includes(`Estiramientos ${stamp}`), "la otra cuenta ve mis hábitos");
const taskId = psql(`select id from "Task" where "userId"='${myId}' limit 1`);
const res = await q.request.patch(`${B}/api/tasks/${taskId}`, { data: { status: "DONE" }, headers: { origin: B } });
need(res.status() === 404, `tarea ajena: ${res.status()}`);
await check(q, "/recovery/habits (oscuro)");
log("5 · otra cuenta no ve nada");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
log("6 · axe, 44 px y sin desbordes");
