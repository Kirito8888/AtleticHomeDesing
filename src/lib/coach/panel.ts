import { daysBetween } from "@/lib/managed/tracking";

/** v3.12 E8 · Panel de la entrenadora: qué atletas necesitan algo (puro). Lee lo que ya calcula la cartera; no añade datos. */

export const COMPETITION_DAYS = 60;

export interface PanelAthlete {
  id: string;
  kind: "ficha" | "cuenta";
  name: string;
  archived: boolean;
  restricted: boolean;
  plan: "none" | "ending" | "ok" | null;
  planDays: number | null;
}
export interface PanelItem {
  id: string;
  name: string;
  href: string;
  text: string;
}

const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;
const planHref = (r: PanelAthlete) => (r.kind === "ficha" ? `/coach/athletes/${r.id}` : `/coach/multi?athlete=${r.id}`);
const open = (r: PanelAthlete) => !r.archived && !r.restricted;

/** Planes que acaban en ≤ 7 días, el más urgente primero. */
export const endingPlans = (rows: PanelAthlete[]): PanelItem[] =>
  rows
    .filter((r) => open(r) && r.plan === "ending")
    .sort((a, b) => a.planDays! - b.planDays! || a.name.localeCompare(b.name, "es"))
    .map((r) => ({ id: r.id, name: r.name, href: planHref(r), text: r.planDays === 0 ? "acaba hoy" : `acaba en ${dias(r.planDays!)}` }));

/** Sin plan activo. `plan: null` = la atleta no comparte su planificación: no se dice nada de ella. */
export const withoutPlan = (rows: PanelAthlete[]): PanelItem[] => rows.filter((r) => open(r) && r.plan === "none").map((r) => ({ id: r.id, name: r.name, href: planHref(r), text: "sin plan activo" }));

/**
 * Fichas sin nada anotado (sesión hecha o no hecha, marca o test) en `days` días o más. El plazo lo pone la entrenadora
 * (`prefs.fichaNoLogDays`); **sin configurar no se evalúa**. Sin ningún registro se cuenta desde el alta de la ficha.
 */
export function silentFichas(rows: Array<PanelAthlete & { lastLog: string | null; since: string }>, days: number | null, todayIso: string): PanelItem[] {
  if (!days) return [];
  return rows
    .filter((r) => open(r) && r.kind === "ficha")
    .map((r) => ({ r, n: daysBetween(r.lastLog ?? r.since, todayIso) }))
    .filter((x) => x.n >= days)
    .sort((a, b) => b.n - a.n || a.r.name.localeCompare(b.r.name, "es"))
    .map(({ r, n }) => ({ id: r.id, name: r.name, href: `/coach/athletes/${r.id}/seguimiento`, text: r.lastLog ? `último registro hace ${dias(n)}` : `sin ningún registro desde el alta (${dias(n)})` }));
}

export interface PanelCompetition {
  date: string;
  title: string;
  athletes: Array<{ id: string; name: string }>;
}

/** Calendario conjunto: la misma competición (mismo día y título, sin distinguir mayúsculas) de varias atletas sale una vez. */
export function jointCalendar(events: Array<{ userId: string; date: string; title: string }>, names: Map<string, string>): PanelCompetition[] {
  const by = new Map<string, PanelCompetition>();
  for (const e of events) {
    const name = names.get(e.userId);
    if (!name) continue;
    const key = `${e.date}|${e.title.trim().toLocaleLowerCase("es")}`;
    const c = by.get(key) ?? { date: e.date, title: e.title.trim(), athletes: [] };
    if (!c.athletes.some((a) => a.id === e.userId)) c.athletes.push({ id: e.userId, name });
    by.set(key, c);
  }
  for (const c of by.values()) c.athletes.sort((a, b) => a.name.localeCompare(b.name, "es"));
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "es"));
}
