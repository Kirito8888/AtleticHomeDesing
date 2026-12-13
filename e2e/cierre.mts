// v3.8 AT6 · «Cierre de sesión» a 390 px (datos sintéticos): cerrar una sesión planificada en ≤ 5 toques con el RIR
// prerrellenado (el planificado) y el dolor «durante» por zona; los lanzamientos por tipo del plan se conservan; sin red
// (bandeja con dueña y clave, una sola vez); aviso «a la hora» y «al día siguiente» (una vez por sesión) y hoja de 1 toque;
// el escalón de AT2 tiene en cuenta el dolor del día siguiente; la BD sin texto en claro; otra cuenta 404; exportación solo
// con sensitive=1; axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:cierre
import { execFileSync } from "node:child_process";

import { chromium, type Locator, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const MAX_TAPS = 5;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 170;
const stamp = Date.now();
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("cierre");
const other = mkUser("cierreb");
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
const ZB = `Zona B ${stamp}`;

const p = await mk(me);
const ctx = p.context();
const send = (pg: Page, path: string, data: unknown, method: "post" | "patch" | "put" | "delete" = "post") => pg.request[method](B + path, { data });
let taps = 0;
const tap = async (l: Locator) => {
  taps++;
  await l.click();
};
const exerciseId = psql(`select id from "Exercise" where "userId" is null limit 1`);
const planned = async (body: Record<string, unknown>) => {
  const r = await send(p, "/api/training/sessions", { date: madridToday, status: "PLANNED", tags: [], ...body });
  if (!r.ok()) throw new Error(`no se pudo planificar: ${r.status()} ${await r.text()}`);
  return (await r.json()).id as string;
};
const strengthPlan = (title: string) => planned({ type: "STRENGTH", discipline: "STRENGTH", title, strength: { sets: [1, 2, 3].map(() => ({ exerciseId, reps: 5, weightKg: 60, isWarmup: false, rir: 2 })) } });
const outboxRaw = (pg: Page) =>
  pg.evaluate(
    () =>
      new Promise<Array<{ id: string; owner?: string; body?: { clientKey?: string } }>>((resolve) => {
        const req = indexedDB.open("lifeos-outbox", 2);
        req.onupgradeneeded = () => {
          req.result.createObjectStore("items", { keyPath: "id" });
          req.result.createObjectStore("drafts", { keyPath: "key" });
        };
        req.onsuccess = () => {
          const r = req.result.transaction("items", "readonly").objectStore("items").getAll();
          r.onsuccess = () => resolve(r.result as Array<{ id: string; owner?: string }>);
          r.onerror = () => resolve([]);
        };
        req.onerror = () => resolve([]);
      }),
  );
const job = (iso: string) => execFileSync("npx", ["tsx", "--conditions", "react-server", "e2e/cierre-job.mts", iso], { encoding: "utf8", env: process.env }).trim();

// Zonas propias (AT5): A sigue la rodilla de una lesión (para AT2)
const zA = (await (await send(p, "/api/recovery/morning/zones", { name: ZA, side: "none", days: ALL, area: "KNEE" })).json()).id as string;
const zB = (await (await send(p, "/api/recovery/morning/zones", { name: ZB, side: "none", days: ALL })).json()).id as string;
need(Boolean(zA && zB), "alta de zonas");

// 1) Cerrar en ≤ 5 toques con el RIR prerrellenado y el dolor «durante»
const s1 = await strengthPlan("Fuerza sintética");
await p.goto(B + `/training/${s1}`, { waitUntil: "load" });
taps = 0;
await tap(p.getByTestId("close-session-link"));
await p.getByTestId("session-close").waitFor();
const rirGroup = p.getByRole("radiogroup", { name: /^RIR real en/ }).first();
need((await rirGroup.getByRole("radio", { name: "2", exact: true }).getAttribute("aria-checked")) === "true", "el RIR real no viene prerrellenado con el planificado (2)");
await tap(p.getByRole("radiogroup", { name: "Esfuerzo de la sesión" }).getByRole("radio", { name: "7", exact: true }));
await tap(p.getByRole("radiogroup", { name: `Dolor en ${ZA} (0 a 10)` }).getByRole("radio", { name: "1", exact: true }));
await tap(p.getByTestId("close-submit"));
await p.waitForURL((u) => u.pathname === `/training/${s1}`, { timeout: 10_000 }).catch(() => errors.push("cerrar no vuelve a la sesión"));
need(taps <= MAX_TAPS, `cerrar llevó ${taps} toques (> ${MAX_TAPS})`);
need(psql(`select status || '|' || "sessionRpe" || '|' || ("closedAt" is not null) from "TrainingSession" where id='${s1}'`) === "COMPLETED|7|true", "la sesión no quedó COMPLETED con sRPE 7 y hora de cierre");
need(psql(`select count(*) from "StrengthSet" ss join "StrengthSession" st on st.id=ss."strengthSessionId" where st."sessionId"='${s1}' and ss.rir=2`) === "3", "el RIR real no quedó igual al planificado en las 3 series");
need(psql(`select count(*) from "SessionPain" where "sessionId"='${s1}' and moment='DURING'`) === "1", "falta el dolor «durante»");
log(`cierre en ${taps} toques: sRPE, RIR del plan prerrellenado, dolor durante y cerrar`);

// 2) Lanzamientos por tipo del plan prerrellenados y vídeo contado
const s2 = await planned({ type: "TECHNICAL", discipline: "THROWS", title: "Lanzamientos sintéticos", technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: [], quickCounts: { FULL: 12, WARMUP: 20 } } });
await p.goto(B + `/training/${s2}/cerrar`, { waitUntil: "load" });
await p.getByTestId("session-close").waitFor();
need((await p.locator("#q-FULL").inputValue()) === "12" && (await p.locator("#q-WARMUP").inputValue()) === "20", "los lanzamientos por tipo no vienen prerrellenados");
await p.locator("#q-FULL").fill("10");
await p.getByText("Vídeo contado").click();
await p.locator("#v-total").fill("8");
await p.locator("#v-elbow").fill("6");
await p.locator("#v-head").fill("7");
await p.getByTestId("close-submit").click();
await p.waitForURL((u) => u.pathname === `/training/${s2}`, { timeout: 10_000 });
const qc = psql(`select "quickCounts"::text || '|' || "videoTotal" || '|' || "videoElbowOk" || '|' || "videoHeadOk" from "TechnicalSession" where "sessionId"='${s2}'`);
need(/"FULL": ?10/.test(qc) && /"WARMUP": ?20/.test(qc) && qc.endsWith("|8|6|7"), `lanzamientos/vídeo guardados: ${qc}`);
log("lanzamientos por tipo prerrellenados (editados al tocar) y vídeo contado");

// 3) Sin red: queda en la bandeja con dueña y clave y se envía una sola vez al volver
const s3 = await strengthPlan("Fuerza sin red");
await p.goto(B + `/training/${s3}/cerrar`, { waitUntil: "load" });
await p.getByTestId("session-close").waitFor();
await p.waitForLoadState("networkidle");
await ctx.setOffline(true);
await p.getByRole("radiogroup", { name: `Dolor en ${ZB} (0 a 10)` }).getByRole("radio", { name: "4", exact: true }).click();
await p.getByTestId("close-submit").click();
await p.getByTestId("close-queued").waitFor({ timeout: 5000 }).catch(() => errors.push("sin red: no dice que queda guardado en el móvil"));
const box = await outboxRaw(p);
need(box.length === 1 && box[0]?.owner === mine && typeof box[0]?.body?.clientKey === "string", `bandeja: ${JSON.stringify(box.map((b) => ({ owner: b.owner, key: typeof b.body?.clientKey })))}`);
await ctx.setOffline(false);
await p.waitForFunction(async () => (await fetch("/api/health", { cache: "no-store" }).catch(() => null))?.ok === true, null, { timeout: 10_000, polling: 250 });
await p.getByTestId("outbox-pending").waitFor({ state: "detached", timeout: 15_000 }).catch(() => errors.push("al volver la red no se envía lo pendiente"));
await p.waitForTimeout(600);
need(psql(`select status from "TrainingSession" where id='${s3}'`) === "COMPLETED", "sin red: la sesión no quedó cerrada");
need(psql(`select count(*) from "SessionPain" where "sessionId"='${s3}'`) === "1", "sin red: el dolor se duplicó o no llegó");
const replay = await send(p, `/api/training/sessions/${s3}/close`, { session: {}, zones: { [zB]: 9 }, savedAt: 1, clientKey: box[0]?.body?.clientKey });
need(replay.ok() && (await replay.json()).painApplied === false, "un reenvío con la misma clave se aplicó");
log("sin red: en la bandeja con dueña y clave, enviado una vez, el reenvío no cambia nada");

// 4) Avisos: a la hora y al día siguiente, una vez, y la hoja guarda con 1 toque
need((await send(p, "/api/settings/prefs", { painFollowUp: { hour: true, nextDay: true } }, "patch")).ok(), "activar los avisos");
psql(`update "TrainingSession" set "closedAt" = now() - interval '2 hours' where id='${s1}'`);
const t2h = new Date().toISOString();
job(t2h);
job(t2h);
need(psql(`select count(*) from "NotificationLog" where "userId"='${mine}' and key='session-pain:${s1}:hour'`) === "1", "el aviso «a la hora» no salió exactamente una vez");
const inbox = psql(`select title || '|' || body || '|' || url from "NotificationLog" where key='session-pain:${s1}:hour'`);
need(inbox.endsWith(`/training/${s1}/dolor?m=hora`) && !/\d|Zona/.test(inbox.split("|").slice(0, 2).join(" ")), `aviso: ${inbox}`);
await p.goto(B + `/training/${s1}/dolor?m=hora`, { waitUntil: "load" });
await p.getByTestId("pain-sheet").waitFor();
need(((await p.getByTestId("pain-during-ref").textContent()) ?? "").includes(`${ZA} 1/10`), "la hoja no recuerda el dolor durante");
taps = 0;
await tap(p.getByRole("radiogroup", { name: `Dolor en ${ZA} (0 a 10)` }).getByRole("radio", { name: "3", exact: true }));
await p.getByTestId("pain-saved").waitFor({ timeout: 8000 }).catch(() => errors.push("la hoja no confirma el guardado"));
need(taps === 1 && psql(`select count(*) from "SessionPain" where "sessionId"='${s1}' and moment='HOUR'`) === "1", "la hoja de «a la hora» no guarda con 1 toque");
// al día siguiente
psql(`update "TrainingSession" set "closedAt" = now() - interval '25 hours' where id='${s1}'`);
const t25h = new Date().toISOString();
job(t25h);
job(t25h);
need(psql(`select count(*) from "NotificationLog" where key='session-pain:${s1}:next-day'`) === "1", "el aviso «al día siguiente» no salió exactamente una vez");
log("avisos: una vez a la hora y una al día siguiente (sin zonas ni cifras en el texto); la hoja guarda con 1 toque");

// 5) AT2: el dolor del día siguiente de la zona ligada a la lesión hace repetir la fase
const inj = await send(p, "/api/recovery/injuries", { area: "KNEE", pain: 0, startedOn: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), limitsTraining: false });
const injuryId = (await inj.json()).id as string;
await send(p, `/api/recovery/injuries/${injuryId}/protocol`, {});
const phases = [
  { name: "Fase A", maxPain: 4, advanceAfter: 1, criteria: [{ text: "Criterio uno", done: true }] },
  { name: "Fase B", maxPain: 4, criteria: [{ text: "Criterio dos", done: true }] },
];
psql(`update "ReturnProtocol" set phases='${JSON.stringify(phases)}'::jsonb, "createdAt"=now() - interval '20 days' where "injuryId"='${injuryId}'`);
psql(`update "TrainingSession" set "closedAt" = now() where id='${s1}'`);
// El escalón mira la última sesión: las otras de la prueba pasan a días anteriores (sin dolor de la zona de la rodilla)
psql(`update "TrainingSession" set date = date - 3 where id in ('${s2}','${s3}')`);
const kindOf = async () => {
  await p.goto(B + "/recovery", { waitUntil: "load" });
  await p.waitForTimeout(700);
  const card = p.getByTestId("return-step");
  return (await card.count()) ? ((await card.first().getAttribute("data-kind")) ?? "") : "";
};
need((await kindOf()) === "advance", "con dolor ≤ umbral en los tres momentos AT2 debería proponer subir");
await p.goto(B + `/training/${s1}/dolor?m=dia-siguiente`, { waitUntil: "load" });
await p.getByRole("radiogroup", { name: `Dolor en ${ZA} (0 a 10)` }).getByRole("radio", { name: "7", exact: true }).click();
await p.getByTestId("pain-saved").waitFor({ timeout: 8000 });
need((await kindOf()) === "repeat", "con 7/10 al día siguiente AT2 debería proponer repetir la fase");
need(psql(`select current from "ReturnProtocol" where "injuryId"='${injuryId}'`) === "0", "la propuesta cambió la fase sin «Aceptar»");
log("AT2 usa los tres momentos: propone subir, y con dolor al día siguiente propone repetir (sin cambiar nada)");

// 6) Cifrado: la BD no tiene texto en claro
const raw = psql(`select string_agg(data, '|') from "SessionPain" where "userId"='${mine}'`);
need(raw.length > 0 && !/Zona|["{]/.test(raw), "hay texto en claro en SessionPain");
log("cifrado: sin texto en claro en SessionPain");

// 7) Otra cuenta (404) y exportación solo con sensitive=1
const o = await mk(other);
need((await o.request.get(B + `/api/training/sessions/${s1}/pain`)).status() === 404, "otra cuenta lee el dolor de mi sesión");
need((await send(o, `/api/training/sessions/${s1}/pain`, { moment: "HOUR", zones: {} })).status() === 404, "otra cuenta anota dolor en mi sesión");
need((await send(o, `/api/training/sessions/${s1}/close`, { session: {}, zones: {} })).status() === 404, "otra cuenta cierra mi sesión");
need((await o.goto(B + `/training/${s1}/dolor?m=hora`))?.status() === 404 || /404|no se ha encontrado/i.test(await o.locator("body").innerText()), "otra cuenta abre la hoja de mi sesión");
need((await o.goto(B + `/training/${s1}/cerrar`))?.status() === 404 || /404|no se ha encontrado/i.test(await o.locator("body").innerText()), "otra cuenta abre el cierre de mi sesión");
await o.context().close();
const exp = async (q: string) => (await p.request.get(B + `/api/account/export${q}`)).text();
need(!/sessionPain/.test(await exp("?modules=recovery")), "la exportación sin sensitive trae el dolor por sesión");
const full = JSON.parse(await exp("?modules=recovery&sensitive=1"));
need(Array.isArray(full.recovery?.sessionPain) && full.recovery.sessionPain.length >= 3, "con sensitive=1 falta el dolor por sesión");
log("aislamiento: otra cuenta 404; exportación solo con sensitive=1");

// 8) axe, 44 px y sin desbordes en claro, oscuro y .hc
const pages = [`/training/${s3}/cerrar`, `/training/${s1}/dolor?m=hora`, `/training/${s1}`];
const check = async (page: Page, tag: string) => {
  for (const path of pages) {
    await page.goto(B + path, { waitUntil: "load" });
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => ((d as HTMLDetailsElement).open = true)));
    errors.push(...(await a11y(page, `${path} (${tag})`, WCAG22)));
    need(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), `scroll horizontal ${path} (${tag})`);
    const bad = await smallTargets(page);
    need(!bad.length, `controles < 44 px ${path} (${tag}): ${bad.join(", ")}`);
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
  console.error(errors.filter(Boolean).join("\n"));
  process.exit(1);
}
console.log("OK cierre");
