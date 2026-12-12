import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { AthleteRules } from "@/components/settings/athlete-rules";
import { ThrowCountSettings } from "@/components/settings/throw-count-settings";
import { pageUser } from "@/lib/auth/page";
import { listRules } from "@/lib/rules/athlete-rules-service";
import { getPrefs } from "@/lib/rules/prefs-service";
import { readThrowConfig } from "@/lib/training/throw-count";

export const metadata = { title: "Mis reglas · Atlenza" };

/** v3.7 AT1b · Mis reglas de aviso: lista, edición, alta desde el catálogo, exportar e importar JSON. Solo la dueña. */
export default async function RulesPage() {
  const user = await pageUser();
  const [rules, prefs] = await Promise.all([listRules(user.id), getPrefs(user.id)]);
  return (
    <>
      <PageHeader title="Mis reglas" description="Sin una regla activa no sale ningún aviso. Son pautas de prudencia, no diagnósticos." />
      <p className="mb-3 text-sm">
        <Link href="/settings#mis-reglas" className="underline underline-offset-2">
          Redondeo, semáforo y tendencias
        </Link>
      </p>
      <ThrowCountSettings initial={readThrowConfig(prefs.throwCount)} />
      <AthleteRules initial={rules.map((r) => ({ key: r.key, kind: r.kind, enabled: r.enabled, params: r.params as Record<string, unknown>, message: r.message }))} />
    </>
  );
}
