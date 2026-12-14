// =============================================================================
// v3.0 H · «Hoy»: qué hacer ahora. Lógica pura (sin BD ni `server-only`): recibe lo que ya
// carga `getDashboard` y devuelve, por orden de prioridad, la acción principal y las demás.
// Respeta `hiddenModules`; el aviso de recuperación solo sale si el módulo está visible.
// =============================================================================

export type TodayAction = { id: "pain" | "close" | "morning" | "recovery" | "session" | "review" | "meal" | "cards"; title: string; detail: string; why: string; href: string; cta: string };

export interface TodayInput {
  sessions: Array<{ id: string; title: string | null; status: string; durationSec: number | null }>;
  dueCards: number;
  /** Tomas (MealType) con alguna entrada hoy. */
  mealsLogged: string[];
  /** Hora local (Europe/Madrid) y día de la semana (0 = domingo). */
  hour: number;
  weekday: number;
  reviewed: boolean;
  light: { level: "green" | "amber" | "red"; label: string; reasons: string[] };
  hidden: readonly string[];
  /** Frase de por qué de la sesión (PMC) si hay carga calculada. */
  pmcWhy?: string | null;
  /**
   * v3.8 AT8 · Lo que sabe «Hoy» del atleta (solo de la dueña; sin valores de salud, solo «pendiente»). Lo calcula
   * `athlete-service.ts`; aquí solo se ordena. Sin él, el comportamiento de v3.0 H no cambia.
   */
  athlete?: AthleteToday;
  /** kcal anotadas hoy y objetivo (null = sin objetivo). */
  kcal?: { eaten: number; goal: number | null } | null;
  /** Avisos de reglas activos ahora. */
  alerts?: number;
}

export type AthleteToday = {
  /** Control de la mañana que toca y aún no está hecho. */
  morning: boolean;
  /** Sesión hecha o pasada sin cerrar / sin dolor «durante» / momento de aviso pendiente. */
  close: { sessionId: string } | null;
  pain: { sessionId: string; slug: "durante" | "hora" | "dia-siguiente" } | null;
  /** Frase de la sesión del día con su tope y escalón (sin cifras de salud); null = nada configurado. */
  sessionDetail: string | null;
};

/** Toma que toca según la hora (misma escala que `defaultMeal` de la interfaz). */
export function mealForHour(hour: number): "BREAKFAST" | "MID_MORNING" | "LUNCH" | "SNACK" | "DINNER" {
  if (hour < 11) return "BREAKFAST";
  if (hour < 13) return "MID_MORNING";
  if (hour < 16) return "LUNCH";
  if (hour < 20) return "SNACK";
  return "DINNER";
}

export const MEAL_NAME: Record<string, string> = { BREAKFAST: "el desayuno", MID_MORNING: "la media mañana", LUNCH: "la comida", SNACK: "la merienda", DINNER: "la cena" };

export function todayActions(i: TodayInput): { main: TodayAction | null; rest: TodayAction[]; summary: { kcal: { eaten: number; goal: number | null } | null; alerts: number } } {
  const on = (m: string) => !i.hidden.includes(m);
  const out: TodayAction[] = [];
  const a = i.athlete;
  // AT8 · por estado, no por reloj: dolor/cierre pendiente (tras entrenar) → control de la mañana → resto
  if (on("training") && a?.pain) {
    out.push({ id: "pain", title: "Anota cómo notas el cuerpo", detail: "Un toque por zona", why: "Es el momento de anotar el dolor de tu sesión: así tus reglas y tu vuelta tras lesión lo tienen en cuenta.", href: `/training/${a.pain.sessionId}/dolor?m=${a.pain.slug}`, cta: "Anotar dolor" });
  }
  if (on("training") && a?.close) {
    out.push({ id: "close", title: "Cierra tu sesión", detail: "RIR, sRPE y lanzamientos precargados", why: "Ya ha pasado la hora de tu sesión: cerrarla deja anotada tu carga.", href: `/training/${a.close.sessionId}/cerrar`, cta: "Cerrar sesión" });
  }
  if (on("recovery") && a?.morning) {
    out.push({ id: "morning", title: "Control de la mañana", detail: "Zonas y síntomas que marcaste para hoy", why: "Lo pediste para hoy: se hace en menos de medio minuto y alimenta tus avisos.", href: "/recovery/manana", cta: "Hacer el control" });
  }
  if (on("recovery") && i.light.level !== "green") {
    out.push({
      id: "recovery",
      title: i.light.label,
      detail: i.light.reasons.join(" · "),
      why: "Sale de tu recuperación de hoy (readiness, molestias, fatiga por zona): no es un diagnóstico.",
      href: "/recovery",
      cta: "Ver recuperación",
    });
  }
  const planned = i.sessions.find((s) => s.status === "PLANNED");
  if (on("training") && planned) {
    out.push({
      id: "session",
      title: planned.title ?? "Tu sesión de hoy",
      detail: [planned.durationSec ? `~${Math.round(planned.durationSec / 60)} min · planificada` : "Planificada para hoy", a?.sessionDetail].filter(Boolean).join(" · "),
      why: i.pmcWhy ?? "Está en tu plan de hoy; al guardarla se anota como hecha y alimenta tu carga.",
      href: `/training/${planned.id}`,
      cta: "Abrir sesión",
    });
  }
  if (!i.reviewed && [0, 6].includes(i.weekday)) {
    out.push({ id: "review", title: "Toca la revisión semanal", detail: "5 minutos", why: "Cerrar la semana te deja un foco claro para la siguiente.", href: "/review", cta: "Hacer la revisión" });
  }
  const meal = mealForHour(i.hour);
  if (on("nutrition") && i.hour >= 6 && i.hour < 23 && !i.mealsLogged.includes(meal)) {
    out.push({ id: "meal", title: `Apunta ${MEAL_NAME[meal]}`, detail: "Aún sin registrar", why: "Con lo que comes ves si llegas a tu objetivo del día.", href: "/nutrition", cta: "Ir a Nutrición" });
  }
  if (on("study") && i.dueCards > 0) {
    out.push({
      id: "cards",
      title: `${i.dueCards} ${i.dueCards === 1 ? "repaso vencido" : "repasos vencidos"}`,
      detail: "Flashcards",
      why: "Repasar justo cuando toca fija lo estudiado con menos tiempo.",
      href: "/study",
      cta: "Repasar",
    });
  }
  return { main: out[0] ?? null, rest: out.slice(1, 4), summary: { kcal: on("nutrition") ? (i.kcal ?? null) : null, alerts: i.alerts ?? 0 } };
}
