// E2E del Bloque NC3 de v3.4 (alimentos propios completos, foto de la etiqueta y receta desde texto) en un móvil de 390 px
// (build de producción, DATABASE_URL; el servidor se arranca con LOCAL_AI_ONLY=true y LOCAL_AI_BASE_URL apuntando al servidor
// simulado de este script, sin LIFEOS_FAKE_AI: lo que se prueba es la ruta real de la IA local).
//   BASE_URL=http://localhost:3100 npm run e2e:propios   (mejor: sh scripts/dev/e2e.sh e2e:propios)
// 1) formulario manual: grupos plegados, vitamina C, casilla de fibra (netos) · 2) código que no está en OFF → foto de la etiqueta
//    → borrador por ración convertido a 100 g → guardar; solo lo encuentra su dueña · 3) receta desde texto con una URL: la IA
//    no la recibe, ingredientes enlazados, uno sin enlazar, alternativa · 4) solo un enlace: mensaje claro ·
// 5) IA local apagada: 503 con mensaje claro y el formulario manual sigue guardando.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";

import { chromium } from "playwright-core";

import { a11y } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3100";
const PORT = Number(process.env.E2E_LOCAL_AI_PORT ?? 39998);
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const stamp = Date.now();

// ---- IA local simulada (OpenAI-compatible) ---------------------------------------------------------------------------
const prompts: string[] = [];
const stub = createServer((req, res) => {
  if (req.url === "/health") return void res.writeHead(200).end("ok");
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    prompts.push(body);
    const isImage = body.includes("image_url");
    const content = isImage
      ? { name: "Cereales e2e", brand: "Marca", basis: "serving", servingG: 40, kcal: 100, protein: 4, carbs: 20, fat: 1, nutrients: { fiber: 2, vitaminC: 6 } }
      : { name: "Arroz con cosas", servings: 2, ingredients: [{ line: "200 g de arroz", name: `Arroz e2e${stamp}`, grams: 200 }, { line: "una pizca de polvo de unicornio", name: `zzqxj${stamp}`, grams: null }] };
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));
  });
});
await new Promise<void>((r) => stub.listen(PORT, "127.0.0.1", r));

// PNG 1×1 válido (el navegador lo recodifica a JPEG antes de subirlo)
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const mk = async (name: string, ip: string) => {
  const email = `${name}${stamp}@test.dev`;
  const out = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", name, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = out.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear la cuenta");
  psql(`update "User" set "aiConsentAt"=now() where email='${email}'`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(B + "/login");
  await page.fill("#email", email);
  await page.fill("#password", pw);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);
  return { page, uid: psql(`select id from "User" where email='${email}'`) };
};
const { page, uid } = await mk("propios", "10.77.0.1");
const other = await mk("otra", "10.77.0.2");
const toast = (t: string | RegExp) => page.getByText(t).first().waitFor({ timeout: 8000 });
const noOverflow = async (where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};
const minH = async (loc: ReturnType<typeof page.locator>, what: string) => {
  const h = (await loc.boundingBox())?.height ?? 0;
  if (h < 44) errors.push(`${what} mide ${h}px (< 44)`);
};

// 1 · Formulario manual con todos los nutrientes, por grupos y plegado
await page.goto(`${B}/nutrition/micros#propios`);
const groups = page.getByTestId("own-food-groups");
await groups.waitFor();
if ((await groups.locator("details").count()) < 5) errors.push("faltan grupos de nutrientes en el formulario");
if ((await groups.locator("details[open]").count()) !== 0) errors.push("los grupos deben empezar plegados");
for (const s of await groups.locator("summary").all()) await minH(s, "resumen de grupo");
await page.fill("#of-name", `Arroz e2e${stamp} blanco`);
await page.fill("#of-core-kcal", "130");
await page.fill("#of-core-protein", "2,7");
await page.fill("#of-core-carbs", "30");
await page.fill("#of-core-fat", "0,3");
await groups.locator("summary", { hasText: "Hidratos y fibra" }).click();
await page.fill("#of-n-fiber", "5");
await groups.locator("summary", { hasText: "Vitaminas" }).click();
await page.fill("#of-n-vitaminC", "12");
await page.getByLabel(/La etiqueta incluye la fibra/).check();
await noOverflow("formulario de alimento propio");
errors.push(...(await a11y(page, "formulario de alimento propio")));
await page.getByRole("button", { name: "Guardar alimento" }).click();
await toast("Alimento guardado");
const own1 = psql(`select "carbsPer100g" || '|' || coalesce(nutrients->>'vitaminC','') || '|' || coalesce(nutrients->>'iron','NULL') || '|' || "fiberPer100g" from "FoodProduct" where "ownerId"='${uid}' and name='Arroz e2e${stamp} blanco'`);
if (own1 !== "25|12|NULL|5") errors.push(`alimento propio guardado como «${own1}» (se esperaba 25|12|NULL|5: netos, vitamina C y hierro sin datos)`);
log("formulario manual: netos con la casilla, vitamina C guardada y lo demás «sin datos»");
// Un segundo alimento parecido para tener una alternativa en la receta
psql(`insert into "FoodProduct" (id, name, "kcalPer100g", "proteinPer100g", "carbsPer100g", "fatPer100g", source, "ownerId", "fetchedAt") values ('e2eaz${stamp}', 'Arroz e2e${stamp} integral', 123, 2.6, 25, 1, 'own', '${uid}', now())`);

// 2 · Código que no está en OFF → foto de la etiqueta → borrador revisable
const code = `95${String(stamp).slice(-8)}`;
await page.goto(`${B}/nutrition`);
await page.getByTestId("add-menu").click();
await page.getByRole("dialog").getByRole("button", { name: "Escanear código" }).click();
await page.getByLabel("Código de barras").fill(code);
await page.getByRole("button", { name: "Buscar", exact: true }).click();
await page.getByTestId("barcode-missing").waitFor({ timeout: 20_000 });
await noOverflow("código que no está en OFF");
await page.getByLabel("Foto de la etiqueta (IA local)").setInputFiles({ name: "etiqueta.png", mimeType: "image/png", buffer: PNG });
await page.getByTestId("label-notice").getByText(/Borrador de la etiqueta/).waitFor({ timeout: 15_000 });
if ((await page.inputValue("#of-core-kcal")) !== "250") errors.push(`kcal del borrador = ${await page.inputValue("#of-core-kcal")} (ración de 40 g con 100 kcal → 250 por 100 g)`);
if ((await page.inputValue("#of-core-carbs")) !== "50") errors.push("los hidratos del borrador no se convirtieron a 100 g");
if ((await page.inputValue("#of-n-fiber")) !== "5") errors.push("la fibra del borrador no se convirtió a 100 g");
if (!(await page.getByTestId("draft-warnings").innerText()).includes("convertida a 100 g")) errors.push("falta el aviso de conversión por ración");
errors.push(...(await a11y(page, "borrador de la etiqueta")));
if (!prompts.some((p) => p.includes("image_url"))) errors.push("la foto no llegó a la IA local");
await page.getByRole("button", { name: "Guardar alimento" }).click();
await toast("Alimento guardado");
const own2 = psql(`select raw->>'barcode' || '|' || "kcalPer100g" || '|' || source from "FoodProduct" where "ownerId"='${uid}' and name='Cereales e2e'`);
if (own2 !== `${code}|250|own`) errors.push(`alimento de la etiqueta guardado como «${own2}»`);
const status = (p: typeof page) => p.evaluate(async (c) => (await fetch(`/api/nutrition/products/${c}`)).status, code);
if ((await status(page)) !== 200) errors.push("la dueña no encuentra su alimento por el código");
if ((await status(other.page)) === 200) errors.push("otra cuenta encuentra el alimento propio por el código");
log("código fuera de OFF → foto de etiqueta → borrador convertido a 100 g → guardado; solo su dueña lo encuentra");

// 3 · Receta desde texto pegado (con una URL que no se descarga)
await page.goto(`${B}/nutrition/recipes`);
await page.getByTestId("recipe-from-text").locator("summary").click();
await page.fill("#rc-text", `200 g de arroz y una pizca de polvo de unicornio. Fuente: https://ejemplo.invalid/receta-${stamp}`);
const before = prompts.length;
await page.getByRole("button", { name: "Preparar borrador con la IA local" }).click();
await page.getByTestId("recipe-draft-notice").getByText(/1 sin enlazar/).waitFor({ timeout: 15_000 });
if (prompts.slice(before).some((p) => p.includes("ejemplo.invalid"))) errors.push("la URL llegó a la IA local");
if (!prompts.slice(before).some((p) => p.includes("[enlace]"))) errors.push("la URL no se sustituyó por [enlace]");
await page.getByText("Sin enlazar: busca el alimento").waitFor();
await page.getByText(/Texto: 200 g de arroz/).waitFor();
const alt = page.getByLabel("Alternativa para el ingrediente 1");
await minH(alt, "selector de alternativa");
await noOverflow("receta desde texto");
errors.push(...(await a11y(page, "receta desde texto")));
await alt.selectOption({ index: 1 });
await page.getByRole("button", { name: "Guardar receta" }).click();
await toast("Receta guardada");
const rec = psql(`select items->0->>'foodId' || '|' || (items->0->>'grams') || '|' || jsonb_array_length(items) from "Recipe" where "userId"='${uid}'`);
if (!/^[^|]+\|200\|1$/.test(rec)) errors.push(`receta guardada como «${rec}»`);
if (rec.startsWith("null") || rec.startsWith("|")) errors.push("el ingrediente no quedó enlazado a un alimento");
log("receta desde texto: sin URL en la IA, ingrediente enlazado, uno sin enlazar y alternativa elegida");

// 4 · Solo un enlace
await page.goto(`${B}/nutrition/recipes`);
await page.getByTestId("recipe-from-text").locator("summary").click();
await page.fill("#rc-text", "https://ejemplo.invalid/solo-un-enlace");
await page.getByRole("button", { name: "Preparar borrador con la IA local" }).click();
await page.getByTestId("recipe-draft-notice").getByText(/no descarga enlaces/).waitFor({ timeout: 8000 });
log("solo un enlace: mensaje claro, nada descargado");

// 5 · IA local apagada: 503 claro y el formulario manual sigue
await new Promise<void>((r) => stub.close(() => r()));
stub.closeAllConnections?.();
await page.waitForTimeout(3500); // la comprobación de salud se recuerda 3 s
await page.fill("#rc-text", "200 g de arroz");
await page.getByRole("button", { name: "Preparar borrador con la IA local" }).click();
await page.getByTestId("recipe-draft-notice").getByText(/IA local no está disponible/).waitFor({ timeout: 8000 });
await page.goto(`${B}/nutrition/micros#propios`);
await page.getByLabel("Foto de la etiqueta (IA local)").setInputFiles({ name: "etiqueta.png", mimeType: "image/png", buffer: PNG });
await page.getByTestId("label-notice").getByText(/IA local no está disponible/).waitFor({ timeout: 15_000 });
await page.fill("#of-name", `Manual sin IA ${stamp}`);
await page.fill("#of-core-kcal", "100");
await page.fill("#of-core-protein", "1");
await page.fill("#of-core-carbs", "10");
await page.fill("#of-core-fat", "1");
await page.getByRole("button", { name: "Guardar alimento" }).click();
await toast("Alimento guardado");
if (psql(`select count(*) from "FoodProduct" where "ownerId"='${uid}' and name='Manual sin IA ${stamp}'`) !== "1") errors.push("sin IA local, el formulario manual no guardó");
errors.push(...(await a11y(page, "aviso de IA local apagada")));
log("IA local apagada: 503 con mensaje claro en etiqueta y receta; el formulario manual guarda");

await browser.close();
if (errors.length) {
  console.error("\nFALLOS:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log("e2e:propios OK");
