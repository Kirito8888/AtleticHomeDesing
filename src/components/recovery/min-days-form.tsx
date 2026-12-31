"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

export function MinDaysForm({ initial }: { initial: number }) {
  const router = useRouter();
  const [v, setV] = useState(String(initial));
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("/api/settings/prefs", { method: "PATCH", body: { habitAssocMinDays: Number(v) } });
          toast.success("Guardado");
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        }
      }}
    >
      <label className="grid gap-1">
        Días con y sin el hábito (5 a 60)
        <Input type="number" inputMode="numeric" min={5} max={60} required value={v} onChange={(e) => setV(e.target.value)} className="w-32 max-md:min-h-11" />
      </label>
      <Button type="submit" variant="outline" className="max-md:min-h-11">
        Guardar mínimo
      </Button>
    </form>
  );
}
