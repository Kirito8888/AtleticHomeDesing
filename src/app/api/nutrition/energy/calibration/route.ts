import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { acceptCalibration } from "@/lib/nutrition/energy-service";

/** «Aceptar» la calibración: el servidor recalcula el borrador y guarda el factor (como mucho ±0,05 por semana). */
export const POST = route(async () => {
  const user = await requireUser();
  return acceptCalibration(user.id);
});
