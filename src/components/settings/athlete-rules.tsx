"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { RULE_KIND_LIST, RULE_KINDS, type RuleKind } from "@/lib/rules/catalog";
import { PARAM_FIELDS, type ParamField } from "@/lib/rules/param-fields";

type Rule = { key: string; kind: string; enabled: boolean; params: Record<string, unknown>; message: string | null };
type Preview = {
  applied: boolean;
  added: Rule[];
  changed: { key: string; before: Rule; after: Rule }[];
  same: number;
  invalid: { index: number; key: string | null; reason: string }[];
};

const titleOf = (kind: string) => (kind in RULE_KINDS ? RULE_KINDS[kind as RuleKind].title : kind);

/** v3.8 AT5 · opciones que pone la página: las zonas y síntomas propios (nombres descifrados en el servidor). */
type Opt = { value: string; label: string };
/** v3.9 AT11 · y las competiciones próximas («Todas las próximas» incluida) y las lesiones con vuelta por fases. */
export type DynamicOptions = { zones: Opt[]; symptoms: Opt[]; competitions?: Opt[]; injuries?: Opt[] };
const optionsOf = (f: Extract<ParamField, { type: "enum" }>, dyn: DynamicOptions) => (f.dynamic ? (dyn[f.dynamic] ?? []) : f.options);

/** Resumen en texto de los parámetros (sin inventar nada: solo lo guardado). */
function summary(r: Rule, dyn: DynamicOptions) {
  if (!(r.kind in PARAM_FIELDS)) return "Tipo desconocido";
  return PARAM_FIELDS[r.kind as RuleKind]
    .map((f) => {
      const v = r.params[f.name];
      if (v === undefined || v === "") return null;
      if (f.type === "enum") return optionsOf(f, dyn).find((o) => o.value === v)?.label ?? (f.dynamic ? "(borrada)" : String(v));
      if (f.type === "bool") return v ? f.label : null;
      return f.type === "number" ? `${f.label}: ${String(v).replace(".", ",")}${f.unit ? ` ${f.unit}` : ""}` : `${String(v)}`;
    })
    .filter(Boolean)
    .join(" · ");
}

type Draft = { isNew: boolean; key: string; kind: RuleKind; enabled: boolean; vals: Record<string, string | boolean>; message: string };

const emptyDraft = (kind: RuleKind, existing: string[]): Draft => {
  let key: string = kind;
  for (let i = 2; existing.includes(key); i++) key = `${kind}-${i}`;
  const vals: Draft["vals"] = {};
  for (const f of PARAM_FIELDS[kind]) vals[f.name] = f.type === "bool" ? false : "";
  return { isNew: true, key, kind, enabled: false, vals, message: "" };
};

function toParams(d: Draft): { params?: Record<string, unknown>; error?: string } {
  const params: Record<string, unknown> = {};
  for (const f of PARAM_FIELDS[d.kind]) {
    const v = d.vals[f.name];
    if (f.type === "bool") params[f.name] = Boolean(v);
    else if (f.type === "text") {
      if (typeof v === "string" && v.trim()) params[f.name] = v.trim();
    } else if (f.type === "enum") {
      if (!v) return { error: `Elige «${f.label}»` };
      params[f.name] = v;
    } else {
      const n = Number(String(v).replace(",", "."));
      if (v === "" || !Number.isFinite(n)) return { error: `Rellena «${f.label}»` };
      if (n < f.min || n > f.max) return { error: `«${f.label}» debe estar entre ${f.min} y ${f.max}` };
      if (f.int && !Number.isInteger(n)) return { error: `«${f.label}» debe ser un número entero` };
      params[f.name] = n;
    }
  }
  return { params };
}

function FieldInput({ f, d, set, dyn }: { f: ParamField; d: Draft; set: (name: string, v: string | boolean) => void; dyn: DynamicOptions }) {
  const id = `rp-${f.name}`;
  const v = d.vals[f.name];
  if (f.type === "bool") {
    return (
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="size-5" checked={Boolean(v)} onChange={(e) => set(f.name, e.target.checked)} />
        {f.label}
      </label>
    );
  }
  return (
    <Field label={f.type === "number" && f.unit ? `${f.label} (${f.unit})` : f.label} htmlFor={id}>
      {f.type === "enum" ? (
        <Select id={id} value={String(v ?? "")} onChange={(e) => set(f.name, e.target.value)}>
          <option value="">Elige…</option>
          {optionsOf(f, dyn).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ) : f.type === "number" ? (
        <Input id={id} inputMode="decimal" value={String(v ?? "")} onChange={(e) => set(f.name, e.target.value)} placeholder={`${f.min} – ${f.max}`} />
      ) : (
        <Input id={id} value={String(v ?? "")} maxLength={f.max} onChange={(e) => set(f.name, e.target.value)} />
      )}
    </Field>
  );
}

export function AthleteRules({ initial, dynamic = { zones: [], symptoms: [] } }: { initial: Rule[]; dynamic?: DynamicOptions }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [addKind, setAddKind] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<unknown>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (r: Rule, enabled: boolean) =>
    guard(async () => {
      await api(`/api/settings/rules/${encodeURIComponent(r.key)}`, { method: "PATCH", body: { enabled } });
      router.refresh();
    });

  const remove = (r: Rule) =>
    guard(async () => {
      if (!(await confirmDialog({ title: `¿Borrar la regla «${r.key}»?`, description: "Dejará de avisar. Puedes volver a importarla desde un JSON.", confirmLabel: "Borrar", destructive: true }))) return;
      await api(`/api/settings/rules/${encodeURIComponent(r.key)}`, { method: "DELETE" });
      toast.success("Regla borrada");
      router.refresh();
    });

  const edit = (r: Rule) => {
    const vals: Draft["vals"] = {};
    for (const f of PARAM_FIELDS[r.kind as RuleKind]) {
      const v = r.params[f.name];
      vals[f.name] = f.type === "bool" ? Boolean(v) : v == null ? "" : String(v);
    }
    setDraft({ isNew: false, key: r.key, kind: r.kind as RuleKind, enabled: r.enabled, vals, message: r.message ?? "" });
  };

  const save = () =>
    guard(async () => {
      if (!draft) return;
      const { params, error } = toParams(draft);
      if (error || !params) return void toast.error(error);
      const message = draft.message.trim() || null;
      if (draft.isNew) await api("/api/settings/rules", { method: "POST", body: { key: draft.key.trim(), kind: draft.kind, enabled: draft.enabled, params, message } });
      else await api(`/api/settings/rules/${encodeURIComponent(draft.key)}`, { method: "PATCH", body: { params, message } });
      toast.success("Regla guardada");
      setDraft(null);
      router.refresh();
    });

  async function pickFile(f: File | undefined) {
    setPreview(null);
    setImportError(null);
    setFile(null);
    if (!f) return;
    let json: unknown;
    try {
      json = JSON.parse(await f.text());
    } catch {
      return setImportError("El fichero no es un JSON válido.");
    }
    setFile(json);
    await guard(async () => {
      try {
        setPreview(await api<Preview>("/api/settings/rules/import", { body: { file: json } }));
      } catch (e) {
        setImportError((e as Error).message);
      }
    });
  }

  const accept = () =>
    guard(async () => {
      const r = await api<Preview>("/api/settings/rules/import", { body: { file, accept: true } });
      toast.success(`Importadas: ${r.added.length} nuevas, ${r.changed.length} cambiadas`);
      setPreview(null);
      setFile(null);
      router.refresh();
    });

  return (
    <div className="grid gap-5">
      <section aria-label="Lista de reglas" className="grid gap-2">
        {initial.length === 0 ? <p className="rounded-md border p-3 text-sm text-muted-foreground">Aún no tienes reglas: no sale ningún aviso. Añade una desde el catálogo o importa un JSON.</p> : null}
        {initial.map((r) => (
          <div key={r.key} data-testid={`rule-${r.key}`} className="grid gap-2 rounded-md border p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium">{titleOf(r.kind)}</div>
                <div className="text-xs text-muted-foreground">
                  <code>{r.key}</code> · {summary(r, dynamic) || "sin parámetros"}
                </div>
                {r.message ? <p className="mt-1 text-sm">{r.message}</p> : null}
              </div>
              <Switch checked={r.enabled} disabled={busy} onCheckedChange={(v) => toggle(r, v)} aria-label={`Activar la regla ${r.key}`} />
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => edit(r)}>
                Editar
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => remove(r)} aria-label={`Borrar la regla ${r.key}`}>
                Borrar
              </Button>
            </div>
          </div>
        ))}
      </section>

      {draft ? (
        <section aria-label="Editar regla" className="grid gap-3 rounded-md border p-3">
          <h2 className="text-base font-semibold">{draft.isNew ? "Nueva regla" : "Editar regla"}: {titleOf(draft.kind)}</h2>
          {draft.isNew ? (
            <Field label="Clave (identificador único)" htmlFor="rule-key">
              <Input id="rule-key" value={draft.key} maxLength={48} onChange={(e) => setDraft({ ...draft, key: e.target.value })} />
            </Field>
          ) : null}
          {PARAM_FIELDS[draft.kind].map((f) => (
            <FieldInput key={f.name} f={f} d={draft} dyn={dynamic} set={(name, v) => setDraft({ ...draft, vals: { ...draft.vals, [name]: v } })} />
          ))}
          <Field label="Tu mensaje (opcional)" htmlFor="rule-msg" hint="Sustituye al texto genérico del aviso. Lo ves solo tú.">
            <Textarea id="rule-msg" value={draft.message} maxLength={500} onChange={(e) => setDraft({ ...draft, message: e.target.value })} />
          </Field>
          {draft.isNew ? <p className="text-xs text-muted-foreground">Nace desactivada: actívala en la lista cuando quieras que avise.</p> : null}
          <div className="flex gap-2">
            <Button type="button" onClick={save} disabled={busy}>
              Guardar regla
            </Button>
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
          </div>
        </section>
      ) : (
        <section aria-label="Añadir regla" className="grid gap-2">
          <Field label="Añadir desde el catálogo" htmlFor="add-kind" hint="Se abre vacía: tú pones los valores.">
            <Select id="add-kind" value={addKind} onChange={(e) => setAddKind(e.target.value)}>
              <option value="">Elige un tipo…</option>
              {RULE_KIND_LIST.map((k) => (
                <option key={k} value={k}>
                  {RULE_KINDS[k].title}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="button" disabled={!addKind} onClick={() => setDraft(emptyDraft(addKind as RuleKind, initial.map((r) => r.key)))}>
            Añadir regla
          </Button>
        </section>
      )}

      <section aria-label="Exportar e importar" className="grid gap-3 rounded-md border p-3">
        <h2 className="text-base font-semibold">Exportar e importar</h2>
        <p className="text-sm text-muted-foreground">
          El JSON (<code>atlenza-rules</code>, versión 1) puede guardarse en la carpeta <code>private/</code> de tu copia del repositorio (ignorada por git). El servidor nunca la lee: lo subes aquí. Importar no borra las reglas que no estén en el fichero.
        </p>
        <Button asChild variant="outline">
          <a href="/api/settings/rules/export" download>
            Exportar reglas (JSON)
          </a>
        </Button>
        <Field label="Importar reglas (JSON)" htmlFor="rules-file">
          <input id="rules-file" type="file" accept="application/json,.json" className="min-h-11 text-sm" onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = ""; // permite volver a elegir el mismo fichero
              void pickFile(f);
            }} />
        </Field>
        {importError ? (
          <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">
            {importError}
          </p>
        ) : null}
        {preview ? (
          <div className="grid gap-2 text-sm" data-testid="import-preview">
            <p>
              <strong>{preview.added.length}</strong> nuevas · <strong>{preview.changed.length}</strong> cambiadas · <strong>{preview.same}</strong> sin cambios · <strong>{preview.invalid.length}</strong> inválidas
            </p>
            {preview.added.length ? <p>Nuevas: {preview.added.map((r) => r.key).join(", ")}</p> : null}
            {preview.changed.length ? <p>Cambiadas: {preview.changed.map((c) => c.key).join(", ")}</p> : null}
            {preview.invalid.length ? (
              <ul className="list-disc pl-5">
                {preview.invalid.map((i) => (
                  <li key={i.index}>
                    Regla {i.index + 1}
                    {i.key ? ` («${i.key}»)` : ""}: {i.reason}. Se saltará.
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex gap-2">
              <Button type="button" disabled={busy || preview.added.length + preview.changed.length === 0} onClick={accept}>
                Aceptar
              </Button>
              <Button type="button" variant="outline" onClick={() => { setPreview(null); setFile(null); }}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
