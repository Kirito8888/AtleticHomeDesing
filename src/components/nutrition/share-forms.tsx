"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/client-api";

type Item = { id: string; name: string };
type Recipient = { id: string; name: string; via: string };

/** v3.6 NC12 · Compartir por copia un alimento propio o una receta: con vínculo o con un enlace de un solo uso. */
export function ShareForm({ foods, recipes, recipients }: { foods: Item[]; recipes: Item[]; recipients: Recipient[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<"FOOD" | "RECIPE">(recipes.length && !foods.length ? "RECIPE" : "FOOD");
  const items = kind === "FOOD" ? foods : recipes;
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [to, setTo] = useState(recipients.length ? recipients[0].id : "link");
  const [hours, setHours] = useState(48);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const pick = (k: "FOOD" | "RECIPE") => {
    setKind(k);
    setItemId((k === "FOOD" ? foods : recipes)[0]?.id ?? "");
  };
  if (!foods.length && !recipes.length) return <p className="text-sm text-muted-foreground">Aún no tienes alimentos propios ni recetas que compartir.</p>;
  return (
    <form
      className="grid gap-3 text-sm"
      data-testid="share-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setLink(null);
        try {
          const r = await api<{ path: string | null }>("/api/nutrition/shares", { body: { kind, itemId, ...(to === "link" ? { hours } : { toUserId: to }) } });
          if (r.path) {
            setLink(`${window.location.origin}${r.path}`);
            toast.success("Enlace creado: solo sirve una vez");
          } else toast.success("Enviado: le llegará como pendiente de aceptar");
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset className="flex gap-4">
        <legend className="mb-1 text-xs text-muted-foreground">Qué compartes</legend>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="kind" className="size-4" checked={kind === "FOOD"} onChange={() => pick("FOOD")} disabled={!foods.length} />
          Alimento propio
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="kind" className="size-4" checked={kind === "RECIPE"} onChange={() => pick("RECIPE")} disabled={!recipes.length} />
          Receta
        </label>
      </fieldset>
      <label className="grid gap-1" htmlFor="share-item">
        {kind === "FOOD" ? "Alimento" : "Receta"}
        <Select id="share-item" value={itemId} onChange={(e) => setItemId(e.target.value)} required>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </Select>
      </label>
      <label className="grid gap-1" htmlFor="share-to">
        Con quién
        <Select id="share-to" value={to} onChange={(e) => setTo(e.target.value)}>
          {recipients.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · {r.via}
            </option>
          ))}
          <option value="link">Enlace de un solo uso (otra persona con cuenta)</option>
        </Select>
      </label>
      {to === "link" ? (
        <label className="grid gap-1" htmlFor="share-hours">
          Caduca en
          <Select id="share-hours" value={String(hours)} onChange={(e) => setHours(Number(e.target.value))}>
            <option value="1">1 hora</option>
            <option value="24">24 horas</option>
            <option value="48">48 horas</option>
            <option value="168">7 días</option>
          </Select>
        </label>
      ) : null}
      <p className="text-xs text-muted-foreground">Se envía una copia: si luego cambias el tuyo, su copia no cambia. Nunca se comparte el código de barras ni tus otros alimentos.</p>
      <Button type="submit" className="h-11" disabled={busy || !itemId}>
        {to === "link" ? "Crear enlace" : "Enviar copia"}
      </Button>
      {link ? (
        <div className="grid gap-2 rounded-md border border-primary/40 bg-primary/5 p-3" data-testid="share-link">
          <p className="text-xs">Cópialo ahora: no se vuelve a mostrar. Sirve una sola vez y caduca.</p>
          <code className="break-all text-xs">{link}</code>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                toast.success("Copiado");
              } catch {
                toast.error("No se pudo copiar: selecciónalo a mano");
              }
            }}
          >
            Copiar enlace
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/** Aceptar (se crea tu copia) o rechazar un envío recibido; anular uno enviado. */
export function ShareActions({ id, mode }: { id: string; mode: "received" | "sent" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (mode === "sent") {
    return (
      <Button size="sm" variant="ghost" className="h-11" disabled={busy} onClick={() => run(() => api(`/api/nutrition/shares/${id}`, { method: "DELETE" }), "Anulado")}>
        Anular
      </Button>
    );
  }
  return (
    <div className="flex gap-2">
      <Button size="sm" className="h-11" disabled={busy} onClick={() => run(() => api(`/api/nutrition/shares/${id}`, { method: "PATCH", body: { action: "accept" } }), "Guardada una copia en tu cuenta")}>
        Guardar copia
      </Button>
      <Button size="sm" variant="outline" className="h-11" disabled={busy} onClick={() => run(() => api(`/api/nutrition/shares/${id}`, { method: "PATCH", body: { action: "reject" } }), "Rechazado")}>
        Rechazar
      </Button>
    </div>
  );
}

type Preview = { kind: "FOOD" | "RECIPE"; name: string; summary: string; from: string; expiresAt: string; copy: { name: string } | null };

/** Recibir por enlace: el token vive en el fragmento (#) y solo viaja en el cuerpo de un POST. */
export function ClaimShare() {
  const router = useRouter();
  const token = useRef<string>("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    token.current = window.location.hash.slice(1);
    // El token no se queda en la barra ni en el historial
    window.history.replaceState(null, "", window.location.pathname);
    const p = token.current ? api<Preview>("/api/nutrition/shares/claim", { body: { token: token.current, confirm: false } }) : Promise.reject(new Error("Falta el enlace. Ábrelo tal cual te lo enviaron."));
    p.then(setPreview).catch((e: Error) => setError(e.message));
  }, []);
  if (error) return <p className="text-sm text-muted-foreground" data-testid="claim-error">{error}</p>;
  if (done)
    return (
      <div className="grid gap-2 text-sm" data-testid="claim-done">
        <p>
          Guardada en tu cuenta como <strong>{done.copy?.name}</strong>. El enlace ya no sirve.
        </p>
        <Button className="h-11" onClick={() => router.push(done.kind === "FOOD" ? "/nutrition/micros" : "/nutrition/recipes")}>
          {done.kind === "FOOD" ? "Ver mis alimentos" : "Ver mis recetas"}
        </Button>
      </div>
    );
  if (!preview) return <p className="text-sm text-muted-foreground">Comprobando el enlace…</p>;
  return (
    <div className="grid gap-3 text-sm" data-testid="claim-preview">
      <p>
        <strong>{preview.from}</strong> te comparte {preview.kind === "FOOD" ? "el alimento" : "la receta"} <strong>{preview.name}</strong>.
      </p>
      <p className="text-muted-foreground">{preview.summary}</p>
      <p className="text-xs text-muted-foreground">Se guarda una copia tuya; el enlace sirve una sola vez.</p>
      <Button
        className="h-11"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            setDone(await api<Preview>("/api/nutrition/shares/claim", { body: { token: token.current, confirm: true } }));
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Guardar una copia
      </Button>
    </div>
  );
}
