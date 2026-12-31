import { PageHeader } from "@/components/page-header";
import { RunUps } from "@/components/training/run-ups";
import { pageUser } from "@/lib/auth/page";
import { today, toIsoDay } from "@/lib/dates";
import { listRunUps } from "@/lib/training/run-up-service";

export const metadata = { title: "Talonamiento · Atlenza" };

export default async function RunUpPage() {
  const user = await pageUser();
  return (
    <>
      <PageHeader title="Talonamiento" description="Tu carrera y sus marcas, y qué distancia usaste con cada viento. Solo lo ves tú." />
      <RunUps runUps={await listRunUps(user.id)} today={toIsoDay(today())} />
    </>
  );
}
