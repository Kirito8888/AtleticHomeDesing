import { NextResponse } from "next/server";
import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { isoDate } from "@/lib/date-schema";
import { copyMeal } from "@/lib/nutrition/meal-templates";
import { clientKeySchema, mealTypeEnum } from "@/lib/nutrition/service";

/** Repite una comida de otro día: {fromDate, toDate, mealType, toMealType?} */
export const POST = route(async (req) => {
  const user = await requireUser();
  const b = await parseBody(req, z.object({ fromDate: isoDate, toDate: isoDate, mealType: mealTypeEnum, toMealType: mealTypeEnum.optional(), clientKey: clientKeySchema }));
  return NextResponse.json(await copyMeal(user.id, b.fromDate, b.toDate, b.mealType, b.toMealType, b.clientKey), { status: 201 });
});
