"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import type { BedtimeConfig } from "@/lib/recovery/bedtime";

const EXTRA = [
  { key: "latencyMin", label: "Minutos que tardo en dormirme", max: 90 },
  { key: "prepMin", label: "Minutos que necesito antes de una sesión temprana", max: 240 },
  { key: "maxDebtExtraMin", label: "Máximo extra por deuda (min)", max: 120 },
  { key: "hardExtraMin", label: "Extra antes de una sesión exigente (min)", max: 90 },
] as const;

export function BedtimeForm({ initial }: { initial: BedtimeConfig }) {
  const router = useRouter();
  const [v, setV] = useState({ wake: initial.wake ?? "", latencyMin: String(initial.latencyMin), prepMin: String(initial.prepMin), maxDebtExtraMin: String(initial.maxDebtExtraMin), hardExtraMin: String(initial.hardExtraMin) });
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const bedtime = { wake: v.wake || null, latencyMin: Number(v.latencyMin), prepMin: Number(v.prepMin), maxDebtExtraMin: Number(v.maxDebtExtraMin), hardExtraMin: Number(v.hardExtraMin) };
          await api("/api/settings/prefs", { method: "PATCH", body: { bedtime } });
          toast.success("Guardado");
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        }
      }}
    >
      <label className="grid gap-1">
        Suelo levantarme a las
        <Input type="time" value={v.wake} onChange={(e) => setV({ ...v, wake: e.target.value })} className="max-md:min-h-11" />
      </label>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-xs underline underline-offset-4">Más ajustes</summary>
        <div className="grid gap-2">
          {EXTRA.map((f) => (
            <label key={f.key} className="grid gap-1 text-xs">
              {f.label}
              <Input type="number" inputMode="numeric" min={0} max={f.max} required value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} className="max-md:min-h-11" />
            </label>
          ))}
        </div>
      </details>
      <Button type="submit" variant="outline" className="max-md:min-h-11">
        Guardar hora
      </Button>
    </form>
  );
}
