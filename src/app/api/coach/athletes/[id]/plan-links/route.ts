import { NextResponse } from "next/server";

import { parseBody, route } from "@/lib/api";
import { publicUrl } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { createPlanShare, createShareSchema, listPlanShares } from "@/lib/managed/plan-share-service";
import { auditContext } from "@/lib/security/audit";

type Ctx = { params: Promise<{ id: string }> };

/** Enlaces de solo lectura del plan de una ficha: vigentes (sin token) · crear (`{ days }`, 1–90, por defecto 30). Otra entrenadora → 404. */
export const GET = route(async (_req, { params }: Ctx) => ({ links: await listPlanShares(await requireUser(), (await params).id) }));

export const POST = route(async (req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const { token, ...link } = await createPlanShare(user, id, await parseBody(req, createShareSchema), auditContext(req.headers));
  const url = publicUrl(`/api/shared/plan/${token}`);
  return NextResponse.json({ ...link, url, icsUrl: `${url}/ics` }, { status: 201, headers: { "cache-control": "no-store" } });
});
