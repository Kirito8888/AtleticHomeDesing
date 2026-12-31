import { z } from "zod";

import { isoDate } from "@/lib/date-schema";
import { isTimeZone } from "@/lib/finance/travel-tz";

const zone = z.string().max(60).refine(isTimeZone, "Zona horaria no válida");
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no válida");

export const travelSchema = z.object({ fromTz: zone, toTz: zone, arriveOn: isoDate, bed: clock, wake: clock, stepMin: z.number().int().min(15).max(120), daysBefore: z.number().int().min(0).max(7) }).strict();
