"use client";

import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client-api";

const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
    {children}
  </a>
);

/** v3.20 · Los pasos de Google y el formulario del cliente OAuth. El secreto se envía una vez y no se vuelve a enseñar. */
export function BackupDriveSetup({ clientId, redirectUri }: { clientId: string | null; redirectUri: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!redirectUri) return <p>Falta AUTH_URL en el servidor (la dirección pública de Atlenza): sin ella Google no puede volver aquí.</p>;
  return (
    <div className="grid gap-3">
      <ol className="grid list-decimal gap-2 pl-5">
        <li>
          Entra en <Ext href="https://console.cloud.google.com/projectcreate">Google Cloud</Ext> y crea un proyecto, por ejemplo «Atlenza copias».
        </li>
        <li>
          En ese proyecto, activa la <Ext href="https://console.cloud.google.com/apis/library/drive.googleapis.com">API de Google Drive</Ext>.
        </li>
        <li>
          Abre <Ext href="https://console.cloud.google.com/auth/overview">Google Auth Platform</Ext> y rellena los datos básicos: nombre, tu correo y público «Externo».
        </li>
        <li>
          En <Ext href="https://console.cloud.google.com/auth/audience">Público</Ext>, pulsa <strong>Publicar aplicación</strong>. Si se queda «En pruebas», Google retira el permiso a los 7 días.
        </li>
        <li>
          En <Ext href="https://console.cloud.google.com/auth/clients">Clientes</Ext>, crea uno de tipo <strong>Aplicación web</strong> y pega esta dirección en «URI de redireccionamiento autorizados»:
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <code data-testid="drive-redirect" className="rounded bg-muted px-2 py-1 text-xs break-all">{redirectUri}</code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(redirectUri);
                  toast.success("Dirección copiada");
                } catch {
                  toast.error("No se ha podido copiar: selecciónala a mano");
                }
              }}
            >
              <Copy className="size-4" aria-hidden /> Copiar dirección
            </Button>
          </span>
        </li>
        <li>Google te enseña el ID y el secreto. Pégalos aquí:</li>
      </ol>
      <form
        method="post"
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          setBusy(true);
          try {
            await api("/api/admin/backups/drive", { method: "PUT", body: { clientId: String(f.get("clientId")), clientSecret: String(f.get("clientSecret")) } });
            form.reset();
            toast.success("Guardado. Ahora pulsa «Conectar Google Drive»");
            router.refresh();
          } catch (err) {
            toast.error((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="drive-client-id">ID de cliente</Label>
          <Input id="drive-client-id" name="clientId" required defaultValue={clientId ?? ""} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="…apps.googleusercontent.com" className="h-11" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="drive-client-secret">Secreto del cliente</Label>
          <Input id="drive-client-secret" name="clientSecret" type="password" required autoComplete="off" className="h-11" />
        </div>
        <Button type="submit" variant={clientId ? "outline" : "default"} className="min-h-11 justify-self-start" disabled={busy}>
          Guardar claves de Google
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">El secreto se guarda cifrado y no se vuelve a enseñar.</p>
    </div>
  );
}
