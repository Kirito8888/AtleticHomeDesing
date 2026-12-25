import type { ParsedMeso } from "./types";

/**
 * v3.11 E4/E11 · ¿Lleva el plan de una ficha sin cuenta el nombre real de la atleta? Puro. La app no conoce ese nombre (la ficha
 * solo guarda el alias), así que hay dos pistas: líneas «Nombre:»/«Atleta:» y, si la entrenadora lo escribe, buscarlo.
 * **Solo avisa**: no borra ni bloquea. El nombre escrito vive en esa petición: no se guarda, ni se registra, ni va en los errores.
 */
const LABEL = /(?:^|\n|[·|])\s*(?:nombre(?: y apellidos)?|apellidos|atleta|deportista|alumn[oa]|client[ea])\s*:\s*\S/i;
export const hasNameLabel = (text: string) => LABEL.test(text);

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const PARTICLES = new Set(["del", "las", "los", "van", "von"]);

/** Palabras buscables de un nombre: de 3 letras o más y sin partículas («de», «la», «del»…). */
export const nameTokens = (name: string) => [...new Set(norm(name).split(" ").filter((w) => w.length >= 3 && !PARTICLES.has(w)))];

/** Todo el texto del bloque que se guardaría, con el sitio donde está. */
export function mesoTexts(m: ParsedMeso): Array<{ where: string; text: string }> {
  const out: Array<{ where: string; text: string }> = [{ where: "título del bloque", text: m.name }];
  for (const s of m.intro) out.push({ where: "introducción", text: [s.title, s.text].filter(Boolean).join("\n") });
  for (const s of m.annexes) out.push({ where: "anexos", text: [s.title, s.text].filter(Boolean).join("\n") });
  for (const w of m.weeks) out.push({ where: `semana ${w.number ?? "sin número"}`, text: `${w.title}\n${w.text}` });
  for (const v of m.variants) out.push({ where: "versiones", text: v.label });
  for (const d of m.days) {
    const where = d.date ? `día ${d.date}` : `día ${d.code}`;
    out.push({ where, text: d.title });
    for (const b of d.blocks) out.push({ where, text: b.kind === "table" ? b.rows.map((r) => [r.exercise, r.sets, r.load, r.rest, r.how].join(" ")).join("\n") : b.kind === "text" ? [b.title, b.text].filter(Boolean).join("\n") : b.text });
  }
  return out;
}

const places = (list: string[]) => {
  const u = [...new Set(list)];
  return u.length > 4 ? `${u.slice(0, 4).join(", ")} y ${u.length - 4} sitios más` : u.join(", ");
};

/**
 * Avisos para la vista previa de una ficha.
 * @param labelledFiles Ficheros con una línea «Nombre:»/«Atleta:» en su texto (aunque esa línea no se importe).
 */
export function nameWarnings(mesos: ParsedMeso[], labelledFiles: string[], realName: string): string[] {
  const texts = mesos.flatMap(mesoTexts);
  const out: string[] = [];
  const kept = texts.filter((t) => hasNameLabel(t.text)).map((t) => t.where);
  if (kept.length) out.push(`El plan que se guardaría tiene una línea «Nombre:» o «Atleta:» en: ${places(kept)}. Quítala del fichero si lleva el nombre real.`);
  else if (labelledFiles.length) out.push("El fichero lleva una línea «Nombre:» o «Atleta:», pero no se importa. Aun así, revisa que el nombre real no salga en otro sitio.");
  const tokens = nameTokens(realName);
  if (tokens.length) {
    const hits = texts.filter((t) => {
      const words = new Set(norm(t.text).split(" "));
      return tokens.some((w) => words.has(w));
    });
    if (hits.length) out.push(`El nombre que has escrito (o parte) aparece en: ${places(hits.map((t) => t.where))}. Quítalo del fichero y vuelve a subirlo: la ficha solo debe llevar el alias.`);
  }
  return out;
}
