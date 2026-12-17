import "server-only";
import { cache } from "react";

import { prisma } from "@/lib/prisma";

/**
 * AT13 · Datos básicos del perfil (fecha de nacimiento, sexo, altura y peso del perfil) en una sola lectura por
 * petición (`React.cache`): «Hoy» los pedía por separado desde el basal, el ayuno y la salud de la mujer.
 * Solo lectura; quien guarda el perfil no la vuelve a leer en el mismo render.
 */
export const profileBasics = cache((userId: string) =>
  prisma.athleteProfile.findUnique({ where: { userId }, select: { birthDate: true, sex: true, heightCm: true, bodyWeightKg: true } }),
);
