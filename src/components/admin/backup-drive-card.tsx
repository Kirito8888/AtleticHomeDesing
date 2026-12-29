"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { BackupDriveSetup } from "@/components/admin/backup-drive-setup";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import type { DriveStatus } from "@/lib/admin/backup-drive";
import { api } from "@/lib/client-api";
import { formatDate, formatDateTime } from "@/lib/format";

/* eslint-disable @next/next/no-html-link-for-pages -- es una ruta de la API que redirige a Google: con `<Link>`, precargarla empezaría la conexión */
const CONNECT = "/api/admin/backups/drive/connect";
const BACK: Record<string, string> = {
  denied: "No has dado permiso en Google: no se ha conectado nada.",
  expired: "El enlace de conexión ha caducado. Vuelve a pulsar «Conectar Google Drive».",
  scope: "Falta el permiso de guardar ficheros: en la pantalla de Google, deja marcada la casilla de Drive.",
  failed: "Google no ha aceptado la conexión. Revisa el ID de cliente, el secreto y que la API de Google Drive esté activada.",
};

/** v3.19 · Copias cifradas a Google Drive, solas. `back`: con qué ha vuelto la pantalla de permiso de Google. */
export function BackupDriveCard({ s, back }: { s: DriveStatus; back?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const uploadNow = () =>
    run(async () => {
      await api("/api/admin/backups/drive", { method: "POST" });
      toast.success("Subiendo en segundo plano; recarga en un minuto");
      setTimeout(() => router.refresh(), 60_000);
    });
  const disconnect = () =>
    run(async () => {
      if (!(await confirmDialog({ title: "¿Desconectar Google Drive?", description: "Las copias dejarán de salir solas del servidor. Las que ya están en Drive se quedan allí y no se borrarán solas.", confirmLabel: "Desconectar", destructive: true }))) return;
      const r = await api<{ revoked: boolean }>("/api/admin/backups/drive", { method: "DELETE" });
      if (r.revoked) toast.success("Google Drive desconectado");
      else toast.warning("Desconectado aquí, pero Google no ha respondido: quita el permiso en myaccount.google.com/connections");
      router.refresh();
    });
  return (
    <section aria-label="Google Drive" data-testid="backup-drive" className="mt-4 grid gap-2 rounded-md border p-3 text-sm">
      <h3 className="font-medium">Subirlas solas a Google Drive</h3>
      {back && BACK[back] ? <p role="alert" className="font-medium text-destructive">{BACK[back]}</p> : null}
      {s.connected ? (
        <>
          <p data-testid="backup-drive-state">
            Conectado{s.account ? <> a <strong className="break-all">{s.account}</strong></> : null}.{" "}
            {s.lastStamp ? `Copia más nueva en Drive: ${formatDate(s.lastStamp.slice(0, 10))}, ${s.lastStamp.slice(11)}.` : "Aún no ha terminado la primera subida."}
            {s.lastOkAt ? ` Comprobado: ${formatDateTime(s.lastOkAt)}.` : ""}
          </p>
          {s.lastError ? <p role="alert" className="font-medium text-destructive">Último intento con fallo: {s.lastError}.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11" disabled={busy || !s.configured} onClick={uploadNow}>
              Subir ahora
            </Button>
            {s.configured ? (
              <Button asChild variant="outline" className="min-h-11">
                <a href={CONNECT}>Volver a conectar</a>
              </Button>
            ) : null}
            <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={disconnect}>
              Desconectar
            </Button>
          </div>
        </>
      ) : s.configured ? (
        <Button asChild className="min-h-11 justify-self-start">
          <a href={CONNECT}>Conectar Google Drive</a>
        </Button>
      ) : null}
      {s.configured ? null : (
        <div data-testid="backup-drive-setup">
          <BackupDriveSetup clientId={null} redirectUri={s.redirectUri} />
        </div>
      )}
      {s.configured ? (
        <details className="rounded-md border px-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Cambiar las claves de Google</summary>
          <div className="pb-3">
            <BackupDriveSetup clientId={s.clientId} redirectUri={s.redirectUri} />
          </div>
        </details>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Se revisa cada hora. Van cifradas: Google no puede leerlas. La app solo ve en tu Drive lo que ella sube, y borra lo caducado con los mismos plazos que el servidor. Los vídeos de lanzamientos no se copian.
      </p>
    </section>
  );
}
