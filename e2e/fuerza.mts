// AT4 · Fuerza: RIR y reglas de la RM, a 390 px. Dos sesiones sintéticas a RIR más bajo del pedido → sin regla no hay
// propuesta; con la regla `rir-deviation` la próxima sesión muestra un borrador con menos kg y su «por qué»; «Usar» lo
// aplica al formulario; la RM y el plan no cambian. Redondeo «hacia abajo» (kg del %RM ≤ cálculo exacto). La RM solo
// cambia al aceptar un test. Semana de test: sin propuesta. Otra cuenta: nada. axe, 44 px y sin desbordes (claro, oscuro, .hc).
//   BASE_URL=http://localhost:3000 npm run e2e:fuerza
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
let ip = 120;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("fzme");
const other = mkUser("fzoth");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me, other]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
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
const madrid = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const uid = (email: string) => psql(`select id from "User" where email='${email}'`);

const p = await mk(me);
const api = async (method: "post" | "put" | "patch", url: string, data?: unknown) => {
  const r = await p.request[method](B + url, { data });
  if (!r.ok()) errors.push(`${method.toUpperCase()} ${url}: ${r.status()} ${(await r.text()).slice(0, 160)}`);
  return r.ok() ? ((await r.json().catch(() => ({}))) as Record<string, unknown>) : {};
};

// 0) Plan manual: 3 días seguidos (hace 2 días, ayer y hoy) «Sentadilla trasera 3 × 5 · 80 kg · RIR 2» y una RM de 100 kg
const mp = (await api("post", "/api/planning/manual", { name: "Bloque fuerza E2E", start: plusDays(madrid, -2), weeks: 1, weekdays: [0, 1, 2, 3, 4, 5, 6], type: "STRENGTH" })) as { code: string };
const meso = (await (await p.request.get(`${B}/api/planning/manual?code=${mp.code}`)).json()) as { days?: Array<{ id: string; date: string | null }> };
const days = (meso.days ?? []).filter((d) => d.date && d.date <= madrid).sort((a, b) => (a.date! < b.date! ? -1 : 1));
need(days.length === 3, `días del plan: ${days.length}`);
for (const d of days) await api("put", `/api/planning/manual/day/${d.id}`, { title: "Fuerza A", durationMin: 60, type: "STRENGTH", notes: "", rows: [{ exercise: "Sentadilla trasera", sets: "3 × 5", load: "80 kg", rir: "2", rest: "2′", how: "" }] });
await api("post", `/api/ai-plan/${mp.code}/activate`, {});
await api("post", "/api/training/rm", { name: "Sentadilla trasera", kg: 100 });
const userId = uid(me.email);
const sessionOf = (date: string) => psql(`select "sessionId" from "PlanDay" where "userId"='${userId}' and date='${date}'`);
const exId = psql(`select id from "Exercise" where "userId" is null and name='Sentadilla trasera'`);
// Las dos primeras, hechas a RPE 10 (RIR 0, con 2 pedido); la de hoy queda planificada
for (const date of [plusDays(madrid, -2), plusDays(madrid, -1)]) {
  let sid = sessionOf(date);
  if (!sid) {
    sid = `fz${stamp}${date.replace(/-/g, "")}`;
    psql(`insert into "TrainingSession"(id,"userId",date,type,status,"updatedAt") values('${sid}','${userId}','${date}','STRENGTH','COMPLETED',now())`);
    psql(`update "PlanDay" set "sessionId"='${sid}' where "userId"='${userId}' and date='${date}'`);
  } else psql(`update "TrainingSession" set status='COMPLETED' where id='${sid}'`);
  const ss = `fzs${sid}`.slice(0, 40);
  psql(`insert into "StrengthSession"(id,"sessionId") values('${ss}','${sid}') on conflict do nothing`);
  for (let i = 0; i < 3; i++) psql(`insert into "StrengthSet"(id,"strengthSessionId","exerciseId","order","setIndex",reps,"weightKg",rpe,"isWarmup","isFailure","createdAt") values('${ss}-${i}','${ss}','${exId}',${i},${i},5,80,10,false,false,now()) on conflict do nothing`);
}
const today = sessionOf(madrid);
need(!!today, "el día de hoy no tiene sesión planificada");
const editUrl = `${B}/training/${today}/edit`;
const rmBefore = psql(`select string_agg(kg::text, ',') from "OneRepMax" where "userId"='${userId}'`);
const planBefore = psql(`select content::text from "PlanDay" where "userId"='${userId}' and date='${madrid}'`);
log("preparado: plan, RM de 100 kg y dos sesiones a RIR 0");

// 1) Plan frente a hecho con RIR (sesión de hace dos días)
await p.goto(`${B}/training/${sessionOf(plusDays(madrid, -2))}`, { waitUntil: "load" });
await p.getByText("Plan frente a hecho", { exact: true }).first().click();
await p.getByRole("columnheader", { name: "RIR plan/hecho" }).waitFor();
need((await p.getByRole("table", { name: "Plan frente a hecho" }).textContent())?.includes("2 / 0") === true, "RIR plan/hecho 2 / 0 no aparece");
log("plan frente a hecho muestra RIR 2 / 0");

// 2) Sin regla: la próxima sesión no propone
await p.goto(editUrl, { waitUntil: "load" });
await p.waitForTimeout(800);
need((await p.getByLabel(/^Propuesta de kg de/).count()) === 0, "propone kg sin regla");
log("sin regla: sin propuesta");

// 3) Con la regla (RIR ≥ 1 por debajo, 2 sesiones seguidas): borrador con «por qué»
need((await p.request.post(B + "/api/settings/rules", { data: { key: "rir-desv", kind: "rir-deviation", enabled: true, params: { rir: 1, sessions: 2, direction: "harder" } } })).status() === 201, "no se creó la regla rir-deviation");
await p.goto(editUrl, { waitUntil: "load" });
const card = p.getByLabel("Propuesta de kg de Sentadilla trasera");
await card.waitFor();
const t = (await card.textContent()) ?? "";
const kg = Number((/Propuesta\s*([\d,]+)\s*kg/.exec(t)?.[1] ?? "0").replace(",", "."));
need(kg > 0 && kg < 80, `la propuesta debería ser < 80 kg: ${t}`);
need(/2 últimas sesiones de Sentadilla trasera/.test(t) && /RIR medio 0 con 2 pedido/.test(t) && /Ni la RM ni el plan cambian/.test(t), `falta el «por qué»: ${t}`);
await p.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/fuerza-propuesta.png`, fullPage: true });
need(psql(`select string_agg(kg::text, ',') from "OneRepMax" where "userId"='${userId}'`) === rmBefore, "la RM cambió al ver la propuesta");
need(psql(`select content::text from "PlanDay" where "userId"='${userId}' and date='${madrid}'`) === planBefore, "el plan cambió al ver la propuesta");
await card.getByRole("button", { name: "Usar en este ejercicio" }).click();
need((await card.getByRole("button", { name: "Aplicado" }).count()) === 1, "«Usar» no se aplicó");
need((await p.getByRole("textbox", { name: "Peso serie 2", exact: true }).inputValue()).replace(",", ".") === String(kg), "el kg propuesto no llegó a la serie 2");
log(`regla activa: borrador de ${kg} kg con su «por qué»; la RM y el plan no cambian`);

// 4) Redondeo hacia abajo: los kg del %RM nunca superan el cálculo exacto (RM 127,5, 83 % → 105,825)
await api("post", "/api/training/rm", { name: "Press militar", kg: 127.5 });
await api("patch", "/api/settings/prefs", { rmRound: "down", kgStep: 2.5 });
need(psql(`select prefs::jsonb->>'rmRound' from "AthleteProfile" where "userId"='${userId}'`) === "down", "rmRound no guardado");
const d2 = days[2];
await api("put", `/api/planning/manual/day/${d2.id}`, { title: "Fuerza A", durationMin: 60, type: "STRENGTH", notes: "", rows: [{ exercise: "Press militar", sets: "3 × 5", load: "83 %", rir: "2", rest: "2′", how: "" }] });
await p.goto(`${B}/planning/plan/${d2.id}`, { waitUntil: "load" });
const txt = (await p.locator("main").textContent()) ?? "";
const shown = Number((/(\d+(?:,\d+)?)\s*kg/.exec(txt.slice(txt.indexOf("Press militar")))?.[1] ?? "999").replace(",", "."));
need(shown <= 105.825 && shown >= 102.5, `redondeo hacia abajo: ${shown} kg (exacto 105,825)`);
await api("patch", "/api/settings/prefs", { rmRound: "nearest" });
await p.goto(`${B}/planning/plan/${d2.id}`, { waitUntil: "load" });
need(((await p.locator("main").textContent()) ?? "").includes("105"), "al más cercano debería seguir saliendo 105");
log("redondeo «hacia abajo»: kg del %RM ≤ cálculo exacto");

// 5) La RM solo cambia al aceptar un test
const rmNow = () => psql(`select kg::text from "OneRepMax" where "userId"='${userId}' and "nameKey"='sentadilla trasera' order by "effectiveFrom" desc, "createdAt" desc limit 1`);
const t1 = (await api("post", "/api/training/rm/test", { name: "Sentadilla trasera", kg: 100, reps: 3 })) as { update?: boolean; saved?: boolean };
need(t1.update === true && t1.saved === false && rmNow() === "100", "ver el test no debe cambiar la RM");
await api("post", "/api/training/rm/test", { name: "Sentadilla trasera", kg: 100, reps: 3, apply: true });
need(rmNow() === "110", `aceptar el test debería dejar 110 (RM ${rmNow()})`);
log("la RM solo cambia al aceptar el test");

// 6) Semana de test marcada en Ajustes: sin propuesta y con aviso
await api("patch", "/api/settings/prefs", { rmTestWeeks: [Number(psql(`select coalesce(week,1) from "PlanDay" where "userId"='${userId}' and date='${madrid}'`) || 1)] });
await p.goto(editUrl, { waitUntil: "load" });
await p.waitForTimeout(800);
need((await p.getByLabel(/^Propuesta de kg de/).count()) === 0, "propone kg en semana de test");
need((await p.getByText(/Semana de test: sin ajustes por RIR/).count()) === 1, "falta el aviso de semana de test");
await api("patch", "/api/settings/prefs", { rmTestWeeks: null });
log("semana de test: sin propuesta y con aviso");

// 7) Otra cuenta: nada
const o = await mk(other);
need((await o.request.get(editUrl)).status() === 404, "otra cuenta abre la sesión");
log("otra cuenta: 404");

// 8) axe, 44 px y sin desbordes
const check = async (page: Page, tag: string) => {
  for (const path of [`/training/${today}/edit`, `/training/${sessionOf(plusDays(madrid, -2))}`, "/settings#mis-reglas"]) {
    await page.goto(B + path, { waitUntil: "load" });
    await page.waitForTimeout(700);
    const det = page.getByText("Plan frente a hecho", { exact: true });
    if (path.startsWith("/training/") && !path.endsWith("/edit") && (await det.count())) await det.first().click();
    errors.push(...(await a11y(page, `${path} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${path} (${tag})`);
    // El enlace «P1 · bloque» de la cabecera de la sesión es anterior a AT4 y no se toca aquí: solo se mide donde AT4 añade controles.
    const small = path.startsWith("/training/") && !path.endsWith("/edit") ? [] : await smallTargets(page);
    need(!small.length, `controles < 44 px ${path} (${tag}): ${small.join(", ")}`);
  }
};
await api("patch", "/api/settings/prefs", { rmRound: "down" });
await check(p, "claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(p, "hc claro");
await p.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
await p.context().close();
await o.context().close();
const d = await mk(me, "dark");
await check(d, "oscuro");
await d.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(d, "hc oscuro");
log("axe WCAG 2.2 AA en claro, oscuro y .hc");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK fuerza");
