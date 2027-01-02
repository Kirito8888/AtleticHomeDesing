// Ejercicios globales de siempre (v0) y su pareja en el catálogo de la v3.29.
import type { Prisma } from "../../src/generated/prisma/client";

export type BaseExercise = Omit<Prisma.ExerciseCreateManyInput, "id" | "userId">;

export const BASE: BaseExercise[] = [
  // Fuerza básica
  { name: "Sentadilla trasera", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES", "CORE"], pattern: "SQUAT", loadType: "BARBELL" },
  { name: "Sentadilla frontal", primaryMuscle: "QUADS", secondaryMuscles: ["CORE"], pattern: "SQUAT", loadType: "BARBELL" },
  { name: "Peso muerto", primaryMuscle: "HAMSTRINGS", secondaryMuscles: ["GLUTES", "BACK"], pattern: "HINGE", loadType: "BARBELL" },
  { name: "Peso muerto rumano", primaryMuscle: "HAMSTRINGS", secondaryMuscles: ["GLUTES"], pattern: "HINGE", loadType: "BARBELL" },
  { name: "Hip thrust", primaryMuscle: "GLUTES", secondaryMuscles: ["HAMSTRINGS"], pattern: "HINGE", loadType: "BARBELL" },
  { name: "Zancada búlgara", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES"], pattern: "LUNGE", loadType: "DUMBBELL", isUnilateral: true },
  { name: "Step-up", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES"], pattern: "LUNGE", loadType: "DUMBBELL", isUnilateral: true },
  { name: "Curl nórdico", primaryMuscle: "HAMSTRINGS", pattern: "ISOLATION", loadType: "BODYWEIGHT" },
  { name: "Elevación de gemelos", primaryMuscle: "CALVES", pattern: "ISOLATION", loadType: "MACHINE" },
  { name: "Press banca", primaryMuscle: "CHEST", secondaryMuscles: ["TRICEPS", "SHOULDERS"], pattern: "HORIZONTAL_PUSH", loadType: "BARBELL" },
  { name: "Press militar", primaryMuscle: "SHOULDERS", secondaryMuscles: ["TRICEPS"], pattern: "VERTICAL_PUSH", loadType: "BARBELL" },
  { name: "Press inclinado", primaryMuscle: "CHEST", secondaryMuscles: ["SHOULDERS"], pattern: "HORIZONTAL_PUSH", loadType: "BARBELL" },
  { name: "Dominadas", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS"], pattern: "VERTICAL_PULL", loadType: "BODYWEIGHT", bodyweightFactor: 1 },
  { name: "Fondos en paralelas", primaryMuscle: "TRICEPS", secondaryMuscles: ["CHEST"], pattern: "VERTICAL_PUSH", loadType: "BODYWEIGHT", bodyweightFactor: 0.9 },
  { name: "Remo con barra", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS"], pattern: "HORIZONTAL_PULL", loadType: "BARBELL" },
  { name: "Plancha", primaryMuscle: "CORE", pattern: "ISOLATION", loadType: "BODYWEIGHT" },
  // Halterofilia
  { name: "Cargada de potencia", primaryMuscle: "FULL_BODY", pattern: "OLYMPIC_LIFT", loadType: "BARBELL" },
  { name: "Arrancada de potencia", primaryMuscle: "FULL_BODY", pattern: "OLYMPIC_LIFT", loadType: "BARBELL" },
  { name: "Arrancada colgado", primaryMuscle: "FULL_BODY", pattern: "OLYMPIC_LIFT", loadType: "BARBELL" },
  { name: "Envión", primaryMuscle: "FULL_BODY", pattern: "OLYMPIC_LIFT", loadType: "BARBELL" },
  { name: "Push press", primaryMuscle: "SHOULDERS", secondaryMuscles: ["QUADS"], pattern: "VERTICAL_PUSH", loadType: "BARBELL" },
  // Específicos de lanzamientos (jabalina, peso, disco)
  { name: "Pullover con barra", primaryMuscle: "BACK", secondaryMuscles: ["CHEST", "CORE"], pattern: "ISOLATION", loadType: "BARBELL" },
  { name: "Lanzamiento balón medicinal por encima de la cabeza", primaryMuscle: "FULL_BODY", pattern: "PLYOMETRIC", loadType: "MEDBALL" },
  { name: "Lanzamiento balón medicinal rotacional", primaryMuscle: "CORE", pattern: "ROTATION", loadType: "MEDBALL" },
  { name: "Rotación en polea (woodchop)", primaryMuscle: "CORE", pattern: "ROTATION", loadType: "CABLE" },
  { name: "Rotación externa de hombro", primaryMuscle: "SHOULDERS", pattern: "ISOLATION", loadType: "BAND" },
  { name: "Lanzamiento de jabalina con balón lastrado", primaryMuscle: "FULL_BODY", pattern: "PLYOMETRIC", loadType: "MEDBALL" },
  // Pliometría / saltos
  { name: "Saltos al cajón", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES"], pattern: "PLYOMETRIC", loadType: "BODYWEIGHT" },
  { name: "Saltos de vallas", primaryMuscle: "CALVES", secondaryMuscles: ["QUADS"], pattern: "PLYOMETRIC", loadType: "BODYWEIGHT" },
  { name: "Multisaltos (bounding)", primaryMuscle: "GLUTES", secondaryMuscles: ["CALVES"], pattern: "PLYOMETRIC", loadType: "BODYWEIGHT" },
  { name: "Drop jump", primaryMuscle: "CALVES", secondaryMuscles: ["QUADS"], pattern: "PLYOMETRIC", loadType: "BODYWEIGHT" },
  { name: "Salto con contramovimiento (CMJ)", primaryMuscle: "QUADS", pattern: "PLYOMETRIC", loadType: "BODYWEIGHT" },
];

/**
 * v3.29 F4 · Equivalencias revisadas a mano: el ejercicio que ya había es el mismo que el del catálogo. Conserva id, nombre,
 * historial, músculos y tipo de carga; del catálogo recibe instrucciones, equipo, alias y dificultad. Sin pareja segura no
 * se une (los dos quedan): step-up (¿cajón alto o bajo?), elevación de gemelos (¿de pie o sentado?), cargada y arrancada de
 * potencia (el catálogo solo las tiene desde colgado), envión (¿con cargada, en tijera?), push press (sin barra), balón
 * medicinal por encima de la cabeza, rotación en polea (¿a qué altura?) y multisaltos (los suyos van en zigzag).
 */
export const SAME_AS: Record<string, string> = {
  "Sentadilla trasera": "mk:38",
  "Sentadilla frontal": "mk:279",
  "Peso muerto": "mk:24",
  "Peso muerto rumano": "mk:223",
  "Hip thrust": "mk:221",
  "Zancada búlgara": "mk:90",
  "Curl nórdico": "mk:324",
  "Press banca": "mk:19",
  "Press militar": "mk:30",
  "Press inclinado": "mk:28",
  Dominadas: "mk:197",
  "Fondos en paralelas": "mk:195",
  "Remo con barra": "mk:20",
  Plancha: "mk:278",
  "Arrancada colgado": "mk:287",
  "Pullover con barra": "mk:32",
  "Lanzamiento balón medicinal rotacional": "mk:827",
  "Rotación externa de hombro": "mk:214",
  "Saltos al cajón": "mk:57",
  "Salto con contramovimiento (CMJ)": "mk:697",
};
