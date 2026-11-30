import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { energyOverview } from "@/lib/nutrition/energy-service";

/** Bloque NE: basal, semana con macros y borrador de calibración. Solo la propia usuaria (sin `athleteId`). */
export const GET = route(async () => {
  const user = await requireUser();
  return energyOverview(user.id);
});
