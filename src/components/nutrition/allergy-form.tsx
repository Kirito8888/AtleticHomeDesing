"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/client-api";
import { ALLERGEN_CATALOG, ALLERGEN_DISCLAIMER, type AllergyKind, MAX_OTHER, MAX_OTHER_LEN } from "@/lib/nutrition/allergens";

type Initial = { items: { tag: string; kind: AllergyKind }[]; other: string[]; shared: boolean };

/** v3.6 NC14 · Tus alergias e intolerancias (salud cifrada) y si tu profesional puede verlas. */
export function AllergyForm({ initial }: { initial: Initial }) {
  const router = useRouter();
  const [kinds, setKinds] = useState<Record<string, AllergyKind | "">>(() => Object.fromEntries(initial.items.map((i) => [i.tag, i.kind])));
  const [other, setOther] = useState<string[]>(initial.other);
  const [extra, setExtra] = useState("");
  const [share, setShare] = useState(initial.shared);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const items = Object.entries(kinds).filter(([, k]) => k).map(([tag, kind]) => ({ tag, kind }));
      await api("/api/nutrition/allergies", { method: "PUT", body: { items, other, share } });
      toast.success("Alergias guardadas");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message, { duration: 10_000 });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid max-w-2xl gap-4 text-sm">
      <p className="text-muted-foreground">{ALLERGEN_DISCLAIMER} Un alimento sin datos de alérgenos nunca se da por «sin alérgenos».</p>
      <ul className="grid gap-2" aria-label="Alérgenos">
        {ALLERGEN_CATALOG.map((a) => (
          <li key={a.tag} className="grid grid-cols-[1fr_auto] items-center gap-2">
            <label htmlFor={`al-${a.tag}`}>{a.label}</label>
            <div className="w-44">
              <Select id={`al-${a.tag}`} value={kinds[a.tag] ?? ""} onChange={(e) => setKinds((k) => ({ ...k, [a.tag]: e.target.value as AllergyKind | "" }))}>
                <option value="">No</option>
                <option value="ALLERGY">Alergia</option>
                <option value="INTOLERANCE">Intolerancia</option>
              </Select>
            </div>
          </li>
        ))}
      </ul>
      <section aria-label="Otras" className="grid gap-2">
        <h2 className="font-medium">Otras (no se cruzan con los alimentos)</h2>
        <ul className="grid gap-1">
          {other.map((o) => (
            <li key={o} className="flex items-center justify-between gap-2">
              {o}
              <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`Quitar ${o}`} onClick={() => setOther((x) => x.filter((y) => y !== o))}>
                Quitar
              </Button>
            </li>
          ))}
        </ul>
        {other.length < MAX_OTHER ? (
          <div className="flex gap-2">
            <label htmlFor="al-other" className="sr-only">Otra alergia o intolerancia</label>
            <Input id="al-other" value={extra} maxLength={MAX_OTHER_LEN} placeholder="Ej.: kiwi" onChange={(e) => setExtra(e.target.value)} />
            <Button type="button" variant="outline" className="min-h-11" disabled={!extra.trim()} onClick={() => { setOther((x) => (x.includes(extra.trim()) ? x : [...x, extra.trim()])); setExtra(""); }}>
              Añadir
            </Button>
          </div>
        ) : null}
      </section>
      <label className="flex min-h-11 items-start gap-2 rounded-md border p-2">
        <input type="checkbox" className="mt-1 size-5" checked={share} onChange={(e) => setShare(e.target.checked)} />
        <span>
          <span className="font-medium">Dejar que mi profesional las vea</span>
          <span className="block text-xs text-muted-foreground">Solo cuenta si además le has dado acceso a tu nutrición. Son datos de salud: lo decides tú y puedes retirarlo cuando quieras. Ella no puede cambiarlas.</span>
        </span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" disabled={busy} onClick={save}>
          Guardar
        </Button>
        {initial.items.length || initial.other.length ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            disabled={busy}
            onClick={async () => {
              await api("/api/nutrition/allergies", { method: "DELETE" });
              toast.success("Alergias borradas");
              router.refresh();
              setKinds({});
              setOther([]);
              setShare(false);
            }}
          >
            Borrar mi lista
          </Button>
        ) : null}
      </div>
    </div>
  );
}
