/**
 * v3.25 · Escuchar el resumen con la voz del móvil. Puro: convierte el resumen en frases cortas (una locución larga se corta
 * en algunos móviles) y elige voz. Nada de esto pasa por el servidor. Sin zod: lo importa un componente de cliente.
 */
import type { Summary } from "@/lib/study/pack-schema";

export type ListenScope = "ten" | "all";
const LEVEL_SPOKEN = { safe: "Cae seguro", probable: "Probable", extra: "Si sobra tiempo" } as const;
const MAX_CHUNK = 220;

/** Frases de ≤ 220 caracteres, cortando por puntuación o, si no hay, por palabras. */
export function splitForSpeech(text: string, max = MAX_CHUNK): string[] {
  const out: string[] = [];
  let rest = text.replace(/\s+/g, " ").trim();
  while (rest.length > max) {
    const head = rest.slice(0, max + 1);
    const punct = Math.max(head.lastIndexOf(". "), head.lastIndexOf("; "), head.lastIndexOf(": "), head.lastIndexOf(", "));
    const space = head.lastIndexOf(" ");
    const cut = punct > max / 3 ? punct + 1 : space > 0 ? space : max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function summaryToSpeech(s: Summary, scope: ListenScope): string[] {
  const lines = [s.topic, "Si solo tengo diez minutos.", ...s.tenMinutes];
  if (scope === "all") {
    for (const k of ["safe", "probable", "extra"] as const) {
      if (!s.levels[k].length) continue;
      lines.push(`${LEVEL_SPOKEN[k]}.`);
      for (const b of s.levels[k]) {
        lines.push(`${b.title}.`, ...b.concepts);
        for (const c of b.commands) lines.push(`Comando: ${c.syntax}.`, ...c.options, `Error típico: ${c.typicalError}`);
        for (const t of b.tables) lines.push(`Tabla: ${t.title}.`, ...t.rows.map((r) => r.map((cell, i) => `${t.headers[i] ?? ""}: ${cell}`).join(", ")));
        lines.push(...b.traps.map((t) => `Trampa: ${t}`), ...b.mnemonics.map((m) => `Truco: ${m}`), ...b.errata.map((e) => `Errata: ${e.replace(/^Errata:\s*/i, "")}`));
      }
    }
  }
  return lines.flatMap((l) => splitForSpeech(l));
}

type VoiceLike = { lang: string; localService: boolean; default?: boolean };

/** Voz en español, primero las del propio aparato (las de red pueden enviar el texto a su proveedor). */
export function pickVoice<T extends VoiceLike>(voices: T[]): T | null {
  const es = voices.filter((v) => /^es([-_]|$)/i.test(v.lang));
  const score = (v: T) => (v.localService ? 4 : 0) + (/^es[-_]es$/i.test(v.lang) ? 2 : 0) + (v.default ? 1 : 0);
  return es.sort((a, b) => score(b) - score(a))[0] ?? null;
}
