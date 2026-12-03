import { Biometria } from "@/components/health/biometria";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { toIsoDay, today } from "@/lib/dates";
import { listBiomarkers } from "@/lib/health/biomarker-service";
import { dataKeyConfigured } from "@/lib/security/data-key";

export const metadata = { title: "Biometría propia · Atlenza" };

/** NC9 · Marcadores propios (nombre, unidad, número, sí/no o escala 0–10) y un registro por día. Salud cifrada: solo para ti. */
export default async function BiometriaPage() {
  const user = await pageUser();
  if (!dataKeyConfigured()) {
    return (
      <>
        <PageHeader title="Biometría propia" description="Tus marcadores." />
        <p role="alert" className="text-sm">El servidor no tiene clave de cifrado (DATA_ENCRYPTION_KEY): no se pueden guardar datos de salud.</p>
      </>
    );
  }
  const items = await listBiomarkers(user.id);
  return (
    <>
      <PageHeader title="Biometría propia" description="Define tus marcadores (número, sí/no o escala 0–10) y anota un valor por día. Se guarda cifrado como dato de salud: no lo ve la IA, ni tu entrenadora, ni el informe, ni el calendario. Puedes verlo en Gráficos." />
      <Biometria items={items} today={toIsoDay(today())} />
    </>
  );
}
