/**
 * AT14 · Todo lo del PDF que no necesita navegador: opciones de impresión, pie de autoría, cola de un turno,
 * lectura del texto por página y las pasadas del manual (índice con la página real).
 * El render con Chromium vive en `pdf-render.ts`; aquí se prueba sin él (`pdf-print.test.ts`) y el render real en E2E
 * (`e2e:v25o` manual, `e2e:asesor` informe de nutrición).
 */
import { getDocumentProxy } from "unpdf";

import { ApiError } from "@/lib/api";
import { AUTHORSHIP_NOTICE } from "@/lib/legal/notice";
import { allCodes, locateCodes, type Manual, renderManualHtml, samePages } from "@/lib/study/practical-manual";

export const PDF_MAX_WAITING = 3;
export const PDF_QUEUE_TIMEOUT_MS = 45_000;

const escAttr = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** v3.2 N (V3-L02 p5) · Pie de autoría en cada página: la frase única, sin datos de la instalación. */
export const PDF_FOOTER = `<div style="width:100%;font-size:7px;font-family:sans-serif;color:#555;text-align:center;padding:0 12mm">${escAttr(AUTHORSHIP_NOTICE)}</div>`;

/** Opciones de `page.pdf` (A4, fondo, `@page` del CSS manda, cabecera vacía y pie de autoría). */
export const PDF_PAGE_OPTIONS = {
  format: "A4",
  printBackground: true,
  preferCSSPageSize: true,
  displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate: PDF_FOOTER,
} as const;

/** Solo se dejan pasar `about:` y `data:` al imprimir: el HTML no puede pedir nada a la red. */
export const allowedPrintUrl = (url: string) => /^(about|data):/.test(url);

export interface PdfQueue {
  /** Ejecuta `fn` cuando le toque el turno. 503 si hay demasiados esperando o si la espera pasa del tope. El turno se libera siempre. */
  run<T>(fn: () => Promise<T>): Promise<T>;
  /** Lanza 503 si ahora mismo una petición nueva no cabría (turno ocupado y cola llena). */
  assertCapacity(): void;
  stats(): { running: boolean; waiting: number };
}

/** Cola en memoria de un solo turno, con tope de espera y tiempo máximo en cola. Por proceso (no persistida). */
export function createPdfQueue(opts: { maxWaiting?: number; timeoutMs?: number } = {}): PdfQueue {
  const maxWaiting = opts.maxWaiting ?? PDF_MAX_WAITING;
  const timeoutMs = opts.timeoutMs ?? PDF_QUEUE_TIMEOUT_MS;
  let running = false;
  const waiting: Array<{ go: () => void; timer: ReturnType<typeof setTimeout> }> = [];
  const busy = () => new ApiError(503, "El generador de PDF está ocupado; inténtalo de nuevo en un minuto");

  const release = () => {
    const next = waiting.shift();
    if (next) {
      clearTimeout(next.timer);
      next.go(); // el turno pasa directamente al siguiente (running sigue true)
    } else running = false;
  };

  const acquire = (): Promise<void> => {
    if (!running) {
      running = true;
      return Promise.resolve();
    }
    if (waiting.length >= maxWaiting) return Promise.reject(busy());
    return new Promise<void>((resolve, reject) => {
      const entry = {
        go: () => resolve(),
        timer: setTimeout(() => {
          const i = waiting.indexOf(entry);
          if (i >= 0) waiting.splice(i, 1);
          reject(busy());
        }, timeoutMs),
      };
      waiting.push(entry);
    });
  };

  return {
    async run(fn) {
      await acquire();
      try {
        return await fn();
      } finally {
        release();
      }
    },
    assertCapacity() {
      if (running && waiting.length >= maxWaiting) throw busy();
    },
    stats: () => ({ running, waiting: waiting.length }),
  };
}

/** Texto de cada página de un PDF (sin navegador: `unpdf`). */
export async function pageTexts(pdf: Uint8Array): Promise<string[]> {
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    out.push(tc.items.map((it) => ("str" in it ? it.str : "")).join(""));
  }
  return out;
}

/**
 * Pasadas del manual: la 1.ª mide en qué página cae cada receta; la 2.ª inyecta esos números. Si algo se movió, una 3.ª
 * (como mucho 4 renders). `render` imprime HTML y `texts` lee el texto por página: en producción Chromium + `pageTexts`;
 * en los tests, un paginador falso.
 */
export async function buildManualPasses(
  m: Manual,
  render: (html: string) => Promise<Uint8Array>,
  texts: (pdf: Uint8Array) => Promise<string[]> = pageTexts,
): Promise<Uint8Array> {
  const codes = allCodes(m);
  let pages = locateCodes(await texts(await render(renderManualHtml(m))), codes);
  let pdf = await render(renderManualHtml(m, pages));
  for (let i = 0; i < 2; i++) {
    const check = locateCodes(await texts(pdf), codes);
    if (samePages(check, pages)) return pdf;
    pages = check;
    pdf = await render(renderManualHtml(m, pages));
  }
  return pdf;
}
