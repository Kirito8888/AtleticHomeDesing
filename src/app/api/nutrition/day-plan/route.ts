import { z } from "zod";

import { parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { toIsoDay, today } from "@/lib/dates";
import { isoDate } from "@/lib/date-schema";
import { dayPlanCtx } from "@/lib/nutrition/service";

/** `GET /api/nutrition/day-plan?date=` · Contexto del editor por unidades de un día (peso, mínimos, kcal automáticas). Solo la propia usuaria. */
export const GET = route(async (req) => {
  const user = await requireUser();
  const { date } = parseQuery(req, z.object({ date: isoDate.optional() }));
  return dayPlanCtx(user.id, date ?? toIsoDay(today()));
});
