"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Stepper } from "@/components/form/stepper";
import { Button } from "@/components/ui/button";
import { formatNum } from "@/lib/format";
import { COMMON_PLATES, PLATE_STEP, type PlateSet, platesFor, type sideLoads, sideText } from "@/lib/training/plates";

const kg = (n: number) => formatNum(n, 2);

/** Una línea bajo el peso: qué poner en cada lado; si no sale exacto, los dos pesos más cercanos que sí. */
export function PlatesLine({ weightKg, set, loads, label, onUse }: { weightKg: number; set: PlateSet; loads: ReturnType<typeof sideLoads>; label: string; onUse: (kg: number) => void }) {
  const a = platesFor(weightKg, set, loads);
  if (a.exact)
    return (
      <p className="text-xs text-muted-foreground tabular-nums" data-testid="plates-line">
        Por lado: <span className="font-medium text-foreground">{sideText(a.exact.side, kg)}</span> · barra {kg(set.barKg)} kg
      </p>
    );
  const near = [a.below, a.above].filter((x) => x != null);
  return (
    <div className="grid gap-1 text-xs text-muted-foreground tabular-nums" data-testid="plates-line">
      <p>{a.above ? `Con tus discos no salen ${kg(weightKg)} kg. Lo más cercano:` : `Con tus discos llegas como mucho a ${kg(a.maxKg)} kg:`}</p>
      <div className="flex flex-wrap gap-1.5">
        {near.map((x) => (
          <button key={x.kg} type="button" className="min-h-9 rounded-md border px-2 text-left text-foreground max-md:min-h-11" aria-label={`Usar ${kg(x.kg)} kg en ${label}`} onClick={() => onUse(x.kg)}>
            <span className="font-medium">{kg(x.kg)} kg</span> · {sideText(x.side, kg)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** «Mi barra y mis discos»: peso de la barra y cuántas parejas hay de cada tamaño. */
export function PlatesEditor({ value, onSave }: { value: PlateSet | null; onSave: (v: PlateSet) => void }) {
  const [bar, setBar] = useState<number | null>(value?.barKg ?? null);
  const [pairs, setPairs] = useState<Record<string, number>>(() => Object.fromEntries((value?.plates ?? []).map((p) => [String(p.kg), p.pairs])));
  const [extra, setExtra] = useState("");
  const sizes = [...new Set([...COMMON_PLATES, ...Object.keys(pairs).map(Number)])].sort((a, b) => b - a);

  function addSize() {
    const n = Number(extra.replace(",", "."));
    if (!Number.isFinite(n) || n < PLATE_STEP || n > 50 || !Number.isInteger(n / PLATE_STEP)) return toast.error("El disco va de 0,25 a 50 kg, en pasos de 0,25");
    setPairs((p) => ({ ...p, [String(n)]: p[String(n)] || 1 }));
    setExtra("");
  }
  function save() {
    if (bar == null) return toast.error("Pon cuánto pesa tu barra");
    const plates = sizes.flatMap((s) => (pairs[String(s)] ? [{ kg: s, pairs: pairs[String(s)] }] : []));
    if (!plates.length) return toast.error("Marca al menos un tamaño de disco");
    if (plates.length > 12) return toast.error("Como mucho, 12 tamaños de disco");
    onSave({ barKg: bar, plates });
  }

  return (
    <div className="grid gap-3" data-testid="plates-editor">
      <div className="grid gap-1">
        <p className="text-xs text-muted-foreground">Peso de la barra vacía</p>
        <Stepper label="Peso de la barra" value={bar} onChange={setBar} step={2.5} decimals={2} max={50} suffix="kg" />
      </div>
      <div className="grid gap-1">
        <p className="text-xs text-muted-foreground">Parejas de cada disco (una pareja = uno por lado)</p>
        <div className="grid grid-cols-2 gap-2">
          {sizes.map((s) => (
            <label key={s} className="flex items-center justify-between gap-2 rounded-md border px-2 text-sm tabular-nums">
              {kg(s)} kg
              <select aria-label={`Parejas de ${kg(s)} kg`} className="h-9 rounded-md bg-background px-1 max-md:h-11" value={pairs[String(s)] ?? 0} onChange={(e) => setPairs((p) => ({ ...p, [String(s)]: Number(e.target.value) }))}>
                {Array.from({ length: 11 }, (_, i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <input aria-label="Otro tamaño de disco (kg)" inputMode="decimal" placeholder="Otro tamaño (kg)" value={extra} onChange={(e) => setExtra(e.target.value)} className="h-9 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm max-md:h-11" />
        <Button type="button" variant="outline" className="max-md:h-11" onClick={addSize} disabled={!extra.trim()}>
          Añadir
        </Button>
      </div>
      <Button type="button" className="max-md:h-11" onClick={save}>
        Guardar mis discos
      </Button>
    </div>
  );
}
