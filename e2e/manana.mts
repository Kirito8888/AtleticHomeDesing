// v3.8 AT5 · «Control de la mañana» a 390 px (datos sintéticos): crear zona y síntoma desde la interfaz (sin días marcados
// de partida); CRONOMETRADO: anotar 3 zonas, un síntoma y 3 lecturas de VFC en < 30 s, con red y sin red (bandeja con
// dueña y clientKey, se envía sola al volver la red, una vez); media en hrvRmssdMs (nunca hrvSdnnMs); una regla
// «zona > n» avisa en «Hoy» con el dato; la BD no tiene texto en claro; otra cuenta 404; entrenadora sin
// consentimiento 403; exportación solo con sensitive=1; zonas importadas (Puerta 0.3); axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:manana
import { execFileSync } from "node:child_process";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const LIMIT_MS = 30_000;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 140;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("manana");
const other = mkUser("mananab");
const coach = mkUser("mananac", "COACH");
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
const ZC = `Zona C ${stamp}`;
const SA = `Síntoma A ${stamp}`;

const p = await mk(me);
const ctx = p.context();
const json = async (pg: Page, path: string) => (await pg.request.get(B + path)).json();
const send = (pg: Page, path: string, data: unknown, method: "post" | "patch" | "put" | "delete" = "post") => pg.request[method](B + path, { data });
type View = { zones: { id: string; name: string }[]; symptoms: { id: string; name: string }[]; check: { zones: Record<string, number>; symptoms: Record<string, boolean>; hrv: number[]; hrvMean: number | null } | null };
const view = async () => (await json(p, "/api/recovery/morning")) as View;
const metrics = () => psql(`select coalesce("hrvRmssdMs"::text,'null') || '|' || coalesce("hrvSdnnMs"::text,'null') from "RecoveryMetrics" where "userId"='${mine}' and date='${madridToday}'`);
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

// Puerta 0.3 · un control antiguo (columna fija) se ve como zona importada
psql(`insert into "RecoveryMetrics"(id,"userId",date,"squeezePain","updatedAt") values ('mn${stamp}','${mine}','${madridToday}'::date - 3,4,now())`);

// 1) Configurar desde la interfaz: sin días marcados de partida, «Crear» no se puede pulsar
await p.goto(B + "/recovery/manana", { waitUntil: "load" });
await p.waitForTimeout(800);
const intro = await p.locator("main").innerText();
need(/no lo ve la IA/.test(intro), "falta el aviso de cifrado y de que no lo ve la IA");
need(/Aún no hay nada que preguntar/.test(intro), "sin configuración debería decir que no hay nada que preguntar");
need(/Squeeze \(importada\): 4\/10/.test(intro), `no se muestra el control antiguo como zona importada: ${intro.slice(0, 400).replace(/\n/g, " ")}`);
await p.fill("#mz-name", ZA);
await p.selectOption("#mz-side", "left");
need(await p.getByRole("button", { name: "Crear zona" }).isDisabled(), "se puede crear una zona sin marcar días (no debe haber días por defecto)");
const dayGroup = p.getByRole("group", { name: "Días de la zona" });
for (const d of ["L", "M", "X", "J", "V", "S", "D"]) await dayGroup.getByRole("checkbox", { name: d, exact: true }).click();
await p.getByRole("button", { name: "Crear zona" }).click();
await p.waitForSelector(`text=${ZA} (izq.)`);
await p.fill("#ms-name", SA);
const symGroup = p.getByRole("group", { name: "Días del síntoma" });
for (const d of ["L", "M", "X", "J", "V", "S", "D"]) await symGroup.getByRole("checkbox", { name: d, exact: true }).click();
await p.getByRole("button", { name: "Crear síntoma" }).click();
await p.waitForSelector(`text=${SA}`);
for (const n of [ZB, ZC]) need((await send(p, "/api/recovery/morning/zones", { name: n, side: "none", days: ALL })).ok(), `alta de ${n}`);
need((await send(p, "/api/settings/prefs", { morningHrvDays: ALL }, "patch")).ok(), "días de la VFC");
const v0 = await view();
need(v0.zones.length === 3 && v0.symptoms.length === 1, `zonas/síntomas creados: ${v0.zones.length}/${v0.symptoms.length}`);
const idOf = (n: string) => v0.zones.find((z) => z.name === n)!.id;
const symId = v0.symptoms[0].id;
log("configuración: zona y síntoma desde la interfaz, sin días por defecto; zona importada visible");

/** El control completo: 3 zonas (1 toque cada una), 1 síntoma, 3 lecturas de VFC y guardar. Devuelve ms y toques. */
const fillCheck = async (vals: [number, number, number], readings: [string, string, string]) => {
  await p.goto(B + "/recovery/manana", { waitUntil: "load" });
  await p.getByTestId("morning-form").waitFor();
  return fillLoaded(vals, readings);
};
const fillLoaded = async (vals: [number, number, number], readings: [string, string, string]) => {
  const t0 = Date.now();
  let taps = 0;
  const labels = [`${ZA} (izq.)`, ZB, ZC];
  for (let i = 0; i < 3; i++) {
    await p.getByRole("radiogroup", { name: `Dolor en ${labels[i]} (0 a 10)` }).getByRole("radio", { name: String(vals[i]), exact: true }).click();
    taps++;
  }
  await p.getByRole("radiogroup", { name: SA }).getByRole("radio", { name: "Sí", exact: true }).click();
  taps++;
  const input = p.locator("#hrv-reading");
  // Si hay lecturas de antes (mismo día), se quitan: el control nuevo manda
  while (await p.getByRole("button", { name: /^Quitar lectura/ }).count()) await p.getByRole("button", { name: /^Quitar lectura/ }).first().click();
  for (const r of readings) {
    await input.fill(r);
    await input.press("Enter");
    taps++;
  }
  await p.getByRole("button", { name: "Guardar control" }).click();
  taps++;
  return { t0, taps };
};

// 2) Con red: < 30 s y lo guardado coincide
const on = await fillCheck([3, 5, 0], ["62", "64,5", "66"]);
await p.waitForFunction(async () => {
  const r = await (await fetch("/api/recovery/morning", { cache: "no-store" })).json();
  return r.check?.hrv?.length === 3;
}, null, { timeout: 10_000, polling: 200 });
const onMs = Date.now() - on.t0;
need(onMs < LIMIT_MS, `con red: el control llevó ${onMs} ms (≥ 30 s)`);
let v = await view();
need(v.check?.zones[idOf(ZA)] === 3 && v.check?.zones[idOf(ZB)] === 5 && v.check?.zones[idOf(ZC)] === 0, `zonas guardadas: ${JSON.stringify(v.check?.zones)}`);
need(v.check?.symptoms[symId] === true, "síntoma no guardado");
need(v.check?.hrvMean === 64.2, `media de la VFC ${v.check?.hrvMean} (esperado 64,2)`);
need(metrics() === "64.2|null", `RecoveryMetrics: hrvRmssdMs|hrvSdnnMs = ${metrics()} (la media va en rMSSD, nunca en SDNN)`);
log(`con red: 3 zonas, 1 síntoma y 3 lecturas en ${(onMs / 1000).toFixed(1)} s con ${on.taps} toques`);

// 3) Sin red: la página ya abierta, se anota y queda en la bandeja; al volver la red se envía sola, una vez
await p.goto(B + "/recovery/manana", { waitUntil: "load" });
await p.getByTestId("morning-form").waitFor();
await p.waitForLoadState("networkidle");
await ctx.setOffline(true);
const off = await fillLoaded([7, 6, 1], ["58", "60", "62"]);
await p.getByTestId("morning-queued").waitFor({ timeout: 5000 }).catch(() => errors.push("sin red: no dice que queda guardado en el móvil"));
const offMs = Date.now() - off.t0;
need(offMs < LIMIT_MS, `sin red: el control llevó ${offMs} ms (≥ 30 s)`);
const box = await outboxRaw(p);
need(box.length === 1, `la bandeja tiene ${box.length} elementos (se esperaba 1)`);
need(box[0]?.owner === mine, "el elemento de la bandeja no lleva la dueña");
need(typeof box[0]?.body?.clientKey === "string", "el elemento de la bandeja no lleva clientKey");
await ctx.setOffline(false);
await p.waitForFunction(async () => (await fetch("/api/health", { cache: "no-store" }).catch(() => null))?.ok === true, null, { timeout: 10_000, polling: 250 });
await p.getByTestId("outbox-pending").waitFor({ state: "detached", timeout: 15_000 }).catch(() => errors.push("al volver la red no se envía lo pendiente"));
await p.waitForTimeout(500);
v = await view();
need(v.check?.zones[idOf(ZA)] === 7 && v.check?.zones[idOf(ZB)] === 6, `sin red: no llegó el control (${JSON.stringify(v.check?.zones)})`);
need(v.check?.hrvMean === 60 && metrics() === "60|null", `sin red: VFC ${v.check?.hrvMean} / ${metrics()}`);
need(psql(`select count(*) from "MorningCheck" where "userId"='${mine}'`) === "1", "hay más de un control para el mismo día");
// Reenviar lo mismo (respuesta perdida) no lo aplica dos veces
const replay = await send(p, "/api/recovery/morning", { date: madridToday, zones: { [idOf(ZA)]: 1 }, savedAt: 1, clientKey: box[0]?.body?.clientKey });
need(replay.ok() && (await replay.json()).applied === false, "un reenvío con la misma clave se aplicó");
log(`sin red: anotado en ${(offMs / 1000).toFixed(1)} s, en la bandeja con dueña y clave, enviado una vez al volver la red`);

// 4) Regla «zona > n»: avisa en «Hoy» con mi dato (y no sin la regla)
await p.goto(B + "/", { waitUntil: "load" });
need(!(await p.getByText(`${ZA} (izq.) 7/10`).count()), "sin regla activa ya sale un aviso");
need((await send(p, "/api/settings/rules", { key: "zona-a", kind: "zone-pain", enabled: true, params: { zone: idOf(ZA), max: 5, repeat: false } })).ok(), "alta de la regla zone-pain");
await p.goto(B + "/", { waitUntil: "load" });
await p.getByLabel("Avisos de mis reglas").getByText(`${ZA} (izq.) 7/10`).waitFor({ timeout: 8000 }).catch(() => errors.push("la regla «zona > 5» no avisa con el dato 7/10"));
await p.goto(B + "/settings/reglas", { waitUntil: "load" });
need((await p.locator("main").innerText()).includes(`${ZA} (izq.)`), "«Mis reglas» no muestra el nombre de la zona propia");
log("regla «zona > n» de AT1 avisa en «Hoy» con el dato del control");

// 5) Cifrado: la BD no tiene texto en claro
const raw = psql(`select string_agg(data, '|') from (select data from "BodyZone" where "userId"='${mine}' union all select data from "MorningSymptom" where "userId"='${mine}' union all select data from "MorningCheck" where "userId"='${mine}') t`);
need(raw.length > 0 && !/Zona|Síntoma|left|["{]/.test(raw), "hay texto en claro en BodyZone/MorningSymptom/MorningCheck");
log("cifrado: sin texto en claro en la BD");

// 6) Otra cuenta (404) y entrenadora sin consentimiento (403)
const o = await mk(other);
const ov = (await json(o, "/api/recovery/morning")) as View;
need(ov.zones.length === 0 && ov.check === null, "otra cuenta ve zonas o controles ajenos");
need((await send(o, `/api/recovery/morning/zones/${idOf(ZA)}`, { name: "x" }, "patch")).status() === 404, "otra cuenta pudo editar una zona");
need((await send(o, `/api/recovery/morning/zones/${idOf(ZA)}`, {}, "delete")).status() === 404, "otra cuenta pudo borrar una zona");
need((await send(o, `/api/recovery/morning/symptoms/${symId}`, {}, "delete")).status() === 404, "otra cuenta pudo borrar un síntoma");
need((await send(o, "/api/recovery/morning", { date: madridToday, zones: { [idOf(ZA)]: 9 } })).status() === 404, "otra cuenta pudo anotar con mis zonas");
await o.context().close();
const coachId = uid(coach.email);
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('mn${stamp}','${coachId}','${mine}','ACTIVE',true,'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}',now())`);
const c = await mk(coach);
need((await c.request.get(B + `/api/recovery/morning?athleteId=${mine}`)).status() === 403, "la entrenadora sin COACH_RECOVERY lee el control");
const ctexts = (await Promise.all([`/api/recovery?athleteId=${mine}`, "/api/coach/athletes"].map(async (u) => (await c.request.get(B + u)).text()))).join("\n");
need(!ctexts.includes(ZA) && !ctexts.includes(SA), "la entrenadora ve nombres de zonas o síntomas");
await c.context().close();
log("aislamiento: otra cuenta 404, entrenadora sin consentimiento 403");

// 7) Exportación: solo con sensitive=1
const exp = async (q: string) => (await p.request.get(B + `/api/account/export${q}`)).text();
need(!/morningChecks|Zona A/.test(await exp("?modules=recovery")), "la exportación sin sensitive trae el control de la mañana");
const full = JSON.parse(await exp("?modules=recovery&sensitive=1"));
need(full.recovery?.morningChecks?.zones?.length === 3 && full.recovery.morningChecks.checks?.length === 1, "con sensitive=1 falta el control de la mañana");
need(Boolean(full.notice), "la exportación pierde el pie de autoría");
log("exportación: solo con sensitive=1");

// 8) axe, 44 px y sin desbordes en claro, oscuro y .hc
const pages = ["/recovery/manana", "/settings/reglas"];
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
console.log("OK manana");
