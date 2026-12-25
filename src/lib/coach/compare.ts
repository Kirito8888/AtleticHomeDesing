import { compliance } from "@/lib/planning/compliance";

// Panel de entrenadora: comparativa de atletas (v1.6). Puro. Cada dato solo si el atleta dio ese permiso.
// v3.12 E6: cuentas y fichas sin cuenta en la misma tabla, con las mismas cuentas. `marks` = marcas anotadas a mano (fichas).
export type AthleteRow = {
  id: string;
  name: string;
  marks?: Array<{ date: string; markM: number }>;
  scopes: string[];
  sessions: Array<{ date: string; status: string; sessionRpe: number | null; durationSec: number | null; bestMarkM: number | null }>;
};

export function compareAthletes(rows: AthleteRow[], today: string) {
  const t = Date.parse(`${today}T00:00:00Z`);
  const within = (d: string, n: number) => {
    const x = Date.parse(`${d}T00:00:00Z`);
    return x <= t && x > t - n * 864e5;
  };
  return rows.map((a) => {
    const can = (s: string) => a.scopes.includes(s);
    const last7 = a.sessions.filter((s) => s.status === "COMPLETED" && within(s.date, 7));
    // Misma regla que el plan (`planning/compliance.ts`): saltada y sin anotar cuentan en contra; lo de hoy sin hacer, no
    const comp = compliance(a.sessions.filter((s) => within(s.date, 14)).map((s) => ({ week: 0, date: s.date, status: s.status as "PLANNED" | "COMPLETED" | "SKIPPED" })), today);
    const marks = [...a.sessions.filter((s) => s.bestMarkM && within(s.date, 30)).map((s) => s.bestMarkM!), ...(a.marks ?? []).filter((m) => within(m.date, 30)).map((m) => m.markM)];
    return {
      id: a.id,
      name: a.name,
      load7: can("LOAD") ? last7.reduce((x, s) => x + (s.sessionRpe ?? 0) * Math.round((s.durationSec ?? 0) / 60), 0) : null,
      compliancePct: can("SESSIONS") ? comp.total.pct : null,
      best30: can("LOAD") && marks.length ? Math.max(...marks) : null,
    };
  });
}
