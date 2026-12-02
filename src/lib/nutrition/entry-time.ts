import { z } from "zod";

import { localDay } from "@/lib/dates";
import { madridTimeOf } from "./entry-time-client";
import { madridWallToUtc } from "@/lib/integrations/apple-units";

/**
 * v3.4 NC2 · Hora de una toma. Puro (sin BD). El día de la toma es `date` (Madrid); la hora se escribe como
 * «HH:mm» de Madrid y el servidor la convierte a instante, así no depende de la zona del móvil.
 */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no válida (HH:mm)");

/** «2026-10-25» + «08:30» (Madrid) → instante UTC. */
export function eatenAtFromTime(day: string, time: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return madridWallToUtc(Date.UTC(y, m - 1, d, h, min));
}

/** Al llevar una toma a otro día se conserva su hora de pared de Madrid (no el instante UTC). */
export function shiftEatenAt(eatenAt: Date | null, toDay: string): Date | null {
  if (!eatenAt) return null;
  if (localDay(eatenAt) === toDay) return eatenAt;
  return eatenAtFromTime(toDay, madridTimeOf(eatenAt));
}

export { madridTimeOf };
