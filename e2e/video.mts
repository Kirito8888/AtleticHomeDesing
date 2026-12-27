// v3.16 V1 · Vídeo de lanzamientos a 390 px (vídeo sintético de 30 s hecho con ffmpeg): elijo el vídeo, marco 4 s, se sube
// SOLO ese trozo y pesa en proporción; lo veo fotograma a fotograma (cada fotograma lleva su número dibujado) y a cámara
// lenta; edito la sesión quitando un intento anterior y el vídeo sigue en el suyo; borro su intento y queda suelto, lo
// asigno; papelera y vuelta; otra cuenta y la entrenadora 404; un fichero que no se puede cortar no se sube; un vídeo que
// falta en disco se dice sin error; exportación; axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:video
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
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

// 30 s a 60 fps en .mov (H.264 con B-frames, fotograma clave cada segundo y sonido). Arriba, el nº de fotograma en binario
// (11 bloques); abajo, ruido, para que el peso sea proporcional a la duración.
const dir = mkdtempSync(path.join(tmpdir(), "atlenza-video-"));
const MOV = path.join(dir, "lanzamiento.mov");
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=176x96:r=60:d=30,format=yuv420p,geq=lum='if(lt(Y,48),16+219*mod(floor(N/pow(2,floor(X/16))),2),90+40*random(1))':cb=128:cr=128", "-f", "lavfi", "-i", "sine=440:d=30", "-c:v", "libx264", "-preset", "veryfast", "-g", "60", "-keyint_min", "60", "-sc_threshold", "0", "-bf", "2", "-b:v", "900k", "-maxrate", "900k", "-bufsize", "900k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", MOV]);
const srcSize = statSync(MOV).size;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 210;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("video");
const other = mkUser("videob");
const coach = mkUser("videoc", "COACH");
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
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

/** Nº de fotograma que se VE: se lee de los bloques dibujados, no del contador. */
const seen = (p: Page, label: string) =>
  p.evaluate((l) => {
    const v = document.querySelector(`video[aria-label="${l}"]`) as HTMLVideoElement;
    const c = document.createElement("canvas");
    c.width = 176;
    c.height = 96;
    const g = c.getContext("2d")!;
    g.drawImage(v, 0, 0, 176, 96);
    let n = 0;
    for (let i = 0; i < 11; i++) if (g.getImageData(i * 16 + 8, 20, 1, 1).data[1] > 128) n += 2 ** i;
    return n;
  }, label);
const expectFrame = async (p: Page, label: string, want: number, what: string) => {
  let got = -1;
  for (let i = 0; i < 40; i++) {
    got = await seen(p, label);
    if (got === want) return;
    await p.waitForTimeout(100);
  }
  need(false, `${what}: se ve el fotograma ${got}, debería ser el ${want}`);
};
const setRange = async (p: Page, n: number) => {
  await p.getByRole("slider", { name: "Fotograma" }).fill(String(n));
};

const p = await mk(me);
const created = await p.request.post(B + "/api/training/sessions", { data: { date: today, type: "TECHNICAL", status: "COMPLETED", sessionRpe: 5, durationSec: 3600, title: "Lanzamientos", technical: { event: "JAVELIN", implementWeightG: 800, isCompetition: false, attempts: [50, 51, 52].map((markM) => ({ markM, isFoul: false, isMeasured: true })) } } });
need(created.status() === 201 || created.ok(), `alta de la sesión: ${created.status()}`);
const sid = ((await created.json()) as { id: string }).id;
const ids = psql(`select a.id from "TechnicalAttempt" a join "TechnicalSession" t on t.id=a."technicalSessionId" where t."sessionId"='${sid}' order by a."order"`).split("\n");

// 1) Marcar y subir solo el trozo
await p.goto(`${B}/training/${sid}`, { waitUntil: "load" });
const chunk = "mediabunny";
need(!(await p.content()).includes(chunk), "la librería de corte no debería cargarse con la página");
await p.getByRole("button", { name: "Añadir vídeo, intento 2" }).click();
const cutter = p.getByTestId("video-cutter");
await cutter.waitFor();
need(/no entran en las copias/.test(await cutter.innerText()), "falta el aviso de que los vídeos no entran en las copias");
await p.getByTestId("video-usage").waitFor();
need(/0 MB de 1 GB/.test(await p.getByTestId("video-usage").innerText()), "falta el contador de espacio");
await cutter.locator("input[type=file]").setInputFiles({ name: "roto.mov", mimeType: "video/quicktime", buffer: Buffer.from("esto no es un vídeo") });
await cutter.getByRole("alert").waitFor();
need(/no se ha subido nada/.test(await cutter.getByRole("alert").innerText()), "un fichero que no se puede cortar debe decirlo");
need(await cutter.getByRole("button", { name: "Cortar y subir" }).isDisabled(), "con un fichero ilegible no se puede subir");
const sent: Array<{ url: string; size: number }> = [];
p.on("request", (r) => {
  if (r.method() === "POST") sent.push({ url: r.url(), size: Number(r.headers()["content-length"] ?? r.postDataBuffer()?.length ?? 0) });
});
await cutter.locator("input[type=file]").setInputFiles(MOV);
await p.getByTestId("source-fps").waitFor({ timeout: 20_000 });
need(/60 fps/.test(await p.getByTestId("source-fps").innerText()), "no dice los fps del fichero");
need(/de 1800/.test(await p.getByTestId("frame-readout").innerText()), `nº de fotogramas del original: ${await p.getByTestId("frame-readout").innerText()}`);
await setRange(p, 630); // 10,5 s: a mitad entre fotogramas clave
await expectFrame(p, "Vídeo elegido", 630, "original");
await cutter.getByRole("button", { name: /Marcar inicio/ }).click();
await setRange(p, 869); // 4 s justos (240 fotogramas)
await cutter.getByRole("button", { name: /Marcar fin/ }).click();
need(/Trozo de 4 s/.test(await p.getByTestId("cut-estimate").innerText()), `estimación: ${await p.getByTestId("cut-estimate").innerText()}`);
const scanCut = [...(await a11y(p, "cortar vídeo", WCAG22)), ...(await smallTargets(p))];
errors.push(...scanCut.map((x: unknown) => `a11y cortar: ${JSON.stringify(x)}`));
if (process.env.SHOTS_DIR) await p.screenshot({ path: path.join(process.env.SHOTS_DIR, "video-cortar.png"), fullPage: true }).catch(() => undefined);
await cutter.getByRole("button", { name: "Cortar y subir" }).click();
const view = p.getByRole("button", { name: "Ver vídeo, intento 2" });
await view.waitFor({ timeout: 20_000 });
const [vid, bytes, rel] = psql(`select id,bytes,path from "ThrowVideo" where "userId"='${mine}'`).split("|");
const ratio = Number(bytes) / srcSize;
need(ratio > 0.1 && ratio < 0.2, `4 s de 30 (más ≤ 1 s de arranque) deberían pesar entre el 10 y el 20 %: ${(ratio * 100).toFixed(1)} %`);
need(sent.filter((r) => r.size > 50_000).every((r) => r.url.includes("/api/training/throw-videos")) && sent.every((r) => r.size < srcSize / 2), `se ha enviado más que el trozo: ${JSON.stringify(sent)}`);
need(psql(`select "attemptId" from "ThrowVideo" where id='${vid}'`) === ids[1], "el vídeo no está en el intento 2");
const file = [path.resolve(process.env.UPLOAD_DIR ?? "uploads", mine, rel), path.resolve(".next/standalone", process.env.UPLOAD_DIR ?? "uploads", mine, rel)].find((f) => existsSync(f));
need(Boolean(file), "no encuentro el fichero cifrado");
if (file) need(statSync(file).size === Number(bytes) + 28 && !readFileSync(file).includes(Buffer.from("ftyp")), "el vídeo está en claro en el disco");
log(`corte: 4 s de 30 → ${(Number(bytes) / 1024).toFixed(0)} KB de ${(srcSize / 1024).toFixed(0)} KB (${(ratio * 100).toFixed(1)} %), cifrado en disco`);

// 2) Verlo fotograma a fotograma y a cámara lenta
await view.click();
const viewer = p.getByTestId("video-viewer");
await viewer.locator("video").waitFor({ timeout: 20_000 });
await p.waitForFunction(() => !(document.querySelector('input[aria-label="Fotograma"]') as HTMLInputElement | null)?.disabled, null, { timeout: 20_000 });
const NAME = "Vídeo del intento 2";
need(/de 24[0-2] /.test(await p.getByTestId("frame-readout").innerText()), `el trozo debería tener 240 fotogramas: ${await p.getByTestId("frame-readout").innerText()}`);
await expectFrame(p, NAME, 630, "primer fotograma del trozo");
const next = viewer.getByRole("button", { name: "Avanzar 1 fotograma", exact: true });
for (let i = 1; i <= 5; i++) {
  await next.click();
  await expectFrame(p, NAME, 630 + i, `avance ${i}`);
}
await viewer.getByRole("button", { name: "Retroceder 1 fotograma", exact: true }).click();
await expectFrame(p, NAME, 634, "retroceso");
await viewer.getByRole("button", { name: "Avanzar 10 fotogramas" }).click();
await expectFrame(p, NAME, 644, "avance de 10");
await setRange(p, 239);
await expectFrame(p, NAME, 869, "último fotograma del trozo");
await setRange(p, 0);
await expectFrame(p, NAME, 630, "vuelta al inicio");
await viewer.getByRole("radio", { name: "⅛" }).click();
await viewer.getByRole("button", { name: "Reproducir" }).click();
await p.waitForTimeout(1500);
const rate = await p.evaluate(() => (document.querySelector("[data-testid=video-viewer] video") as HTMLVideoElement).playbackRate);
await viewer.getByRole("button", { name: "Pausar" }).click();
const at = Number(/Fotograma (\d+)/.exec(await p.getByTestId("frame-readout").innerText())?.[1]);
need(rate === 0.125 && at > 2 && at < 40, `a ⅛, en 1,5 s deberían pasar ~11 fotogramas: van ${at} a velocidad ${rate}`);
await expectFrame(p, NAME, 630 + at - 1, "al pausar, la imagen es la del contador");
errors.push(...[...(await a11y(p, "ver vídeo", WCAG22)), ...(await smallTargets(p))].map((x: unknown) => `a11y ver: ${JSON.stringify(x)}`));
if (process.env.SHOTS_DIR) await p.screenshot({ path: path.join(process.env.SHOTS_DIR, "video-ver.png"), fullPage: true }).catch(() => undefined);
need((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, "la página se desborda a 390 px");
await viewer.getByRole("button", { name: "Cerrar" }).click();
log("visor: 240 fotogramas, cada paso enseña el suyo; cámara lenta a ⅛");

// 3) Editar la sesión desde el formulario: quito el intento 1; el vídeo sigue en el suyo (que pasa a ser el 1)
await p.goto(`${B}/training/${sid}/edit`, { waitUntil: "load" });
await p.waitForTimeout(800);
await p.getByRole("button", { name: "Borrar intento 1", exact: true }).click();
await p.getByLabel("Marca intento 1 en metros").fill("55,5");
await p.getByRole("button", { name: /^Guardar/ }).last().click();
await p.waitForURL((u) => !u.pathname.endsWith("/edit"), { timeout: 15_000 });
const link = psql(`select a.id||'|'||a."order"||'|'||a."markM" from "ThrowVideo" v join "TechnicalAttempt" a on a.id=v."attemptId" where v.id='${vid}'`);
need(link === `${ids[1]}|1|55.5`, `tras editar, el vídeo no sigue en su intento: ${link}`);
await p.goto(`${B}/training/${sid}`, { waitUntil: "load" });
await p.getByRole("button", { name: "Ver vídeo, intento 1" }).waitFor();
log("editar: el vídeo sigue en su intento aunque cambien el número y la marca");

// 4) Se borra su intento → queda suelto y se asigna al otro
await p.goto(`${B}/training/${sid}/edit`, { waitUntil: "load" });
await p.waitForTimeout(800);
await p.getByRole("button", { name: "Borrar intento 1", exact: true }).click();
await p.getByRole("button", { name: /^Guardar/ }).last().click();
await p.waitForURL((u) => !u.pathname.endsWith("/edit"), { timeout: 15_000 });
await p.goto(`${B}/training/${sid}`, { waitUntil: "load" });
await p.getByTestId("loose-videos").waitFor();
need(await p.getByRole("button", { name: /Ver vídeo, intento/ }).count() === 0, "el vídeo ha pasado solo a otro intento");
await p.getByTestId("loose-videos").getByRole("combobox").selectOption(ids[2]);
await p.getByRole("button", { name: "Ver vídeo, intento 1" }).waitFor({ timeout: 10_000 });
log("intento quitado: el vídeo queda «sin intento» y se asigna a mano");

// 5) Aislamiento
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('tv${stamp}','${uid(coach.email)}','${mine}','ACTIVE',true,'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}',now())`);
for (const who of [other, coach]) {
  const o = await mk(who);
  for (const q of ["", `?athleteId=${mine}`]) {
    need((await o.request.get(`${B}/api/training/throw-videos/${vid}${q}`)).status() === 404, `${who.email} no recibe 404${q}`);
    need((await o.request.delete(`${B}/api/training/throw-videos/${vid}${q}`)).status() === 404, `${who.email} puede borrar${q}`);
  }
  need((await o.request.post(`${B}/api/training/throw-videos?attemptId=${ids[2]}&durationMs=10`, { headers: { "content-type": "video/mp4", origin: B }, data: Buffer.from("....ftypisom........") })).status() === 404, `${who.email} puede subir a mi intento`);
  if (who === coach) need(!/Ver vídeo|throw-video/.test(await (await o.request.get(`${B}/coach/session/${sid}?athlete=${mine}`)).text()), "la entrenadora ve que hay vídeo");
  await o.context().close();
}
const anon = await browser.newContext();
need((await anon.request.get(`${B}/api/training/throw-videos/${vid}`)).status() === 401, "sin sesión debería dar 401");
await anon.close();
log("aislamiento: otra atleta y su entrenadora 404; sin sesión 401");

// 6) Papelera y vuelta
const del = (await (await p.request.delete(`${B}/api/training/sessions/${sid}`)).json()) as { trashId: string };
need((await p.request.get(`${B}/api/training/throw-videos/${vid}`)).status() === 404, "en la papelera el vídeo no se sirve");
const back = await p.request.post(`${B}/api/trash/${del.trashId}/restore`, { data: {} });
need(back.ok(), `deshacer: ${back.status()}`);
need((await p.request.get(`${B}/api/training/throw-videos/${vid}`)).ok(), "al deshacer, el vídeo no vuelve");
const exp = await (await p.request.get(`${B}/api/account/export?modules=training`)).text();
need(exp.includes(vid) && !exp.includes("throws/"), "la exportación no lleva los datos del vídeo (o enseña su ruta)");
log("papelera: va y vuelve con la sesión; exportación con sus datos");

// 7) Falta el fichero (copia restaurada): se dice, sin error, y se puede borrar. Claro, oscuro y .hc
errors.push(...(await a11y(p, "sesión con vídeo")).map((x: unknown) => `a11y sesión: ${JSON.stringify(x)}`));
if (file) rmSync(file);
const d = await mk(me, "dark");
const res = await d.goto(`${B}/training/${sid}`, { waitUntil: "load" });
need(res?.status() === 200 && /Vídeo no disponible/.test(await d.locator("main").innerText()), "sin el fichero debería decir «vídeo no disponible»");
errors.push(...(await a11y(d, "sesión oscuro")).map((x: unknown) => `a11y oscuro: ${JSON.stringify(x)}`));
await d.evaluate(() => document.documentElement.classList.add("hc"));
errors.push(...(await a11y(d, "sesión hc")).map((x: unknown) => `a11y hc: ${JSON.stringify(x)}`));
await d.getByRole("button", { name: "Borrar vídeo, intento 1" }).click();
await d.getByRole("alertdialog").getByRole("button", { name: "Borrar vídeo" }).click();
await d.getByRole("button", { name: "Añadir vídeo, intento 1" }).waitFor({ timeout: 10_000 });
need(psql(`select count(*) from "ThrowVideo" where "userId"='${mine}'`) === "0", "el vídeo no se ha borrado");
log("fichero ausente: «vídeo no disponible» sin error, y se borra");

rmSync(dir, { recursive: true, force: true });
await browser.close();
if (errors.length) {
  console.error("✖ Fallos:\n" + errors.map((e) => " - " + e).join("\n"));
  process.exit(1);
}
console.log("✔ e2e:video");
