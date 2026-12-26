"use client";

import { purgePrivateCaches } from "@/lib/offline/private-cache";
import { askHealthConsent, wantsHealthConsent } from "@/lib/privacy/health-consent-client";

/** fetch JSON para componentes cliente: lanza Error con el mensaje de la API. */
export async function api<T = unknown>(url: string, init: { method?: string; body?: unknown; form?: FormData } = {}, retried = false): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? (init.body || init.form ? "POST" : "GET"),
    headers: init.body ? { "content-type": "application/json" } : undefined,
    body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
  });
  // V3-S06: sesión caducada → no quedan copias privadas legibles en este dispositivo
  if (res.status === 401) void purgePrivateCaches();
  const data = await res.json().catch(() => ({}));
  // v3.15 · primer dato de salud: se pide el consentimiento y, si lo da, se repite el envío una vez
  if (!retried && wantsHealthConsent(res.status, data) && (await askHealthConsent())) return api<T>(url, init, true);
  if (!res.ok) {
    const details = Array.isArray(data?.details)
      ? `: ${data.details.map((d: { path: string; message: string }) => `${d.path} ${d.message}`).join(", ")}`
      : "";
    throw new Error((data?.error ?? `Error ${res.status}`) + details);
  }
  return data as T;
}
