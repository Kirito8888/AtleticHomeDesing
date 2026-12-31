"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { api } from "@/lib/client-api";
import type { VideoCommentView } from "@/lib/training/throw-video";

const Player = dynamic(() => import("@/components/training/throw-video-shared-player"), { ssr: false, loading: () => <p className="text-sm" role="status">Cargando…</p> });
const CHECK_MS = 10_000;

/**
 * v3.28 · Vídeo que me han compartido. Mientras está abierto se comprueba cada 10 s, y al volver a la pestaña, que sigue
 * compartido: si no, se quita de la pantalla y de la memoria. Sin conexión no se puede comprobar, así que a la tercera también se quita.
 */
export function SharedVideo({ id, name, initial }: { id: string; name: string; initial: VideoCommentView[] }) {
  const [comments, setComments] = useState(initial);
  const [closed, setClosed] = useState("");
  const misses = useRef(0);
  const url = `/api/coach/videos/${id}/comments`;

  const check = useCallback(async () => {
    try {
      const res = await fetch(url);
      if (res.status >= 500) throw new Error();
      misses.current = 0;
      if (!res.ok) return setClosed(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Este vídeo ya no está compartido contigo");
      setComments((await res.json()) as VideoCommentView[]);
    } catch {
      if (++misses.current >= 3) setClosed("Sin conexión: no se puede comprobar que el vídeo siga compartido. Recarga la página al recuperarla.");
    }
  }, [url]);

  useEffect(() => {
    if (closed) return;
    const tick = () => document.visibilityState === "visible" && void check();
    const timer = setInterval(tick, CHECK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [check, closed]);

  async function send(body: string, atMs: number | null) {
    try {
      await api(url, { body: { body, atMs } });
      await check();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      void check();
      return false;
    }
  }
  async function remove(commentId: string) {
    try {
      await api(`${url}/${commentId}`, { method: "DELETE" });
    } catch (e) {
      toast.error((e as Error).message);
    }
    void check();
  }

  if (closed) return <p role="status" className="rounded-md border p-3 text-sm" data-testid="video-closed">{closed}</p>;
  return <Player id={id} name={name} comments={comments} onSend={send} onDelete={(c) => void remove(c)} />;
}
