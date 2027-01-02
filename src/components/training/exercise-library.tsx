"use client";

import type { PickerContext } from "@/lib/training/exercise-search";

import { ExerciseBrowser } from "./exercise-picker";
import { useExercises } from "./use-exercises";

/** v3.29 F5 · El catálogo de la Biblioteca: se busca en el cliente en vez de mandar las 861 filas en la página. */
export function ExerciseLibrary({ picker, suffix, start }: { picker: PickerContext; suffix: string; start: string }) {
  const exercises = useExercises(picker);
  return <ExerciseBrowser exercises={exercises} start={start} href={(id) => `/training/exercises/${id}${suffix}`} />;
}
