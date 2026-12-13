import "server-only";

import type { CoachScope } from "@/generated/prisma/enums";
import { recoveryConsented } from "@/lib/coach/recovery-consent";
import { addDays, dateOnly, toIsoDay } from "@/lib/dates";
import { morningForRules } from "@/lib/recovery/morning-service";
import { sessionPainForRules } from "@/lib/recovery/session-pain-service";

import { activeRulesMany } from "./athlete-rules-service";
import { type DayCheck, evaluateRules, type RuleAlert, staffAlerts } from "./engine";
import { loadRuleInputsMany } from "./rules-service";

/**
 * v3.8 AT5 · Avisos de hoy (separado de `rules-service.ts`): además de las entradas de siempre, lee el control de la
 * mañana cifrado (zonas y síntomas propios). `lib/ai/**` importa `rules-service` pero nunca este fichero
 * (`lib/recovery/morning*` está en `FORBIDDEN`, `src/test/architecture.ts`).
 */

/** Une los controles de la mañana a los del día de `RecoveryMetrics` (por fecha). */
function mergeChecks(checks: DayCheck[], morning: { date: string; zones: Record<string, number>; symptoms: Record<string, boolean> }[]): DayCheck[] {
  const by = new Map(checks.map((c) => [c.date, { ...c }]));
  for (const m of morning) {
    const cur = by.get(m.date) ?? { date: m.date, squeezePain: null, heelPain: null, jumpCm: null, elbowSymptoms: null, bodyWeightKg: null, bodyFatPct: null, hrvRmssdMs: null };
    by.set(m.date, { ...cur, zones: m.zones, symptoms: m.symptoms });
  }
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Avisos de hoy según «Mis reglas» (para la dueña: título y mensaje completos). */
export async function rulesToday(userId: string, day: string): Promise<RuleAlert[]> {
  return (await rulesTodayMany([userId], day)).get(userId)!;
}

/**
 * Avisos de hoy de varias personas con un nº fijo de consultas. Sin `viewer` = cada una ve los suyos.
 * Con `viewer` (entrenadora o club: los ámbitos de `readableScopes`), Puerta 0.4: solo el título sin umbral,
 * los de dolor o síntomas solo con `RECOVERY` + `COACH_RECOVERY` (se comprueba de nuevo aquí), los de
 * recuperación con `RECOVERY` y los de carga con `LOAD`.
 */
export async function rulesTodayMany(userIds: string[], day: string, viewer?: { scopes: Map<string, Set<CoachScope>> }): Promise<Map<string, RuleAlert[]>> {
  if (!userIds.length) return new Map();
  const [rules, inputs, morning, sessionPain, consented] = await Promise.all([
    activeRulesMany(userIds),
    loadRuleInputsMany(userIds, day),
    morningForRules(userIds, toIsoDay(addDays(dateOnly(day), -14)), day),
    sessionPainForRules(userIds, toIsoDay(addDays(dateOnly(day), -3)), day),
    viewer ? recoveryConsented(userIds) : Promise.resolve(null),
  ]);
  return new Map(
    userIds.map((id) => {
      const inp = inputs.get(id)!;
      const m = morning.get(id)!;
      const all = evaluateRules({ today: day, rules: rules.get(id) ?? [], ...inp, checks: mergeChecks(inp.checks, m.checks), zoneNames: m.zoneNames, symptomNames: m.symptomNames, sessionPain: sessionPain.get(id) ?? [] });
      if (!viewer) return [id, all] as const;
      const s = viewer.scopes.get(id);
      return [id, staffAlerts(all, { recovery: Boolean(s?.has("RECOVERY")), recoveryConsent: Boolean(consented?.has(id)), load: Boolean(s?.has("LOAD")) })] as const;
    }),
  );
}
