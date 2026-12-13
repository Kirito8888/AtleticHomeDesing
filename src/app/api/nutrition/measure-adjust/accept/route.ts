import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { acceptMeasureAdjust } from "@/lib/nutrition/measure-adjust-service";

/** AT7b · «Aceptar»: el servidor recalcula el borrador (menores/sin fecha 403, fuera de topes 409) y guarda el objetivo. */
export const POST = route(async () => {
  const user = await requireUser();
  return acceptMeasureAdjust(user.id);
});
