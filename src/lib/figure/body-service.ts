import "server-only";

import { profileBasics } from "@/lib/profile/basics";
import { getPrefs } from "@/lib/rules/prefs-service";

import type { FigureBody } from "./rig-types";

/** Cuerpo de la figura de quien mira: el que eligió o, sin elegir, el de su perfil. */
export async function figureBody(userId: string): Promise<FigureBody> {
  const [prefs, profile] = await Promise.all([getPrefs(userId), profileBasics(userId)]);
  return prefs.figureBody ?? (profile?.sex === "FEMALE" ? "female" : "male");
}
