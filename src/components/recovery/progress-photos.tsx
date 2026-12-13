"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import { reencodeImage } from "@/lib/client-image";
import { formatDate } from "@/lib/format";

/**
 * v3.8 AT7a · Fotos de progreso del domingo (Puerta 0.5). Se reescalan y recodifican en el navegador (sin EXIF ni
 * ubicación), se cifran en el servidor y solo se descargan al pulsar «Ver». Solo las ve la dueña.
 */
export function ProgressPhotos({ day, sunday, photos, limits }: { day: string; sunday: string; photos: Array<{ id: string; sunday: string }>; limits: { maxMb: number; perSunday: number } }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const thisWeek = photos.filter((p) => p.sunday === sunday);
  const earlier = photos.filter((p) => p.sunday !== sunday);
  const full = thisWeek.length >= limits.perSunday;

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await reencodeImage(file).catch(() => file);
      if (blob.size > limits.maxMb * 1024 * 1024) throw new Error(`La foto ocupa demasiado (máx. ${limits.maxMb} MB)`);
      const form = new FormData();
      form.set("file", blob, "foto.jpg");
      form.set("day", day);
      await api("/api/recovery/progress-photos", { form });
      toast.success("Foto guardada (cifrada)");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await api(`/api/recovery/progress-photos/${id}`, { method: "DELETE" });
      setOpen(null);
      toast.success("Foto borrada");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const list = (items: typeof photos, label: string) => (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {items.map((p, i) => (
        <li key={p.id}>
          <Button type="button" size="sm" className="min-h-11" variant={open === p.id ? "default" : "outline"} aria-pressed={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
            {formatDate(p.sunday, { day: "numeric", month: "short" })} · {i + 1}
          </Button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="grid gap-3 text-sm" data-testid="progress-photos">
      <p className="text-xs text-muted-foreground">
        Domingo {formatDate(sunday, { day: "numeric", month: "long" })}: {thisWeek.length} de {limits.perSunday} fotos (máx. {limits.maxMb} MB cada una; lo cambias en{" "}
        <a href="/settings#fotos-progreso" className="underline underline-offset-4">
          Ajustes
        </a>
        ).
      </p>
      <label className={`inline-flex min-h-11 items-center justify-center rounded-md border px-4 font-medium ${full || busy ? "pointer-events-none opacity-50" : "cursor-pointer"}`}>
        {busy ? "Subiendo…" : full ? "Ya tienes todas las fotos de este domingo" : "Añadir foto"}
        <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy || full} aria-label="Añadir foto de progreso" onChange={(e) => upload(e.target.files?.[0])} />
      </label>
      {thisWeek.length ? list(thisWeek, "Fotos de este domingo") : <p className="text-muted-foreground">Aún no hay fotos este domingo.</p>}
      {earlier.length ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-3 font-medium">Domingos anteriores ({earlier.length})</summary>
          {list(earlier, "Fotos de domingos anteriores")}
        </details>
      ) : null}
      {open ? (
        <figure className="grid gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- se sirve descifrada y sin caché; next/image la guardaría */}
          <img src={`/api/recovery/progress-photos/${open}`} alt="Foto de progreso" className="max-h-96 w-full rounded-md object-contain" />
          <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={busy} onClick={() => remove(open)}>
            Borrar esta foto
          </Button>
        </figure>
      ) : null}
    </div>
  );
}
