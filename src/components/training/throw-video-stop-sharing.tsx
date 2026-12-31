"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";

/** v3.28 · Ajustes → Privacidad: dejar de compartir todos los vídeos de una vez. */
export function StopSharingVideos({ count }: { count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function stop() {
    setBusy(true);
    try {
      await api("/api/training/throw-videos/shares", { method: "DELETE" });
      toast.success("Ya no compartes ningún vídeo");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button type="button" variant="outline" className="mt-2 min-h-11" disabled={busy} onClick={() => void stop()}>
      Dejar de compartir {count === 1 ? "mi vídeo" : `mis ${count} vídeos`}
    </Button>
  );
}
