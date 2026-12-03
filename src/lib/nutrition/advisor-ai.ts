import "server-only";

import { z } from "zod";

import { assertAiConsent } from "@/lib/ai/guard";
import { localJson } from "@/lib/ai/local-json";

import { redactAdvisorText } from "./advisor-redact";
import { aiFacts, trendFacts } from "./advisor-facts";
import { advisorView, trendsView } from "./advisor-service";

/**
 * NC11 · La IA local solo REDACTA sobre agregados de lista blanca (`advisor-facts.ts`); nunca `aiFor`.
 * Nada se guarda: se genera al pedirlo. La salida pasa por `redactAdvisorText`.
 */
export const adviceSchema = z.object({ summary: z.string().min(1).max(600), points: z.array(z.string().min(1).max(300)).max(4).default([]) });

const SYSTEM = `Eres un asistente de nutrición que redacta en español, con tono claro y prudente, sobre los datos agregados que se te dan.
Reglas: usa solo esas cifras (no inventes ni calcules otras), no des diagnósticos ni hables de enfermedades, medicación, ciclo, sueño, recuperación, peso ni composición corporal.
Si faltan datos, dilo. «summary» ≤ 3 frases; «points» hasta 4 ideas cortas y accionables.`;

export type Advice = { summary: string; points: string[]; omitted: boolean };

function clean(raw: z.infer<typeof adviceSchema>): Advice {
  let omitted = false;
  const one = (s: string) => {
    const r = redactAdvisorText(s);
    if (r.removed) omitted = true;
    return r.text;
  };
  const summary = one(raw.summary);
  const points = raw.points.map(one).filter(Boolean);
  return { summary: summary || "Se omitió el texto generado porque citaba datos que no se comparten con la IA.", points, omitted };
}

export async function adviceFor(userId: string, kind: "tips" | "trends"): Promise<Advice> {
  await assertAiConsent(userId);
  let prompt: string;
  if (kind === "tips") {
    const v = await advisorView(userId);
    prompt = `Datos de la última semana:\n${JSON.stringify(aiFacts(v.report, v.tips, v.steps))}`;
  } else {
    const v = await trendsView(userId);
    prompt = `Evolución de las últimas 4 semanas (de la más antigua a la más reciente):\n${JSON.stringify(trendFacts(v.weeks, v.direction))}`;
  }
  return clean(await localJson(adviceSchema, { system: SYSTEM, prompt, temperature: 0.3 }));
}
