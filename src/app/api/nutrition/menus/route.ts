import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { menuInbox } from "@/lib/nutrition/menu-service";

/** v3.6 NC13 · Menús que ha recibido la usuaria de su profesional (nunca el borrador de la profesional). */
export const GET = route(async () => menuInbox(await requireUser()));
