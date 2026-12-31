/**
 * v3.25 · Comida dictada o escrita → alimentos y gramos **sin IA** (respaldo cuando no hay IA o no está permitida). Puro.
 * Solo se apuntan los gramos que dice el texto: sin gramos = null (lo rellena la usuaria), nunca una ración inventada.
 */
export type MealTextItem = { name: string; grams: number | null };

const QTY = /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|gramos?|ml|mililitros?)\b\.?/i;
const LEAD = /^(?:(?:hoy\s+)?(?:he\s+)?(?:comido|cenado|desayunado|merendado|tomado)|(?:de\s+)?(?:desayuno|comida|cena|merienda)\s*:?)\s+/i;
const FILLER = /^(?:(?:un|una|unos|unas|de|del|el|la|los|las|y|con|además|también|luego)\s+)+/i;

export function parseMealText(text: string, max = 12): MealTextItem[] {
  return text
    .replace(/(\d),(\d)/g, "$1.$2") // la coma decimal no separa alimentos
    .split(/[,;\n+]|\.(?!\d)|\s+(?:y|con|más|además de)\s+/i)
    .flatMap((raw) => {
      let part = raw.trim().replace(LEAD, "").replace(FILLER, "");
      const q = QTY.exec(part);
      let grams: number | null = null;
      if (q) {
        const n = Number(q[1].replace(",", ".")) * (/^k/i.test(q[2]) ? 1000 : 1);
        if (n >= 1 && n <= 2000) grams = Math.round(n);
        part = `${part.slice(0, q.index)} ${part.slice(q.index + q[0].length)}`;
      }
      const name = part.replace(/\s+/g, " ").trim().replace(FILLER, "").replace(/\s+(?:de|del|con|y)$/i, "").slice(0, 80);
      return name.length >= 2 ? [{ name, grams }] : [];
    })
    .slice(0, max);
}
