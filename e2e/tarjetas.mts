// E2E de v3.24 (tarjetas de estudio) a 390 px:
// 1) una tarjeta con progreso de SM-2 conserva su fecha y al repasarla sigue con FSRS · 2) frase con huecos: tapar lo
// seleccionado, repasar y editar · 3) imagen con partes tapadas: con el dedo y con botones, repaso y respuesta a la vista
// 4) importar un mazo real de Anki: borrador sin escribir, confirmar y no duplicar · 5) exportar y volver a importar
// 6) otra cuenta no ve nada; quien lo tiene compartido repasa con imágenes pero no edita · 7) axe, 44 px y sin desbordes.
//   BASE_URL=http://localhost:3000 npm run e2e:tarjetas
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium, type Page } from "playwright-core";
import sharp from "sharp";

import { a11y, hScroll, smallTargets, WCAG22 } from "./a11y.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const log = (...a: unknown[]) => console.log("✔", ...a);
const errors: string[] = [];
const need = (ok: boolean, msg: string) => {
  if (!ok) errors.push(msg);
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const stamp = Date.now();
let ip = 240;
const mkUser = (n: string) => {
  const email = `${n}${stamp}@e2e.test`;
  const o = execFileSync("npm", ["run", "-s", "user", "--", "create", email, "--name", `${n} ${stamp}`, "--role", "ATHLETE", "--accept-terms"], { encoding: "utf8" });
  const pw = o.match(/Contraseña: (\S+)/)?.[1];
  if (!pw) throw new Error("no se pudo crear el usuario");
  return { email, pw };
};
const me = mkUser("tarme");
const other = mkUser("taroth");
const dbUrl = (process.env.DATABASE_URL ?? "").replace(/\?.*/, "");
const psql = (sql: string) => execFileSync("psql", [dbUrl, "-Atqc", sql], { encoding: "utf8" }).trim();
for (const u of [me, other]) psql(`update "User" set "onboardedAt"=now() where email='${u.email}'`);
const mk = async (u: { email: string; pw: string }, colorScheme: "light" | "dark" = "light") => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", hasTouch: true, isMobile: true, colorScheme, acceptDownloads: true, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${ip++}` } });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`pageerror ${p.url()}: ${e.message}`));
  p.on("response", (r) => void (r.status() >= 500 && errors.push(`HTTP ${r.status()} ${r.url()}`)));
  await p.goto(B + "/login", { waitUntil: "networkidle" });
  await p.fill("#email", u.email);
  await p.fill("#password", u.pw);
  await Promise.all([p.waitForURL((x) => !x.pathname.startsWith("/login")), p.click("button[type=submit]")]);
  return p;
};
const check = async (page: Page, where: string) => {
  errors.push(...(await a11y(page, where, WCAG22)));
  need(!(await hScroll(page)), `scroll horizontal: ${where}`);
  const small = await smallTargets(page);
  need(!small.length, `controles < 44 px, ${where}: ${small.join(", ")}`);
};
const shot = (page: Page, n: string) => page.screenshot({ path: `${process.env.SHOTS_DIR ?? "/tmp"}/tarjetas-${n}.png`, fullPage: true });
const uid = (u: { email: string }) => psql(`select id from "User" where email='${u.email}'`);
const myId = uid(me);
const cardsIn = (deck: string, user = myId) => Number(psql(`select count(*) from "Flashcard" f join "FlashcardDeck" d on d.id=f."deckId" where d."userId"='${user}' and d.name='${deck}'`));
const p = await mk(me);
const post = async (url: string, body: unknown) => {
  const r = await p.request.post(B + url, { data: body, headers: { origin: B } });
  if (!r.ok()) throw new Error(`${url} → ${r.status()} ${await r.text()}`);
  return r.json();
};
const cardsTab = (page: Page) => page.goto(B + "/study?tab=cards", { waitUntil: "networkidle" });
const deckRow = (page: Page, name: string) => page.locator("li", { hasText: name }).filter({ has: page.getByRole("button", { name: "Repasar" }) });
const waitCards = async (deck: string, n: number) => {
  for (let i = 0; i < 40 && cardsIn(deck) !== n; i++) await p.waitForTimeout(250);
  need(cardsIn(deck) === n, `${deck}: se esperaban ${n} tarjetas y hay ${cardsIn(deck)}`);
};

// 1 · SM-2 → FSRS: la fecha de la que no toca no se mueve; la que toca enseña cuándo volvería
const old = await post("/api/study/cards", { deck: "Antiguo", lines: "Fémur | Hueso del muslo\nTibia | Hueso de la pierna" });
psql(`insert into "FlashcardReview" (id,"userId","cardId","easeFactor","intervalDays",repetitions,"dueAt","lastReviewedAt","lastGrade","updatedAt")
  select 'e2e-'||id, '${myId}', id, 2.5, 20, 4, case when front='Fémur' then now() - interval '1 hour' else now() + interval '12 days' end, now() - interval '20 days', 4, now() from "Flashcard" where "deckId"='${old.deckId}'`);
const future = () => psql(`select r."dueAt"::text||r."easeFactor" from "FlashcardReview" r join "Flashcard" f on f.id=r."cardId" where f."deckId"='${old.deckId}' and front='Tibia'`);
const before = future();
await cardsTab(p);
await deckRow(p, "Antiguo").getByText("2 tarjetas · 1 para hoy").waitFor();
await deckRow(p, "Antiguo").getByRole("button", { name: "Repasar" }).click();
await p.getByText("Fémur").waitFor();
await p.getByRole("button", { name: "Mostrar respuesta" }).click();
await p.getByRole("button", { name: /Otra vez\s*1 d/ }).waitFor();
await check(p, "repaso con intervalos");
await p.getByRole("button", { name: /^Bien/ }).click();
await p.getByText("¡Mazo al día!").waitFor();
const fsrs = psql(`select (r."intervalDays" > 20 and r.stability > 20 and r.repetitions = 5)::text from "FlashcardReview" r join "Flashcard" f on f.id=r."cardId" where f."deckId"='${old.deckId}' and front='Fémur'`);
need(fsrs === "true", `el repaso no continúa desde los 20 días que tenía (${fsrs})`);
need(future() === before, "ha cambiado la fecha de una tarjeta sin repasar");
need(psql(`select count(*) from "FlashcardReviewLog" where "userId"='${myId}'`) === "1", "no se guarda el historial del repaso");
await p.getByRole("button", { name: "Salir" }).click();
log("SM-2 → FSRS: conserva fechas y sigue desde donde estaba");

// 2 · Huecos
await p.getByText("Cómo se calculan los repasos").click();
await p.getByLabel("Cuánto quiero recordar").selectOption("0.85");
await p.getByText("Guardado: vale para tus próximos repasos").waitFor();
await p.getByText("Frase con huecos", { exact: true }).click();
await p.locator("#cz-deck").fill("Huesos E2E");
const area = p.locator("#cz-text");
const hide = async (word: string) => {
  await area.evaluate((el: HTMLTextAreaElement, w) => {
    el.focus();
    el.setSelectionRange(el.value.indexOf(w), el.value.indexOf(w) + w.length);
  }, word);
  await p.getByRole("button", { name: "Tapar lo seleccionado" }).click();
};
await area.fill("La tibia es más gruesa que el peroné");
await hide("tibia");
await hide("peroné");
need((await area.inputValue()) === "La {{c1::tibia}} es más gruesa que el {{c2::peroné}}", `huecos mal puestos: ${await area.inputValue()}`);
await p.getByText("Así te preguntará (2 tarjetas):").waitFor();
await check(p, "frase con huecos");
await shot(p, "huecos");
await p.getByRole("button", { name: "Crear tarjetas con huecos" }).click();
await waitCards("Huesos E2E", 2);
await cardsTab(p);
await deckRow(p, "Huesos E2E").getByRole("button", { name: "Repasar" }).click();
await p.getByText("La […] es más gruesa que el peroné").waitFor();
await p.getByRole("button", { name: "Mostrar respuesta" }).click();
await p.getByText("La tibia es más gruesa que el peroné").waitFor();
await p.getByRole("button", { name: /^Bien/ }).click();
await p.getByText("La tibia es más gruesa que el […]").waitFor();
await p.getByRole("button", { name: "Salir" }).click();
await p.getByRole("link", { name: "Ver tarjetas de Huesos E2E" }).click();
await p.waitForURL("**/study/cards/*");
await p.getByRole("button", { name: /^Editar/ }).click();
await p.getByLabel("Frase completa").fill("La {{c1::tibia}} es un hueso");
await p.getByRole("button", { name: "Guardar", exact: true }).click();
await waitCards("Huesos E2E", 1);
need(psql(`select count(*) from "FlashcardReview" r join "Flashcard" f on f.id=r."cardId" join "FlashcardNote" n on n.id=f."noteId" where r."userId"='${myId}' and n.text like 'La {{c1::tibia}} es un hueso'`) === "1", "al editar se pierde el progreso del hueco que sigue");
log("huecos: crear, repasar y editar sin perder progreso");

// 3 · Imagen con partes tapadas
const dir = mkdtempSync(join(tmpdir(), "e2e-tarjetas-"));
const lamina = join(dir, "lamina.png");
writeFileSync(lamina, await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#fff"/><rect x="100" y="80" width="240" height="90" fill="#06c"/><text x="120" y="140" font-size="48" fill="#fff">Fémur</text><rect x="420" y="380" width="240" height="90" fill="#c60"/><text x="450" y="440" font-size="48" fill="#fff">Tibia</text></svg>`)).png().toBuffer());
await cardsTab(p);
await p.getByText("Imagen con partes tapadas", { exact: true }).click();
await p.locator("#im-deck").fill("Láminas E2E");
await p.locator("#im-file").setInputFiles(lamina);
const canvas = p.getByTestId("mask-canvas");
await canvas.waitFor();
await canvas.scrollIntoViewIfNeeded();
const box = (await canvas.boundingBox())!;
await p.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
await p.mouse.down();
await p.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.2, { steps: 4 });
await p.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.3, { steps: 4 });
await p.mouse.up();
await p.getByLabel("Respuesta de la zona 1").fill("Fémur");
await p.getByRole("button", { name: "Añadir zona en el centro" }).click();
await p.getByLabel("Respuesta de la zona 2").fill("Tibia");
for (let i = 0; i < 4; i++) await p.getByRole("button", { name: "↓: bajar" }).click();
await p.getByLabel("Pregunta (opcional)").fill("¿Qué hueso es?");
await check(p, "editor de zonas");
await shot(p, "zonas");
await p.getByRole("button", { name: "Crear 2 tarjetas" }).click();
await waitCards("Láminas E2E", 2);
const masks = JSON.parse(psql(`select masks::text from "FlashcardNote" n join "FlashcardDeck" d on d.id=n."deckId" where d.name='Láminas E2E' and d."userId"='${myId}'`)) as Array<{ x: number; y: number; w: number; h: number; label: string }>;
need(Math.abs(masks[0].x - 0.1) < 0.02 && Math.abs(masks[0].w - 0.35) < 0.02 && masks[1].y > 0.45, `zonas mal colocadas: ${JSON.stringify(masks)}`);
await cardsTab(p);
await deckRow(p, "Láminas E2E").getByRole("button", { name: "Repasar" }).click();
const loaded = (page: Page) => page.waitForFunction(() => [...document.querySelectorAll("img")].some((i) => i.src.includes("card-images") && i.complete && i.naturalWidth > 0));
await loaded(p);
need((await p.locator("[data-mask]").count()) === 2, "al preguntar tienen que estar las dos zonas tapadas");
await check(p, "repaso con imagen");
await shot(p, "repaso-imagen");
await p.getByRole("button", { name: "Mostrar respuesta" }).click();
await p.getByText("Fémur", { exact: true }).waitFor();
need((await p.locator("[data-mask]").count()) === 1 && (await p.locator('[data-mask="active"]').innerText()) === "", "al responder la zona tiene que quedar a la vista");
await p.getByRole("button", { name: /^Fácil/ }).click();
await p.getByText("0 repasadas").waitFor({ state: "detached" });
log("imagen: zonas con el dedo y con botones, repaso y respuesta");

// 4 · Importar de Anki
const importFile = async (page: Page, file: string) => {
  await cardsTab(page);
  await page.getByText("Importar de Anki", { exact: true }).click();
  await page.locator("#ak-file").setInputFiles(file);
};
const ANKI = "Biología · Huesos";
await importFile(p, "src/lib/study/anki/fixtures/anki-nuevo.apkg");
await p.getByTestId("anki-draft").getByText("Se crearán 8 tarjetas").waitFor();
await p.getByLabel("Conservar mis fechas de Anki (2 tarjetas)").waitFor();
need(cardsIn(ANKI) === 0, "el borrador de Anki ha escrito tarjetas");
await check(p, "borrador de Anki");
await shot(p, "anki");
await p.getByTestId("anki-draft").getByRole("button", { name: "Importar" }).click();
await waitCards(ANKI, 8);
await importFile(p, "src/lib/study/anki/fixtures/anki-antiguo.apkg");
await p.getByTestId("anki-draft").getByText("No hay nada nuevo que traer · 8 ya las tienes").waitFor();
need(await p.getByTestId("anki-draft").getByRole("button", { name: "Importar" }).isDisabled(), "deja importar un mazo repetido");
await importFile(p, lamina);
await p.getByText(/fichero está dañado o no es de Anki/).waitFor();
log("Anki: formato nuevo y antiguo, borrador, sin duplicar y aviso si no es un mazo");

// 5 · Exportar y traerlo en otra cuenta
await cardsTab(p);
await p.getByRole("link", { name: `Ver tarjetas de ${ANKI}` }).click();
await p.waitForURL("**/study/cards/*");
const deckUrl = new URL(p.url()).pathname;
const deckId = deckUrl.split("/").pop()!;
await p.getByText("Exportar a Anki").click();
await check(p, "tarjetas del mazo");
await shot(p, "mazo");
const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("link", { name: "Descargar .apkg" }).click()]);
const out = join(dir, "salida.apkg");
await dl.saveAs(out);
await p.getByLabel("Buscar en el mazo").fill("muslo");
await p.getByRole("button", { name: "Buscar" }).click();
await p.waitForURL("**?q=muslo");
need((await p.getByRole("list", { name: "Tarjetas" }).locator("> li").count()) === 1, "la búsqueda no filtra");
const o = await mk(other, "dark");
await importFile(o, out);
await o.getByTestId("anki-draft").getByText("Se crearán 8 tarjetas").waitFor();
await check(o, "borrador de Anki en oscuro");
await o.getByRole("button", { name: "Cancelar" }).click();
log("exportar y volver a leer: 8 tarjetas");

// 6 · Otra cuenta
const imageId = psql(`select "imageId" from "FlashcardNote" where "deckId"='${deckId}' and kind='IMAGE'`);
const noteId = psql(`select id from "FlashcardNote" where "deckId"='${deckId}' and kind='CLOZE'`);
const status = async (method: string, url: string, data?: unknown) => (await o.request.fetch(B + url, { method, data, headers: { origin: B } })).status();
need((await o.goto(B + deckUrl))?.status() === 404, "otra cuenta abre el mazo");
for (const [m, u, d] of [["GET", `/api/study/card-images/${imageId}`], ["GET", `/api/study/decks/${deckId}/anki`], ["PATCH", `/api/study/card-notes/${noteId}`, { text: "{{c1::x}}" }], ["DELETE", `/api/study/card-notes/${noteId}`]] as const) need((await status(m, u, d)) === 404, `${m} ${u} ajeno no da 404`);
await post(`/api/ai/flashcards/decks/${deckId}/shares`, { email: other.email });
need((await status("GET", `/api/study/card-images/${imageId}`)) === 200, "quien lo tiene compartido no ve la imagen");
need((await status("DELETE", `/api/study/card-notes/${noteId}`)) === 403, "quien lo tiene compartido puede borrar");
need((await status("GET", `/api/study/decks/${deckId}/anki`)) === 403, "quien lo tiene compartido puede exportar");
await o.goto(B + deckUrl, { waitUntil: "networkidle" });
await o.getByText("solo lectura").waitFor();
need((await o.getByRole("button", { name: /^(Editar|Borrar)/ }).count()) === 0, "solo lectura con botones de editar");
await check(o, "mazo compartido en oscuro");
await o.goto(B + "/study/exam", { waitUntil: "networkidle" });
await o.getByRole("button", { name: "Empezar examen" }).click();
await o.getByText("Pregunta 1 de 8").waitFor();
await check(o, "examen simulado");
log("otra cuenta: 404; compartido: repasa y no edita");

// 7 · Borrar se lleva la imagen
await p.goto(B + deckUrl, { waitUntil: "networkidle" });
await p.getByRole("button", { name: "Borrar: Esquema" }).click();
await p.getByRole("button", { name: "Borrar", exact: true }).last().click();
await waitCards(ANKI, 6);
log("borrar una imagen quita sus tarjetas");

await browser.close();
if (errors.length) {
  console.error("✘ Errores:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("✔ e2e:tarjetas");
