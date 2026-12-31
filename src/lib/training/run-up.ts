// v3.27 · Talonamiento. Puro (lo importa el cliente). Nada se corrige ni se estima: solo se resume lo apuntado.

export type RunUpMark = { label: string; distanceM: number };
export type RunUpCheckRow = { id: string; date: string; distanceM: number; windMs: number | null; offsetCm: number | null; place: string | null; note: string | null };

/** m/s: desde este valor el viento se cuenta a favor (o en contra); entre medias, «casi sin viento». */
export const WIND_BAND_MS = 1;

export type WindBand = "favor" | "calma" | "contra" | "sin";
export const WIND_BAND_LABEL: Record<WindBand, string> = {
  favor: "Viento a favor (1 m/s o más)",
  calma: "Casi sin viento",
  contra: "Viento en contra (1 m/s o más)",
  sin: "Sin viento apuntado",
};

export function windBand(windMs: number | null): WindBand {
  if (windMs === null) return "sin";
  if (windMs >= WIND_BAND_MS) return "favor";
  return windMs <= -WIND_BAND_MS ? "contra" : "calma";
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export type BandSummary = { band: WindBand; count: number; distanceM: number; offsetCm: number | null; fouls: number };

/** Distancia y distancia a la línea medianas por viento; solo salen los tramos con algún apunte. */
export function summarizeRunUp(checks: RunUpCheckRow[]): BandSummary[] {
  return (["favor", "calma", "contra", "sin"] as const).flatMap((band) => {
    const rows = checks.filter((c) => windBand(c.windMs) === band);
    if (!rows.length) return [];
    const offsets = rows.flatMap((c) => (c.offsetCm === null ? [] : [c.offsetCm]));
    return [{ band, count: rows.length, distanceM: Math.round(median(rows.map((c) => c.distanceM))! * 100) / 100, offsetCm: offsets.length ? Math.round(median(offsets)!) : null, fouls: offsets.filter((o) => o < 0).length }];
  });
}

/** Marcas ordenadas de la más lejana a la más cercana a la línea. */
export const sortMarks = (marks: RunUpMark[]) => [...marks].sort((a, b) => b.distanceM - a.distanceM);
