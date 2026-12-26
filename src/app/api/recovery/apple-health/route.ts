import { ApiError, enforceRateLimit, parseBody, route } from "@/lib/api";
import { recordDelivery, recordFailure } from "@/lib/apple-fitness/delivery-service";
import { userForAppleToken } from "@/lib/apple-fitness/token-service";
import { staffGate } from "@/lib/auth/staff-gate";
import { ingestSeries } from "@/lib/health/series-service";
import { assertHealthConsent } from "@/lib/privacy/health-consent";
import { clientIp } from "@/lib/rate-limit";
import { healthPayloadSchema } from "@/lib/recovery/health-sync";
import { ingestHealthDays } from "@/lib/recovery/health-sync-service";

/**
 * Recibe las métricas diarias del Atajo de iOS (Apple Salud: sueño, VFC SDNN, FC en reposo, peso). Sin sesión a
 * propósito: se autentica con el mismo token personal que Apple Fitness (`Authorization: Bearer`, revocable en Ajustes).
 * Vacío o igual → se guarda/conserva solo; distinto de lo anotado → aviso de conflicto en /recovery, nunca se pisa.
 * `?dryRun=1` (v3.1 C): valida y devuelve lo que entendió (día de Madrid y unidades canónicas), sin guardar nada.
 */
export const POST = route(async (req) => {
  await enforceRateLimit("appleHealth", clientIp(req.headers));
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  const user = m ? await userForAppleToken(m[1]) : null;
  if (!user) throw new ApiError(401, "Token no válido o revocado", undefined, { "WWW-Authenticate": "Bearer" });
  const dry = req.nextUrl.searchParams.get("dryRun") === "1";
  try {
    if ((await staffGate(user)).kind === "blocked") throw new ApiError(403, "Activa la verificación en dos pasos para seguir", { code: "second_factor" });
    await enforceRateLimit("appleHealth", user.id);
    const days = await parseBody(req, healthPayloadSchema);
    if (dry) {
      const nSeries = days.filter((d) => d.series).length;
      await recordDelivery(user.id, "HEALTH", "test", 200, { counts: { days: days.length, series: nSeries, glucoseSamples: days.reduce((a, d) => a + (d.glucose?.length ?? 0), 0) } });
      return { dryRun: true, days };
    }
    await assertHealthConsent(user.id); // v3.15
    const result = await ingestHealthDays(user.id, days);
    const ser = await ingestSeries(user.id, days);
    await recordDelivery(user.id, "HEALTH", "last", 200, { counts: { days: result.days, saved: result.saved, unchanged: result.unchanged, conflicts: result.conflicts, series: ser.series, glucoseSamples: ser.glucoseSamples } });
    return { ...result, series: ser.series, glucoseSamples: ser.glucoseSamples };
  } catch (err) {
    await recordFailure(user.id, "HEALTH", dry ? "test" : "last", err);
    throw err;
  }
});
