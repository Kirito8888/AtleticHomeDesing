"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";

type Advice = { summary: string; points: string[]; omitted: boolean };

/** NC11 · Botón «Redactar con la IA local»: el texto es un borrador sobre agregados de dieta; nada se guarda. */
export function AdvisorAi({ kind }: { kind: "tips" | "trends" }) {
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-2 text-sm" data-testid={`advisor-ai-${kind}`}>
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            setAdvice(await api<Advice>("/api/nutrition/advisor", { body: { kind } }));
          } catch (e) {
            setAdvice(null);
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Redactando…" : "Redactar con la IA local"}
      </Button>
      <div role="status" aria-live="polite">
        {error ? <p className="text-muted-foreground" data-testid="advisor-error">{error}</p> : null}
        {advice ? (
          <div className="grid gap-2 rounded-md border p-3" data-testid="advisor-draft">
            <p className="text-xs font-medium text-muted-foreground">IA local · borrador, revísalo</p>
            <p>{advice.summary}</p>
            {advice.points.length ? (
              <ul className="list-disc pl-5">
                {advice.points.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            ) : null}
            {advice.omitted ? <p className="text-xs text-muted-foreground" data-testid="advisor-omitted">Se omitió parte del texto generado porque citaba datos que no se comparten con la IA.</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
