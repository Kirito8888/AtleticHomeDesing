"use client";

import { useEffect } from "react";

/** v3.22 · Número de avisos sin leer en el icono de la app instalada. Sin soporte no hace nada. */
export function AppBadge({ count }: { count: number }) {
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    void (count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => undefined);
  }, [count]);
  return null;
}
