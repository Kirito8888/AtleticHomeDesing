// v3.29 F2 · De nuestros grupos musculares a las estructuras de la figura. Puro.
import { MUSCLE_LABEL, MUSCLES, type Muscle } from "@/lib/training/weekly-sets";

import { bothSides, structureLabel } from "./names";
import { type FigurePaint, STRUCTURE_IDS } from "./palette";
import type { Rgb } from "./rig-types";

type Part = Exclude<Muscle, "FULL_BODY">;

/** Estructuras (sin lado) de cada grupo. Ninguna está en dos grupos: tocarla dice uno solo. */
export const MUSCLE_STRUCTURES: Record<Part, readonly string[]> = {
  CHEST: ["pectoralis_major_clavicular", "pectoralis_major_sternocostal", "pectoralis_major_abdominal", "pectoralis_minor"],
  BACK: ["latissimus_dorsi", "trapezius_upper", "trapezius_middle", "trapezius_lower", "rhomboids", "teres_major", "erector_spinae", "deep_spinal_muscles"],
  SHOULDERS: ["deltoid_anterior", "deltoid_lateral", "deltoid_posterior", "supraspinatus", "infraspinatus", "teres_minor", "subscapularis"],
  BICEPS: ["biceps_brachii_long", "biceps_brachii_short", "brachialis", "coracobrachialis"],
  TRICEPS: ["triceps_long", "triceps_lateral", "triceps_medial", "anconeus"],
  FOREARMS: [
    "brachioradialis",
    "pronator_teres",
    "flexor_carpi_radialis",
    "flexor_carpi_ulnaris",
    "palmaris_longus",
    "flexor_digitorum_superficialis",
    "flexor_digitorum_profundus",
    "flexor_pollicis_longus",
    "extensor_carpi_radialis_longus",
    "extensor_carpi_radialis_brevis",
    "extensor_carpi_ulnaris",
    "extensor_digitorum",
    "thumb_extensors",
    "supinator",
    "pronator_quadratus",
  ],
  CORE: ["rectus_abdominis", "external_oblique", "internal_oblique", "transversus_abdominis", "quadratus_lumborum"],
  QUADS: ["rectus_femoris", "vastus_lateralis", "vastus_medialis", "vastus_intermedius"],
  HAMSTRINGS: ["biceps_femoris_long", "biceps_femoris_short", "semitendinosus", "semimembranosus"],
  GLUTES: ["gluteus_maximus", "gluteus_medius", "gluteus_minimus"],
  CALVES: ["gastrocnemius_medial", "gastrocnemius_lateral", "soleus"],
};
export const PARTS = MUSCLES.filter((m): m is Part => m !== "FULL_BODY");

/** «Cuerpo entero» = todos los grupos. */
export const partsOf = (m: Muscle): readonly Part[] => (m === "FULL_BODY" ? PARTS : [m]);

const IDS = Object.fromEntries(PARTS.map((m) => [m, bothSides(MUSCLE_STRUCTURES[m], STRUCTURE_IDS)])) as Record<Part, string[]>;
/** Ids con lado de un grupo. */
export const muscleIds = (m: Muscle): string[] => partsOf(m).flatMap((p) => IDS[p]);

const PART_OF = new Map(PARTS.flatMap((m) => IDS[m].map((id) => [id, m] as const)));
export const muscleOf = (id: string): Part | null => PART_OF.get(id) ?? null;

// Papel en el ejercicio
export type Role = "primary" | "secondary";
export type Worked = { primary: Muscle[]; secondary: Muscle[] };
export const ROLE_RGB: Record<Role, Rgb> = { primary: [214, 52, 42], secondary: [228, 142, 44] };
export const ROLE_LABEL: Record<Role, string> = { primary: "Principales", secondary: "Secundarios" };
export const rgbCss = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`;

/** Papel de cada grupo: el principal manda y «cuerpo entero» no tapa a los que tienen el suyo. */
export function roleByPart({ primary, secondary }: Worked): Partial<Record<Part, Role>> {
  const out: Partial<Record<Part, Role>> = {};
  for (const [list, role] of [[primary, "primary"], [secondary, "secondary"]] as const) for (const m of list) for (const p of partsOf(m)) out[p] ??= role;
  return out;
}

export function workedPaint(w: Worked): FigurePaint {
  const roles = roleByPart(w);
  const of = (role: Role) => PARTS.filter((p) => roles[p] === role).flatMap((p) => IDS[p].map((id) => [id, ROLE_RGB[role]] as const));
  return [...of("primary"), ...of("secondary")];
}

/** Lo que se dice al tocar: la estructura y, si trabaja, su papel. */
export function describeWorked(id: string, w: Worked): string {
  const part = muscleOf(id);
  const role = part && roleByPart(w)[part];
  return `${structureLabel(id)}${role ? ` · ${role === "primary" ? "principal" : "secundario"}` : ""}`;
}

/** Todos los músculos de varios ejercicios: principal si lo es en alguno; secundario, si solo apoya. */
export function mergeWorked(list: Array<{ primaryMuscle?: Muscle | null; secondaryMuscles?: readonly Muscle[] }>): Worked {
  const primary = new Set(list.flatMap((e) => (e.primaryMuscle ? [e.primaryMuscle] : [])));
  const secondary = new Set(list.flatMap((e) => (e.primaryMuscle ? (e.secondaryMuscles ?? []) : [])).filter((m) => !primary.has(m)));
  return { primary: MUSCLES.filter((m) => primary.has(m)), secondary: MUSCLES.filter((m) => secondary.has(m)) };
}

export const muscleNames = (list: readonly Muscle[]) => list.map((m) => MUSCLE_LABEL[m]).join(", ");
/** «Principales: pecho. Secundarios: tríceps.» para el nombre accesible de la figura. */
export function workedText(w: Worked): string {
  const parts = (["primary", "secondary"] as const).filter((r) => w[r].length).map((r) => `${ROLE_LABEL[r]}: ${muscleNames(w[r]).toLowerCase()}`);
  return parts.length ? `${parts.join(". ")}.` : "Sin músculos asignados.";
}
