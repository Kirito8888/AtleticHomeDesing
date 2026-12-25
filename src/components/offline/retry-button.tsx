"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

const PROBE_MS = 4000;

/**
 * «Reintentar» de /offline. Es un enlace a la propia URL y no un botón con `onClick`: el service worker sirve esta página sin
 * red y, si a la caché le falta su JavaScript, un botón no haría nada. Con él (lo guarda `precacheOffline` en `sw.js`), además se
 * recupera sola en cuanto el servidor responde (una recarga hecha justo al volver la red puede caer otra vez aquí).
 */
export function RetryButton() {
  useEffect(() => {
    // Abierta a propósito en /offline (no servida en lugar de otra página): no hay nada que recuperar y recargaría sin fin
    if (window.location.pathname === "/offline") return;
    let stopped = false;
    const probe = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await fetch("/api/health", { cache: "no-store" }).catch(() => null);
      if (res && res.status < 500 && !stopped) window.location.reload();
    };
    const timer = setInterval(() => void probe(), PROBE_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);
  return (
    <Button asChild>
      <a href="">Reintentar</a>
    </Button>
  );
}
