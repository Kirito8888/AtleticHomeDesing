"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";

/** v3.7 AT1b · Aviso único (Puerta 0.2) para cuentas anteriores: los avisos ahora son reglas propias. */
export function RulesNotice() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <section aria-label="Aviso sobre tus reglas" data-testid="rules-notice" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
      <span>
        Tus avisos ahora son reglas: <Link href="/settings/reglas" className="underline underline-offset-2">revisa Mis reglas</Link>.
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api("/api/settings/prefs", { method: "PATCH", body: { rulesNoticeSeenAt: new Date().toISOString() } });
            router.refresh();
          } finally {
            setBusy(false);
          }
        }}
      >
        Entendido
      </Button>
    </section>
  );
}
