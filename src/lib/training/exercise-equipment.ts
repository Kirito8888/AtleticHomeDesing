// v3.29 F4 · Equipo de los ejercicios del catálogo. Puro.
export const EQUIPMENT_LABEL = {
  BACKPACK: "Mochila",
  BAND: "Banda elástica",
  BARBELL: "Barra",
  BATTLE_ROPES: "Cuerdas de batalla",
  BENCH: "Banco",
  BICYCLE: "Bicicleta",
  BODYWEIGHT: "Sin material",
  BOX: "Cajón",
  CABLE_MACHINE: "Polea",
  CHAIR: "Silla",
  DIP_BARS: "Paralelas",
  DOWEL: "Palo",
  DUMBBELL: "Mancuernas",
  FOAM_ROLLER: "Rodillo de espuma",
  KETTLEBELL: "Kettlebell",
  LANDMINE: "Landmine",
  MACHINE: "Máquina",
  MEDICINE_BALL: "Balón medicinal",
  POLE: "Poste o apoyo",
  PULL_UP_BAR: "Barra de dominadas",
  SLED: "Trineo",
  SLIDER: "Discos deslizantes",
  SQUAT_RACK: "Rack",
  STABILITY_BALL: "Pelota suiza",
  SUSPENSION_STRAPS: "Cintas de suspensión",
  TOWEL: "Toalla",
  WALL: "Pared",
  WEIGHT_PLATE: "Disco",
  WRIST_ROLLER: "Rodillo de muñeca",
} as const;
export type Equipment = keyof typeof EQUIPMENT_LABEL;
export const isEquipment = (e: string): e is Equipment => e in EQUIPMENT_LABEL;

export const DIFFICULTY_LABEL = { BEGINNER: "Principiante", INTERMEDIATE: "Intermedio", ADVANCED: "Avanzado" } as const;
export type Difficulty = keyof typeof DIFFICULTY_LABEL;
