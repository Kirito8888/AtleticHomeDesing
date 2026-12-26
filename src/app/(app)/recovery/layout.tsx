import { GiveHealthConsent } from "@/components/privacy/health-consent";
import { pageUser } from "@/lib/auth/page";
import { hasHealthConsent } from "@/lib/privacy/health-consent";

/** Atlenza · aviso fijo en todas las páginas de salud y recuperación (bienestar, no producto sanitario). */
export default async function RecoveryLayout({ children }: { children: React.ReactNode }) {
  const user = await pageUser();
  return (
    <>
      {(await hasHealthConsent(user.id)) ? null : (
        <div role="status" data-testid="health-consent-missing" className="mb-4 grid gap-2 rounded-lg border border-amber-600/60 p-3 text-sm">
          <p>Para guardar datos de salud, o recibirlos de tu reloj, falta tu consentimiento. Lo que ya tenías sigue aquí.</p>
          <GiveHealthConsent />
        </div>
      )}
      {children}
      <p className="mt-8 border-t pt-3 text-xs text-muted-foreground" role="note">
        Información orientativa de bienestar y entrenamiento. Atlenza no es un producto sanitario: no diagnostica, no predice enfermedades ni sirve como método anticonceptivo. Ante cualquier duda de salud, consulta con un profesional.
      </p>
    </>
  );
}
