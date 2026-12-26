import { Activity } from "lucide-react";

import { logoutAction } from "@/app/(auth)/actions";
import { ClaimForm } from "@/components/auth/claim-form";
import { AuthorshipFooter } from "@/components/legal/authorship-footer";
import { PurgePrivateCache } from "@/components/purge-private-cache";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { currentSession } from "@/lib/auth/current";
import { CONSENT_TEXT } from "@/lib/privacy/service";

export const metadata = { title: "Crear tu cuenta · Atlenza", robots: { index: false, follow: false } };

/**
 * v3.13 E10 · Reclamar la ficha. Fuera de `(auth)` a propósito: ese layout manda a «Hoy» a quien ya tiene sesión, y aquí hay que
 * explicar por qué el enlace no sirve para una cuenta que ya existe.
 */
export default async function ClaimPage() {
  const signedIn = Boolean((await currentSession())?.user?.id);
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-10">
      <div className="mb-6 flex items-center gap-2 text-2xl font-bold tracking-tight">
        <Activity className="size-7" aria-hidden /> Atlenza
      </div>
      <div className="w-full max-w-md">
        {signedIn ? (
          <Card>
            <CardHeader>
              <CardTitle>Ya has entrado con una cuenta</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <p data-testid="claim-signed-in">Este enlace crea una cuenta nueva: no se puede unir a una que ya existe. Si es para ti, cierra la sesión y vuelve a abrirlo; no se ha gastado.</p>
              <form action={logoutAction}>
                <Button type="submit" variant="outline" className="h-11 w-full">Cerrar sesión</Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <>
            <PurgePrivateCache />
            <ClaimForm texts={{ recoveryConsent: CONSENT_TEXT.COACH_RECOVERY.text, nutritionConsent: CONSENT_TEXT.COACH_NUTRITION.text }} />
          </>
        )}
      </div>
      <AuthorshipFooter className="max-w-md" />
    </main>
  );
}
