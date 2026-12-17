import "server-only";
import { cache } from "react";

import { dateOnly } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

import { type BiaPoint, type Ffm, type IsakPoint, pickFfm } from "./ffm";
import { listBodyComposition } from "./isak-service";

/** NC10a · MLG de la dueña a `today` (ISAK ≤ 90 días; si no, la báscula aproximada). Solo para la dueña; fuera de la IA. */
/** Última medida de la báscula con grasa hasta `today` (memoizada por petición: no depende del peso). */
const latestBia = cache((userId: string, today: string) =>
  prisma.recoveryMetrics.findFirst({
    where: { userId, bodyFatPct: { not: null }, date: { lte: dateOnly(today) } },
    orderBy: { date: "desc" },
    select: { date: true, bodyFatPct: true, bodyWeightKg: true },
  }),
);

/** AT13: memoizada por petición (`React.cache`): «Hoy» la pide desde el basal, la disponibilidad y la salud de la mujer. */
export const fatFreeMass = cache(async (userId: string, today: string, weightKg: number | null): Promise<Ffm | null> => {
  const [records, bia] = await Promise.all([
    listBodyComposition(userId),
    latestBia(userId, today),
  ]);
  const isak: IsakPoint[] = records.map((r) => ({ date: r.date, source: r.source, weightKg: r.input.weightKg, fatKg: r.result.masses.fat.kg }));
  const point: BiaPoint | null = bia ? { date: bia.date.toISOString().slice(0, 10), fatPct: bia.bodyFatPct!, weightKg: bia.bodyWeightKg } : null;
  return pickFfm({ today, isak, bia: point, weightKg: weightKg ?? point?.weightKg ?? null });
});
