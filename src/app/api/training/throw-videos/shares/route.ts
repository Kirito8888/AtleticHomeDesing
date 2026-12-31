import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { auditContext } from "@/lib/security/audit";
import { countShares, unshareAll } from "@/lib/training/throw-video-share-service";

/** v3.28 · Cuántas veces tengo un vídeo compartido, y dejar de compartirlos todos de golpe. */
export const GET = route(async () => ({ shared: await countShares((await requireUser()).id) }));
export const DELETE = route(async (req) => ({ removed: await unshareAll((await requireUser()).id, auditContext(req.headers)) }));
