import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { AthleteRules } from "@/components/settings/athlete-rules";
import { ThrowCountSettings } from "@/components/settings/throw-count-settings";
import { pageUser } from "@/lib/auth/page";
import { listSymptoms, listZones } from "@/lib/recovery/morning-service";
import { zoneLabel } from "@/lib/recovery/morning";
import { listRules } from "@/lib/rules/athlete-rules-service";
import { competeOptions } from "@/lib/planning/compete-service";
import { getPrefs } from "@/lib/rules/prefs-service";
import { dataKeyConfigured } from "@/lib/security/data-key";
import { readThrowConfig } from "@/lib/training/throw-count";

export const metadata = { title: "Mis reglas · Atlenza" };

/** v3.7 AT1b · Mis reglas de aviso: lista, edición, alta desde el catálogo, exportar e importar JSON. Solo la dueña. */
export default async function RulesPage() {
  const user = await pageUser();
  // v3.8 AT5 · zonas y síntomas propios (cifrados) como opciones de las reglas `zone-pain`/`zone-symptom`; solo la dueña
  // v3.9 AT11 · y las competiciones próximas y las lesiones con vuelta por fases, para las condiciones de competir
  const [rules, prefs, zones, symptoms, compete] = await Promise.all([listRules(user.id), getPrefs(user.id), dataKeyConfigured() ? listZones(user.id) : [], dataKeyConfigured() ? listSymptoms(user.id) : [], competeOptions(user.id)]);
  const dynamic = { zones: zones.map((z) => ({ value: z.id, label: zoneLabel(z) })), symptoms: symptoms.map((s) => ({ value: s.id, label: s.name })), ...compete };
  return (
    <>
      <PageHeader title="Mis reglas" description="Sin una regla activa no sale ningún aviso. Son pautas de prudencia, no diagnósticos." />
      <p className="mb-3 text-sm">
        <Link href="/settings#mis-reglas" className="underline underline-offset-2">
          Redondeo, semáforo y tendencias
        </Link>
      </p>
      <ThrowCountSettings initial={readThrowConfig(prefs.throwCount)} />
      <AthleteRules initial={rules.map((r) => ({ key: r.key, kind: r.kind, enabled: r.enabled, params: r.params as Record<string, unknown>, message: r.message }))} dynamic={dynamic} />
    </>
  );
}
