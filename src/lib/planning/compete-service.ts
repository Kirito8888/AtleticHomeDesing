import "server-only";

import { addDays, dateOnly, localDay, today, toIsoDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { morningForRules } from "@/lib/recovery/morning-service";
import { BODY_AREA_LABEL } from "@/lib/recovery/injury-rules";
import { clampPhase, protocolPhasesSchema } from "@/lib/recovery/return-protocol";
import { activeRules } from "@/lib/rules/athlete-rules-service";
import { COMPETE_KINDS } from "@/lib/rules/catalog";
import { dataKeyConfigured } from "@/lib/security/data-key";

import { type CompeteData, type CompeteProtocol, type CompeteRule, type CompeteVerdict, competeApplies, competeStatus, countdownLabel } from "./competition";

/**
 * v3.9 AT11 · Condiciones para competir (servicio). Solo la dueña: todo va por `userId`, sin `athleteId`.
 * Salud (art. 9): lee el control de la mañana (cifrado) y la vuelta por fases; nunca a la IA, al informe, al club,
 * a la entrenadora ni al `.ics` (`planning/compete` está en `FORBIDDEN`, `src/test/architecture.ts`).
 * Sin condiciones activas no se lee nada de salud.
 */

export type Competition = { key: string; title: string; day: string; href: string | null };
export type CompetitionStatus = Competition & { countdown: string; verdict: CompeteVerdict };

/** Próximas competiciones: eventos del calendario (los días marcados del plan crean uno) y sesiones planificadas de competición. */
export async function upcomingCompetitions(userId: string, fromDay = toIsoDay(today()), take = 20): Promise<Competition[]> {
  const from = dateOnly(fromDay);
  const [events, sessions] = await Promise.all([
    prisma.calendarEvent.findMany({ where: { userId, type: "COMPETITION", startAt: { gte: from } }, orderBy: { startAt: "asc" }, take, select: { id: true, title: true, startAt: true } }),
    prisma.trainingSession.findMany({
      where: { userId, status: "PLANNED", date: { gte: from }, technical: { isCompetition: true } },
      orderBy: { date: "asc" },
      take,
      select: { id: true, title: true, date: true },
    }),
  ]);
  const evs = events.map((e) => ({ key: `ev:${e.id}`, title: e.title, day: toIsoDay(e.startAt), href: `/planning/competition/${e.id}` }));
  const evDays = new Set(evs.map((e) => e.day));
  // Una sesión de competición el mismo día que un evento es la misma competición: manda el evento
  const ses = sessions.filter((s) => !evDays.has(toIsoDay(s.date))).map((s) => ({ key: `ses:${s.id}`, title: s.title ?? "Competición", day: toIsoDay(s.date), href: `/training/${s.id}` }));
  return [...evs, ...ses].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)).slice(0, take);
}

async function competeRules(userId: string): Promise<CompeteRule[]> {
  return (await activeRules(userId)).filter((r) => (COMPETE_KINDS as readonly string[]).includes(r.kind)) as CompeteRule[];
}

async function competeData(userId: string, rules: CompeteRule[], day: string): Promise<CompeteData> {
  const painDays = Math.max(0, ...rules.map((r) => (r.kind === "compete-pain" ? r.params.days : 0)));
  const needsProtocol = rules.some((r) => r.kind !== "compete-pain");
  const [morning, protos] = await Promise.all([
    painDays && dataKeyConfigured() ? morningForRules([userId], toIsoDay(addDays(dateOnly(day), -painDays)), day).then((m) => m.get(userId)!) : null,
    needsProtocol ? prisma.returnProtocol.findMany({ where: { userId, injury: { resolvedOn: null } }, select: { injuryId: true, phases: true, current: true, createdAt: true, injury: { select: { area: true } } } }) : [],
  ]);
  const protocols: Record<string, CompeteProtocol> = {};
  for (const p of protos) {
    const parsed = protocolPhasesSchema.safeParse(p.phases);
    if (!parsed.success) continue; // ilegible = sin dato
    const phases = parsed.data;
    protocols[p.injuryId] = {
      area: p.injury.area,
      current: clampPhase(phases, p.current),
      phases: phases.map((ph) => ({ name: ph.name, criteria: ph.criteria, since: ph.since ? localDay(new Date(ph.since)) : null })),
      createdDay: localDay(p.createdAt),
    };
  }
  return {
    today: day,
    morning: Object.fromEntries((morning?.checks ?? []).map((c) => [c.date, c.zones])),
    zoneNames: morning?.zoneNames ?? {},
    protocols,
  };
}

/** Estado de una competición concreta (la cuenta atrás). `null` si no tiene condiciones activas. */
export async function competeStatusFor(userId: string, comp: Competition, day = toIsoDay(today())): Promise<CompetitionStatus | null> {
  const rules = (await competeRules(userId)).filter((r) => competeApplies(r, comp.key));
  if (!rules.length) return null;
  const verdict = competeStatus(rules, comp, await competeData(userId, rules, day));
  return verdict ? { ...comp, countdown: countdownLabel(comp.day, day), verdict } : null;
}

/** «Hoy»: la próxima competición con condiciones, con su estado. `null` si no hay ninguna. */
export async function nextCompeteStatus(userId: string, day = toIsoDay(today())): Promise<CompetitionStatus | null> {
  const rules = await competeRules(userId);
  if (!rules.length) return null;
  const comp = (await upcomingCompetitions(userId, day)).find((c) => rules.some((r) => competeApplies(r, c.key)));
  if (!comp) return null;
  const mine = rules.filter((r) => competeApplies(r, comp.key));
  const verdict = competeStatus(mine, comp, await competeData(userId, mine, day));
  return verdict ? { ...comp, countdown: countdownLabel(comp.day, day), verdict } : null;
}

/** Opciones de «Mis reglas» (solo la dueña): competiciones próximas y lesiones con vuelta por fases activa. */
export async function competeOptions(userId: string) {
  const [comps, protos] = await Promise.all([
    upcomingCompetitions(userId),
    prisma.returnProtocol.findMany({ where: { userId, injury: { resolvedOn: null } }, select: { injuryId: true, injury: { select: { area: true, side: true, startedOn: true } } } }),
  ]);
  return {
    competitions: [{ value: "all", label: "Todas las próximas" }, ...comps.map((c) => ({ value: c.key, label: `${c.title} (${c.day.slice(8, 10)}/${c.day.slice(5, 7)})` }))],
    injuries: protos.map((p) => ({ value: p.injuryId, label: `${BODY_AREA_LABEL[p.injury.area as keyof typeof BODY_AREA_LABEL] ?? p.injury.area} · desde el ${toIsoDay(p.injury.startedOn)}` })),
  };
}
