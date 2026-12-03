import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { deleteWeightGoal, getWeightGoalView, setWeightGoal, weightGoalSchema } from "@/lib/nutrition/weight-goal-service";

/** NC8 · Peso objetivo con barreras fijas (IMC ≥ 18,5, ≤ 1 %/semana, menores solo mantener). Solo la dueña; nunca a la IA. */
export const GET = route(async () => {
  const user = await requireUser();
  return getWeightGoalView(user.id);
});

/** Guarda solo si pasa las barreras (el servidor vuelve a validar aunque la interfaz ya lo haya hecho). */
export const PUT = route(async (req) => {
  const user = await requireUser();
  return setWeightGoal(user.id, await parseBody(req, weightGoalSchema));
});

export const DELETE = route(async () => {
  const user = await requireUser();
  await deleteWeightGoal(user.id);
  return { ok: true };
});
