// v3.17 V2 · Comparar dos vídeos a 390 px. Vídeos sintéticos de ffmpeg con su número de fotograma dibujado en la imagen
// (11 bloques): A a 60 fps y B a 240 fps, verticales. Se marcan las sueltas en pantalla; a 0 ms cada uno enseña la suya;
// paso a paso y a 0,25× siguen alineados (se lee la IMAGEN, no el contador); apaisado = uno encima del otro; ampliar;
// navegador que no puede con los dos; vídeo que falta; otra cuenta y la entrenadora 404; axe en claro, oscuro y .hc.
//   BASE_URL=http://localhost:3000 npm run e2e:comparar-video
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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

const dir = mkdtempSync(path.join(tmpdir(), "atlenza-comparar-"));
const make = (name: string, w: number, h: number, fps: number, seconds: number) => {
  const out = path.join(dir, name);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=black:s=${w}x${h}:r=${fps}:d=${seconds},format=yuv420p,geq=lum='if(lt(Y,48),16+219*mod(floor(N/pow(2,floor(X/16))),2),90)':cb=128:cr=128`, "-c:v", "libx264", "-preset", "veryfast", "-g", String(fps), "-bf", "0", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
  return readFileSync(out);
};
const CLIP_A = make("a.mp4", 176, 320, 60, 3); // 180 fotogramas
const CLIP_B = make("b.mp4", 176, 320, 240, 2); // 480 fotogramas
const CLIP_C = make("c.mp4", 320, 176, 60, 2); // apaisado

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let ip = 120;
const stamp = Date.now();
const mkUser = (n: string, role = "ATHLETE") => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", n, "--role", role, "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("cmp");
const other = mkUser("cmpb");
const coach = mkUser("cmpc", "COACH");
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

const p = await mk(me);
const session = async (title: string, weight: number, marks: number[]) => {
  const res = await p.request.post(B + "/api/training/sessions", { data: { date: today, type: "TECHNICAL", status: "COMPLETED", sessionRpe: 5, durationSec: 3600, title, technical: { event: "JAVELIN", implementWeightG: weight, isCompetition: false, attempts: marks.map((markM) => ({ markM, isFoul: false, isMeasured: true })) } } });
  need(res.ok(), `alta de la sesión: ${res.status()}`);
  const id = ((await res.json()) as { id: string }).id;
  return psql(`select a.id from "TechnicalAttempt" a join "TechnicalSession" t on t.id=a."technicalSessionId" where t."sessionId"='${id}' order by a."order"`).split("\n");
};
const s1 = await session("Jabalina 800", 800, [51, 52]);
const s2 = await session("Jabalina 700", 700, [55]);
const upload = async (attemptId: string, clip: Buffer, ms: number) => {
  const res = await p.request.post(`${B}/api/training/throw-videos?attemptId=${attemptId}&durationMs=${ms}`, { headers: { "content-type": "video/mp4", origin: B }, data: clip });
  need(res.status() === 201, `subida: ${res.status()}`);
  return ((await res.json()) as { id: string }).id;
};
const vA = await upload(s1[0], CLIP_A, 3000);
const vB = await upload(s2[0], CLIP_B, 2000);
const vC = await upload(s1[1], CLIP_C, 2000);

/** Nº de fotograma que se VE en el vídeo A o B. */
const seen = (page: Page, letter: string) =>
  page.evaluate((l) => {
    const v = document.querySelector(`video[aria-label="Vídeo ${l}"]`) as HTMLVideoElement;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const g = c.getContext("2d")!;
    g.drawImage(v, 0, 0);
    let n = 0;
    for (let i = 0; i < 11; i++) if (g.getImageData(i * 16 + 8, 20, 1, 1).data[1] > 128) n += 2 ** i;
    return n;
  }, letter);
const expectPair = async (page: Page, a: number, b: number, what: string) => {
  let got = [-1, -1];
  for (let i = 0; i < 40; i++) {
    got = [await seen(page, "A"), await seen(page, "B")];
    if (got[0] === a && got[1] === b) return;
    await page.waitForTimeout(100);
  }
  need(false, `${what}: se ven ${got[0]} y ${got[1]}, deberían ser ${a} y ${b}`);
};
const axe = async (page: Page, what: string) => errors.push(...[...(await a11y(page, what, WCAG22)), ...(await smallTargets(page))].map((x: unknown) => `a11y ${what}: ${JSON.stringify(x)}`));
const choose = async (page: Page, a: string, b: string) => {
  await page.getByRole("combobox", { name: "Vídeo A" }).selectOption(a);
  await page.getByRole("combobox", { name: "Vídeo B" }).selectOption(b);
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// 1) Entrar desde el intento, elegir y filtrar por implemento
await p.goto(`${B}/training`, { waitUntil: "load" });
await p.getByRole("link", { name: "Comparar vídeos de lanzamientos" }).click();
await p.waitForURL((u) => u.pathname === "/training/videos");
await p.goto(`${B}/training/videos?a=${vA}`, { waitUntil: "load" });
await p.waitForTimeout(1000);
need((await p.getByRole("combobox", { name: "Vídeo A" }).inputValue()) === vA, "?a= no preselecciona");
const optB = p.getByRole("combobox", { name: "Vídeo B" }).locator("option");
const texts = (await optB.allInnerTexts()).join(" | ");
need(/55,00? m|55 m/.test(texts) && /Jabalina 700 g/.test(texts) && /Completo/.test(texts), `el selector no enseña marca, peso y tipo: ${texts}`);
await p.getByRole("radio", { name: "Jabalina 700 g" }).click();
need((await optB.count()) === 2, `filtrar por 700 g debería dejar un vídeo: ${await optB.count()}`);
await p.getByRole("radio", { name: "Todos" }).click();
await p.getByRole("combobox", { name: "Vídeo B" }).selectOption(vB);
log("selector: fecha, marca, peso y tipo, con filtro por implemento");

// 2) Marcar las dos sueltas ahí mismo: A en el fotograma 90 (1,5 s) y B en el 240 (1 s)
const mark = async (letter: string, frame: number, fps: number) => {
  const form = p.getByTestId(`mark-${letter}`);
  await form.waitFor({ timeout: 20_000 });
  need((await form.getByRole("textbox").inputValue()) === String(fps), `los fps propuestos de ${letter} no son ${fps}`);
  await form.getByRole("slider", { name: "Fotograma" }).fill(String(frame));
  await form.getByText(`Fotograma ${frame + 1} de`).waitFor();
  await form.getByRole("button", { name: "Marcar la suelta aquí" }).click();
  await p.getByTestId(`frame-${letter}`).waitFor({ timeout: 10_000 });
};
await axe(p, "marcar la suelta");
await mark("A", 90, 60);
await mark("B", 240, 240);
need(psql(`select round("releaseS"::numeric,3)||'/'||"captureFps" from "ThrowVideo" where id in ('${vA}','${vB}') order by "captureFps"`) === "1.500/60\n1.000/240", "la suelta y los fps no se han guardado");
await p.getByTestId("compare-controls").waitFor();
await expectPair(p, 90, 240, "a 0 ms los dos sueltan");
need((await p.getByTestId("compare-videos").getAttribute("data-layout")) === "side", "dos verticales deberían ir uno al lado del otro");
const boxes = await Promise.all(["A", "B"].map((l) => p.getByTestId(`pane-${l}`).boundingBox()));
need(Math.abs(boxes[0]!.y - boxes[1]!.y) < 2 && boxes[1]!.x > boxes[0]!.x, "no están uno al lado del otro");
log("sueltas marcadas y guardadas: a 0 ms se ven los fotogramas 90 y 240");

// 3) Paso a paso: B avanza de uno en uno y A cambia cada 4
for (let n = 1; n <= 8; n++) {
  await button(p, "Avanzar 1 paso").click();
  await expectPair(p, 90 + Math.floor(n / 4), 240 + n, `paso +${n}`);
}
await button(p, "Retroceder 10 pasos").click();
await expectPair(p, 89, 238, "−10 desde +8");
await button(p, "Ir a la suelta").click();
await expectPair(p, 90, 240, "vuelta a la suelta");
log("paso a paso: un paso = 1 fotograma de 240 fps; el de 60 cambia cada 4");

// 4) A 0,25×: alineados mientras se reproduce (margen 50 ms) y exactos al pausar
await p.getByRole("slider", { name: "Instante" }).fill("0");
await p.waitForTimeout(400);
const onScreen: number[] = []; // separación entre las IMÁGENES, en ms
await button(p, "Reproducir").click();
const gaps: number[] = [];
for (let i = 0; i < 16; i++) {
  await p.waitForTimeout(400);
  const both = await p.evaluate(() => ["A", "B"].map((l) => (document.querySelector(`video[aria-label="Vídeo ${l}"]`) as HTMLVideoElement).currentTime));
  if (both[1] > 0.05 && both[1] < 1.9) {
    gaps.push(Math.abs(both[0] - 1.5 - (both[1] - 1)));
    const img = await p.evaluate(() =>
      ["A", "B"].map((l) => {
        const v = document.querySelector(`video[aria-label="Vídeo ${l}"]`) as HTMLVideoElement;
        const c = document.createElement("canvas");
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        const g = c.getContext("2d")!;
        g.drawImage(v, 0, 0);
        let n = 0;
        for (let i = 0; i < 11; i++) if (g.getImageData(i * 16 + 8, 20, 1, 1).data[1] > 128) n += 2 ** i;
        return n;
      }),
    );
    onScreen.push(Math.round(Math.abs((img[0] - 90) / 60 - (img[1] - 240) / 240) * 1000));
  }
}
await button(p, "Pausar").click();
need(onScreen.length > 4 && Math.max(...onScreen) <= 60, `las imágenes se separan reproduciendo: ${onScreen} ms`);
need((await p.getByTestId("step-mode").count()) === 0, "Chromium puede con los dos: no debería pasar a modo por pasos");
need(gaps.length > 4 && Math.max(...gaps) < 0.05, `deriva reproduciendo a 0,25×: ${gaps.map((g) => Math.round(g * 1000))} ms`);
const ms = Number(/(-?\d+)/.exec((await p.getByTestId("compare-clock").innerText()).replace("−", "-"))?.[1]);
await p.waitForTimeout(500);
const [a, b] = [await seen(p, "A"), await seen(p, "B")];
need(a === 90 + Math.floor((b - 240) / 4), `al pausar no coinciden: ${a} y ${b}`);
need(ms > -500 && ms < 700, `a 0,25×, en 6,4 s desde −1500 ms deberían pasar ~1600 ms: ${ms}`);
log(`0,25×: imágenes separadas como mucho ${Math.max(...onScreen)} ms; al pausar, exactos (${a} y ${b})`);

// 5) Desfase a mano, sin guardarse
await button(p, "Ir a la suelta").click();
for (let i = 0; i < 4; i++) await button(p, "Adelantar el vídeo B").click();
await expectPair(p, 90, 244, "desfase +4 pasos");
need(/\+17 ms/.test(await p.getByTestId("compare-offset").innerText()), `desfase: ${await p.getByTestId("compare-offset").innerText()}`);
await button(p, "Quitar").click();
await expectPair(p, 90, 240, "desfase quitado");
await axe(p, "comparando");
if (process.env.SHOTS_DIR) await p.screenshot({ path: path.join(process.env.SHOTS_DIR, "comparar-video.png"), fullPage: true }).catch(() => undefined);
need((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, "la página se desborda a 390 px");

// 5b) v3.27 · Superpuestos: B encima de A en un lienzo, alineados; con opacidad 0 solo A y con 100 solo B
await p.getByRole("radio", { name: "Superpuestos" }).click();
/** Nº de fotograma que se ve en el lienzo superpuesto (con A o B en solitario según la opacidad). */
const canvasFrame = () =>
  p.getByTestId("overlay").locator("canvas").evaluate((c: HTMLCanvasElement) => {
    const g = c.getContext("2d")!;
    let n = 0;
    for (let i = 0; i < 11; i++) if (g.getImageData(i * 16 + 8, 20, 1, 1).data[1] > 128) n += 2 ** i;
    return n;
  });
const expectCanvas = async (frame: number, what: string) => {
  let got = -1;
  for (let i = 0; i < 40 && got !== frame; i++) {
    await p.waitForTimeout(100);
    got = await canvasFrame();
  }
  need(got === frame, `${what}: el lienzo enseña ${got}, debería ser ${frame}`);
};
const opacity = p.getByRole("slider", { name: "Opacidad de B" });
await opacity.fill("0");
await expectCanvas(90, "opacidad 0 = solo A");
await opacity.fill("100");
await expectCanvas(240, "opacidad 100 = solo B");
await button(p, "Avanzar 1 paso").click();
await expectCanvas(241, "superpuestos paso a paso");
await button(p, "Ir a la suelta").click();
await p.getByText("Colocar B encima de A").click();
await p.getByRole("slider", { name: "B hacia la derecha" }).fill("100");
await expectCanvas(90, "B apartado: debajo se ve A");
await button(p, "Restablecer").click();
await axe(p, "superpuestos");
need((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, "superpuestos se desborda a 390 px");
await p.getByRole("radio", { name: "Por separado" }).click();
await expectPair(p, 90, 240, "al volver a separados siguen alineados");
log("superpuestos: B encima de A, alineados, con opacidad y posición");

// 6) Uno a pantalla completa y alternar
await button(p, "Ampliar el vídeo A a pantalla completa").click();
need((await p.getByTestId("pane-A").isVisible()) && !(await p.getByTestId("pane-B").isVisible()), "ampliado solo debería verse A");
await p.getByRole("radio", { name: "Vídeo B" }).click();
need(await p.getByTestId("pane-B").isVisible(), "no alterna a B");
await button(p, "Avanzar 1 paso").click();
await expectPair(p, 90, 241, "ampliado sigue alineado");
await button(p, "Ver los dos").click();
log("desfase a mano y pantalla completa alternando");

// 7) Recargando no se guarda la comparación pero sí las sueltas; apaisado = uno encima del otro
await p.goto(`${B}/training/videos`, { waitUntil: "load" });
await p.waitForTimeout(800);
need((await p.getByRole("combobox", { name: "Vídeo A" }).inputValue()) === "", "la comparación no debería guardarse");
await choose(p, vA, vC);
await mark("B", 30, 60);
need((await p.getByTestId("compare-videos").getAttribute("data-layout")) === "stacked", "con uno apaisado deberían ir apilados");
await expectPair(p, 90, 30, "apaisado alineado");
log("la comparación no se guarda; apaisado: uno encima del otro");

// 8) Un navegador que no puede con los dos: avanza a saltos y alineado
const weak = await mk(me);
await weak.addInitScript(() => {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    return this.getAttribute("aria-label") === "Vídeo B" ? Promise.reject(new DOMException("sin recursos", "NotSupportedError")) : play.call(this);
  };
});
await weak.goto(`${B}/training/videos`, { waitUntil: "load" });
await weak.waitForTimeout(1000);
await choose(weak, vA, vB);
await weak.getByTestId("compare-controls").waitFor({ timeout: 20_000 });
await weak.getByRole("slider", { name: "Instante" }).fill("0");
await button(weak, "Reproducir").click();
await weak.getByTestId("step-mode").waitFor({ timeout: 10_000 });
await weak.waitForTimeout(2000);
await button(weak, "Pausar").click();
await weak.waitForTimeout(800);
const [wa, wb] = [await seen(weak, "A"), await seen(weak, "B")];
need(wb > 30 && wa === 90 + Math.floor((wb - 240) / 4), `modo por pasos: ${wa} y ${wb}`);
await weak.context().close();
log(`si no puede con dos a la vez, avanza a saltos y alineado (${wa} y ${wb})`);

// 9) Falta el fichero de uno: se dice y el otro se sigue viendo
const rel = psql(`select path from "ThrowVideo" where id='${vB}'`);
const file = [path.resolve(process.env.UPLOAD_DIR ?? "uploads", mine, rel), path.resolve(".next/standalone", process.env.UPLOAD_DIR ?? "uploads", mine, rel)].find((f) => existsSync(f));
need(Boolean(file), "no encuentro el fichero cifrado");
if (file) rmSync(file);
const d = await mk(me, "dark");
await d.goto(`${B}/training/videos`, { waitUntil: "load" });
await d.waitForTimeout(1000);
await choose(d, vA, vB);
await d.getByTestId("compare-controls").waitFor({ timeout: 20_000 });
need(/Vídeo no disponible/.test(await d.getByTestId("pane-B").innerText()), "no dice que B no está");
await button(d, "Avanzar 10 pasos").click();
let alone = -1;
for (let i = 0; i < 30 && alone !== 100; i++) {
  await d.waitForTimeout(100);
  alone = await seen(d, "A");
}
need(alone === 100, `con B ausente, A debería avanzar solo: ${alone}`);
await axe(d, "oscuro");
await d.evaluate(() => document.documentElement.classList.add("hc"));
await axe(d, "hc");
log("vídeo que falta: se dice y el otro se sigue viendo");

// 10) Solo la dueña
psql(`insert into "CoachAthlete"(id,"coachId","athleteId",status,"canPlan",scopes,"createdAt") values ('tc${stamp}','${uid(coach.email)}','${mine}','ACTIVE',true,'{LOAD,SESSIONS,RECOVERY,PLANNING,REPORTS}',now())`);
for (const who of [other, coach]) {
  const o = await mk(who);
  need((await o.request.patch(`${B}/api/training/throw-videos/${vA}`, { data: { releaseS: 0.5, captureFps: 60 }, headers: { origin: B } })).status() === 404, `${who.email} puede marcar la suelta`);
  const page = await (await o.request.get(`${B}/training/videos`)).text();
  need(!page.includes(vA) && !page.includes("Jabalina 700"), `${who.email} ve mis vídeos en el selector`);
  await o.context().close();
}
need(psql(`select round("releaseS"::numeric,3) from "ThrowVideo" where id='${vA}'`) === "1.500", "otra cuenta ha cambiado la suelta");
log("otra atleta y su entrenadora: 404 y selector vacío");

rmSync(dir, { recursive: true, force: true });
await browser.close();
if (errors.length) {
  console.error("✖ Fallos:\n" + errors.map((e) => " - " + e).join("\n"));
  process.exit(1);
}
console.log("✔ e2e:comparar-video");
