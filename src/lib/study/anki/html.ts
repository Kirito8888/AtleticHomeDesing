// Texto de un campo de Anki (HTML) y vuelta. Se queda en texto plano: nada de lo importado se pinta como HTML. Puro.
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", ntilde: "ñ", Ntilde: "Ñ", uuml: "ü", Uuml: "Ü", iquest: "¿", iexcl: "¡", ordf: "ª", ordm: "º", deg: "°", middot: "·", hellip: "…", ndash: "–", mdash: "—", laquo: "«", raquo: "»", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", times: "×", divide: "÷", plusmn: "±", micro: "µ", alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", rarr: "→", larr: "←", harr: "↔", le: "≤", ge: "≥", ne: "≠", euro: "€", bull: "•" };

export const decodeEntities = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,8}));/gi, (all, hex, dec, name) => {
    if (name) return NAMED[name] ?? all;
    const n = parseInt(hex ?? dec, hex ? 16 : 10);
    return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
  });

/** Quita `<style>`, `<script>` y comentarios con su contenido, sin expresiones que se atasquen con entradas hostiles. */
function dropBlocks(html: string): string {
  let out = html;
  for (const [open, close] of [["<!--", "-->"], ["<style", "</style>"], ["<script", "</script>"]] as const) {
    const parts: string[] = [];
    const low = out.toLowerCase();
    let i = 0;
    for (;;) {
      const a = low.indexOf(open, i);
      if (a < 0) break;
      parts.push(out.slice(i, a));
      const b = low.indexOf(close, a + open.length);
      i = b < 0 ? out.length : b + close.length;
    }
    out = parts.join("") + out.slice(i);
  }
  return out;
}

/** Nombres de las imágenes del campo, en orden (solo ficheros del mazo; las de internet no se bajan). */
export function imageNames(html: string): string[] {
  return [...html.matchAll(/<img\b[^<>]*?\ssrc\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)'|([^\s"'<>]+))/gi)].map((m) => decodeEntities(m[1] ?? m[2] ?? m[3])).flatMap((n) => {
    if (/^(https?:|data:|\/\/)/i.test(n)) return [];
    try {
      return [decodeURIComponent(n)];
    } catch {
      return [n];
    }
  });
}

export function htmlToText(html: string): string {
  return decodeEntities(
    dropBlocks(html)
      .replace(/\[sound:[^\]]{0,300}\]/g, "")
      .replace(/\r?\n/g, " ")
      .replace(/<(?:br|hr)\b[^<>]*>/gi, "\n")
      .replace(/<\/?(?:div|p|li|tr|ul|ol|table|h[1-6]|blockquote|pre)\b[^<>]*>/gi, "\n")
      .replace(/<\/t[dh]>/gi, " ")
      .replace(/<\/?[a-z][^<>]*>/gi, ""),
  )
    .replace(/\u0000/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const textToHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "<br>");
