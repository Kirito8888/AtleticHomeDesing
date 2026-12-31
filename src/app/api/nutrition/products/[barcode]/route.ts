import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { allergenCheck, readFoodAllergens, warningText } from "@/lib/nutrition/allergens";
import { profileTagsOf } from "@/lib/nutrition/allergy-service";
import { getFoodByBarcode } from "@/lib/nutrition/service";

/** Lookup por código de barras (lo usa el escáner). Caché local de 30 días. */
export const GET = route(async (_req, ctx: RouteContext<"/api/nutrition/products/[barcode]">) => {
  const user = await requireUser();
  const { barcode } = await ctx.params;
  const [food, tags] = await Promise.all([getFoodByBarcode(barcode, user.id), profileTagsOf(user.id)]);
  // v3.25 · aviso de alérgenos al escanear en el súper (con la lista de la dueña)
  return { ...food, warning: tags.length ? warningText(allergenCheck(tags, readFoodAllergens(food.allergens))) : null };
});
