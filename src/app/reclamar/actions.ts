"use server";

import { headers } from "next/headers";

import { signIn } from "@/auth";
import { ApiError } from "@/lib/api";
import { CLAIM_INVALID, type ClaimPreview } from "@/lib/managed/claim";
import { claimFicha, claimSchema, previewClaim } from "@/lib/managed/claim-service";
import { clientIp, LIMITS } from "@/lib/rate-limit";
import { rateLimitPersistent } from "@/lib/rate-limit-db";
import { auditContext } from "@/lib/security/audit";

const TOO_MANY = "Demasiados intentos. Espera unos minutos y vuelve a probar.";
const allowed = async () => (await rateLimitPersistent(`fichaClaim:${clientIp(await headers())}`, LIMITS.fichaClaim.limit, LIMITS.fichaClaim.windowMs)).ok;

/** Qué hay detrás del enlace (no lo gasta). Pública: el token llega en el cuerpo. */
export async function previewClaimAction(token: unknown): Promise<{ preview?: ClaimPreview; error?: string }> {
  if (!(await allowed())) return { error: TOO_MANY };
  const preview = typeof token === "string" ? await previewClaim(token) : null;
  return preview ? { preview } : { error: CLAIM_INVALID };
}

/** Crea la cuenta sobre la ficha y entra. Como cualquier acción de servidor, todo lo que llega se valida de nuevo. */
export async function claimAction(raw: unknown): Promise<{ error?: string }> {
  if (!(await allowed())) return { error: TOO_MANY };
  const parsed = claimSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  try {
    await claimFicha(parsed.data, auditContext(await headers()));
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  await signIn("credentials", { email: parsed.data.email, password: parsed.data.password, redirectTo: "/settings?welcome=1" });
  return {};
}
