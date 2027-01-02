"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Stepper } from "@/components/form/stepper";
import { Button } from "@/components/ui/button";
import { formatNum } from "@/lib/format";
import { type BarLoad, COMMON_PLATES, EXAMPLE_SET, PLATE_STEP, type PlateSet, platesFor, sideText } from "@/lib/training/plates";
import { cn } from "@/lib/utils";

import { BarbellView } from "./barbell-view";

const kg = (n: number) => formatNum(n, 2);

const Load = ({ load, example }: { load: BarLoad; example?: boolean }) => (
  <>
    <strong className="font-semibold text-foreground">{kg(load.kg)} kg</strong> · {load.side.length ? `por lado ${sideText(load.side, kg)}` : "solo la barra"}
    {example ? " (ejemplo)" : ""}
  </>
);

/**
 * Qué poner en la barra para un peso: dibujo y texto, siempre a la vista. Si no sale exacto no se redondea: los dos pesos más
 * cercanos que sí salen. Sin discos propios usa los estándar y lo dice. `half`: un solo lado, para ir en rejilla.
 */
export function BarbellLoad({ weightKg, set, label, onUse, half = false }: { weightKg: number; set: PlateSet | null; label?: string; onUse?: (kg: number) => void; half?: boolean }) {
  const mine = set ?? EXAMPLE_SET;
  const a = platesFor(weightKg, mine);
  const example = !set;
  if (a.exact)
    return (
      <div className="grid min-w-0 justify-items-center gap-1" data-testid="plates-line">
        <BarbellView side={a.exact.side} half={half} />
        <p className="text-center text-xs text-muted-foreground tabular-nums">
          <Load load={a.exact} example={example} />
        </p>
      </div>
    );
  const near = [a.below, a.above].filter((x) => x != null);
  return (
    <div className={cn("grid min-w-0 gap-1", half && "col-span-full")} data-testid="plates-line">
      <p className="text-xs text-muted-foreground tabular-nums">
        {a.above ? `Con ${example ? "los discos de ejemplo" : "tus discos"} no salen ${kg(weightKg)} kg. Lo más cercano:` : `Con ${example ? "los discos de ejemplo" : "tus discos"} llegas como mucho a ${kg(a.maxKg)} kg:`}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {near.map((x) => (
          <div key={x.kg} className="grid min-w-0 content-between justify-items-center gap-1 rounded-md border p-1.5 text-center text-xs text-muted-foreground tabular-nums">
            <BarbellView side={x.side} half />
            <span>
              <Load load={x} example={example} />
            </span>
            {onUse ? (
              <Button type="button" variant="outline" size="sm" className="w-full max-md:h-11" onClick={() => onUse(x.kg)}>
                Usar {kg(x.kg)} kg<span className="sr-only"> en {label}</span>
              </Button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Varias cargas seguidas (calentamiento, rampas): un lado de cada barra, en rejilla. */
export function BarbellLoads({ items, set }: { items: Array<{ kg: number; note?: string }>; set: PlateSet | null }) {
  return (
    <ul className="grid grid-cols-2 gap-2" aria-label="Qué poner en la barra">
      {items.map((x, i) => (
        <li key={i} className={cn("grid min-w-0 content-start gap-0.5", !platesFor(x.kg, set ?? EXAMPLE_SET).exact && "col-span-full")}>
          {x.note ? <p className="text-center text-xs text-muted-foreground tabular-nums">{x.note}</p> : null}
          <BarbellLoad weightKg={x.kg} set={set} half />
        </li>
      ))}
    </ul>
  );
}

/** Aviso único por pantalla o ejercicio cuando se usan los discos de ejemplo. */
export function ExampleNote({ href, onSetup }: { href?: string; onSetup?: () => void }) {
  const link = "inline-flex min-h-9 items-center font-medium text-foreground underline underline-offset-4 max-md:min-h-11";
  return (
    <p className="text-xs text-muted-foreground" data-testid="plates-example">
      Ejemplo con barra de 20 kg y discos estándar.{" "}
      {onSetup ? (
        <button type="button" className={link} onClick={onSetup}>
          Poner los míos
        </button>
      ) : (
        <Link href={href ?? "/training/rm#discos"} className={link}>
          Poner los míos
        </Link>
      )}
    </p>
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
          Añadir disco
        </Button>
      </div>
      <Button type="button" className="max-md:h-11" onClick={save}>
        Guardar mis discos
      </Button>
    </div>
  );
}
