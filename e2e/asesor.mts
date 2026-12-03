// E2E del Bloque NC11 de v3.5 (asesor de nutrición, foto con ingredientes no visibles, tendencias con IA local e informe PDF)
// en un móvil de 390 px. Build de producción; el servidor se arranca con LOCAL_AI_ONLY=true y LOCAL_AI_BASE_URL apuntando al servidor
// simulado de este script (sin LIFEOS_FAKE_AI). Datos sintéticos.
//   sh scripts/dev/e2e.sh e2e:asesor
// 1) consejos por reglas (hierro bajo, sodio alto, días sin registro) · 2) «Redactar» con la IA local: lo que recibe son solo agregados de
//    dieta (nada de sueño, VFC, peso ni energía) · 3) una frase de recuperación o ciclo de la respuesta se omite con aviso ·
// 4) tendencia de 4 semanas con «sin datos» · 5) IA local apagada → mensaje y lo determinista sigue · 6) foto: lo que no se ve llega
//    desmarcado y no cuenta · 7) PDF del informe con el aviso de autoría y los días vacíos · 8) otra cuenta · 9) axe en claro, oscuro y .hc.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";

import { chromium } from "playwright-core";
import { extractText, getDocumentProxy } from "unpdf";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3100";
const PORT = Number(process.env.E2E_LOCAL_AI_PORT ?? 39998);
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const stamp = Date.now();

// ---- IA local simulada ----------------------------------------------------------------------------------------------
const prompts: string[] = [];
let down = false;
let leak = false;
const stub = createServer((req, res) => {
  if (req.url === "/health") return void res.writeHead(down ? 500 : 200).end(down ? "down" : "ok");
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    prompts.push(body);
    const content = body.includes("image_url")
      ? { items: [{ name: "arroz blanco cocido", grams: 150 }], hidden: [{ name: "aceite de oliva", grams: 10, reason: "frito" }] }
      : leak
        ? { summary: "Tu ingesta de sodio es alta. Tu sueño de esta semana fue corto y tu ciclo influye. Bebe agua.", points: ["Reduce la sal.", "Mira tu VFC antes de entrenar."] }
        : { summary: "Tu hierro está bajo y tu sodio alto esta semana.", points: ["Añade legumbres.", "Reduce la sal."] };
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));
  });
});
await new Promise<void>((r) => stub.listen(PORT, "127.0.0.1", r));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const mk = async (name: string, ip: string, colorScheme: "light" | "dark" = "light") => {
  const email = `${name}${stamp}@test.dev`;
  const out = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", name, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = out.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear la cuenta");
  psql(`update "User" set "aiConsentAt"=now() where email='${email}'`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", colorScheme, hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(B + "/login");
  await page.fill("#email", email);
  await page.fill("#password", pw);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);
  return { page, uid: psql(`select id from "User" where email='${email}'`), email, pw };
};
const { page, uid, email, pw } = await mk("asesor", "10.78.0.1");
const other = await mk("otraase", "10.78.0.2");

// Datos: 5 de los últimos 7 días con hierro bajo y sodio alto; recuperación y peso con valores reconocibles
for (const i of [0, 1, 2, 3, 4]) {
  const d = `((now() at time zone 'Europe/Madrid')::date - ${i})`;
  psql(`insert into "Macros" (id, "userId", date, "mealType", "customName", "quantityG", kcal, "proteinG", "carbsG", "fatG", "ironMg", "sodiumMg") values ('e2eas${stamp}${i}', '${uid}', ${d}, 'LUNCH', 'Plato e2e', 300, 2000, 100, 250, 70, 5, 3500)`);
  psql(`insert into "RecoveryMetrics" (id, "userId", date, "sleepHours", "hrvRmssdMs", "bodyWeightKg", "updatedAt") values ('e2erc${stamp}${i}', '${uid}', ${d}, 4.37, 73.9, 67.43, now())`);
}
const noOverflow = async (p: typeof page, where: string) => {
  const w = await p.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};
const need = (ok: boolean, msg: string) => ok || errors.push(msg);

// 1 · Consejos por reglas
await page.goto(`${B}/nutrition/asesor`);
await page.getByTestId("advisor-tips").waitFor();
need(await page.getByTestId("tip-low:iron").isVisible(), "falta el consejo de hierro bajo");
need(await page.getByTestId("tip-high:sodium").isVisible(), "falta el consejo de sodio alto");
need(!(await page.getByTestId("tip-log").count()), "5 de 7 días registrados no debe avisar de registro");
const href = await page.getByTestId("tip-low:iron").getByRole("link", { name: "Ver más" }).getAttribute("href");
need(href === "/nutrition/ricos-en?n=iron", `enlace del hierro: ${href}`);
await noOverflow(page, "/nutrition/asesor");
log("consejos por reglas: hierro bajo con enlace, sodio alto, sin aviso de registro");

// 2 · Redactar con la IA local: solo agregados
await page.getByTestId("advisor-ai-tips").getByRole("button", { name: "Redactar con la IA local" }).click();
await page.getByTestId("advisor-ai-tips").getByTestId("advisor-draft").waitFor({ timeout: 15_000 });
const sent = prompts.filter((p) => !p.includes("image_url")).join("\n");
need(sent.includes("sodio") || sent.includes("Sodio"), "el prompt no lleva los agregados de dieta");
for (const secret of ["4.37", "73.9", "67.43", "4,37"]) need(!sent.includes(secret), `la IA local recibió un dato de recuperación o peso (${secret})`);
need(!/disponibilidad|availability|objetivo de kcal|isak/i.test(sent.replace(/Reglas:[^"]*/g, "")), "la IA local recibió energía o salud cifrada");
log("redacción: el prompt lleva medias de dieta y nada de sueño, VFC, peso ni energía");

// 3 · La respuesta cita recuperación y ciclo → se omite con aviso
leak = true;
await page.getByTestId("advisor-ai-tips").getByRole("button", { name: "Redactar con la IA local" }).click();
await page.getByTestId("advisor-omitted").waitFor({ timeout: 15_000 });
const draft = (await page.getByTestId("advisor-draft").first().innerText()).toLowerCase();
need(!/sue[ñn]o|ciclo|vfc/.test(draft), `el borrador conserva texto de recuperación o ciclo: ${draft}`);
need(draft.includes("sodio"), "el borrador perdió la frase válida");
leak = false;
log("frases de recuperación y ciclo omitidas con aviso");

// 4 · Tendencia de 4 semanas
const rows = await page.getByTestId("trend-table").locator("tbody tr").count();
need(rows === 4, `la tendencia debe tener 4 semanas (${rows})`);
need((await page.getByTestId("trend-table").innerText()).includes("sin datos"), "la semana sin registro debe decir «sin datos»");
need((await page.getByTestId("trend-summary").innerText()).includes("Energía"), "falta el resumen en texto de la tendencia");
await page.getByTestId("advisor-ai-trends").getByRole("button", { name: "Redactar con la IA local" }).click();
await page.getByTestId("advisor-ai-trends").getByTestId("advisor-draft").waitFor({ timeout: 15_000 });
log("tendencia de 4 semanas con «sin datos» y redacción");

// 5 · IA local apagada
down = true;
await page.waitForTimeout(3500);
await page.getByTestId("advisor-ai-tips").getByRole("button", { name: "Redactar con la IA local" }).click();
await page.getByTestId("advisor-error").getByText(/IA local no está disponible/).waitFor({ timeout: 10_000 });
need(await page.getByTestId("tip-low:iron").isVisible(), "sin IA local los consejos deterministas deben seguir");
down = false;
await page.waitForTimeout(3500);
log("IA local apagada: mensaje claro y consejos deterministas intactos");

// 6 · Foto: ingrediente que no se ve, desmarcado
await page.goto(`${B}/nutrition`);
await page.getByTestId("add-menu").click();
await page.getByRole("dialog").getByRole("button", { name: "Foto del plato" }).click();
await page.getByLabel("Anotar desde una foto (IA)").setInputFiles({ name: "plato.png", mimeType: "image/png", buffer: PNG });
const hidden = page.getByTestId("photo-hidden");
await hidden.waitFor({ timeout: 20_000 });
need(!(await hidden.getByRole("checkbox").isChecked()), "lo que no se ve debe llegar desmarcado");
const anotar = page.getByRole("button", { name: /^Anotar \d+/ });
const n0 = await anotar.innerText();
await hidden.getByRole("checkbox").check();
const n1 = await anotar.innerText();
need(n0 !== n1 || /Anotar 0/.test(n0), `marcar el oculto no cambia el recuento (${n0} → ${n1})`);
await noOverflow(page, "foto con ocultos");
log("foto: ingrediente no visible desmarcado y fuera del recuento hasta marcarlo");

// 7 · PDF
const pdf = await page.request.get(`${B}/api/nutrition/informe/pdf`);
need(pdf.status() === 200, `PDF: estado ${pdf.status()}`);
need((pdf.headers()["content-type"] ?? "").includes("application/pdf"), "PDF: tipo de contenido");
const buf = new Uint8Array(await pdf.body());
need(String.fromCharCode(...buf.slice(0, 5)) === "%PDF-", "PDF: cabecera");
const { text } = await extractText(await getDocumentProxy(buf), { mergePages: true });
need(text.includes("David Ornelas Luna"), "PDF: falta el aviso de autoría");
need(/Días sin registro/.test(text), "PDF: faltan los días sin registro");
need(/Hierro/.test(text) && /Sodio/.test(text), "PDF: faltan nutrientes");
need(!/https?:\/\/|localhost|\b\d{1,3}(\.\d{1,3}){3}\b|67[.,]43|73[.,]9/.test(text), "PDF: datos de la instalación, peso o recuperación");
const bad = await page.request.get(`${B}/api/nutrition/advisor`);
need(bad.status() === 405, `GET /api/nutrition/advisor debe dar 405 (${bad.status()})`);
log("PDF: aviso de autoría, días sin registro y nada de peso ni recuperación");

// 8 · Otra cuenta
await other.page.goto(`${B}/nutrition/asesor`);
need(!(await other.page.getByTestId("tip-low:iron").count()), "otra cuenta ve consejos de la primera");
need((await other.page.getByTestId("tip-nodata").innerText()).includes("Aún sin datos"), "otra cuenta sin datos debe verlo así");
const otherPdf = await other.page.request.get(`${B}/api/nutrition/informe/pdf`);
const otherText = (await extractText(await getDocumentProxy(new Uint8Array(await otherPdf.body())), { mergePages: true })).text;
need(!/Hierro/.test(otherText) || /sin datos/i.test(otherText), "el PDF de otra cuenta lleva datos ajenos");
log("otra cuenta: sin datos de la primera ni en la página ni en el PDF");

// 9 · axe en claro, oscuro y .hc
const check = async (p: typeof page, tag: string) => {
  await p.goto(`${B}/nutrition/asesor`, { waitUntil: "load" });
  await p.getByTestId("trend-table").waitFor();
  errors.push(...(await a11y(p, `/nutrition/asesor (${tag})`)));
  await noOverflow(p, tag);
};
await check(page, "claro");
await page.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(page, "hc claro");
await page.request.patch(B + "/api/settings/prefs", { data: { highContrast: false } });
const dark = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", colorScheme: "dark", extraHTTPHeaders: { "x-forwarded-for": "10.78.0.3" } });
const dp = await dark.newPage();
await dp.goto(B + "/login");
await dp.fill("#email", email);
await dp.fill("#password", pw);
await Promise.all([dp.waitForURL((u) => !u.pathname.startsWith("/login")), dp.click("button[type=submit]")]);
await check(dp, "oscuro");
await dp.request.patch(B + "/api/settings/prefs", { data: { highContrast: true } });
await check(dp, "hc oscuro");
log("axe en claro, oscuro y .hc");

await browser.close();
stub.closeAllConnections?.();
stub.close();
if (errors.length) {
  console.error("\nFALLOS:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log("e2e:asesor OK");
