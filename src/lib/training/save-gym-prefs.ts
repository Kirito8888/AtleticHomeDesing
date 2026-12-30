"use client";

import { toast } from "sonner";

import { sendOrQueue } from "@/lib/offline/outbox";

/** v3.21 · Guarda discos, calentamiento o pauta desde el registro; sin red queda en la bandeja y ya se usa en pantalla. */
export async function saveGymPrefs(patch: Record<string, unknown>, label: string): Promise<boolean> {
  try {
    const r = await sendOrQueue("/api/settings/prefs", patch, label, "PATCH");
    toast.success(r === "sent" ? `${label}: guardado` : `${label}: guardado en el móvil, se enviará al volver la cobertura`);
    return true;
  } catch (e) {
    toast.error((e as Error).message);
    return false;
  }
}
