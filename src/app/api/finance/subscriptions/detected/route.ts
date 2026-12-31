import { z } from "zod";

import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { today, toIsoDay } from "@/lib/dates";
import { detectedSubscriptions, dismissDetected } from "@/lib/finance/forecast-service";

/** v3.23 · Pagos que se repiten en los movimientos (propuestas) · descartar una. Aceptarla es crear la suscripción. */
export const GET = route(async () => {
  const user = await requireUser();
  return { detected: await detectedSubscriptions(user.id, toIsoDay(today())) };
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const { key } = await parseBody(req, z.object({ key: z.string().min(1).max(120) }));
  await dismissDetected(user.id, key);
  return { ok: true };
});
