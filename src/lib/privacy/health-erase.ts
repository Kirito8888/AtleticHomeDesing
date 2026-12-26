import "server-only";

import { removeSealed } from "@/lib/files/sealed-files";
import { prisma } from "@/lib/prisma";
import { logPrivacyRequest, recordConsent } from "@/lib/privacy/service";
import { RULE_KINDS, type RuleKind, scopeOf } from "@/lib/rules/catalog";
import type { AuditContext } from "@/lib/security/audit";

/** Retira el consentimiento y borra toda la salud guardada. No pasa por la papelera; las copias del servidor la conservan hasta rotar. */
export async function withdrawHealthConsent(userId: string, ctx: AuditContext = {}) {
  const where = { userId };
  const [injuryPhotos, progress] = await Promise.all([prisma.injuryPhoto.findMany({ where, select: { path: true } }), prisma.progressPhoto.findMany({ where, select: { path: true } })]);
  const painRules = (Object.keys(RULE_KINDS) as RuleKind[]).filter((k) => scopeOf(k) !== "load");
  await prisma.$transaction(
    [
      prisma.recoveryMetrics.deleteMany({ where }),
      prisma.healthSyncConflict.deleteMany({ where }),
      prisma.healthDaily.deleteMany({ where }),
      prisma.glucoseSample.deleteMany({ where }),
      prisma.injury.deleteMany({ where }), // fotos y vuelta por fases, en cascada
      prisma.sessionPain.deleteMany({ where }),
      prisma.morningCheck.deleteMany({ where }),
      prisma.morningSymptom.deleteMany({ where }),
      prisma.bodyZone.deleteMany({ where }),
      prisma.cycleLog.deleteMany({ where }),
      prisma.cycleProfile.deleteMany({ where }),
      prisma.healthLog.deleteMany({ where }),
      prisma.womenHealth.deleteMany({ where }),
      prisma.wellbeingLog.deleteMany({ where }),
      prisma.bodyComposition.deleteMany({ where }),
      prisma.bodyMeasure.deleteMany({ where }),
      prisma.progressPhoto.deleteMany({ where }),
      prisma.biomarkerEntry.deleteMany({ where }),
      prisma.biomarkerDef.deleteMany({ where }),
      prisma.allergyProfile.deleteMany({ where }),
      prisma.supplementLog.deleteMany({ where }),
      prisma.supplement.deleteMany({ where }),
      prisma.appointment.deleteMany({ where }),
      prisma.sweatTest.deleteMany({ where }),
      prisma.weightGoal.deleteMany({ where }),
      prisma.healthReport.deleteMany({ where }), // enlaces compartidos con salud
      prisma.sharedReport.deleteMany({ where: { userId, includeInjuries: true } }),
      prisma.athleteRule.deleteMany({ where: { userId, kind: { in: painRules } } }),
      // Las sesiones se quedan; sus molestias no (tampoco las de la papelera)
      prisma.$executeRaw`update "TrainingSession" set feelings = null where "userId" = ${userId} and feelings is not null`,
      prisma.$executeRaw`update "TrashItem" set data = data - 'feelings' where "userId" = ${userId} and kind = 'SESSION'`,
    ],
  );
  await removeSealed(userId, [...injuryPhotos, ...progress].map((f) => f.path));
  await recordConsent(userId, "HEALTH", false, ctx);
  // Ya no queda nada de esto que compartir: si vuelve a registrarlo, decidirá otra vez con quién
  for (const p of ["COACH_RECOVERY", "COACH_ALLERGIES"] as const) {
    const last = await prisma.consent.findFirst({ where: { userId, purpose: p }, orderBy: { createdAt: "desc" }, select: { granted: true } });
    if (last?.granted) await recordConsent(userId, p, false, ctx);
  }
  await logPrivacyRequest(userId, "ERASURE", "datos de salud, al retirar el consentimiento", true, ctx);
}
