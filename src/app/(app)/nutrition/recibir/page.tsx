import { PageHeader } from "@/components/page-header";
import { ClaimShare } from "@/components/nutrition/share-forms";
import { pageUser } from "@/lib/auth/page";

export const metadata = { title: "Recibir alimento o receta · Atlenza" };

/** v3.6 NC12 · Enlace de un solo uso: el token va en el fragmento (#) y lo lee el navegador; nunca llega en la URL al servidor. */
export default async function ReceivePage() {
  await pageUser();
  return (
    <>
      <PageHeader title="Recibir alimento o receta" description="Se guarda una copia en tu cuenta solo si la aceptas." />
      <ClaimShare />
    </>
  );
}
