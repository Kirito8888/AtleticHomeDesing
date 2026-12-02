/** v3.4 NC3 · Texto pegado de una receta: nunca se descarga una URL; los enlaces se quitan antes de la IA. Puro. */
export const RECIPE_TEXT_MAX = 6000;

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]*[^\s<>"')\].,;:!?]/gi;

export function stripUrls(text: string): string {
  return text.replace(URL_RE, "[enlace]");
}

/** ¿El texto es solo un enlace (o enlaces), sin receta que leer? */
export function onlyUrl(text: string): boolean {
  if (!/(?:https?:\/\/|www\.)/i.test(text)) return false;
  return text.replace(URL_RE, " ").replace(/[\s,;:.\-–—]+/g, "").length < 3;
}
