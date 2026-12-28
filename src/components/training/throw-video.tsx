"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Select } from "@/components/ui/select";
import type { VideoMarks } from "@/components/training/throw-video-measure";
import { api } from "@/lib/client-api";
import { formatNum } from "@/lib/format";
import { isMeasured } from "@/lib/training/throw-video-measure";
import { mb, type ThrowVideoView, VIDEO_MISSING } from "@/lib/training/throw-video";

const loading = () => <p className="text-sm" role="status">Cargando…</p>;
const Cutter = dynamic(() => import("@/components/training/throw-video-cutter"), { ssr: false, loading });
const Viewer = dynamic(() => import("@/components/training/throw-video-viewer"), { ssr: false, loading });

/**
 * v3.16 V1 · Vídeo de un intento guardado (solo la dueña). Sin `attemptId` es un vídeo «sin intento»: el suyo se quitó al
 * editar la sesión, y aquí se asigna a otro o se borra. La librería de corte solo se descarga al abrir.
 */
export function ThrowVideo({ attemptId, label, video: saved, javelin = false, free = [] }: { attemptId: string | null; label: string; video: ThrowVideoView | null; javelin?: boolean; free?: Array<{ id: string; label: string }> }) {
  const router = useRouter();
  const [open, setOpen] = useState<"cut" | "view" | null>(null);
  const [busy, setBusy] = useState(false);
  // Lo recién marcado vale al reabrir aunque la página aún no se haya refrescado; con otro vídeo, no
  const [fresh, setFresh] = useState<{ id: string; marks: Partial<VideoMarks> } | null>(null);
  const video = saved && fresh?.id === saved.id ? { ...saved, ...fresh.marks } : saved;
  const measured = isMeasured(video?.measure ?? null);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      setOpen(null);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function change() {
    if (measured && !(await confirmDialog({ title: `¿Cambiar el vídeo (${label})?`, description: "Las medidas son de este vídeo: al guardar otro se borran con él.", confirmLabel: "Elegir otro vídeo", destructive: true }))) return;
    setOpen("cut");
  }
  async function remove() {
    if (!video || !(await confirmDialog({ title: `¿Borrar el vídeo (${label})?`, description: `${measured ? "Se borran también sus medidas. " : ""}No va a la papelera ni está en las copias: no se puede recuperar.`, confirmLabel: "Borrar vídeo", destructive: true }))) return;
    await act(() => api(`/api/training/throw-videos/${video.id}`, { method: "DELETE" }), "Vídeo borrado");
  }

  if (open === "cut" && attemptId) {
    return (
      <Cutter
        attemptId={attemptId}
        onCancel={() => setOpen(null)}
        onDone={() => {
          toast.success("Vídeo guardado");
          setOpen(null);
          router.refresh();
        }}
      />
    );
  }
  if (open === "view" && video) return <Viewer id={video.id} name={`Vídeo del ${label}`} javelin={javelin} marks={video} onMarks={(m) => setFresh((f) => ({ id: video.id, marks: { ...(f?.id === video.id ? f.marks : {}), ...m } }))} onClose={() => setOpen(null)} />;

  return (
    <div className="mt-1 grid gap-2">
      {video && !video.available ? <p className="text-xs text-muted-foreground">{VIDEO_MISSING}.</p> : null}
      <div className="flex flex-wrap gap-2">
        {video?.available ? (
          <Button type="button" size="sm" variant="outline" className="min-h-11" aria-label={`Ver vídeo, ${label}`} onClick={() => setOpen("view")}>
            Ver vídeo ({formatNum(video.durationMs / 1000, 1)} s · {formatNum(mb(video.bytes))} MB)
          </Button>
        ) : null}
        {video?.available ? (
          <Button size="sm" variant="ghost" className="min-h-11" asChild>
            <Link href={`/training/videos?a=${video.id}`} aria-label={`Comparar, ${label}`}>
              Comparar
            </Link>
          </Button>
        ) : null}
        {attemptId ? (
          <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`${video ? "Cambiar" : "Añadir"} vídeo, ${label}`} disabled={busy} onClick={() => void change()}>
            {video ? "Cambiar" : "Añadir vídeo"}
          </Button>
        ) : null}
        {video ? (
          <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`Borrar vídeo, ${label}`} disabled={busy} onClick={() => void remove()}>
            Borrar
          </Button>
        ) : null}
      </div>
      {!attemptId && video && free.length ? (
        <Select aria-label={`Asignar a un intento, ${label}`} value="" disabled={busy} onChange={(e) => e.target.value && void act(() => api(`/api/training/throw-videos/${video.id}`, { method: "PATCH", body: { attemptId: e.target.value } }), "Vídeo asignado")}>
          <option value="">Asignar a un intento…</option>
          {free.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </Select>
      ) : null}
    </div>
  );
}
