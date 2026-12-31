// v3.28 · Compartir un vídeo con la entrenadora a 390 px (vídeo sintético con ffmpeg): por defecto no ve nada; la casilla nace sin
// marcar y sin ella no se comparte; ve SOLO el elegido, sin descarga y fuera del visor 404; comenta en un fotograma y la atleta salta a
// él; deja de compartir y a la entrenadora se le cierra el vídeo ABIERTO; «dejar de compartir todos»; el club, un ADMIN y otras cuentas
// 404; axe en claro, oscuro y .hc.   BASE_URL=http://localhost:3000 npm run e2e:compartir-video
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium, type Page } from "playwright-core";

import { a11y, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const PLAYER = { "x-atlenza-player": "1" };

const dir = mkdtempSync(path.join(tmpdir(), "atlenza-compartir-"));
const MP4 = path.join(dir, "clip.mp4");
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=176x320:rate=30:duration=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-bf", "0", "-g", "15", "-movflags", "+faststart", MP4]);
const clip = readFileSync(MP4);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 10;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, extraHTTPHeaders: { "x-forwarded-for": `198.51.101.${ip++}` } });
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
const scan = async (p: Page, what: string, targets = true) => {
  errors.push(...(await a11y(p, what, WCAG22)).map((x: unknown) => `a11y ${what}: ${JSON.stringify(x)}`));
  if (targets) errors.push(...(await smallTargets(p)).map((x: unknown) => `44 px ${what}: ${JSON.stringify(x)}`));
  need((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, `${what}: se desborda a 390 px`);
};
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS_DIR) await p.screenshot({ path: path.join(process.env.SHOTS_DIR, name), fullPage: true }).catch(() => undefined);
};

const [me, other, coach, club, admin] = [mkUser("cvatleta"), mkUser("cvotra"), mkUser("cvcoach", "COACH"), mkUser("cvclub", "COACH"), mkUser("cvadmin", "ADMIN")];
const [mine, coachId, clubId] = [me, coach, club].map((u) => uid(u.email));
const scopes = "'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}'";
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('cv${stamp}','${coachId}','${mine}','ACTIVE',true,${scopes},now())`);
psql(`insert into "Organization"(id,name) values ('cvo${stamp}','Club')`);
psql(`insert into "OrgMember"(id,"orgId","userId",role,status,scopes,"canPlan") values ('cvs${stamp}','cvo${stamp}','${clubId}','ADMIN','ACTIVE',${scopes},true),('cva${stamp}','cvo${stamp}','${mine}','ATHLETE','ACTIVE',${scopes},true)`);

const p = await mk(me);
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const created = await p.request.post(B + "/api/training/sessions", { data: { date: today, type: "TECHNICAL", status: "COMPLETED", sessionRpe: 5, durationSec: 3600, title: "Lanzamientos", technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: [50, 51].map((markM) => ({ markM, isFoul: false, isMeasured: true })) } } });
const sid = ((await created.json()) as { id: string }).id;
const attempts = psql(`select a.id from "TechnicalAttempt" a join "TechnicalSession" t on t.id=a."technicalSessionId" where t."sessionId"='${sid}' order by a."order"`).split("\n");
const vids: string[] = [];
for (const a of attempts) {
  const r = await p.request.post(`${B}/api/training/throw-videos?attemptId=${a}&durationMs=3000`, { headers: { "content-type": "video/mp4", origin: B }, data: clip });
  need(r.status() === 201, `subida: ${r.status()}`);
  vids.push(((await r.json()) as { id: string }).id);
}

// 1) Por defecto, nada
const c = await mk(coach);
await c.goto(`${B}/coach/videos`, { waitUntil: "load" });
need(/Nadie te ha compartido/.test(await c.locator("main").innerText()), "por defecto la entrenadora ya ve vídeos");
log("por defecto la entrenadora no ve ninguno");

// 2) Compartir el del intento 1: la casilla nace sin marcar
await p.goto(`${B}/training/${sid}`, { waitUntil: "load" });
await p.getByRole("button", { name: "Compartir, intento 1" }).click();
const panel = p.getByTestId("video-share");
await panel.waitFor();
need(!(await panel.getByRole("checkbox").isChecked()), "la casilla nace marcada");
need(await panel.getByRole("button", { name: "Compartir este vídeo" }).isDisabled(), "se puede compartir sin consentir");
need(/nunca tu club/.test(await panel.innerText()) && /grabe su pantalla/.test(await panel.innerText()), "el texto no dice lo del club o lo de grabar la pantalla");
await scan(p, "compartir");
await shot(p, "compartir-panel.png");
await panel.getByRole("checkbox").check();
await panel.getByRole("button", { name: "Compartir este vídeo" }).click();
await p.getByTestId("shared-with").waitFor({ timeout: 10_000 });
need(psql(`select count(*)||'/'||min("videoId") from "ThrowVideoShare" where "coachId"='${coachId}'`) === `1/${vids[0]}`, "no se ha compartido solo el elegido");
const share = psql(`select id from "ThrowVideoShare" where "videoId"='${vids[0]}'`);
log("se comparte solo el elegido, con la casilla marcada a mano");

// 3) La entrenadora lo ve, sin descarga
await c.goto(`${B}/coach`, { waitUntil: "load" });
await c.getByRole("link", { name: "Vídeos compartidos" }).click();
await c.getByRole("list", { name: "Vídeos compartidos" }).getByRole("link").first().click();
const player = c.getByTestId("shared-player");
await player.locator("video").waitFor({ timeout: 20_000 });
await c.waitForFunction(() => !(document.querySelector('input[aria-label="Fotograma"]') as HTMLInputElement | null)?.disabled, null, { timeout: 20_000 });
need((await c.locator("a[download]").count()) === 0 && !/Descargar/.test(await c.locator("main").innerText()), "hay forma de descargar");
need(await player.locator("video").evaluate((v: HTMLVideoElement) => v.getAttribute("controlslist")!.includes("nodownload") && !v.controls), "el vídeo enseña los controles del navegador");
// HTML recién pedido: el DOM de una navegación interna conserva «Mis atletas», que sí enlaza las sesiones con su permiso
const fresh = await (await c.request.get(`${B}/coach/videos/${share}`)).text();
need(fresh.includes(share) && !fresh.includes(vids[0]), "la página enseña el id del vídeo");
need(!fresh.includes(sid), "la página enseña el id de la sesión");
need((await c.request.get(`${B}/api/coach/videos/${share}`)).status() === 404, "la dirección del vídeo, abierta a mano, lo da");
need((await c.request.get(`${B}/api/training/throw-videos/${vids[0]}`)).status() === 404, "llega por la ruta de la dueña");
await c.getByRole("slider", { name: "Fotograma" }).fill("45");
await c.getByLabel("Comentario").fill("Codo más alto aquí");
await scan(c, "visor de la entrenadora");
await shot(c, "compartir-visor.png");
await c.getByRole("button", { name: "Comentar en el 1,5 s" }).click();
await c.getByText("Codo más alto aquí", { exact: true }).last().waitFor({ timeout: 10_000 });
need(psql(`select "atMs" from "ThrowVideoComment" where "videoId"='${vids[0]}'`) === "1500", "el comentario no guarda su momento");
log("la entrenadora lo ve sin descarga y comenta en un fotograma");

// 4) La atleta lo lee, salta al fotograma y no tiene dónde responder
await p.goto(`${B}/training/${sid}`, { waitUntil: "load" });
await p.getByRole("list", { name: "Comentarios del vídeo" }).waitFor();
await scan(p, "sesión con comentario", false);
await shot(p, "compartir-comentario.png");
await p.getByRole("button", { name: "Ver vídeo, intento 1" }).click();
await p.waitForFunction(() => !(document.querySelector('input[aria-label="Fotograma"]') as HTMLInputElement | null)?.disabled, null, { timeout: 20_000 });
await p.getByRole("button", { name: "Ir al 1,5 s" }).click();
need(/Fotograma 46/.test(await p.getByTestId("frame-readout").innerText()), `el momento no lleva a su fotograma: ${await p.getByTestId("frame-readout").innerText()}`);
need((await p.getByTestId("video-viewer").getByRole("textbox").count()) === 0, "la atleta puede responder");
log("la atleta lee el comentario y salta a su fotograma");

// 5) Aislamiento
for (const who of [other, club, admin]) {
  const o = await mk(who);
  for (const q of ["", `?athleteId=${mine}`]) need((await o.request.get(`${B}/api/coach/videos/${share}${q}`, { headers: PLAYER })).status() === 404, `${who.email} lo ve${q}`);
  need((await o.request.get(`${B}/api/coach/videos/${share}/comments`)).status() === 404, `${who.email} lee comentarios`);
  need((await o.request.post(`${B}/api/coach/videos/${share}/comments`, { data: { body: "x", atMs: null }, headers: { origin: B } })).status() === 404, `${who.email} comenta`);
  need((await o.request.delete(`${B}/api/training/throw-videos/${vids[0]}/shares?coachId=${coachId}`, { headers: { origin: B } })).status() === 404, `${who.email} deja de compartirlo`);
  need(!/cvatleta/.test(await (await o.request.get(`${B}/coach/videos`)).text()), `${who.email} lo ve en su lista`);
  await o.context().close();
}
const anon = await browser.newContext();
need((await anon.request.get(`${B}/api/coach/videos/${share}`, { headers: PLAYER })).status() === 401, "sin sesión debería dar 401");
await anon.close();
log("aislamiento: otra atleta, el club y un ADMIN 404; sin sesión 401");

// 6) Dejar de compartir cierra el vídeo que la entrenadora tiene abierto
await p.goto(`${B}/training/${sid}`, { waitUntil: "load" });
await p.getByRole("button", { name: "Compartir, intento 1" }).click();
await p.getByRole("button", { name: "Dejar de compartir con cvcoach" }).click();
await p.getByTestId("video-share").getByRole("checkbox").or(p.getByRole("button", { name: "Compartir, intento 1" })).first().waitFor();
for (let i = 0; i < 50 && psql(`select count(*) from "ThrowVideoShare" where id='${share}'`) !== "0"; i++) await p.waitForTimeout(100);
need((await c.request.get(`${B}/api/coach/videos/${share}`, { headers: PLAYER })).status() === 404, "tras dejar de compartir, el servidor lo sigue dando");
await c.getByTestId("video-closed").waitFor({ timeout: 15_000 });
need((await c.locator("video").count()) === 0, "el vídeo sigue en la pantalla de la entrenadora");
need((await c.goto(`${B}/coach/videos/${share}`))?.status() === 404, "la página del vídeo sigue abierta");
need(psql(`select count(*) from "ThrowVideoComment" where "videoId"='${vids[0]}'`) === "1", "la atleta ha perdido el comentario");
log("dejar de compartir: 404 al momento y se cierra el vídeo abierto");

// 7) Los dos y «dejar de compartir todos» desde Privacidad; claro, oscuro y .hc
const version = psql(`select version from "Consent" where "userId"='${mine}' and purpose='COACH_VIDEO' order by "createdAt" desc limit 1`);
for (const v of vids) need((await p.request.post(`${B}/api/training/throw-videos/${v}/shares`, { data: { coachId, consent: true, version }, headers: { origin: B } })).ok(), "no se comparte por la API");
for (const u of [me, coach]) {
  const d = await mk(u, "dark");
  await d.goto(u === me ? `${B}/training/${sid}` : `${B}/coach/videos`, { waitUntil: "load" });
  await scan(d, `${u === me ? "sesión" : "lista"} oscuro`, false);
  await d.evaluate(() => document.documentElement.classList.add("hc"));
  await scan(d, `${u === me ? "sesión" : "lista"} hc`, false);
  await d.context().close();
}
await p.goto(`${B}/settings/privacy`, { waitUntil: "load" });
await p.getByRole("button", { name: "Dejar de compartir mis 2 vídeos" }).click();
await p.getByRole("button", { name: /Dejar de compartir/ }).waitFor({ state: "detached", timeout: 10_000 });
need(psql(`select count(*) from "ThrowVideoShare" where "coachId"='${coachId}'`) === "0", "quedan vídeos compartidos");
need(psql(`select granted from "Consent" where "userId"='${mine}' and purpose='COACH_VIDEO' order by "createdAt" desc limit 1`) === "f", "el consentimiento no consta retirado");
log("«dejar de compartir todos» desde Privacidad");

rmSync(dir, { recursive: true, force: true });
await browser.close();
if (errors.length) {
  console.error("✖ Fallos:\n" + errors.map((e) => " - " + e).join("\n"));
  process.exit(1);
}
console.log("✔ e2e:compartir-video");
