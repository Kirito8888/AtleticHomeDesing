"use client";

import { useState } from "react";
import { toast } from "sonner";

import { useZoneRefresh } from "@/components/zone-refresh";

/** Ejecuta una llamada a la API con aviso, recarga y botón bloqueado mientras tanto (sin envíos dobles). */
export function useCall() {
  const refresh = useZoneRefresh();
  const [busy, setBusy] = useState(false);
  const call = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, call };
}
