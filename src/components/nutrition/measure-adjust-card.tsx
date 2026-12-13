"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/client-api";
import { formatInt } from "@/lib/format";
import { MAX_DEFICIT, MAX_SURPLUS, MAX_WEEKLY_CHANGE } from "@/lib/nutrition/expenditure";
import type { MeasureAdjustView } from "@/lib/nutrition/measure-adjust-service";

/** AT7b · borrador de kcal por medidas. Nada cambia hasta «Aceptar»; el servidor lo vuelve a calcular. */
export function MeasureAdjustCard({ view }: { view: MeasureAdjustView }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { draft, rule, current } = view;

  async function accept() {
    setBusy(true);
    try {
      const r = await api<{ goal: { kcal: number } }>("/api/nutrition/measure-adjust/accept", { method: "POST", body: {} });
      toast.success(`Objetivo actualizado: ${formatInt(r.goal.kcal)} kcal desde hoy`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card data-testid="measure-adjust">
      <CardHeader>
        <CardTitle>Ajuste de kcal por medidas</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {!rule || !draft ? (
          <p className="text-muted-foreground">
            Opcional y apagado: no hay ninguna regla «ajuste por medidas» activa. Puedes crearla en <Link href="/settings/reglas" className="underline">Mis reglas</Link>; nunca se propone un valor por ti.
          </p>
        ) : draft.status === "none" ? (
          <p data-testid="measure-adjust-none" data-code={draft.code}>{draft.reason}</p>
        ) : (
          <>
            <p>{draft.why}</p>
            {rule.message ? <p className="text-muted-foreground">{rule.message}</p> : null}
            <dl className="grid grid-cols-2 gap-2">
              <div>
                <dt className="text-muted-foreground">{current ? "Ahora" : "Sin objetivo"}</dt>
                <dd className="tabular-nums">{formatInt(draft.fromKcal)} kcal</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Propuesta</dt>
                <dd className="font-semibold tabular-nums" data-testid="measure-adjust-kcal">{formatInt(draft.goal.kcal)} kcal</dd>
              </div>
            </dl>
            <p className="text-muted-foreground tabular-nums">Proteína {draft.goal.proteinG} g · Hidratos {draft.goal.carbsG} g · Grasa {draft.goal.fatG} g (se conservan proteína y grasa; cambian los hidratos)</p>
            <p className="text-muted-foreground">
              Topes fijos: cambio de {MAX_WEEKLY_CHANGE} kcal como mucho por vez, déficit máximo {MAX_DEFICIT} y superávit máximo {MAX_SURPLUS} sobre tu gasto estimado ({formatInt(draft.maintenanceKcal)} kcal).
              {draft.capped ? " Esta propuesta quedó recortada por ellos." : ""}
            </p>
            <p className="text-muted-foreground">Nada cambia hasta que aceptes.</p>
            <Button type="button" className="min-h-11" disabled={busy} onClick={() => void accept()}>
              Aceptar como objetivo desde hoy
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
