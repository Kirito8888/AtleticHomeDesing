/**
 * NC11 · Salvaguarda del texto que redacta la IA local del asesor: se quitan las frases que citan recuperación
 * (`lib/ai/recovery-redact.ts`) o salud cifrada, aunque el modelo las invente. Puro.
 */
import { redactText } from "@/lib/ai/recovery-redact";

export const ENCRYPTED_HEALTH_TERMS =
  /\b(ciclo|menstru\w*|regla|embaraz\w*|lactancia|menopausi\w*|grasa corporal|masa magra|isak|bioimpedancia|glucosa|glucemia|peso objetivo|ayuno\w*|biomarcador\w*|biometr\w*)\b/;

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function redactAdvisorText(text: string): { text: string; removed: boolean } {
  const base = redactText(text);
  let removed = base.removed;
  const lines = base.text.split("\n").map((line) => {
    const parts = line.split(/(?<=[.!?;:])\s+/);
    const kept = parts.filter((p) => !ENCRYPTED_HEALTH_TERMS.test(fold(p)));
    if (kept.length < parts.length) removed = true;
    return kept.join(" ");
  });
  return { text: lines.filter((l, i) => l.trim() || base.text.split("\n")[i] === "").join("\n").trim(), removed };
}
