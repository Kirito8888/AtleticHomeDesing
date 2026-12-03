import Link from "next/link";

import { FastingPanel } from "@/components/nutrition/fasting-panel";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { FASTING_MINOR_TEXT, FASTING_NO_BIRTH_TEXT, FASTING_SAFETY_NOTICE } from "@/lib/nutrition/fasting";
import { fastingOverview } from "@/lib/nutrition/fasting-service";

export const metadata = { title: "Ayuno · Atlenza" };

/** v3.5 NC7 · Ayuno: solo mayores de 18 con fecha de nacimiento en el perfil. El servidor decide; esto solo lo refleja. */
export default async function FastingPage() {
  const user = await pageUser();
  const o = await fastingOverview(user.id);
  if (o.access !== "ADULT") {
    return (
      <>
        <PageHeader title="Ayuno" />
        <p className="text-sm text-muted-foreground" data-testid="fasting-unavailable">
          {o.access === "MINOR" ? FASTING_MINOR_TEXT : FASTING_NO_BIRTH_TEXT}{" "}
          {o.access === "UNKNOWN" ? <Link href="/settings" className="underline underline-offset-2">Ir a Ajustes</Link> : null}
        </p>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Ayuno" description="Empieza, para, corrige y programa tus ayunos. Es un registro tuyo: no se comparte con la entrenadora ni con la IA." />
      <p role="note" data-testid="fasting-notice" className="mb-4 rounded-lg border border-amber-500/60 bg-amber-500/10 p-3 text-sm">
        {FASTING_SAFETY_NOTICE}
      </p>
      <FastingPanel
        status={JSON.parse(JSON.stringify(o.status))}
        fasts={o.fasts}
        schedule={o.schedule}
      />
    </>
  );
}
