// v3.24 · Frases con huecos, con la misma escritura que Anki: `{{c1::texto}}` o `{{c1::texto::pista}}`. Puro, también para el navegador.
type Seg = string | { n: number; hint: string | null; body: Seg[] };

const OPEN = /\{\{c(\d{1,3})::/y;

/** Trocea el texto. Lo que no cierra o no es un hueco se queda como texto normal. Admite huecos dentro de huecos. */
export function parseCloze(text: string): Seg[] {
  const open = new Set<number>(); // aperturas que no cierran: no se vuelven a intentar
  const read = (from: number, inside: boolean, depth: number): { segs: Seg[]; hint: string | null; end: number } | null => {
    const segs: Seg[] = [];
    let buf = "";
    let hint: string | null = null;
    const flush = () => {
      if (!buf) return;
      if (hint === null) segs.push(buf);
      else hint += buf;
      buf = "";
    };
    for (let i = from; i < text.length; ) {
      OPEN.lastIndex = i;
      const m = depth < 8 && !open.has(i) ? OPEN.exec(text) : null;
      if (m && Number(m[1]) > 0 && hint === null) {
        const inner = read(i + m[0].length, true, depth + 1);
        if (inner) {
          flush();
          segs.push({ n: Number(m[1]), hint: inner.hint?.trim() || null, body: inner.segs });
          i = inner.end;
          continue;
        }
        open.add(i);
      }
      if (inside && text.startsWith("}}", i)) {
        flush();
        return { segs, hint, end: i + 2 };
      }
      if (inside && hint === null && text.startsWith("::", i)) {
        flush();
        hint = "";
        i += 2;
        continue;
      }
      buf += text[i++];
    }
    if (inside) return null;
    flush();
    return { segs, hint, end: text.length };
  };
  return read(0, false, 0)!.segs;
}

const plain = (segs: Seg[]): string => segs.map((s) => (typeof s === "string" ? s : plain(s.body))).join("");
const question = (segs: Seg[], n: number): string => segs.map((s) => (typeof s === "string" ? s : s.n === n ? `[${s.hint ?? "…"}]` : question(s.body, n))).join("");
const answers = (segs: Seg[], n: number): string[] => segs.flatMap((s) => (typeof s === "string" ? [] : s.n === n ? [plain(s.body)] : answers(s.body, n)));

/** Números de hueco que hay, en orden y sin repetir. */
export function clozeNumbers(text: string): number[] {
  const out = new Set<number>();
  const walk = (segs: Seg[]) => segs.forEach((s) => typeof s !== "string" && (plain(s.body).trim() && out.add(s.n), walk(s.body)));
  walk(parseCloze(text));
  return [...out].sort((a, b) => a - b);
}

export const clozePlain = (text: string) => plain(parseCloze(text));

export interface ClozeCard {
  ord: number;
  front: string;
  back: string;
}

/** Una tarjeta por número de hueco. Anverso: la frase con `[…]`; reverso: lo que falta, la frase entera y el extra. */
export function clozeCards(text: string, extra?: string | null): ClozeCard[] {
  const segs = parseCloze(text);
  return clozeNumbers(text).map((ord) => ({
    ord,
    front: question(segs, ord).trim(),
    back: [[...new Set(answers(segs, ord).map((a) => a.trim()))].join(" · "), plain(segs).trim(), extra?.trim()].filter(Boolean).join("\n\n"),
  }));
}

/** Convierte la selección en un hueco nuevo (con el número siguiente). `null` si no hay nada que tapar o pisa otro hueco. */
export function addCloze(text: string, start: number, end: number): string | null {
  let [a, b] = start <= end ? [start, end] : [end, start];
  while (a < b && /\s/.test(text[a])) a++;
  while (b > a && /\s/.test(text[b - 1])) b--;
  const sel = text.slice(a, b);
  if (!sel || /\{\{|\}\}|::/.test(sel)) return null;
  const n = Math.max(0, ...clozeNumbers(text)) + 1;
  const next = `${text.slice(0, a)}{{c${n}::${sel}}}${text.slice(b)}`;
  return clozeNumbers(next).includes(n) && clozePlain(next) === clozePlain(text) ? next : null;
}
