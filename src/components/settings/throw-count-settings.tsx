"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { THROW_KIND_LABEL, THROW_KINDS, type ThrowCountConfig, type ThrowKind } from "@/lib/training/throw-count";

/**
 * v3.7 AT3 · «Qué cuenta como lanzamiento» (Puerta 0.7). Sin valor de partida: nada marcado = sin configurar
 * (todo suma en los totales, como antes, y los topes por sesión y semana no se evalúan).
 */
export function ThrowCountSettings({ initial }: { initial: ThrowCountConfig | null }) {
  const router = useRouter();
  const [kinds, setKinds] = useState<ThrowKind[]>(initial?.kinds ?? []);
  const [weights, setWeights] = useState((initial?.excludeWeightsG ?? []).join(", "));
  const [busy, setBusy] = useState(false);

  async function save(next: ThrowCountConfig | null) {
    setBusy(true);
    try {
      await api("/api/settings/prefs", { method: "PATCH", body: { throwCount: next } });
      toast.success(next ? "Guardado qué cuenta" : "Sin configurar: no hay topes de lanzamientos");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (!kinds.length) return save(null);
    const parsed = weights
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map((w) => Number(w));
    if (parsed.some((w) => !Number.isInteger(w) || w < 1 || w > 20_000)) return toast.error("Pesos en gramos enteros, separados por comas");
    return save({ kinds: THROW_KINDS.filter((k) => kinds.includes(k)), ...(parsed.length ? { excludeWeightsG: parsed } : {}) });
  }

  return (
    <section aria-labelledby="throw-count-title" className="mb-6 grid gap-3 rounded-lg border p-3">
      <h2 id="throw-count-title" className="font-semibold">
        Qué cuenta como lanzamiento
      </h2>
      <p className="text-sm text-muted-foreground">
        Marca los tipos que suman para tus topes. Sin nada marcado no hay topes de lanzamientos (por sesión ni por semana) y los totales suman todo, como
        antes.
      </p>
      <fieldset className="grid grid-cols-2 gap-1">
        <legend className="sr-only">Tipos que cuentan</legend>
        {THROW_KINDS.map((k) => (
          <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={kinds.includes(k)}
              onChange={(e) => setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))}
            />
            {THROW_KIND_LABEL[k]}
          </label>
        ))}
      </fieldset>
      <Field label="Pesos de implemento que no cuentan (g, opcional)" htmlFor="throw-exclude">
        <Input id="throw-exclude" inputMode="numeric" value={weights} onChange={(e) => setWeights(e.target.value)} placeholder="Vacío = todos cuentan" />
      </Field>
      <Button type="button" onClick={submit} disabled={busy} className="justify-self-start">
        Guardar qué cuenta
      </Button>
    </section>
  );
}
