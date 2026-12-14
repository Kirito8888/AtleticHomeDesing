import "server-only";

import { prisma } from "@/lib/prisma";
import { activeRules } from "@/lib/rules/athlete-rules-service";
import { throwWeeks } from "@/lib/rules/rules-service";
import { dateOnly, toIsoDay } from "@/lib/dates";
import { listMorning, listSymptoms, listZones } from "@/lib/recovery/morning-service";
import { isoWeekday } from "@/lib/recovery/morning";
import { followUpDue, MOMENT_SLUG, type Moment } from "@/lib/recovery/session-pain";
import { painForSessions } from "@/lib/recovery/session-pain-service";
import type { stepCardData } from "@/lib/recovery/return-step-service";
import type { Prefs } from "@/lib/rules/prefs";
import { dataKeyConfigured } from "@/lib/security/data-key";
import { notFromStrava } from "@/lib/strava/policy";
import { madridWeekOf } from "@/lib/training/throw-count";

import type { AthleteToday } from "./actions";

/** Cuánto después del cierre se sigue ofreciendo el dolor «durante» en «Hoy» (el producto, no un umbral personal). */
const DURING_WINDOW_MS = 12 * 3600e3;
/** Si una sesión planificada no trae duración, se da por terminada 60 min después de empezar. */
const DEFAULT_MIN = 60;

type Sess = { id: string; type: string; status: string; startedAt: Date | null; durationSec: number | null };

/**
 * v3.8 AT8 · Lo que «Hoy» sabe del atleta: control de la mañana pendiente, cierre o dolor pendiente y la frase de la
 * sesión del día con su tope y escalón. **Solo la dueña** (todo por `userId`); sin valores de salud (solo «pendiente»);
 * sin regla ni protocolo no hay tope ni escalón (sin valores por defecto). `lib/ai/**` no lo importa (`architecture.ts`).
 */
export async function athleteToday(userId: string, day: string, now: Date, prefs: Prefs, returnCard: ReturnType<typeof stepCardData> | null, hidden: readonly string[]): Promise<AthleteToday> {
  const sealed = dataKeyConfigured();
  const [zones, symptoms, checks, rows, rules, weeks] = await Promise.all([
    sealed && !hidden.includes("recovery") ? listZones(userId) : Promise.resolve([]),
    sealed && !hidden.includes("recovery") ? listSymptoms(userId) : Promise.resolve([]),
    sealed && !hidden.includes("recovery") ? listMorning(userId, day, day) : Promise.resolve([]),
    hidden.includes("training")
      ? Promise.resolve([] as (Sess & { closedAt: Date | null })[])
      : prisma.trainingSession.findMany({
          where: { userId, date: { gte: dateOnly(addDay(day, -1)), lte: dateOnly(day) }, ...notFromStrava },
          select: { id: true, type: true, status: true, startedAt: true, durationSec: true, closedAt: true, date: true },
          orderBy: { createdAt: "asc" },
        }),
    activeRules(userId),
    throwWeeks(userId, day, 1),
  ]);

  // Control de la mañana: solo los días marcados (ninguno de partida) y solo si aún no está hecho
  const wd = isoWeekday(day);
  const asks = zones.some((z) => !z.archived && z.days.includes(wd)) || symptoms.some((s) => !s.archived && s.days.includes(wd)) || (prefs.morningHrvDays?.includes(wd) ?? false);
  const morning = asks && !checks.length;

  // Cierre / dolor pendiente de las sesiones propias de hoy y ayer
  const activeZones = zones.filter((z) => !z.archived).length > 0;
  const mine = rows as (Sess & { closedAt: Date | null; date: Date })[];
  const closeRow = mine.find((s) => toIsoDay(s.date) === day && s.status === "PLANNED" && s.startedAt && s.startedAt.getTime() + (s.durationSec ?? DEFAULT_MIN * 60) * 1000 <= now.getTime());
  const done = mine.filter((s) => s.status === "COMPLETED" && s.closedAt);
  const pains = activeZones && done.length ? await painForSessions(userId, done.map((s) => s.id)) : new Map();
  let pain: AthleteToday["pain"] = null;
  const pf = prefs.painFollowUp;
  for (const s of [...done].sort((a, b) => b.closedAt!.getTime() - a.closedAt!.getTime())) {
    const v = pains.get(s.id) ?? {};
    const cand: Array<[Moment, boolean]> = [
      ["DURING", !v.DURING && now.getTime() - s.closedAt!.getTime() <= DURING_WINDOW_MS && !v.HOUR],
      ["HOUR", !!pf?.hour && !v.HOUR && followUpDue(s.closedAt!, "HOUR", now)],
      ["NEXT_DAY", !!pf?.nextDay && !v.NEXT_DAY && followUpDue(s.closedAt!, "NEXT_DAY", now)],
    ];
    const hit = cand.find(([, ok]) => ok);
    if (hit) {
      pain = { sessionId: s.id, slug: MOMENT_SLUG[hit[0]] as "durante" | "hora" | "dia-siguiente" };
      break;
    }
  }

  // Sesión del día: escalón y tope (el de la fase manda sobre el de AT3; sin regla ni protocolo, nada)
  const parts: string[] = [];
  if (returnCard) parts.push(`escalón ${returnCard.phaseIndex + 1}/${returnCard.phaseCount} · ${returnCard.phaseName}`);
  const sessCap = returnCard?.throwCap?.session ?? (prefs.throwCount ? (rules.find((r) => r.kind === "throw-cap-session")?.params as { max: number } | undefined)?.max : undefined);
  if (sessCap) parts.push(`tope ${sessCap} por sesión`);
  const weekCap = weeks.cap;
  if (weekCap != null) {
    const w = weeks.weeks.find((x) => x.week === madridWeekOf(day));
    parts.push(`semana ${w?.throws ?? 0}/${weekCap}`);
  }
  return { morning, close: closeRow ? { sessionId: closeRow.id } : null, pain, sessionDetail: parts.length ? parts.join(" · ") : null };
}

function addDay(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
}
