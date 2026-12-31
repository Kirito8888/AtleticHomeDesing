// Plantillas de Anki: `{{Campo}}`, `{{filtro:Campo}}`, `{{#Campo}}…{{/Campo}}` y `{{^Campo}}…{{/Campo}}`. Puro.
export type NoteFields = Map<string, string>;

const empty = (html: string) => !html.replace(/<(?!img\b)[^<>]*>/gi, "").replace(/&nbsp;/g, " ").trim();

/** `side`: en la pregunta, «escribe la respuesta» y las pistas no enseñan su contenido. */
export function renderTemplate(fmt: string, fields: NoteFields, side: "front" | "back"): string {
  const tokens = fmt.split(/(\{\{[^{}]+\}\})/);
  let out = "";
  const skip: boolean[] = [];
  for (const t of tokens) {
    const m = /^\{\{\s*([#^/]?)([^{}]+?)\s*\}\}$/.exec(t);
    if (!m) {
      if (!skip.includes(true)) out += t;
      continue;
    }
    const [, op, raw] = m;
    if (op === "/") {
      skip.pop();
      continue;
    }
    if (op) {
      const has = !empty(fields.get(raw.trim()) ?? "");
      skip.push(op === "#" ? !has : has);
      continue;
    }
    if (skip.includes(true)) continue;
    const parts = raw.split(":");
    const name = parts.pop()!.trim();
    const filters = parts.map((p) => p.trim().toLowerCase());
    if (filters.some((f) => f.startsWith("tts") || f === "cloze") || (side === "front" && filters.some((f) => f === "type" || f === "hint"))) continue;
    out += fields.get(name) ?? "";
  }
  return out;
}

/** Campos que la plantilla usa con `{{cloze:Campo}}`. */
export const clozeFields = (fmt: string) => [...fmt.matchAll(/\{\{\s*(?:[a-z]+:)*cloze:([^{}]+?)\s*\}\}/gi)].map((m) => m[1].trim());
