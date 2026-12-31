import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { DeckCards, DeckExport } from "@/components/study/deck-cards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pageUser } from "@/lib/auth/page";
import { deckDetail } from "@/lib/study/cards/note-service";

export const metadata = { title: "Tarjetas del mazo · Estudio · Atlenza" };

/** v3.24 · Las tarjetas de un mazo: buscar, corregir, borrar y exportar a Anki. Quien lo tiene compartido solo las ve. */
export default async function DeckPage({ params, searchParams }: PageProps<"/study/cards/[id]">) {
  const user = await pageUser();
  const { id } = await params;
  const q = String((await searchParams).q ?? "").trim().slice(0, 100);
  const deck = await deckDetail(user.id, id, q);
  if (!deck) notFound();
  return (
    <>
      <PageHeader
        title={deck.name}
        description={`${deck.total} ${deck.total === 1 ? "tarjeta" : "tarjetas"}${deck.owner ? "" : " · compartido contigo, solo lectura"}`}
        action={
          <Button asChild variant="outline" size="sm" className="h-11">
            <Link href="/study?tab=cards">Volver</Link>
          </Button>
        }
      />
      <div className="grid gap-4">
        <form className="flex gap-2" role="search">
          <Input name="q" defaultValue={q} aria-label="Buscar en el mazo" placeholder="Buscar en el mazo" className="h-11 min-w-0" />
          <Button type="submit" variant="outline" className="h-11">
            Buscar
          </Button>
        </form>
        <DeckCards key={q} cards={deck.cards} notes={deck.notes} owner={deck.owner} />
        {deck.hidden > 0 ? <p className="text-sm text-muted-foreground">Hay {deck.hidden} más: búscalas por su texto.</p> : null}
        {deck.owner && deck.total ? <DeckExport id={deck.id} name={deck.name} /> : null}
      </div>
    </>
  );
}
