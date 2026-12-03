"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/client-api";
import { formatInt } from "@/lib/format";
import type { DietOverview } from "@/lib/nutrition/diet-service";

export function DietTemplatesPanel({ view }: { view: DietOverview }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function accept(id: string) {
    setBusy(true);
    try {
      await api("/api/nutrition/diet-templates/apply", { body: { id } });
      toast.success("Plan de macros actualizado");
      setOpen(null);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card data-testid="diet-templates">
      <CardHeader>
        <CardTitle>Plantillas de dieta</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p className="text-muted-foreground">Son puntos de partida genéricos. Ves el borrador y no cambia nada hasta que pulsas «Aceptar». {view.replacesPlan ? "Aceptar reemplaza tu plan semanal actual. " : ""}Los objetivos marcados a mano por fecha siguen mandando.</p>
        {view.templates.map((t) => (
          <section key={t.id} className="rounded-lg border p-3" data-testid={`diet-${t.id}`}>
            <h3 className="font-medium">{t.name}</h3>
            <p>{t.summary}</p>
            {!t.available ? (
              <p role="note" data-testid={`diet-${t.id}-unavailable`}>{t.unavailableReason}</p>
            ) : (
              <>
                <Button variant="outline" className="mt-2" onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id}>
                  {open === t.id ? "Ocultar borrador" : "Ver borrador"}
                </Button>
                {open === t.id ? (
                  <div className="mt-2 grid gap-2" data-testid={`diet-${t.id}-draft`}>
                    {t.preview.map((p) =>
                      p.result.ok ? (
                        <div key={p.kind}>
                          <p className="font-medium">{p.label}: {formatInt(p.result.kcal)} kcal · P {p.result.proteinG} g · H {p.result.carbsG} g · G {p.result.fatG} g</p>
                          {p.result.warnings.map((w) => <p key={w} role="note" className="text-muted-foreground">{w}</p>)}
                        </div>
                      ) : (
                        <p key={p.kind} className="text-muted-foreground">{p.label}: {p.result.reason}</p>
                      ),
                    )}
                    <p role="note">{t.note}</p>
                    <Button onClick={() => void accept(t.id)} disabled={busy} data-testid={`diet-${t.id}-accept`}>Aceptar</Button>
                  </div>
                ) : null}
              </>
            )}
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
