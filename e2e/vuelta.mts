// AT2 · Vuelta por escalones a 390 px con un protocolo sintético de 3 fases: tras N sesiones sin dolor propone subir y
// NADA cambia hasta «Aceptar»; con dolor por encima propone repetir o bajar; con un criterio sin marcar dice
// «bloqueado: falta …»; otra cuenta 404; entrenadora sin consentimiento 403; axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:vuelta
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
let ip = 20 + (Date.now() % 200);
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("vume");
const other = mkUser("vuoth");
const coach = mkUser("vucoa", "COACH");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me, other, coach]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
const uid = (u: { email: string }) => psql(`select id from "User" where email='${u.email}'`);
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++ % 250 + 1}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  await p.goto(B + "/login", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const kind = async (p: Page, path: string) => {
  await p.goto(B + path, { waitUntil: "load" });
  await p.waitForTimeout(600);
  const card = p.getByTestId("return-step");
  return { kind: (await card.count()) ? await card.first().getAttribute("data-kind") : null, reason: (await card.count()) ? ((await p.getByTestId("return-step-reason").first().textContent()) ?? "") : "" };
};

const p = await mk(me);
const meId = uid(me);

// Protocolo sintético de 3 fases (nada de cifras reales): A pide 2 sesiones sin dolor por encima de 2
const inj = await p.request.post(B + "/api/recovery/injuries", { data: { area: "KNEE", pain: 0, startedOn: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), limitsTraining: false } });
const injuryId = (await inj.json()).id as string;
await p.request.post(B + `/api/recovery/injuries/${injuryId}/protocol`);
const setPhases = (aDone: boolean) => {
  const phases = [
    { name: "Fase A", maxPain: 2, advanceAfter: 2, criteria: [{ text: "Criterio uno", done: true }, { text: "Criterio dos", done: aDone }] },
    { name: "Fase B", maxPain: 2, advanceAfter: 2, criteria: [{ text: "Criterio tres", done: true }] },
    { name: "Fase C", maxPain: 1, criteria: [{ text: "Criterio cuatro", done: true }] },
  ];
  psql(`update "ReturnProtocol" set phases='${JSON.stringify(phases)}'::jsonb, "createdAt"=now() - interval '20 days' where "injuryId"='${injuryId}'`);
};
const current = () => Number(psql(`select current from "ReturnProtocol" where "injuryId"='${injuryId}'`));
const session = (daysAgo: number, pain?: number) =>
  psql(`insert into "TrainingSession"(id,"userId",date,type,status,"updatedAt",feelings) values (md5(random()::text),'${meId}',(now() at time zone 'Europe/Madrid')::date - ${daysAgo},'STRENGTH','COMPLETED',now(),${pain != null ? `'[{"area":"KNEE","pain":${pain}}]'::jsonb` : "null"})`);

// 1) Criterio sin marcar → bloqueado con el motivo; nada cambia
setPhases(false);
session(2);
session(1);
let r = await kind(p, "/recovery");
need(r.kind === "blocked" && r.reason.includes("bloqueado: falta Criterio dos"), `bloqueado esperado: ${r.kind} ${r.reason}`);
need(current() === 0, "current debe seguir en 0 (bloqueado)");
log("criterio sin marcar → «bloqueado: falta Criterio dos»");

// 2) Criterios marcados + 2 sesiones sin dolor → propone subir en Recuperación y en «Hoy»; current NO cambia
setPhases(true);
r = await kind(p, "/recovery");
need(r.kind === "advance", `advance esperado en /recovery: ${r.kind} ${r.reason}`);
r = await kind(p, "/");
need(r.kind === "advance", `advance esperado en «Hoy»: ${r.kind}`);
need(current() === 0, "la propuesta no debe cambiar la fase");
await p.reload({ waitUntil: "load" });
need(current() === 0, "recargar no cambia la fase");
log("tras N sesiones sin dolor propone subir (Hoy y Recuperación) y nada cambia");

// 3) «Aceptar» sube
await p.goto(B + "/recovery", { waitUntil: "load" });
await p.waitForTimeout(600);
await p.getByRole("button", { name: /Aceptar: subir de fase/ }).first().click();
await p.waitForTimeout(1200);
need(current() === 1, `Aceptar debe subir a la fase 1 (current=${current()})`);
log("«Aceptar» sube de fase");

// 4) Fase B: sesión con dolor por encima → repetir; dolor de hoy también por encima → bajar; nada cambia solo
session(0, 6);
r = await kind(p, "/recovery");
need(r.kind === "repeat", `repeat esperado: ${r.kind} ${r.reason}`);
psql(`update "Injury" set pain=7 where id='${injuryId}'`);
r = await kind(p, "/");
need(r.kind === "step-down", `step-down esperado: ${r.kind} ${r.reason}`);
need(current() === 1, "bajar solo propone: current sigue en 1");
log("dolor por encima → repetir; dos por encima → bajar; nada cambia hasta aceptar");
await p.goto(B + "/recovery", { waitUntil: "load" });
await p.waitForTimeout(600);
await p.getByRole("button", { name: /Aceptar: bajar de fase/ }).first().click();
await p.waitForTimeout(1200);
need(current() === 0, `Aceptar debe bajar a la fase 0 (current=${current()})`);

// 5) Aislamiento y salud (art. 9)
const o = await mk(other);
const rOther = await o.request.get(B + `/api/recovery/injuries/${injuryId}/protocol`);
need(rOther.status() === 404, `otra cuenta debe dar 404: ${rOther.status()}`);
const rAcc = await o.request.post(B + `/api/recovery/injuries/${injuryId}/protocol/step`, { data: { from: 0, to: 1 } });
need(rAcc.status() === 404, `otra cuenta no puede aceptar: ${rAcc.status()}`);
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,scopes,"canPlan","acceptedAt") values (md5(random()::text),'${uid(coach)}','${meId}','ACTIVE','{RECOVERY}',false,now())`);
const c = await mk(coach);
const rCoach = await c.request.get(B + `/api/recovery/injuries/${injuryId}/protocol?athleteId=${meId}`);
need(rCoach.status() === 403, `entrenadora sin consentimiento COACH_RECOVERY debe dar 403: ${rCoach.status()}`);
const rGet = await p.request.get(B + `/api/recovery/injuries/${injuryId}/protocol`);
need(rGet.status() === 200 && (await rGet.json()).step.kind != null, "la dueña lee su propuesta");
const rGetBody = await p.request.get(B + "/api/recovery/injuries/x/protocol/step");
need(rGetBody.status() === 405, `el endpoint de aceptar es solo-POST: ${rGetBody.status()}`);
log("otra cuenta 404, entrenadora sin consentimiento 403, aceptar solo-POST");
await o.context().close();
await c.context().close();

// 6) axe, 44 px y sin desbordes en claro, oscuro y .hc
setPhases(true);
psql(`update "ReturnProtocol" set current=0 where "injuryId"='${injuryId}'`);
psql(`update "Injury" set pain=0 where id='${injuryId}'`);
psql(`delete from "TrainingSession" where "userId"='${meId}' and feelings is not null`);
const check = async (page: Page, tag: string) => {
  for (const path of ["/", "/recovery"]) {
    await page.goto(B + path, { waitUntil: "load" });
    await page.waitForTimeout(700);
    need((await page.getByTestId("return-step").count()) > 0, `tarjeta ausente ${path} (${tag})`);
    errors.push(...(await a11y(page, `${path} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${path} (${tag})`);
    const small = await smallTargets(page);
    need(!small.length, `controles < 44 px ${path} (${tag}): ${small.join(", ")}`);
  }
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
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("OK vuelta");
