"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/chips";
import { CardFace, cardImageUrl } from "@/components/study/card-face";
import { ClozeEditor, HideAllField } from "@/components/study/card-makers";
import { MaskEditor } from "@/components/study/mask-editor";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { clozeCards, clozePlain } from "@/lib/study/cards/cloze";
import type { Mask } from "@/lib/study/cards/masks";

interface Card {
  id: string;
  front: string;
  back: string;
  frontImageId: string | null;
  backImageId: string | null;
}
interface Note {
  id: string;
  kind: "CLOZE" | "IMAGE";
  text: string;
  extra: string | null;
  masks: Mask[];
  hideAll: boolean;
  image: { id: string; width: number; height: number } | null;
  cards: number;
}

const cardsText = (n: number) => `${n} ${n === 1 ? "tarjeta" : "tarjetas"}`;

function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

function Row({ title, children, editor, owner, onDelete, deleteText }: { title: string; children: React.ReactNode; editor: (close: () => void) => React.ReactNode; owner: boolean; onDelete: () => Promise<unknown>; deleteText: string }) {
  const [open, setOpen] = useState(false);
  const { busy, run } = useSave();
  async function remove() {
    if (!(await confirmDialog({ title: deleteText, description: "Se borra también su progreso. No se puede deshacer.", confirmLabel: "Borrar", destructive: true }))) return;
    await run(onDelete, "Borrada");
  }
  return (
    <li className="grid min-w-0 gap-2 rounded-lg border p-3 text-sm">
      {open ? editor(() => setOpen(false)) : children}
      {owner ? (
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" className="h-11" aria-expanded={open} aria-label={open ? "Cerrar sin guardar" : `Editar: ${title}`} onClick={() => setOpen(!open)}>
            {open ? "Cerrar" : "Editar"}
          </Button>
          <Button variant="ghost" size="sm" className="h-11" disabled={busy} aria-label={`Borrar: ${title}`} onClick={() => void remove()}>
            Borrar
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function BasicEditor({ card, close }: { card: Card; close: () => void }) {
  const [front, setFront] = useState(card.front);
  const [back, setBack] = useState(card.back);
  const { busy, run } = useSave();
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => api(`/api/ai/flashcards/${card.id}`, { method: "PATCH", body: { front: front.trim(), back: back.trim() } }), "Tarjeta guardada")) close();
      }}
    >
      <Field label="Pregunta" htmlFor={`f-${card.id}`}>
        <Textarea id={`f-${card.id}`} rows={2} value={front} onChange={(e) => setFront(e.target.value)} />
      </Field>
      <Field label="Respuesta" htmlFor={`b-${card.id}`}>
        <Textarea id={`b-${card.id}`} rows={3} value={back} onChange={(e) => setBack(e.target.value)} />
      </Field>
      <Button type="submit" className="min-h-11" disabled={busy || (!front.trim() && !card.frontImageId) || (!back.trim() && !card.backImageId)}>
        Guardar
      </Button>
    </form>
  );
}

function NoteEditor({ note, close }: { note: Note; close: () => void }) {
  const [text, setText] = useState(note.text);
  const [extra, setExtra] = useState(note.extra ?? "");
  const [masks, setMasks] = useState(note.masks);
  const [hideAll, setHideAll] = useState(note.hideAll);
  const { busy, run } = useSave();
  const cloze = note.kind === "CLOZE";
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = cloze ? { text, extra } : { text, extra, masks, hideAll };
        if (await run(() => api(`/api/study/card-notes/${note.id}`, { method: "PATCH", body }), "Guardado: las tarjetas que siguen conservan su progreso")) close();
      }}
    >
      {cloze ? (
        <ClozeEditor id={note.id} text={text} extra={extra} onText={setText} onExtra={setExtra} />
      ) : (
        <>
          {note.image ? <MaskEditor src={cardImageUrl(note.image.id)} ratio={note.image.width / note.image.height} masks={masks} onChange={setMasks} /> : null}
          <Field label="Pregunta (opcional)" htmlFor={`t-${note.id}`}>
            <Input id={`t-${note.id}`} className="h-11" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <HideAllField value={hideAll} onChange={setHideAll} />
        </>
      )}
      <Button type="submit" className="min-h-11" disabled={busy || (cloze ? !clozeCards(text).length : !masks.length)}>
        Guardar
      </Button>
    </form>
  );
}

export function DeckCards({ cards, notes, owner }: { cards: Card[]; notes: Note[]; owner: boolean }) {
  if (!cards.length && !notes.length) return <p className="text-sm text-muted-foreground">No hay tarjetas con ese texto.</p>;
  return (
    <ul className="grid gap-2" aria-label="Tarjetas">
      {notes.map((n) => {
        const title = (n.kind === "CLOZE" ? clozePlain(n.text) : n.text) || "Imagen con partes tapadas";
        return (
          <Row key={n.id} title={title.slice(0, 80)} owner={owner} deleteText={`¿Borrar esta ${n.kind === "CLOZE" ? "frase" : "imagen"} y sus ${cardsText(n.cards)}?`} onDelete={() => api(`/api/study/card-notes/${n.id}`, { method: "DELETE" })} editor={(close) => <NoteEditor note={n} close={close} />}>
            <p className="text-xs text-muted-foreground">
              {n.kind === "CLOZE" ? "Frase con huecos" : "Imagen con partes tapadas"} · {cardsText(n.cards)}
            </p>
            <p className="font-medium break-words whitespace-pre-wrap">{title}</p>
            {n.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- imagen privada servida por la API, sin optimizador
              <img src={cardImageUrl(n.image.id)} alt="" loading="lazy" className="max-h-40 max-w-full justify-self-start rounded-md" />
            ) : null}
          </Row>
        );
      })}
      {cards.map((c) => (
        <Row key={c.id} title={(c.front || "tarjeta con imagen").slice(0, 80)} owner={owner} deleteText="¿Borrar esta tarjeta?" onDelete={() => api(`/api/ai/flashcards/${c.id}`, { method: "DELETE" })} editor={(close) => <BasicEditor card={c} close={close} />}>
          <div className="font-medium">
            <CardFace card={{ ...c, frontImage: c.frontImageId, backImage: c.backImageId, occlusion: null }} side="front" />
          </div>
          <div className="text-muted-foreground">
            <CardFace card={{ ...c, frontImage: c.frontImageId, backImage: c.backImageId, occlusion: null }} side="back" />
          </div>
        </Row>
      ))}
    </ul>
  );
}

export function DeckExport({ id, name }: { id: string; name: string }) {
  const [progress, setProgress] = useState(true);
  return (
    <details className="rounded-lg border text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium">Exportar a Anki</summary>
      <div className="grid gap-3 px-3 pb-3">
        <p className="text-muted-foreground">Un fichero .apkg que se abre con Anki en el ordenador, Android o iPhone. Las imágenes con partes tapadas necesitan Anki 23.10 o posterior.</p>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5" checked={progress} onChange={(e) => setProgress(e.target.checked)} />
          Incluir mis fechas de repaso
        </label>
        <Button asChild variant="outline" className="min-h-11">
          <a href={`/api/study/decks/${id}/anki?progress=${progress ? 1 : 0}`} download={`${name}.apkg`}>
            Descargar .apkg
          </a>
        </Button>
      </div>
    </details>
  );
}
