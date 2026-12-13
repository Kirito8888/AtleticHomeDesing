import { ApiError, route } from "@/lib/api";
import { requireUser, resolveAthleteId } from "@/lib/auth/session";
import { deleteProtocol, saveProtocol, startProtocol } from "@/lib/recovery/protocol-service";
import { returnProposal } from "@/lib/recovery/return-step-service";

type Ctx = RouteContext<"/api/recovery/injuries/[id]/protocol">;

/** Vuelta tras lesión por fases: crear (plantilla), guardar criterios y quitar. Solo la persona lesionada. */
/** Fase actual y propuesta de escalón (solo lectura). La entrenadora solo con `RECOVERY` + `COACH_RECOVERY` (403 si no); ajena = 404. */
export const GET = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const userId = await resolveAthleteId(user, req.nextUrl.searchParams.get("athleteId"), "RECOVERY");
  const proposal = await returnProposal(userId, (await ctx.params).id);
  if (!proposal) throw new ApiError(404, "Vuelta por fases no encontrada");
  return proposal;
});

export const POST = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  return startProtocol(user.id, (await ctx.params).id);
});

export const PUT = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  return saveProtocol(user.id, (await ctx.params).id, (body as { phases?: unknown } | null)?.phases);
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  await deleteProtocol(user.id, (await ctx.params).id);
  return { ok: true };
});
