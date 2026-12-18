import "server-only";

import type { Browser } from "playwright-core";

import { ApiError } from "@/lib/api";
import type { Manual } from "@/lib/study/practical-manual";

import { allowedPrintUrl, buildManualPasses, createPdfQueue, PDF_PAGE_OPTIONS, pageTexts, type PdfQueue } from "./pdf-print";

/**
 * Impresión real con Chromium (solo esto necesita navegador). El HTML, las opciones, la cola y las pasadas del manual
 * están en `pdf-print.ts` y se prueban sin navegador; el render real se prueba en E2E (`e2e:v25o`, `e2e:asesor`).
 */
export { createPdfQueue, PDF_MAX_WAITING, PDF_QUEUE_TIMEOUT_MS, pageTexts, type PdfQueue } from "./pdf-print";

const TIMEOUT_MS = 30_000;
let browser: Promise<Browser> | null = null;

const pdfQueue = createPdfQueue();
export const assertPdfCapacity = () => pdfQueue.assertCapacity();

function getBrowser(): Promise<Browser> {
  browser ??= import("playwright-core").then(({ chromium }) => chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })).then((b) => {
    b.on("disconnected", () => (browser = null));
    return b;
  });
  browser.catch(() => (browser = null));
  return browser;
}

/** Un render sin pasar por la cola (el llamante ya tiene el turno). Sin JavaScript ni red. */
async function renderUnlocked(html: string): Promise<Uint8Array> {
  let b: Browser;
  try {
    b = await getBrowser();
  } catch {
    browser = null;
    throw new ApiError(503, "El generador de PDF no está disponible en este servidor");
  }
  const ctx = await b.newContext({ javaScriptEnabled: false });
  try {
    await ctx.route("**/*", (r) => (allowedPrintUrl(r.request().url()) ? r.continue() : r.abort()));
    const page = await ctx.newPage();
    page.setDefaultTimeout(TIMEOUT_MS);
    await page.setContent(html, { waitUntil: "load" });
    return new Uint8Array(await page.pdf({ ...PDF_PAGE_OPTIONS }));
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

/** Renderiza HTML a PDF A4 con su propio turno de la cola (un render a la vez). */
export const renderPdf = (html: string): Promise<Uint8Array> => pdfQueue.run(() => renderUnlocked(html));

/**
 * Manual con el índice paginado (`buildManualPasses`). Todas las pasadas de un manual comparten UN turno de la cola
 * (dos manuales no se intercalan; el 503 no llega a mitad).
 */
export function buildManualPdf(m: Manual, render: (html: string) => Promise<Uint8Array> = renderUnlocked, queue: PdfQueue = pdfQueue): Promise<Uint8Array> {
  return queue.run(() => buildManualPasses(m, render, pageTexts));
}
