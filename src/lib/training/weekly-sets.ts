// v3.21 · Series semanales por grupo muscular frente a la pauta. Puro: se recalcula en el móvil, también sin red.
import type { Level } from "@/lib/routine/profile";

import { prescribe, type PrescriptionGoal } from "./prescription";
import { countsAsSet, type SetKind } from "./set-types";

export const MUSCLES = ["CHEST", "BACK", "SHOULDERS", "BICEPS", "TRICEPS", "FOREARMS", "CORE", "QUADS", "HAMSTRINGS", "GLUTES", "CALVES", "FULL_BODY"] as const;
export type Muscle = (typeof MUSCLES)[number];
export const MUSCLE_LABEL: Record<Muscle, string> = {
  CHEST: "Pecho",
  BACK: "Espalda",
  SHOULDERS: "Hombros",
  BICEPS: "Bíceps",
  TRICEPS: "Tríceps",
  FOREARMS: "Antebrazos",
  CORE: "Core",
  QUADS: "Cuádriceps",
  HAMSTRINGS: "Isquios",
  GLUTES: "Glúteos",
  CALVES: "Gemelos",
  FULL_BODY: "Cuerpo entero",
};

export type MuscleInfo = { name: string; primaryMuscle: Muscle | null; secondaryMuscles: Muscle[] };
export type MuscleCount = { direct: number; secondary: number };
/** `noMuscle`: series de ejercicios sin grupo asignado (se dicen, no se reparten a ojo). */
export type SetTally = { muscles: Partial<Record<Muscle, MuscleCount>>; noMuscle: Record<string, number> };

export const emptyTally = (): SetTally => ({ muscles: {}, noMuscle: {} });

/** Suma series efectivas: una al grupo principal y una a cada secundario (que luego vale media). */
export function tallySets(sets: Array<{ reps: number; isWarmup: boolean; setType?: SetKind | null; exercise: MuscleInfo }>, into: SetTally = emptyTally()): SetTally {
  for (const s of sets) {
    if (!countsAsSet(s)) continue;
    const { name, primaryMuscle, secondaryMuscles } = s.exercise;
    if (!primaryMuscle) {
      into.noMuscle[name] = (into.noMuscle[name] ?? 0) + 1;
      continue;
    }
    (into.muscles[primaryMuscle] ??= { direct: 0, secondary: 0 }).direct++;
    for (const m of new Set(secondaryMuscles)) if (m !== primaryMuscle) (into.muscles[m] ??= { direct: 0, secondary: 0 }).secondary++;
  }
  return into;
}

export function addTallies(a: SetTally, b: SetTally): SetTally {
  const out: SetTally = { muscles: {}, noMuscle: { ...a.noMuscle } };
  for (const m of MUSCLES) {
    const x = a.muscles[m];
    const y = b.muscles[m];
    if (x || y) out.muscles[m] = { direct: (x?.direct ?? 0) + (y?.direct ?? 0), secondary: (x?.secondary ?? 0) + (y?.secondary ?? 0) };
  }
  for (const [k, n] of Object.entries(b.noMuscle)) out.noMuscle[k] = (out.noMuscle[k] ?? 0) + n;
  return out;
}

export type OwnRange = { min: number; max: number };
/** Elegida por la usuaria (sin valor de partida): objetivo y nivel dan el rango general; `own` lo cambia por grupo. */
export type WeeklySetsGoal = { goal: PrescriptionGoal; level: Level; own: Partial<Record<Muscle, OwnRange>> };

export type WeeklyRow = MuscleCount & { muscle: Muscle; sets: number; range: OwnRange | null; status: "below" | "in" | "above" | null; diff: number };

/** Filas para pintar: los grupos trabajados y, con pauta propia, también los que siguen a 0. «Cuerpo entero» no se compara. */
export function weeklyRows(t: SetTally, goal: WeeklySetsGoal | null): WeeklyRow[] {
  const general = goal ? prescribe(goal.goal, goal.level).weeklySets : null;
  return MUSCLES.flatMap((muscle) => {
    const c = t.muscles[muscle];
    const own = goal?.own[muscle];
    if (!c && !own) return [];
    const direct = c?.direct ?? 0;
    const secondary = c?.secondary ?? 0;
    const sets = direct + secondary / 2;
    const range = own ?? (general && muscle !== "FULL_BODY" ? { min: general[0], max: general[1] } : null);
    const status = !range ? null : sets < range.min ? "below" : sets > range.max ? "above" : "in";
    return [{ muscle, direct, secondary, sets, range, status, diff: !range || status === "in" ? 0 : status === "below" ? range.min - sets : sets - range.max } satisfies WeeklyRow];
  });
}

/** Lunes (AAAA-MM-DD) de la semana de un día; null si la fecha no vale (el campo está a medio escribir). */
export function mondayOf(iso: string): string | null {
  const d = new Date(`${iso}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
}
