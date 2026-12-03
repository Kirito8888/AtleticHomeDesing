"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { OcrFill } from "@/components/ocr-fill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { Select } from "@/components/ui/select";
import { ALLERGEN_CATALOG } from "@/lib/nutrition/allergens";
import { NUTRIENT_GROUPS, NUTRIENT_KEYS, type NutrientKey, NUTRIENTS } from "@/lib/nutrition/nutrients";

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

/**
 * v3.4 NC4 · Objetivos diarios por nutriente (mín. y máx.), plegados por grupo. Vacío = referencia general (EFSA) o, si
 * la hay, la que ya tenías de antes. «Restablecer» vacía los campos del grupo y se guarda con el botón de abajo.
 */
export function NutrientGoalsForm({ goals, defaults }: { goals: Partial<Record<NutrientKey, { min?: number | null; max?: number | null }>>; defaults: Record<NutrientKey, { min: number | null; max: number | null }> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="grid gap-3"
      data-testid="goals-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const nutrientGoals: Partial<Record<NutrientKey, { min: number | null; max: number | null }>> = {};
        for (const k of NUTRIENT_KEYS) {
          const min = num(String(f.get(`min-${k}`) ?? ""));
          const max = num(String(f.get(`max-${k}`) ?? ""));
          if ((min != null && !Number.isFinite(min)) || (max != null && !Number.isFinite(max)) || (min != null && min < 0) || (max != null && max < 0)) {
            setError(`${NUTRIENTS[k].label}: escribe un número válido.`);
            return;
          }
          if (min != null && max != null && min > max) {
            setError(`${NUTRIENTS[k].label}: el mínimo no puede ser mayor que el máximo.`);
            return;
          }
          if (min != null || max != null) nutrientGoals[k] = { min, max };
        }
        setError(null);
        setBusy(true);
        try {
          await api("/api/settings/prefs", { method: "PATCH", body: { nutrientGoals, microTargets: {} } });
          toast.success("Objetivos guardados");
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {NUTRIENT_GROUPS.map((g) => {
        const keys = NUTRIENT_KEYS.filter((k) => NUTRIENTS[k].group === g.id);
        return (
          <details key={g.id} className="rounded-md border px-3" data-testid={`goals-group-${g.id}`}>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">{g.label}</summary>
            <div className="grid gap-3 pb-3">
              {keys.map((k) => {
                const own = goals[k];
                const d = defaults[k];
                return (
                  <fieldset key={k} className="grid gap-1" data-testid={`goal-${k}`}>
                    <legend className="text-sm">
                      {NUTRIENTS[k].label} ({NUTRIENTS[k].unit}/día){own ? <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs">propio</span> : null}
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Mín." htmlFor={`min-${k}`}>
                        <Input id={`min-${k}`} name={`min-${k}`} inputMode="decimal" defaultValue={own?.min ?? ""} placeholder={d.min != null ? String(d.min) : "—"} />
                      </Field>
                      <Field label="Máx." htmlFor={`max-${k}`}>
                        <Input id={`max-${k}`} name={`max-${k}`} inputMode="decimal" defaultValue={own?.max ?? ""} placeholder={d.max != null ? String(d.max) : "—"} />
                      </Field>
                    </div>
                  </fieldset>
                );
              })}
              <Button
                type="button"
                variant="outline"
                onClick={(e) => {
                  const box = e.currentTarget.closest("details");
                  box?.querySelectorAll<HTMLInputElement>("input").forEach((i) => (i.value = ""));
                }}
              >
                Restablecer {g.label.toLowerCase()} a la referencia
              </Button>
            </div>
          </details>
        );
      })}
      {error ? (
        <p role="alert" className="text-sm text-destructive" data-testid="goals-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={busy} className="justify-self-start">
        Guardar objetivos
      </Button>
    </form>
  );
}

/** Borrador de un alimento propio (por 100 g). `nutrients` usa las claves del catálogo (`lib/nutrition/nutrients.ts`). */
export type OwnFoodDraft = {
  name?: string | null;
  brand?: string | null;
  kcal?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  nutrients?: Partial<Record<NutrientKey, number>>;
  labelIncludesFiber?: boolean;
  warnings?: string[];
};

export type SavedOwnFood = { id: string; name: string; brand: string | null; barcode: string | null; servingSizeG: number | null; kcalPer100g: number | null; proteinPer100g: number | null; carbsPer100g: number | null; fatPer100g: number | null; nutriScore: string | null };

const CORE: Array<["kcal" | "protein" | "carbs" | "fat", string]> = [
  ["kcal", "Energía (kcal)"],
  ["protein", "Proteínas (g)"],
  ["carbs", "Hidratos netos (g)"],
  ["fat", "Grasas (g)"],
];

/** Alimento propio por 100 g: lo básico y, plegados por grupos, todos los nutrientes del catálogo (vacío = «sin datos»). */
export function OwnFoodForm({ draft, barcode, onSaved }: { draft?: OwnFoodDraft; barcode?: string; onSaved?: (food: SavedOwnFood) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <form
      key={JSON.stringify(draft ?? {})}
      className="grid gap-3"
      aria-label="Alimento propio"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const body: Record<string, unknown> = { name: String(f.get("name") ?? ""), brand: String(f.get("brand") ?? "") || null };
        const keys = { kcal: "kcalPer100g", protein: "proteinPer100g", carbs: "carbsPer100g", fat: "fatPer100g" } as const;
        for (const [k] of CORE) body[keys[k]] = num(String(f.get(`core:${k}`) ?? "")) ?? 0;
        const nutrients: Record<string, number> = {};
        for (const k of NUTRIENT_KEYS) {
          const v = num(String(f.get(`n:${k}`) ?? ""));
          if (v != null && Number.isFinite(v)) nutrients[k] = v;
        }
        if (Object.keys(nutrients).length) body.nutrients = nutrients;
        if (f.get("labelIncludesFiber") === "on") body.labelIncludesFiber = true;
        // v3.6 NC14 · alérgenos: solo si la usuaria los declara (si no, el alimento queda «sin datos de alérgenos»)
        if (f.get("allergenDeclared") === "on") {
          body.allergenTags = ALLERGEN_CATALOG.filter((a) => f.get(`al:${a.tag}`) === "contains").map((a) => a.tag);
          body.allergenTraces = ALLERGEN_CATALOG.filter((a) => f.get(`al:${a.tag}`) === "traces").map((a) => a.tag);
        }
        if (barcode) body.barcode = barcode;
        setBusy(true);
        try {
          const saved = await api<SavedOwnFood>("/api/nutrition/foods", { body });
          toast.success("Alimento guardado: ya aparece en la búsqueda");
          form.reset();
          onSaved?.(saved);
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {draft?.warnings?.length ? (
        <ul className="grid gap-1 rounded-md border border-dashed p-2 text-xs text-muted-foreground" data-testid="draft-warnings">
          {draft.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre" htmlFor="of-name">
          <Input id="of-name" name="name" required maxLength={120} defaultValue={draft?.name ?? ""} />
        </Field>
        <Field label="Marca (opcional)" htmlFor="of-brand">
          <Input id="of-brand" name="brand" maxLength={80} defaultValue={draft?.brand ?? ""} />
        </Field>
      </div>
      {barcode ? <p className="text-xs text-muted-foreground">Código de barras: {barcode}</p> : null}
      <p className="text-xs text-muted-foreground">Valores por 100 g, como en la etiqueta.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {CORE.map(([k, label]) => (
          <Field key={k} label={label} htmlFor={`of-core-${k}`}>
            <Input id={`of-core-${k}`} name={`core:${k}`} inputMode="decimal" required defaultValue={draft?.[k] != null ? String(draft[k]) : ""} />
          </Field>
        ))}
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="labelIncludesFiber" className="size-5" defaultChecked={draft?.labelIncludesFiber} />
        La etiqueta incluye la fibra en los hidratos (p. ej. de EE. UU.): réstala
      </label>
      <p className="text-xs text-muted-foreground">En las etiquetas europeas los hidratos ya vienen sin la fibra: déjala sin marcar.</p>
      <details className="rounded-md border" data-testid="own-food-allergens">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm">Alérgenos (opcional)</summary>
        <div className="grid gap-2 p-3">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="allergenDeclared" className="size-5" />
            Declaro los alérgenos de este alimento
          </label>
          <p className="text-xs text-muted-foreground">Si no lo marcas, el alimento queda «sin datos de alérgenos» (nunca «sin alérgenos»).</p>
          <div className="grid grid-cols-2 gap-3">
            {ALLERGEN_CATALOG.map((a) => (
              <Field key={a.tag} label={a.label} htmlFor={`of-al-${a.tag}`}>
                <Select id={`of-al-${a.tag}`} name={`al:${a.tag}`} defaultValue="">
                  <option value="">No</option>
                  <option value="contains">Contiene</option>
                  <option value="traces">Trazas</option>
                </Select>
              </Field>
            ))}
          </div>
        </div>
      </details>
      <div className="grid gap-2" data-testid="own-food-groups">
        <p className="text-sm font-medium">Más nutrientes (opcional; lo que dejes vacío queda «sin datos»)</p>
        {NUTRIENT_GROUPS.map((g) => {
          const keys = NUTRIENT_KEYS.filter((k) => NUTRIENTS[k].group === g.id);
          const filled = keys.filter((k) => draft?.nutrients?.[k] != null).length;
          return (
            <details key={g.id} className="rounded-md border" open={filled > 0}>
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-sm">
                <span>{g.label}</span>
                <span className="text-xs text-muted-foreground">{filled ? `${filled} con dato` : `${keys.length} nutrientes`}</span>
              </summary>
              <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3">
                {keys.map((k) => (
                  <Field key={k} label={`${NUTRIENTS[k].label} (${NUTRIENTS[k].unit})`} htmlFor={`of-n-${k}`}>
                    <Input id={`of-n-${k}`} name={`n:${k}`} inputMode="decimal" defaultValue={draft?.nutrients?.[k] != null ? String(draft.nutrients[k]) : ""} />
                  </Field>
                ))}
              </div>
            </details>
          );
        })}
      </div>
      <Button type="submit" disabled={busy} className="justify-self-start">
        Guardar alimento
      </Button>
    </form>
  );
}

export function DeleteOwnFood({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-label={`Borrar ${name}`}
      onClick={async () => {
        try {
          await api(`/api/nutrition/foods/${id}`, { method: "DELETE" });
          router.refresh();
        } catch (e) {
          toast.error((e as Error).message);
        }
      }}
    >
      Borrar
    </Button>
  );
}

/** Valores por 100 g del OCR clásico (columnas antiguas) → borrador con las claves del catálogo. */
function fromOcr(v: Record<string, number>): OwnFoodDraft {
  const map: Record<string, NutrientKey> = { sugarsPer100g: "sugars", satFatPer100g: "saturatedFat", fiberPer100g: "fiber", saltPer100g: "salt", ironPer100g: "iron", calciumPer100g: "calcium", vitDPer100g: "vitaminD", b12Per100g: "vitaminB12", magnesiumPer100g: "magnesium", sodiumPer100g: "sodium", potassiumPer100g: "potassium" };
  const nutrients: Partial<Record<NutrientKey, number>> = {};
  for (const [col, key] of Object.entries(map)) if (v[col] != null) nutrients[key] = v[col];
  return { kcal: v.kcalPer100g, protein: v.proteinPer100g, carbs: v.carbsPer100g, fat: v.fatPer100g, nutrients };
}

/**
 * v3.4 NC3 · Alimento propio con «Foto de la etiqueta»: la IA local propone un borrador y la usuaria lo revisa (la foto no se guarda).
 * Con la IA local apagada (503) se avisa y el formulario manual sigue; «Leer sin IA» usa el OCR clásico.
 */
export function OwnFoodWithLabel({ barcode, onSaved }: { barcode?: string; onSaved?: (food: SavedOwnFood) => void }) {
  const [draft, setDraft] = useState<OwnFoodDraft | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <OcrFill<OwnFoodDraft>
          endpoint="/api/nutrition/label"
          accept="image/*"
          label="Foto de la etiqueta (IA local)"
          onError={(m) => setNotice(m)}
          onResult={(r) => {
            setNotice("Borrador de la etiqueta: revisa los valores antes de guardar. La foto no se ha guardado.");
            setDraft({ ...r, warnings: r.warnings ?? [] });
          }}
        />
        <OcrFill<{ values: Record<string, number>; found: number }>
          endpoint="/api/ocr/label"
          accept="image/*"
          label="Leer sin IA (OCR)"
          onResult={(r) => {
            if (!r.found) return toast.error("No he podido leer la tabla nutricional: rellénala a mano");
            setNotice(`He leído ${r.found} valores: revísalos antes de guardar.`);
            setDraft(fromOcr(r.values));
          }}
        />
      </div>
      {notice ? (
        <p role="status" className="rounded-md border border-dashed p-2 text-sm" data-testid="label-notice">
          {notice}
        </p>
      ) : null}
      <OwnFoodForm draft={draft} barcode={barcode} onSaved={(f) => { setDraft(undefined); setNotice(null); onSaved?.(f); }} />
    </div>
  );
}
