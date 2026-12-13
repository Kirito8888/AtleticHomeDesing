import { PageHeader } from "@/components/page-header";
import { MorningCheck } from "@/components/recovery/morning-check";
import { pageUser } from "@/lib/auth/page";
import { today, toIsoDay } from "@/lib/dates";
import { morningView } from "@/lib/recovery/morning-service";
import { dataKeyConfigured } from "@/lib/security/data-key";

export const metadata = { title: "Control de la mañana · Atlenza" };

/** v3.8 AT5 · Control de la mañana: zonas propias, síntomas, VFC por series y nota. Salud cifrada: solo la dueña. */
export default async function MorningPage() {
  const user = await pageUser();
  const description = "Menos de 30 segundos: un toque por zona. Se guarda cifrado como dato de salud: no lo ve la IA, ni el informe, ni el calendario; tu entrenadora, solo si le das «Recuperación» y tu consentimiento.";
  if (!dataKeyConfigured()) {
    return (
      <>
        <PageHeader title="Control de la mañana" description={description} />
        <p role="alert" className="text-sm">El servidor no tiene clave de cifrado (DATA_ENCRYPTION_KEY): no se pueden guardar datos de salud.</p>
      </>
    );
  }
  const v = await morningView(user.id, toIsoDay(today()));
  return (
    <>
      <PageHeader title="Control de la mañana" description={description} />
      <MorningCheck date={v.date} zones={v.zones} symptoms={v.symptoms} hrvDays={v.hrvDays} check={v.check} legacy={v.legacy} />
    </>
  );
}
