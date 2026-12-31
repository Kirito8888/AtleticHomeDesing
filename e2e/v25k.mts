// E2E de «Estudio»: resumen TDAH, esquema visual (B12), medidor de 5 GB e informe TDAH (B14) en un móvil de 390 px (necesita build de producción, DATABASE_URL y LIFEOS_FAKE_AI=1).
//   BASE_URL=http://localhost:3000 npm run e2e:v25k
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

import { chromium } from "playwright-core";

import { a11y, filledActions, openFolds, setLargeHc, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const out = process.env.SHOTS_DIR ?? "/tmp/e2e-out";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.181" } });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(`pageerror ${page.url()}: ${e.message}`));
page.on("response", (r) => {
  if (r.url().includes("/api/") && r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`);
});
const noOverflow = async (where: string) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) errors.push(`${where}: desborda en horizontal (${w}px)`);
};
const minH = async (loc: ReturnType<typeof page.locator>, what: string) => {
  const h = (await loc.first().boundingBox())?.height ?? 0;
  if (h < 43.5) errors.push(`${what} mide ${h}px (< 44)`);
};
const toast = (re: RegExp) => page.locator("[data-sonner-toast]", { hasText: re }).first().waitFor({ timeout: 8000 });

const email = `v25k${Date.now()}@test.dev`;
const created = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", "Atleta", "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
const pw = created.match(/Contraseña: (\S+)/)?.[1];
if (!pw) throw new Error("no se pudo crear la cuenta");
await page.goto(B + "/login");
await page.fill("#email", email);
await page.fill("#password", pw);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);

const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
const uid = psql(`select id from "User" where email='${email}'`);
const docCount = () => Number(psql(`select count(*) from "StudyDocument" where "userId"='${uid}'`));
// El toast «Guardado en Apuntes» anterior puede seguir visible: se espera al apunte en la BD, no al toast.
const waitDocs = async (want: number) => {
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && docCount() !== want) await page.waitForTimeout(200);
};

const NOTES =
  "La **glucólisis** es la vía que convierte la glucosa en piruvato y ocurre en el citoplasma de la célula. Produce 2 ATP netos por molécula de glucosa. " +
  "Si hay oxígeno, el piruvato entra en la mitocondria para seguir oxidándose. Si no lo hay, se convierte en lactato para regenerar NAD+ y la vía puede continuar. " +
  "La regulación principal ocurre en la fosfofructoquinasa, que responde a la energía disponible. Es la base del metabolismo anaeróbico del músculo en esfuerzos intensos.";

await page.goto(B + "/study?tab=adapt");
await page.getByRole("tab", { name: "Resumir" }).waitFor();
// Entrada por URL con ?tab=: se espera a que el panel lazy esté montado e hidratado antes de interactuar
await page.getByRole("tab", { name: "Resumir" }).and(page.locator('[aria-selected="true"]')).waitFor();
await page.getByRole("tabpanel").first().waitFor();
await page.waitForLoadState("networkidle");
await noOverflow("/study (pestañas)");
const tabs = page.getByRole("tablist").first();
const tb = await tabs.boundingBox();
if (!tb || tb.x < -0.5 || tb.x + tb.width > 391) errors.push("la lista de pestañas se sale de los 390 px");
log("pestaña «Resumir» visible");

// selector de formato
const group = page.getByRole("radiogroup", { name: "Formato" });
await minH(group.getByRole("radio", { name: "Resumen TDAH" }), "«Resumen TDAH»");
await minH(group.getByRole("radio", { name: "Esquema visual" }), "«Esquema visual»");
if ((await group.getByRole("radio", { name: "Resumen TDAH" }).getAttribute("aria-checked")) !== "true") errors.push("«Resumen TDAH» debería estar elegido por defecto");
await page.getByRole("radio", { name: "Texto", exact: true }).click();
await page.fill("#adapt-text", NOTES);
await minH(page.getByRole("button", { name: "Generar" }), "«Generar»");

// 1 · Resumen TDAH
await page.getByRole("button", { name: "Generar" }).click();
const summary = page.getByTestId("adapt-summary");
await summary.waitFor();
const blocks = summary.locator("[data-block]");
const n = await blocks.count();
if (n < 2) errors.push(`el resumen tiene ${n} bloques`);
for (let i = 0; i < n; i++) {
  const { h, lh, len } = await blocks.nth(i).evaluate((el) => ({ h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight), len: (el.textContent ?? "").length }));
  if (h > lh * 3 + 1) errors.push(`bloque ${i} ocupa ${Math.round(h / lh)} líneas (${len} car.)`);
}
if (!(await summary.locator("strong").count())) errors.push("el resumen no destaca ideas en negrita");
if (await summary.locator("em, i, u").count()) errors.push("el resumen usa cursiva/subrayado");
await noOverflow("resumen");
await page.screenshot({ path: `${out}/v25k-summary.png`, fullPage: true });
log(`resumen TDAH: ${n} bloques de ≤ 3 líneas, con negrita, sin desborde`);

// copiar
await minH(page.getByRole("button", { name: "Copiar" }), "«Copiar»");
await page.getByRole("button", { name: "Copiar" }).click();
await toast(/Copiado|No se pudo copiar/);
const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
if (clip && !clip.includes("## ")) errors.push("lo copiado no es el markdown del resumen");
if (docCount() !== 0) errors.push("copiar creó un apunte");

// guardar: cancelar no crea nada
await minH(page.getByRole("button", { name: "Guardar" }), "«Guardar»");
await page.getByRole("button", { name: "Guardar" }).click();
await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
await page.waitForTimeout(500);
if (docCount() !== 0) errors.push("cancelar el diálogo creó un apunte");
log("copiar y cancelar no guardan nada");

// 2 · Esquema visual (cambiar de formato regenera desde el mismo texto)
await group.getByRole("radio", { name: "Esquema visual" }).click();
await page.getByRole("button", { name: "Generar" }).click();
const outline = page.getByTestId("adapt-outline");
await outline.waitFor();
const depths = await outline.locator("li[data-depth]").evaluateAll((els) => Math.max(...els.map((e) => Number(e.getAttribute("data-depth")))));
if (depths < 1 || depths > 3) errors.push(`profundidad del esquema ${depths}`);
const x0 = (await outline.locator("li[data-depth='1']").first().boundingBox())?.x ?? 0;
const x1 = (await outline.locator("li[data-depth='2']").first().boundingBox())?.x ?? 0;
if (!(x1 > x0)) errors.push("el esquema no sangra los niveles");
await noOverflow("esquema");
await page.screenshot({ path: `${out}/v25k-outline.png`, fullPage: true });
log(`esquema visual: ${depths} niveles con sangría, sin desborde`);

// guardar: confirmar crea un apunte nuevo
await page.getByRole("button", { name: "Guardar" }).click();
await page.getByRole("alertdialog").getByRole("button", { name: "Guardar" }).click();
await toast(/Guardado en Apuntes/);
if (docCount() !== 1) errors.push(`tras confirmar hay ${docCount()} apuntes (esperaba 1)`);
if (psql(`select title from "StudyDocument" where "userId"='${uid}'`).startsWith("Esquema visual ·") === false) errors.push("el apunte guardado no lleva el nombre del formato");
await page.getByRole("tab", { name: "Apuntes" }).click();
await page.getByText(/Esquema visual ·/).first().waitFor();
await page.getByText("Listo").first().waitFor();
log("confirmar guarda un apunte nuevo, listo en Apuntes");

// 3 · desde ese apunte
await page.getByRole("tab", { name: "Resumir" }).click();
await page.getByRole("radio", { name: "Un apunte" }).click();
await page.getByRole("radiogroup", { name: "Formato" }).getByRole("radio", { name: "Resumen TDAH" }).click();
await page.getByRole("button", { name: "Generar" }).click();
await page.getByTestId("adapt-summary").waitFor();
await noOverflow("resumen desde apunte");
log("generar desde un apunte guardado");

// 4 · B14: medidor de espacio (5 GB) en Apuntes
await page.goto(B + "/study");
const meter = page.getByTestId("storage-meter");
await meter.waitFor();
const mt = (await meter.textContent()) ?? "";
if (!/de 5[,.]?\d* GB/.test(mt)) errors.push(`el medidor no muestra «de 5 GB»: ${mt}`);
const bar = await meter.getByRole("progressbar").getAttribute("aria-valuenow");
if (bar === null) errors.push("el medidor no es un progressbar");
const mb = await meter.boundingBox();
if (!mb || mb.x < -0.5 || mb.x + mb.width > 391) errors.push("el medidor se sale de los 390 px");
await noOverflow("medidor de espacio");
await page.screenshot({ path: `${out}/v25k-meter.png`, fullPage: true });
log(`medidor de espacio: «${mt.replace(/\s+/g, " ").trim()}»`);

// 5 · B14: Informe de Estudio TDAH
await page.getByRole("tab", { name: "Resumir" }).click();
await page.getByRole("radiogroup", { name: "Formato" }).getByRole("radio", { name: "Informe TDAH" }).click();
await page.getByRole("radio", { name: "Texto", exact: true }).click();
await page.fill("#adapt-text", NOTES);
await page.getByRole("button", { name: "Generar" }).click();
const report = page.getByTestId("adapt-report");
await report.waitFor();
const heads = await report.locator("details > summary").allTextContents();
const want = ["0. Mapa general", "1. Plan de ataque", "2. Desglose por tema", "3. Chuleta final", "4. Autoevaluación", "5. Últimos 10 minutos"];
if (JSON.stringify(heads.map((h) => h.trim())) !== JSON.stringify(want)) errors.push(`secciones del informe: ${heads.join(" | ")}`);
const long = await report.locator("li").evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim().split(/\s+/).length).filter((n) => n > 15).length);
if (long) errors.push(`${long} viñetas del informe pasan de 15 palabras`);
await noOverflow("informe TDAH");
await page.screenshot({ path: `${out}/v25k-report.png`, fullPage: true });
const before = docCount();
await page.getByRole("button", { name: "Guardar" }).click();
await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
await page.waitForTimeout(500);
if (docCount() !== before) errors.push("cancelar el guardado del informe creó un apunte");
log("informe TDAH: 6 secciones, viñetas ≤ 15 palabras, sin desborde, nada se guarda sin confirmar");

// 6 · N1: editar antes de guardar (resumen e informe); lo guardado lleva mi texto y respeta los límites
const chunks = (like: string) => Number(psql(`select count(*) from "DocumentChunk" c join "StudyDocument" d on d.id=c."documentId" where d."userId"='${uid}' and c.content like '%${like}%'`));
// El apunte aparece antes que sus trozos (la ingesta va en segundo plano): se espera a los trozos, no solo al apunte.
const waitChunks = async (like: string, want: number) => {
  const t0 = Date.now();
  while (Date.now() - t0 < 15_000 && chunks(like) < want) await page.waitForTimeout(200);
};
const MARK = "FraseEditadaPorLaAtleta";
const WALL = Array.from({ length: 12 }, (_, i) => `Oración larga numero ${i} que repite palabras para formar un muro de texto sin fin`).join(". ") + ".";
await page.getByRole("tab", { name: "Resumir" }).click();
await page.getByRole("radiogroup", { name: "Formato" }).getByRole("radio", { name: "Resumen TDAH" }).click();
await page.getByRole("radio", { name: "Texto", exact: true }).click();
await page.fill("#adapt-text", NOTES);
await page.getByRole("button", { name: "Generar" }).click();
await page.getByTestId("adapt-summary").waitFor();
const editBtn = page.getByRole("button", { name: "Editar" });
await minH(editBtn, "«Editar»");
await editBtn.click();
const ta = page.locator("#adapt-edit");
await ta.waitFor();
const md0 = await ta.inputValue();
await ta.fill(`${md0}\n\n## Mi sección\n\n${MARK}. ${WALL}\n`);
await noOverflow("edición");
await page.getByRole("button", { name: "Vista previa" }).click();
await page.getByTestId("adapt-summary").getByText(MARK).first().waitFor();
const prevBlocks = await page.getByTestId("adapt-summary").locator("[data-block]").allTextContents();
if (prevBlocks.some((b) => b.length > 120)) errors.push("la vista previa editada tiene bloques > 120 caracteres");
const n0 = docCount();
await page.getByRole("button", { name: "Guardar" }).click();
await page.getByRole("alertdialog").getByRole("button", { name: "Guardar" }).click();
await toast(/Guardado en Apuntes/);
await waitDocs(n0 + 1);
if (docCount() !== n0 + 1) errors.push("guardar el resumen editado no creó un apunte");
await waitChunks(MARK, 1);
if (chunks(MARK) < 1) errors.push("el apunte guardado no contiene el texto editado");
log("resumen editado: «Editar» → «Vista previa» → guardar; el apunte lleva mi texto y bloques ≤ 120");

await page.getByRole("radiogroup", { name: "Formato" }).getByRole("radio", { name: "Informe TDAH" }).click();
await page.getByRole("button", { name: "Generar" }).click();
await page.getByTestId("adapt-report").waitFor();
await page.getByRole("button", { name: "Editar" }).click();
const ta2 = page.locator("#adapt-edit");
const rmd = await ta2.inputValue();
await ta2.fill(rmd.replace(/(## 5\. Últimos 10 minutos\n\n)/, `$11. **${MARK}** ${"palabra ".repeat(30)}\n`));
await page.getByRole("button", { name: "Vista previa" }).click();
await page.getByTestId("adapt-report").waitFor();
const n1 = docCount();
await page.getByRole("button", { name: "Guardar" }).click();
await page.getByRole("alertdialog").getByRole("button", { name: "Guardar" }).click();
await toast(/Guardado en Apuntes/);
await waitDocs(n1 + 1);
if (docCount() !== n1 + 1) errors.push("guardar el informe editado no creó un apunte");
await waitChunks(MARK, 2);
if (chunks(MARK) < 2) errors.push("el informe guardado no contiene el texto editado");
const longLine = psql(`select count(*) from "DocumentChunk" c join "StudyDocument" d on d.id=c."documentId" where d."userId"='${uid}' and c.content like '%${MARK}%${"palabra ".repeat(20)}%'`);
if (longLine !== "0") errors.push("el repaso final editado no se recortó a 15 palabras");
log("informe editado: se guarda con mi texto y la viñeta larga se recorta");

// 7 · N2: crear flashcards desde Resumir (mazo elegido, confirmación con cifras, sin duplicar)
const cardsIn = (deck: string) => Number(psql(`select count(*) from "Flashcard" f join "FlashcardDeck" d on d.id=f."deckId" where d."userId"='${uid}' and d.name='${deck}'`));
const DECK = "Metabolismo N2";
await page.getByRole("radiogroup", { name: "Formato" }).getByRole("radio", { name: "Esquema visual" }).click();
await page.getByRole("radiogroup", { name: "Formato" }).getByRole("radio", { name: "Resumen TDAH" }).click();
await page.getByRole("button", { name: "Generar" }).click();
await page.getByTestId("adapt-summary").waitFor();
const open = page.getByTestId("adapt-cards");
if (!(await open.count())) {
  errors.push("N2: no aparece «Crear flashcards» en el resumen (¿sin negritas en el resumen simulado?)");
} else {
  await minH(open, "«Crear flashcards»");
  await open.click();
  await page.getByTestId("cards-form").waitFor();
  await page.getByLabel("Mazo de destino").selectOption("__other__");
  await page.getByLabel("Nombre del mazo").fill(DECK);
  await noOverflow("crear flashcards");
  await minH(page.getByTestId("cards-review"), "«Revisar»");
  await page.getByTestId("cards-review").click();
  const dlg = page.getByRole("alertdialog");
  await dlg.waitFor();
  const txt = (await dlg.textContent()) ?? "";
  const nNew = Number(/Crear (\d+)/.exec(txt)?.[1] ?? 0);
  if (!nNew || !/0 se descartan/.test(txt)) errors.push(`N2: el diálogo no indica cuántas se crean/descartan: ${txt}`);
  if (cardsIn(DECK) !== 0) errors.push("N2: se escribió antes de confirmar");
  await dlg.getByRole("button", { name: "Cancelar" }).click();
  if (cardsIn(DECK) !== 0) errors.push("N2: cancelar creó tarjetas");
  await page.getByTestId("cards-review").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Crear" }).click();
  await toast(/flashcards creadas/);
  if (cardsIn(DECK) !== nNew) errors.push(`N2: se esperaban ${nNew} tarjetas y hay ${cardsIn(DECK)}`);
  // repetir: todas duplicadas, no se crea nada
  await page.getByTestId("adapt-cards").click();
  await page.getByLabel("Mazo de destino").selectOption(DECK);
  await page.getByTestId("cards-review").click();
  await toast(/ya están/);
  if (cardsIn(DECK) !== nNew) errors.push("N2: la segunda vez duplicó tarjetas");
  log(`N2: ${nNew} flashcards desde Resumir en «${DECK}»; repetir no duplica`);
}

// v3.2 K · composición de /study: una tarea a la vista, una sola acción principal, detalle plegado, ≥ 44 px
{
  const madrid = (plus: number) => new Date(Date.now() + plus * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const check = async (where: string, filled: number) => {
    await page.goto(B + "/study");
    await page.getByTestId("storage-meter").waitFor();
    const n = await filledActions(page);
    if (n !== filled) errors.push(`${where}: ${n} acciones rellenas (esperadas ${filled})`);
    if (await openFolds(page)) errors.push(`${where}: pliegue abierto por defecto`);
    const bad = await smallTargets(page, "main", { includeInline: true });
    if (bad.length) errors.push(`${where}: objetivos < 44 px: ${bad.join(", ")}`);
    await noOverflow(where);
  };
  // sin tarea: «Subir» sigue siendo la acción principal y no hay tarjeta
  await check("/study sin tarea", 1);
  if (await page.getByTestId("study-now").count()) errors.push("/study sin tarea: hay tarjeta «Ahora toca»");
  // examen cercano → tarjeta con «Empezar» y «Subir» pasa a outline
  await page.request.post(B + "/api/study/modules", { data: { name: "Fisiología K", examDate: madrid(9) } });
  await check("/study con examen cercano", 1);
  await page.getByTestId("study-now").getByText("Fisiología K").waitFor();
  if (!/Examen en \d+ días/.test(await page.getByTestId("study-now").innerText())) errors.push("/study: la tarjeta no dice cuántos días faltan");
  // bloque de hoy (día de Madrid) sin hacer → manda sobre el examen
  psql(`insert into "StudyPlanBlock"(id,"userId",subject,date,minutes,done,"createdAt") values ('kb${Date.now()}','${uid}','Repaso de bloque','${madrid(0)}',25,false,now())`);
  await check("/study con bloque de hoy", 1);
  await page.getByTestId("study-now").getByText("Repaso de bloque").waitFor();
  await page.getByTestId("study-now").getByRole("link", { name: /Empezar/ }).click();
  await page.waitForURL(/tab=steps/);
  await page.getByRole("tabpanel").first().waitFor();
  // temporizador único: tras «Foco libre» hay un solo reloj y el formulario de pasos desaparece
  await page.fill("#micro-subject", "Fisiología K");
  await page.getByRole("button", { name: "Foco libre (sin IA)" }).click();
  await page.getByRole("timer").first().waitFor();
  if ((await page.getByRole("timer").count()) !== 1) errors.push("/study?tab=steps: más de un temporizador a la vez");
  // pliegue: los cuatro accesos están dentro y cerrados
  await page.goto(B + "/study");
  await page.getByTestId("study-more").locator("summary").click();
  for (const n of ["Horario y exámenes", "Horas de estudio", "Exámenes y notas", "Trabajos y entregas"]) await page.getByRole("link", { name: n }).waitFor();
  const bad = await smallTargets(page, "main", { includeInline: true });
  if (bad.length) errors.push(`/study (pliegue abierto): objetivos < 44 px: ${bad.join(", ")}`);
  for (const v of await a11y(page, "/study rediseñado", WCAG22)) errors.push(v);
  await setLargeHc(page, true);
  await page.goto(B + "/study");
  await page.getByTestId("study-now").waitFor();
  await page.getByTestId("study-more").locator("summary").click();
  const bad2 = await smallTargets(page, "main", { includeInline: true });
  if (bad2.length) errors.push(`/study (letra 130 + hc): objetivos < 44 px: ${bad2.join(", ")}`);
  await noOverflow("/study con letra 130 + hc");
  for (const v of await a11y(page, "/study (letra 130 + hc)", WCAG22)) errors.push(v);
  await setLargeHc(page, false);
  log("K: una tarea a la vista, 1 acción principal, accesos plegados, ≥ 44 px, letra grande y un solo temporizador");
}

await browser.close();
if (errors.length) {
  console.error("✘ errores:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("OK v25k");
