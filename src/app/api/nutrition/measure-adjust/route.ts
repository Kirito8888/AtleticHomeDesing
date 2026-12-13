import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { measureAdjustView } from "@/lib/nutrition/measure-adjust-service";

/** AT7b · borrador de kcal por medidas (solo la dueña; solo lectura; nunca a la IA). */
export const GET = route(async () => {
  const user = await requireUser();
  return measureAdjustView(user.id);
});
