import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { exerciseCatalog } from "@/lib/training/exercise-picker-service";

/** v3.29 F5 · Catálogo para el buscador: solo los globales (nada de la cuenta). Lo guarda el cliente por versión. */
export const GET = route(async () => {
  await requireUser();
  return exerciseCatalog();
});
