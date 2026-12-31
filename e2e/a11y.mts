// v1.8 · Accesibilidad (WCAG 2.1 A/AA) con axe. Devuelve las violaciones serias o críticas como texto.
import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "playwright-core";

const WCAG21 = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
/** v3.0 F: WCAG 2.2 AA (añade target-size y demás reglas 2.2). Las suites anteriores siguen con WCAG21. */
export const WCAG22 = [...WCAG21, "wcag22aa"];

export async function a11y(page: Page, where: string, tags: string[] = WCAG21): Promise<string[]> {
  // Se mide el estado final: sin el ratón encima de nada (hover) y con las transiciones y los fundidos
  // (avisos, botones) terminados. Medidos a medias, los colores salen mezclados y el contraste, más bajo.
  await page.mouse.move(0, 0);
  await page
    .waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 5000 })
    .catch(() => undefined);
  const r = await new AxeBuilder({ page }).withTags(tags).analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${where}: ${v.id} (${v.impact}) ×${v.nodes.length} → ${v.nodes
          .slice(0, 2)
          .map((n) => `${n.target.join(" ")} ${n.failureSummary?.match(/contrast of [^)]*\)/)?.[0] ?? ""}`.trim())
          .join(" | ")}`,
    );
}

/** Controles táctiles visibles de <main> por debajo de 44 px (la misma comprobación que v23b; casillas y radios
 *  los cubre su <label>; los enlaces en línea dentro de un párrafo no cuentan). */
export const smallTargets = (p: Page, root = "main", opts: { includeInline?: boolean } = {}) =>
  p.evaluate(([root, inline]) =>
    [...document.querySelectorAll<HTMLElement>(["a", "button:not([role=switch])", "select", "summary", "input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file])", "[role=tab]"].map((t) => `${root} ${t}`).join(","))]
      .filter((e) => {
        if (!inline && e.tagName === "A" && e.closest("p")) return false;
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.height < 43.5;
      })
      .map((e) => `${e.tagName.toLowerCase()}:${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 24)}@${Math.round(e.getBoundingClientRect().height)}`),
    [root, !!opts.includeInline] as const,
  );

/** v3.2 O/N/K · Una sola acción principal: botones y enlaces rellenos (bg-primary) visibles dentro de <main>. */
export const filledActions = (p: Page) =>
  p.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main button, main a")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && /(^|\s)bg-primary(\s|$)/.test(e.className) && !e.closest("details:not([open])");
    }).length,
  );

/** Pliegues `<details>` abiertos por defecto dentro de <main>. */
export const openFolds = (p: Page) => p.evaluate(() => document.querySelectorAll("main details[open]").length);

export const hScroll = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

/** Letra grande (130 %) + contraste alto: el peor caso para desbordes y objetivos táctiles. */
export const setLargeHc = (p: Page, on: boolean) =>
  p.evaluate(async (on) => {
    await fetch("/api/settings/prefs", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ fontScale: on ? 130 : 100, highContrast: on }) });
  }, on);

/** v3.28.1 · Botones o enlaces de la cabecera que tapan el texto del título (`scrollWidth` no lo ve: se solapan, no desbordan). */
export const coveredTitle = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const h1 = document.querySelector("main h1");
    if (!h1) return ["sin título"];
    const range = document.createRange();
    range.selectNodeContents(h1);
    const text = [...range.getClientRects()];
    return [...(h1.parentElement?.parentElement ?? h1).querySelectorAll("a, button")]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return text.some((t) => t.left < r.right - 1 && t.right > r.left + 1 && t.top < r.bottom - 1 && t.bottom > r.top + 1);
      })
      .map((b) => (b.textContent ?? "").trim());
  });
