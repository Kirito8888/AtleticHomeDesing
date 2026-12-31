"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { MaskEditor } from "@/components/study/mask-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { reencodeImage } from "@/lib/client-image";
import { addCloze, clozeCards } from "@/lib/study/cards/cloze";
import { type Mask, maskOrds } from "@/lib/study/cards/masks";
import type { ImportSummary } from "@/lib/study/anki/types";

const cardsText = (n: number) => `${n} ${n === 1 ? "tarjeta" : "tarjetas"}`;

function DeckField({ id, decks, value, onChange }: { id: string; decks: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Mazo" htmlFor={id} hint="Si no existe, se crea">
      <Input id={id} list={`${id}-list`} className="h-11" maxLength={60} value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${id}-list`}>
        {decks.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
    </Field>
  );
}

/** Frase con huecos: se escribe, se selecciona lo que hay que recordar y «Tapar lo seleccionado». Sirve para crear y para editar. */
export function ClozeEditor({ id, text, extra, onText, onExtra }: { id: string; text: string; extra: string; onText: (v: string) => void; onExtra: (v: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const cards = clozeCards(text, extra);
  function hide() {
    const el = area.current;
    if (!el) return;
    const next = addCloze(text, el.selectionStart, el.selectionEnd);
    if (next === null) return void toast.message("Selecciona antes la palabra que quieres tapar (sin pisar otro hueco)");
    onText(next);
  }
  return (
    <>
      <Field label="Frase completa" htmlFor={`${id}-text`} hint="Selecciona una palabra y púlsalo; cada hueco es una tarjeta">
        <Textarea ref={area} id={`${id}-text`} rows={4} maxLength={2000} value={text} onChange={(e) => onText(e.target.value)} placeholder="El fémur es el hueso más largo del cuerpo" />
      </Field>
      {/* onPointerDown: que el toque no quite la selección del texto en el móvil */}
      <Button type="button" variant="outline" className="min-h-11" onPointerDown={(e) => e.preventDefault()} onClick={hide}>
        Tapar lo seleccionado
      </Button>
      <Field label="Nota para la respuesta (opcional)" htmlFor={`${id}-extra`}>
        <Input id={`${id}-extra`} className="h-11" maxLength={1000} value={extra} onChange={(e) => onExtra(e.target.value)} />
      </Field>
      {cards.length ? (
        <div className="grid gap-1 rounded-md bg-muted/50 p-3" role="status">
          <p className="font-medium">Así te preguntará ({cardsText(cards.length)}):</p>
          <ul className="grid list-disc gap-1 pl-5">
            {cards.map((c) => (
              <li key={c.ord} className="break-words">{c.front}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

export function ClozeMaker({ decks }: { decks: string[] }) {
  const router = useRouter();
  const [deck, setDeck] = useState(decks[0] ?? "");
  const [text, setText] = useState("");
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const r = await api<{ added: number }>("/api/study/card-notes", { body: { deck: deck.trim(), text, extra } });
          toast.success(`${cardsText(r.added)} en «${deck.trim()}»`);
          setText("");
          setExtra("");
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <DeckField id="cz-deck" decks={decks} value={deck} onChange={setDeck} />
      <ClozeEditor id="cz" text={text} extra={extra} onText={setText} onExtra={setExtra} />
      <Button type="submit" className="min-h-11" disabled={busy || !deck.trim() || !clozeCards(text).length}>
        Crear tarjetas con huecos
      </Button>
    </form>
  );
}

export function HideAllField({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="size-5" checked={value} onChange={(e) => onChange(e.target.checked)} />
      Tapar también las demás zonas al preguntar
    </label>
  );
}

export function ImageMaker({ decks }: { decks: string[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [deck, setDeck] = useState(decks[0] ?? "");
  const [img, setImg] = useState<{ blob: Blob; url: string; ratio: number } | null>(null);
  const [masks, setMasks] = useState<Mask[]>([]);
  const [title, setTitle] = useState("");
  const [hideAll, setHideAll] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => void (img && URL.revokeObjectURL(img.url)), [img]);

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      const blob = await reencodeImage(file, 1600, 0.88);
      const bmp = await createImageBitmap(blob);
      setImg({ blob, url: URL.createObjectURL(blob), ratio: bmp.width / bmp.height });
      bmp.close();
      setMasks([]);
    } catch {
      toast.error("No se pudo abrir la imagen");
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!img) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", img.blob, "imagen.jpg");
      form.set("data", JSON.stringify({ deck: deck.trim(), title, masks, hideAll }));
      const r = await api<{ added: number }>("/api/study/card-notes/image", { form });
      toast.success(`${cardsText(r.added)} en «${deck.trim()}»`);
      setImg(null);
      setMasks([]);
      setTitle("");
      if (input.current) input.current.value = "";
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const n = maskOrds(masks).length;
  return (
    <form className="grid gap-3 text-sm" onSubmit={save}>
      <DeckField id="im-deck" decks={decks} value={deck} onChange={setDeck} />
      <Field label="Imagen" htmlFor="im-file" hint="Un esquema, un mapa, una lámina…">
        <Input ref={input} id="im-file" type="file" accept="image/*" className="h-11" onChange={(e) => void pick(e.target.files?.[0])} />
      </Field>
      {img ? (
        <>
          <MaskEditor src={img.url} ratio={img.ratio} masks={masks} onChange={setMasks} />
          <Field label="Pregunta (opcional)" htmlFor="im-title">
            <Input id="im-title" className="h-11" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="¿Qué hueso es?" />
          </Field>
          <HideAllField value={hideAll} onChange={setHideAll} />
        </>
      ) : null}
      <Button type="submit" className="min-h-11" disabled={busy || !img || !n || !deck.trim()}>
        {n ? `Crear ${cardsText(n)}` : "Crear tarjetas"}
      </Button>
    </form>
  );
}

/** Traer un `.apkg`: primero se cuenta (borrador) y solo se guarda al confirmar. */
export function AnkiImport() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<ImportSummary | null>(null);
  const [progress, setProgress] = useState(true);
  const [busy, setBusy] = useState(false);

  async function send(f: File, dryRun: boolean) {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", f);
      form.set("dryRun", dryRun ? "1" : "0");
      form.set("progress", dryRun || progress ? "1" : "0");
      const r = await api<ImportSummary>("/api/study/anki/import", { form });
      if (dryRun) return setDraft(r);
      toast.success(`${cardsText(r.create)} importadas de Anki`);
      reset();
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
      if (dryRun) reset();
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    setDraft(null);
    setFile(null);
    if (input.current) input.current.value = "";
  }
  const lost = draft ? draft.skipped.empty + draft.skipped.noAnswer + draft.skipped.badMask : 0;
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-muted-foreground">En Anki: Archivo → Exportar → «Paquete de mazos (.apkg)». Marca «Incluir el progreso» si quieres conservar tus fechas.</p>
      {/* Sin `accept`: el iPhone no conoce la extensión .apkg y dejaría el fichero en gris */}
      <Field label="Fichero de Anki (.apkg)" htmlFor="ak-file">
        <Input
          ref={input}
          id="ak-file"
          type="file"
          className="h-11"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setFile(f);
            setDraft(null);
            void send(f, true);
          }}
        />
      </Field>
      {busy ? <p role="status">Leyendo el mazo…</p> : null}
      {draft && file ? (
        <div className="grid gap-3 rounded-md border p-3" data-testid="anki-draft">
          <p className="font-medium">
            {draft.create ? `Se crearán ${cardsText(draft.create)}` : "No hay nada nuevo que traer"}
            {draft.duplicates ? ` · ${draft.duplicates} ya las tienes` : ""}
          </p>
          <ul className="grid gap-1" aria-label="Mazos del fichero">
            {draft.decks.map((d) => (
              <li key={d.name} className="break-words">
                <span className="font-medium">{d.name}</span>: {d.create} nuevas{d.duplicates ? `, ${d.duplicates} repetidas` : ""}{d.isNew ? " (mazo nuevo)" : ""}
              </li>
            ))}
          </ul>
          {lost ? <p className="text-muted-foreground">{cardsText(lost)} no se pueden traer: están vacías, sin respuesta o les falta la imagen.</p> : null}
          {draft.imagesMissing ? <p className="text-muted-foreground">{draft.imagesMissing} {draft.imagesMissing === 1 ? "imagen no viene" : "imágenes no vienen"} en el fichero o no se {draft.imagesMissing === 1 ? "puede" : "pueden"} abrir.</p> : null}
          <p className="text-xs text-muted-foreground">Llegan el texto y una imagen por cara; el sonido, los colores y las fórmulas dibujadas, no.</p>
          {draft.withProgress ? (
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="size-5" checked={progress} onChange={(e) => setProgress(e.target.checked)} />
              Conservar mis fechas de Anki ({cardsText(draft.withProgress)})
            </label>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" className="min-h-11" disabled={busy || !draft.create} onClick={() => void send(file, false)}>
              Importar
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={reset}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Se monta al abrirla por primera vez: plegada no deja otro campo «Mazo» en la página ni pierde lo escrito al plegarla. */
function MakerFold({ title, children }: { title: string; children: React.ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="rounded-md border" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">{title}</summary>
      {opened ? <div className="px-3 pt-1 pb-3">{children}</div> : null}
    </details>
  );
}

/** Las formas de crear tarjetas que no son «pregunta | respuesta», plegadas. */
export function CardMakers({ decks }: { decks: string[] }) {
  return (
    <div className="grid gap-2">
      <MakerFold title="Frase con huecos">
        <ClozeMaker decks={decks} />
      </MakerFold>
      <MakerFold title="Imagen con partes tapadas">
        <ImageMaker decks={decks} />
      </MakerFold>
      <MakerFold title="Importar de Anki">
        <AnkiImport />
      </MakerFold>
    </div>
  );
}
