import { z } from "zod";

import { parseBody, parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { isoDate } from "@/lib/date-schema";
import { deleteBiomarkerEntry, setBiomarkerEntry } from "@/lib/health/biomarker-service";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const b = await parseBody(req, z.object({ date: isoDate, value: z.unknown() }).strict());
  return setBiomarkerEntry(user.id, id, b.date, b.value);
});

export const DELETE = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const { date } = parseQuery(req, z.object({ date: isoDate }));
  await deleteBiomarkerEntry(user.id, id, date);
  return { ok: true };
});
