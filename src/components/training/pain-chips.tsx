"use client";

import { Chips, Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { type Zone, zoneLabel } from "@/lib/recovery/morning";

const PAIN = Array.from({ length: 11 }, (_, i) => ({ value: i, label: String(i) }));

/**
 * v3.8 AT6 · Dolor por zona (0-10), un toque por zona. Sin tocar = sin dato (nunca se prerrellena ni se lee como 0);
 * «Sin dolor» pone todas a 0 de una vez.
 */
export function PainChips({ zones, value, onChange }: { zones: Zone[]; value: Record<string, number>; onChange: (v: Record<string, number>) => void }) {
  if (!zones.length) return <p className="text-sm text-muted-foreground">Aún no tienes zonas: créalas en «Control de la mañana → Configurar el control» y aquí podrás anotar el dolor.</p>;
  return (
    <div className="grid gap-3" data-testid="pain-chips">
      <Button type="button" variant="outline" className="min-h-11 justify-self-start" data-testid="pain-none" onClick={() => onChange(Object.fromEntries(zones.map((z) => [z.id, 0])))}>
        Sin dolor en ninguna zona
      </Button>
      {zones.map((z) => (
        <Field key={z.id} label={zoneLabel(z)}>
          <Chips
            label={`Dolor en ${zoneLabel(z)} (0 a 10)`}
            options={PAIN}
            value={value[z.id] ?? null}
            allowDeselect
            onChange={(v) => {
              const n = { ...value };
              if (v == null) delete n[z.id];
              else n[z.id] = v;
              onChange(n);
            }}
          />
        </Field>
      ))}
    </div>
  );
}
