import { AllergyForm } from "@/components/nutrition/allergy-form";
import { PageHeader } from "@/components/page-header";
import { pageUser } from "@/lib/auth/page";
import { getAllergyProfile } from "@/lib/nutrition/allergy-service";

export const metadata = { title: "Alergias · Atlenza" };

/** v3.6 NC14 · Alergias e intolerancias (salud cifrada): avisan al anotar, planificar y recibir menús. Solo tuyas salvo que las compartas. */
export default async function AlergiasPage() {
  const user = await pageUser();
  const p = await getAllergyProfile(user.id);
  if (!p.encryption) {
    return (
      <>
        <PageHeader title="Alergias" description="Tu lista." />
        <p role="alert" className="text-sm">El servidor no tiene clave de cifrado (DATA_ENCRYPTION_KEY): no se pueden guardar datos de salud.</p>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Alergias" description="Marca tus alergias e intolerancias: al anotar un alimento, planificar una receta o recibir un menú te avisamos si coincide. Se guarda cifrado como dato de salud: no lo ve la IA, ni el informe, ni el calendario." />
      <AllergyForm initial={{ items: p.items, other: p.other, shared: p.shared }} />
    </>
  );
}
